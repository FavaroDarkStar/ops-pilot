# Data Model: Medição de Contexto

**Phase 1 output for** `specs/011-context-token-metrics/plan.md`

Nenhuma entidade persistida. `Conversation`, `Memory` e `ChatRequest` permanecem os de 008–010. Esta feature acrescenta medição efêmera no `200` de `POST /chat`.

---

## Entities

### TokenEstimate

Estimativa local de tokens de um texto.

| Field | Type | Constraints |
|-------|------|-------------|
| `text` | `string` | Texto medido (`TokenEstimate.text`). Vazio → quantidade `0` |
| `tokens` | `number` | Inteiro `Math.floor(text.length / 4)` (`TokenEstimate.tokens`). Sempre `>= 0` |

**Regras**:

- Comprimento que não é múltiplo de 4 usa piso (`TokenEstimate.tokens`).
- Não consulta o provedor e não substitui `TurnPromptTokens`.

---

### PromptUsage

Uso real de prompt de **uma** chamada ao modelo.

| Field | Type | Constraints |
|-------|------|-------------|
| `promptTokens` | `number` | Inteiro finito `>= 0` lido do LangChain (`PromptUsage.promptTokens`). Ausente, incompleto ou inválido → `0` |

**Regras**:

- Ordem de leitura: `usage_metadata.input_tokens`, depois `promptTokens` / `prompt_tokens`, depois `raw` se existir (`PromptUsage.promptTokens`).
- Tokens de saída (`output_tokens` / `completionTokens`) não entram nesta entidade.

---

### TurnPromptTokens

Soma do uso real de prompt de todas as chamadas do turno HTTP.

| Field | Type | Constraints |
|-------|------|-------------|
| `promptTokens` | `number` | Soma dos `PromptUsage.promptTokens` das chamadas da estratégia, inclusive crítico e reexecuções se `reflect: true` (`TurnPromptTokens.promptTokens`). Sem usage → `0` |

**Regras**:

- É o `metrics.promptTokens` do `200` (`TurnPromptTokens.promptTokens`).
- MUST NOT ser `estimateTokens` do input.
- Destilação 010 depois do `200` não entra nesta soma.

---

### ContextSource

Texto de uma origem do contexto montado pelo chat.

| Field | Type | Constraints |
|-------|------|-------------|
| `kind` | `"currentMessage" \| "history" \| "memories"` | Fonte (`ContextSource.kind`) |
| `text` | `string` | Texto efetivamente atribuído à fonte (`ContextSource.text`). Fonte ausente → `""` |

**Regras**:

- Sem histórico e sem hits: `currentMessage.text` = `ChatRequest.message`; `history.text` = `""`; `memories.text` = `""`.
- Com hits: `memories.text` inclui o rótulo `Memórias relevantes:` e as linhas dos fatos.
- Com histórico: `history.text` inclui o rótulo `Histórico da conversa:` e as linhas `role: content` da janela (máx. 12).
- Com qualquer bloco extra: `currentMessage.text` inclui o rótulo `Pedido atual:` e `ChatRequest.message`.
- Sem `userId` ou sem hit: `memories.text` = `""`.

---

### ContextBreakdown

Estimativa de tokens por fonte.

| Field | Type | Constraints |
|-------|------|-------------|
| `currentMessage` | `number` | `estimateTokens` de `ContextSource` `currentMessage` (`ContextBreakdown.currentMessage`). Sempre presente |
| `history` | `number` | `estimateTokens` de `ContextSource` `history` (`ContextBreakdown.history`). Sem histórico → `0` |
| `memories` | `number` | `estimateTokens` de `ContextSource` `memories` (`ContextBreakdown.memories`). Sem recall → `0` |

**Regras**:

- Cada campo é `TokenEstimate.tokens` da fonte correspondente.
- MUST NOT ser apresentado como usage real do provedor.

---

### ChatMetrics

Métricas do `200` de `POST /chat`.

| Field | Type | Constraints |
|-------|------|-------------|
| `llmCalls` | `number` | Inalterado (`ChatMetrics.llmCalls`) |
| `latencyMs` | `number` | Inalterado (`ChatMetrics.latencyMs`) |
| `historyMessages` | `number` | Inalterado; `0–12` (`ChatMetrics.historyMessages`) |
| `promptTokens` | `number` | `TurnPromptTokens.promptTokens` (`ChatMetrics.promptTokens`). Sempre presente no `200` |
| `contextBreakdown` | `ContextBreakdown` | Estimativa por fonte (`ChatMetrics.contextBreakdown`). Sempre presente no `200` |

**Regras**:

- Só existe em resposta `200`. Erros 400/404/422/504/500 não devolvem `ChatMetrics`.
- `promptTokens` vem da execução; `contextBreakdown` vem das fontes do turno.

---

### ChatRequest / ChatResponse

`ChatRequest` inalterado em relação a 010.

`ChatResponse` `200` permanece `{ conversationId, answer, trace, metrics }`, com `metrics` = `ChatMetrics` acima.

---

## Relationships

```text
ChatRequest.message ──────────────► ContextSource(currentMessage)
Conversation history (≤12) ───────► ContextSource(history)
RecallHit[] (se userId) ──────────► ContextSource(memories)
ContextSource ──estimateTokens───► ContextBreakdown
Strategy LLM calls ──PromptUsage─► TurnPromptTokens
TurnPromptTokens + ContextBreakdown + métricas 008 ─► ChatMetrics
```

---

## Validation Rules (from spec)

- `estimateTokens("") === 0` (`TokenEstimate.text`, `TokenEstimate.tokens`)
- `estimateTokens` usa piso (`TokenEstimate.tokens`)
- Usage inválido contribui `0` (`PromptUsage.promptTokens`)
- `200` sempre traz `ChatMetrics.promptTokens` e `ChatMetrics.contextBreakdown`
- Fonte ausente → breakdown `0` (`ContextBreakdown.history`, `ContextBreakdown.memories`)
- `promptTokens` real ≠ estimativa (`TurnPromptTokens.promptTokens`, `ContextBreakdown`)
