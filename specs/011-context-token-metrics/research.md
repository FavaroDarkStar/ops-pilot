# Research: Medição de Contexto

**Phase 0 output for** `specs/011-context-token-metrics/plan.md`

---

## Contexto

O `POST /chat` já devolve `metrics` com `llmCalls`, `latencyMs` e `historyMessages`. O input da estratégia já concatena memórias, histórico e pedido (`composeStrategyInput`). Os roteiros `conversa-longa` já imprimem `metrics.promptTokens` (hoje `n/a`, porque o campo não existe) e estimam pedido/resposta com `floor(chars/4)`. A spec 011 pede o módulo `src/context/tokens.ts`, o usage real do LangChain, `promptTokens` real + `contextBreakdown` estimado no `/chat`, e a impressão por turno nos três roteiros.

Não restou `NEEDS CLARIFICATION` no Technical Context. A stack, o contrato HTTP e os roteiros já existem.

---

## Decisão 1: Módulo puro em `src/context/tokens.ts`

**Decisão**: Novo módulo com:

- `CHARS_PER_TOKEN = 4`
- `estimateTokens(text: string): number` = `Math.floor(text.length / 4)`; texto vazio → `0`
- `estimate_tokens` como alias da mesma função (nome do pedido)
- `promptTokensFromUsage(source: unknown): number`
- `sumPromptTokens(sources: readonly unknown[]): number`

Sem I/O. Sem tokenizer do modelo.

**Rationale**: FR-001–FR-003. Constitution princípio 6. O pedido fixou `chars/4` e o usage real do LangChain, não um tokenizer.

**Alternatives considered**:

- `tiktoken` / `getNumTokens` do LangChain — mais fiel ao modelo, mas contradiz a regra `chars/4` pedida para a estimativa.
- Estimar `promptTokens` com `chars/4` — a spec exige o valor real do provedor.

---

## Decisão 2: Ordem de leitura do usage real

**Decisão**: `promptTokensFromUsage` aceita mensagem, resposta `includeRaw` ou objeto solto e devolve o primeiro inteiro finito ≥ 0 nesta ordem:

1. `usage_metadata.input_tokens` (LangChain `AIMessage`)
2. `response_metadata.tokenUsage.promptTokens`
3. `response_metadata.usage.prompt_tokens` / `usage.input_tokens`
4. campos diretos `input_tokens`, `promptTokens`, `prompt_tokens`
5. se o objeto tiver `raw`, repetir a leitura em `raw`

Ausente, incompleto, `NaN`, negativo ou não numérico → `0`. `sumPromptTokens` soma item a item. Lista vazia → `0`.

**Rationale**: FR-002, FR-003. O LangChain 1.x preenche `usage_metadata.input_tokens`; OpenRouter/OpenAI ainda podem ecoar `tokenUsage` / `prompt_tokens`.

**Alternatives considered**:

- Ler só `usage_metadata` — perderia fallbacks citados na spec (`promptTokens`, `prompt_tokens`).
- Falhar o turno se o usage vier incompleto — a spec manda contribuir `0`.

---

## Decisão 3: `includeRaw` nas chamadas com saída estruturada

**Decisão**: Planner, replanner e crítico passam a usar `withStructuredOutput(schema, { includeRaw: true })`. O parse continua no `parsed`; o usage sai de `raw`. Sem `includeRaw`, o LangChain devolve só o objeto parseado e o usage se perde.

ReAct e o executor Plan-and-Execute já recebem `messages`; somar `promptTokensFromUsage` em cada `AIMessage`.

`ExecutionMetrics` ganha `promptTokens?: number`. Cada estratégia preenche a soma do turno. `withReflection` soma `promptTokens` da base, das reexecuções e do crítico (crítico fake sem usage → `0`).

O destilador 010 roda **depois** do `200` e **não** entra no `promptTokens` daquele turno.

**Rationale**: FR-002, FR-004, FR-011. Assumptions: soma de todas as chamadas; reflexão inclui o crítico.

**Alternatives considered**:

