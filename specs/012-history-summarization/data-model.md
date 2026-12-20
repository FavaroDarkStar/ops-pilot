# Data Model: Sumarização de Histórico

**Phase 1 output for** `specs/012-history-summarization/plan.md`

Estende o modelo 008 (`Conversation`, `ConversationMessage`) e o 011 (`ContextSource`, `ChatMetrics`). A janela de prompt deixa de ser 12.

---

## Entities

### ConversationSummary

Resumo corrente de uma conversa.

| Field | Type | Constraints |
|-------|------|-------------|
| `conversationId` | `string` | PK; `Conversation.id` (`ConversationSummary.conversationId`); NOT NULL |
| `summary` | `string` | Texto mesclado (`ConversationSummary.summary`); trim; `min(1)` |
| `coveredCount` | `number` | Inteiro `>= 0` (`ConversationSummary.coveredCount`); múltiplo de `PruneBatch.size` após cada upsert de lote; cursor de mensagens já resumidas |
| `updatedAt` | `Date` | SQL `updated_at INTEGER` epoch ms (`ConversationSummary.updatedAt`); NOT NULL |

**SQL**: tabela `conversation_summaries`.

**Regras**:

- Um resumo corrente por conversa; upsert substitui o anterior.
- Sem linha → conversa ainda sem resumo (`get` devolve `null`).
- `coveredCount` começa em `0` na ausência de resumo; cada lote bem-sucedido soma `8`.
- Mensagens originais **não** são apagadas quando `coveredCount` avança.

---

### RecentWindow

Recorte das mensagens mais recentes, injetadas por extenso.

| Field | Type | Constraints |
|-------|------|-------------|
| `limit` | `8` | Constante `RECENT_WINDOW` (`RecentWindow.limit`) |
| `messages` | `ConversationMessage[]` | Últimas `min(8, n)` mensagens (`RecentWindow.messages`); length 0–8 |

A `message` do turno atual **não** faz parte da janela (ainda não está gravada).

---

### PruneBatch

Lote que dispara a sumarização.

| Field | Type | Constraints |
|-------|------|-------------|
| `size` | `8` | Constante `PRUNE_BATCH` (`PruneBatch.size`) |
| `messages` | `ConversationMessage[]` | Exatamente 8 mensagens (`PruneBatch.messages`) ainda não cobertas e fora de `RecentWindow` |

**Regras**:

- Só existe quando `(n - RecentWindow.limit) - coveredCount >= 8` (com `n > 8`).
- Primeiro lote: `coveredCount = 0` e `n >= 16` → mensagens `[0..8)`.
- Lote seguinte: após `coveredCount = 8`, dispara de novo quando `n >= 24`.

---

### Overflow

Mensagens que saíram da janela recente e ainda não fecharam o lote.

| Field | Type | Constraints |
|-------|------|-------------|
| `messages` | `ConversationMessage[]` | 0–7 mensagens (`Overflow.messages`); permanecem por extenso no contexto |

---

### HistoryWindow

Recorte efetivo do turno, montado **antes** da estratégia.

| Field | Type | Constraints |
|-------|------|-------------|
| `summary` | `string \| null` | `ConversationSummary.summary` vigente neste turno, ou `null` (`HistoryWindow.summary`) |
| `verbatim` | `ConversationMessage[]` | `Overflow.messages` + `RecentWindow.messages` (`HistoryWindow.verbatim`) |
| `historyMessages` | `number` | `HistoryWindow.verbatim.length` (`HistoryWindow.historyMessages`); o resumo **não** entra nesta conta |

---

### SummarizeEvent

Evento de `trace` do turno em que o resumo foi persistido com sucesso.

| Field | Type | Constraints |
|-------|------|-------------|
| `type` | `"summarize"` | `TraceEventType` (`SummarizeEvent.type`) |
| `content` | `string` | `ConversationSummary.summary` persistido (`SummarizeEvent.content`) |

**Regras**:

- Presente só no `200` do turno que refez e persistiu o resumo.
- Ausente se o sumarizador não rodou, falhou, ou a estratégia não concluiu.

---

### SummarizeInput

Entrada do sumarizador.

| Field | Type | Constraints |
|-------|------|-------------|
| `previousSummary` | `string \| null` | Resumo anterior (`SummarizeInput.previousSummary`); `null` no primeiro lote |
| `batch` | `ConversationMessage[]` | `PruneBatch.messages` (`SummarizeInput.batch`) |

---

### SummaryTarget

| Field | Type | Constraints |
|-------|------|-------------|
| `tokens` | `150` | Alvo `SUMMARY_TOKEN_TARGET` (`SummaryTarget.tokens`); medido com `estimateTokens` (`floor(chars/4)`) |

