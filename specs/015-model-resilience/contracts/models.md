# Contract: Fábrica de modelo (`models.ts`)

**Phase 1 output for** `specs/015-model-resilience/plan.md`

Substitui o contrato implícito de `src/llm/factory.ts` (um `ChatOpenAI`).

---

## Ambiente

| Variável | Papel |
|----------|--------|
| `OPENROUTER_API_KEY` | Obrigatória (inalterada) |
| `OPENROUTER_MODEL` | Principal |
| `OPENROUTER_MODEL_FALLBACK` | Reserva; obrigatória |

Ausência ou string vazia (após trim) → `ConfigError`. `.env.example` lista as três `OPENROUTER_*`.

---

## `createModel()`

Arquivo: `src/llm/models.ts`. `src/llm/factory.ts` reexporta o mesmo símbolo.

Devolve `ResilientChatModel`:

| Método | Comportamento |
|--------|----------------|
| `invoke` | `principal.withRetry({ stopAfterAttempt: 3 }).withFallbacks([reserva])` |
| `withStructuredOutput(schema, opts?)` | Aplica structured output nos dois `ChatOpenAI`, depois retry no principal e fallback na reserva |
| `bindTools(tools, kwargs?)` | Aplica `bindTools` nos dois, depois retry no principal e fallback na reserva |

Cada `ChatOpenAI`: OpenRouter `https://openrouter.ai/api/v1`, temperature 0, `maxRetries: 0`.

Ordem observável: principal → até 3 tentativas → reserva. A reserva não é o primeiro caminho.

Falha total → `ModelUnavailableError`.

---

## Registro do turno

Dentro de `runWithModelTurn`:

- sucesso do principal: não marca fallback
- sucesso da reserva: `fallbackUsed = true`; grava o `node` corrente se ainda estiver vazio
- sucesso no caminho da resposta: atualiza `modelUsed`

Fora do ALS (arena, bench, destilação): retry e fallback continuam; nada é escrito no trace HTTP.

---

## Injeção em teste

A fábrica de produção lê `process.env`. Testes unitários injetam runnables fake no lugar dos `ChatOpenAI` (mesmo encadeamento `withRetry` / `withFallbacks`). Sem rede.

---

## Consumidores

Todo `modelFactory` de produção aponta para `createModel` de `models.ts`: estratégias, roteador, reflexão, resumo, destilação, arena e bench.

MCP não chama a fábrica.
