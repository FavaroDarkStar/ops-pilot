# Research: Resiliência de Modelo

**Phase 0 output for** `specs/015-model-resilience/plan.md`

---

## Contexto

Hoje `createModel()` em `src/llm/factory.ts` devolve um `ChatOpenAI` único (`OPENROUTER_MODEL`, temperature 0). Falha do provedor vira `500 internal_error`. Não há `OPENROUTER_MODEL_FALLBACK`, evento `fallback` nem `metrics.modelUsed`.

A spec 015 exige fábrica em `models.ts`, `withRetry` no principal, `withFallbacks([reserva])`, observabilidade no `/chat` e `503` quando nada funciona.

Não restou `NEEDS CLARIFICATION` no Technical Context. Stack, `ChatOpenAI`, `Runnable.withRetry`, `Runnable.withFallbacks` e o grafo 014 já existem.

---

## Decisão 1: Fábrica em `src/llm/models.ts`; `factory.ts` reexporta

**Decisão**: O arquivo pedido `models.ts` vive em `src/llm/models.ts`. Exporta `createModel()`. `src/llm/factory.ts` passa a reexportar o mesmo símbolo para não quebrar imports atuais. Produção, arena, bench, estratégias e HTTP passam a importar de `models.ts` na implementação.

**Rationale**: FR-003. A pasta `llm/` já é a fábrica. O caminho histórico `src/agents/models.ts` ficou obsoleto quando o módulo mudou para `llm/`.

**Alternatives considered**:

- Só renomear `factory.ts` e apagar o arquivo antigo no mesmo passo — quebra imports de uma vez; o reexport deixa a troca reversível.
- Colocar `models.ts` em `src/agents/` — a constitution e a regra do projeto apontam `llm/` como fábrica.

---

## Decisão 2: Encadear `withRetry` e `withFallbacks` depois de `withStructuredOutput` / `bindTools`

**Decisão**: `createModel()` devolve um `ResilientChatModel` com `invoke`, `withStructuredOutput` e `bindTools`. Cada um desses caminhos monta:

```text
principal.<capacidade>.withRetry({ stopAfterAttempt: 3 }).withFallbacks([reserva.<capacidade>])
```

`<capacidade>` é o `ChatOpenAI` cru, o runnable de `withStructuredOutput` ou o de `bindTools`. A reserva **não** recebe `withRetry` próprio.

`createReactAgent` exige `bindTools` no `llm`. `RunnableWithFallbacks` não expõe `withStructuredOutput` nem `bindTools`. Por isso o retry/fallback não pode envolver o `ChatOpenAI` antes dessas transformações.

**Rationale**: FR-004, FR-005, FR-006, FR-008. Os consumidores atuais chamam `withStructuredOutput` (roteador, planner, crítico, destilação) ou passam o modelo a `createReactAgent`.

**Alternatives considered**:

- `createModel()` devolver `primary.withRetry().withFallbacks([reserva])` — quebra `withStructuredOutput` e `createReactAgent`.
- Aplicar retry só nos call sites — deixa de ser fábrica única.
- Reimplementar retry/fallback à mão — a spec pede as APIs da biblioteca.

---

## Decisão 3: Retry do principal = 3 tentativas; `ChatOpenAI.maxRetries = 0`

**Decisão**: `withRetry({ stopAfterAttempt: 3 })` no principal (default de `RunnableRetry`: 3 tentativas no total, backoff da biblioteca, `randomize: true`). Cada `ChatOpenAI` (principal e reserva) nasce com `maxRetries: 0` para o retry interno do cliente não se somar ao `withRetry`. Qualquer erro lançado pela chamada conta como falha retentável; depois de 3 falhas do principal, entra a reserva. Schema inválido depois de uma resposta bem-sucedida **não** troca de modelo: a saída já chegou e a validação zod continua na fronteira.

**Rationale**: A spec deixou o número para o plano e apontou o default da biblioteca. Isolar o retry em `withRetry` torna o teste “falha uma vez e responde na seguinte” determinístico.

**Alternatives considered**:

- Manter `maxRetries` default do `ChatOpenAI` (até 6) **e** `withRetry` — tentativas opacas e testes lentos.
- `stopAfterAttempt: 2` — abaixo do default documentado de `RunnableRetry`.
- Retry também na reserva — a spec aplica `withRetry` só no principal.

---

## Decisão 4: Contexto ALS do turno para `fallback` e `modelUsed`

**Decisão**: `runChat` envolve o turno (resumo + grafo) em `runWithModelTurn`. A fábrica registra cada chamada bem-sucedida no `AsyncLocalStorage`: identificador do modelo e se a reserva atendeu. Depois do grafo:

- se qualquer chamada usou a reserva, o `200` ganha **um** evento `fallback`;
- `metrics.modelUsed` é o identificador da última chamada bem-sucedida do caminho da resposta (estratégia / reflexão). Chamadas de resumo e roteador não sobrescrevem `modelUsed`, mas disparam o evento `fallback` se usaram a reserva.

Fora de `runWithModelTurn` (arena, bench, destilação pós-`200`) a fábrica continua resiliente e não monta trace HTTP.

Testes da fábrica injetam runnables fake; não constroem `ChatOpenAI` real.

**Rationale**: FR-009–FR-013. ALS já é o padrão do turno de memória (`runWithMemoryTurn`). `withFallbacks` não informa qual runnable venceu; o registro na fábrica fecha essa lacuna. A reserva é marcada por um `RunnableLambda` que invoca a reserva e grava o uso.

**Alternatives considered**:

- Ler `response_metadata.model` — falha quando reserva e principal têm o mesmo id, caso aceito pela spec.
- Um evento `fallback` por chamada — a spec fala em “o evento `fallback`” no `200`.
- Estratégia fake devolver `modelUsed` — não exercita a fábrica.

---

## Decisão 5: `ModelUnavailableError` → `503`; não engolir falha total

**Decisão**: Quando principal (após retry) e reserva falham, a fábrica lança `ModelUnavailableError`. HTTP traduz para `503` `{ "error": "model_unavailable" }`. O turno não é gravado.

Os `catch` que hoje transformam qualquer erro em plano padrão, aprovação do crítico, `InvalidRouteDecisionError` ou resumo omitido **devem relançar** `ModelUnavailableError`. Outros erros desses pontos permanecem como hoje. Destilação depois do `200` continua sem alterar o status.

Timeout global continua `504` e prevalece se o relógio estourar durante retry ou fallback.

**Rationale**: FR-014–FR-016. Sem relançar, a falha total viraria `200` degradado ou `500 invalid_route`.

**Alternatives considered**:

- Deixar o `500` atual — a spec fixa `503`.
- Tratar `ModelUnavailableError` como falha de resumo e seguir o turno — contradiz o edge case de falha total no meio do turno.

---

## Decisão 6: `OPENROUTER_MODEL_FALLBACK` obrigatório em `createModel` e no bootstrap HTTP

**Decisão**: `createModel()` exige `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` e `OPENROUTER_MODEL_FALLBACK` não vazios (`ConfigError`). `assertLlmConfig` em `src/index.ts` exige as três. Arena e bench, que já exigem `OPENROUTER_MODEL`, passam a exigir também a reserva, porque usam a mesma fábrica. `.env.example` lista a variável. Testes HTTP com estratégia fake não leem essas variáveis.

**Rationale**: FR-001, FR-002. Sem reserva configurada a contingência não existe.

**Alternatives considered**:

- Reserva opcional — a spec assume obrigatória no bootstrap.
- Exigir só no HTTP e deixar arena sem reserva — duas fábricas, contra FR-008.

---

## Decisão 7: Tipo do `modelFactory` deixa de ser `ChatOpenAI`

**Decisão**: `modelFactory` em estratégias, roteador, crítico, resumo e destilação passa a `() => ResilientChatModel`. Testes que injetam fake de estratégia/router/critic não mudam. Testes que hoje tipam `() => ChatOpenAI` passam a aceitar o novo contrato mínimo (`invoke` / `withStructuredOutput` / `bindTools`).

**Rationale**: FR-008. O retorno real deixa de ser `ChatOpenAI`.

**Alternatives considered**:

- Manter o tipo `ChatOpenAI` com cast — mente o contrato e quebra `strict`.

---

## Decisão 8: Contratos HTTP e trace

**Decisão**:

Evento `fallback` (no máximo um por `200`):

```json
{
  "type": "fallback",
  "content": "<OPENROUTER_MODEL> → <OPENROUTER_MODEL_FALLBACK>",
  "node": "router",
  "from": "<OPENROUTER_MODEL>",
  "to": "<OPENROUTER_MODEL_FALLBACK>"
}
```

`node` é o nó da primeira chamada do turno que a reserva atendeu (`context` se foi o resumo, `router` se foi o roteador, senão o nó da estratégia).

Ordem no `200`: `summarize` (se houver) → `route` → `fallback` (se houver) → eventos da estratégia.

`metrics.modelUsed`: string não vazia, igual a `OPENROUTER_MODEL` ou `OPENROUTER_MODEL_FALLBACK`.

`503`:

```json
{ "error": "model_unavailable" }
```

**Rationale**: A spec deixou schema, código de erro e formato de `modelUsed` para o plano.

**Alternatives considered**:

- `modelUsed` como objeto `{ id, fallback }` — o pedido pede o identificador.
- Vários eventos `fallback` — um evento basta para auditoria do turno.