O aceite de tamanho no teste fake verifica o texto do dublê. O modelo remoto é orientado ao mesmo alvo.

---

### ContextSource (extensão 011)

| Field | Type | Constraints |
|-------|------|-------------|
| `kind` | `"currentMessage" \| "history" \| "memories"` | Inalterado (`ContextSource.kind`) |
| `text` | `string` | `history.text` inclui o bloco `Resumo da conversa:` (se houver resumo) e o bloco `Histórico da conversa:` (se houver mensagens por extenso) (`ContextSource.text`) |

Sem histórico, sem resumo e sem hits: input cru = pedido; `history.text` = `""`.

---

### ChatMetrics (extensão 011)

| Field | Type | Constraints |
|-------|------|-------------|
| `historyMessages` | `number` | `HistoryWindow.historyMessages` (`ChatMetrics.historyMessages`); deixa de ser teto 12 |
| `contextBreakdown.history` | `number` | `estimateTokens` de `ContextSource.history` já com resumo + mensagens por extenso (`ContextBreakdown.history`) |
| `promptTokens` | `number` | Continua sendo o usage da estratégia (`ChatMetrics.promptTokens`); **não** soma o sumarizador |

---

### TraceEvent

`TraceEventType` passa a incluir `"summarize"` além de `thought` \| `action` \| `observation` \| `plan` \| `critique` \| `answer`.

---

## ConversationStore (extensão 008)

| Operation | Input | Output | Errors |
|-----------|-------|--------|--------|
| `create` / `append` / `lastMessages` | inalterados | inalterados | inalterados |
| `listMessages` | `conversationId` | todas as `ConversationMessage` em ordem cronológica | `ConversationNotFoundError` se id ausente; conversa vazia → `[]` |

---

## ConversationSummaryStore

| Operation | Input | Output | Errors |
|-----------|-------|--------|--------|
| `get` | `conversationId` | `ConversationSummary \| null` | — |
| `upsert` | `ConversationSummary` | `void` | — |

`MemoryConversationSummaryStore` e `SqliteConversationSummaryStore` implementam o mesmo contrato.

---

## Relationships

```text
Conversation 1 ─── * ConversationMessage
Conversation 1 ─── 0..1 ConversationSummary
ConversationSummary.coveredCount ──► prefixo de ConversationMessage já resumido
PruneBatch ⊂ mensagens ainda não cobertas e fora de RecentWindow
HistoryWindow = summary? + Overflow + RecentWindow
SummarizeEvent ──► ChatResponse.trace (só no turno que persistiu o resumo)
```

---

## State / turn transitions

```text
POST /chat
  ├─ body inválido ──────────────────────────► 400 (sumarizador não roda)
  ├─ strategy desconhecida ──────────────────► 422
  ├─ conversationId inexistente ─────────────► 404
  ├─ listMessages + get summary
  ├─ selectHistoryWindow
  │     ├─ batch ausente ─► reusa summary; overflow+recent por extenso
  │     └─ batch presente ─► summarize(previous, batch)
  │           ├─ falha / vazio ─► segue com summary antigo + overflow+lote+recent
  │           └─ ok ─► summary novo em memória (ainda não persistido)
  ├─ compose + strategy.run
  │     ├─ timeout / throw ─► 504/500 (turno não gravado; cursor não avança)
  │     └─ ok ─► append user+assistant
  │              ├─ se resumiu neste turno ─► upsert summary; trace += summarize
  │              └─ 200
```

---

## Validation rules (from spec)

- Janela recente = 8 (`RecentWindow.limit`); substitui o teto 12 no prompt.
- Overflow 1–7 permanece por extenso (`Overflow.messages`).
- Sumarizador só com lote de 8 (`PruneBatch.size`).
- Resumo vazio é falha (`ConversationSummary.summary`).
- `historyMessages` não conta o resumo (`ChatMetrics.historyMessages`).
- Timeout / erro interno não gravam o turno nem avançam `coveredCount`.

---

## SQLite mapping

| Domain | Column |
|--------|--------|
| `ConversationSummary.conversationId` | `conversation_summaries.conversation_id` |
| `ConversationSummary.summary` | `conversation_summaries.summary` |
| `ConversationSummary.coveredCount` | `conversation_summaries.covered_count` |
| `ConversationSummary.updatedAt` | `conversation_summaries.updated_at` |

DDL idempotente (`CREATE TABLE IF NOT EXISTS`). Prepared statements only. Sem FK (stores em conexões distintas; `:memory:` isolado).