- Medidor ALS em volta de `createModel` — capturaria usage sem `includeRaw`, mas espalha efeito colateral e foge de “o uso real entra nas métricas da execução”.
- Contar só a primeira chamada — a spec pede a soma do turno.
- Incluir o refletor 010 — o `200` já saiu; o cliente não veria esse usage naquele turno.

---

## Decisão 4: Breakdown na borda, a partir das fontes já compostas

**Decisão**: `composeContextSources(history, message, hits)` em `src/http/compose-input.ts` devolve os três textos e o `input` da estratégia:

- Sem histórico e sem hits: `currentMessage = message`, `history = ""`, `memories = ""`, `input = message` (contrato 008/009).
- Com hits: `memories` = bloco `Memórias relevantes:` + linhas `- [id] fact` (rótulo incluso).
- Com histórico: `history` = bloco `Histórico da conversa:` + linhas `role: content` (rótulo incluso).
- Com qualquer bloco extra: `currentMessage` = `Pedido atual:\n` + `message`.

`composeStrategyInput` permanece a concatenação atual, agora derivada dessas fontes.

`runChat` calcula:

```text
contextBreakdown.currentMessage = estimateTokens(sources.currentMessage)
contextBreakdown.history       = estimateTokens(sources.history)
contextBreakdown.memories      = estimateTokens(sources.memories)
promptTokens                   = result.metrics.promptTokens ?? 0
```

`promptTokens` **não** é recalculado com `chars/4`.

**Rationale**: FR-005–FR-007, FR-011. Assumptions sobre rótulos e primeiro turno cru.

**Alternatives considered**:

- Estimar o `strategyInput` inteiro como um único número — a spec pede breakdown por fonte.
- Incluir system prompt e schemas de tools no breakdown — a spec limita as fontes ao que o chat monta; system/tools entram só no `promptTokens` real.

---

## Decisão 5: Contrato HTTP só acrescenta campos em `metrics`

**Decisão**: `ChatMetrics` passa a exigir `promptTokens: number` e `contextBreakdown: { currentMessage, history, memories }`. `llmCalls`, `latencyMs` e `historyMessages` permanecem. Request, erros e persistência iguais a 010.

Estratégia fake de teste pode omitir `promptTokens`; `runChat` normaliza para `0`. Testes de US1 injetam um valor conhecido distinto de `estimateTokens(message)`.

**Rationale**: FR-004, FR-008, FR-009.

**Alternatives considered**:

- Campo no topo da resposta, fora de `metrics` — os roteiros já lêem `metrics.promptTokens`.
- Omitir `promptTokens` quando o usage falta — a spec manda `0` para o campo existir sempre no `200`.

---

## Decisão 6: Roteiros `conversa-longa` já imprimem; só garantir o valor real

**Decisão**: Os três roteiros já lêem `metrics.promptTokens` e imprimem `n/a` se ausente. A implementação confirma esse comportamento e não redesenha o roteiro (30 turnos, `conversationId`, plantio no turno 3, estimativa local de req/res). `conversa-longa.cmd` continua delegando ao `.ps1`.

**Rationale**: FR-010. Assumptions: os roteiros já imprimem `promptTokens`.

**Alternatives considered**:

- Reescrever os roteiros — o comportamento pedido já está no código dos scripts.
- Exigir `recalledMemories` no HTTP — os roteiros imprimem `0` como fallback; a spec 011 não pede esse campo.

---

## Decisão 7: Testes sem rede

**Decisão**:

- `src/context/tokens.test.ts`: vazio, piso, múltiplo de 4; usage nos formatos da Decisão 2; soma; lixo → `0`
- `src/http/server.test.ts`: fake com `promptTokens` conhecido; fake sem usage → `0`; breakdown no primeiro turno, com histórico e com memória; campos antigos intactos
- `src/strategies/reflect.test.ts`: soma de `promptTokens` quando a base informa o campo
- Roteiros: asserção de que `.sh` / `.ps1` lêem `metrics.promptTokens` e imprimem `n/a`; `.cmd` chama o `.ps1`

Sem OpenRouter. Sem tiktoken.

**Rationale**: FR-012, FR-013, US4, constitution princípio 5.

**Alternatives considered**:

- Teste de integração com modelo real — flake e custo; a spec pede suíte sem rede.
