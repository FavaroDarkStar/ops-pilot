# Data Model: Conversa Persistente

**Phase 1 output for** `specs/008-persistent-conversation/plan.md`

---

## Entities

### Conversation

Sessão de diálogo do plantonista com o copiloto.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | PK; gerado em `create` (`conv-<epochMs>-<hex>`); opaco; o cliente não escolhe |
| `createdAt` | `Date` | SQL `created_at INTEGER` epoch ms; NOT NULL |

**SQL**: tabela `conversations`.

**Regras**:
- `create` insere a linha mesmo antes da primeira mensagem.
- Id inexistente em `append` / `lastMessages` → `ConversationNotFoundError`.
- Conversa recém-criada sem mensagens é válida; `lastMessages` devolve `[]`.

---

### ConversationMessage

Fala gravada numa conversa.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `number` | PK autoincrement; ordem temporal estável |
| `conversationId` | `string` | FK → `Conversation.id`; NOT NULL |
| `role` | `MessageRole` | CHECK ∈ `user` \| `assistant` |
| `content` | `string` | NOT NULL; texto da `message` (`user`) ou do `answer` (`assistant`) |
| `createdAt` | `Date` | SQL `created_at INTEGER` epoch ms; NOT NULL |

**SQL**: tabela `messages`.

**Regras**:
- Trace, tool calls e eventos intermediários **não** viram `ConversationMessage`.
- Um turno bem-sucedido acrescenta exatamente duas mensagens: `user` depois `assistant`.
- `lastMessages(id, n)` devolve no máximo `n` mensagens daquela conversa, da mais antiga para a mais recente entre essas `n`.
- Mensagens de outras conversas nunca entram no recorte.

---

### MessageRole

| Value | Uso |
|-------|-----|
| `user` | `ChatRequest.message` |
| `assistant` | `StrategyResult.answer` |

Domínio fechado; CHECK no SQL; união TypeScript no store.

---

### HistoryWindow

Recorte montado pela composição **antes** da estratégia.

| Field | Type | Constraints |
|-------|------|-------------|
| `conversationId` | `string` | Conversa do turno |
| `messages` | `ConversationMessage[]` | `lastMessages(conversationId, 12)`; length 0–12 |
| `limit` | `12` | Constante `HISTORY_WINDOW` |

A `message` do turno atual **não** faz parte da janela (ainda não está gravada).

---

### ChatRequest

Entrada validada na fronteira HTTP.

| Field | Type | Default | Constraints |
|-------|------|---------|-------------|
| `message` | `string` | — | Obrigatório; `min(1)` |
| `strategy` | `string` | `"react"` | Existência validada no registry |
| `reflect` | `boolean` | `false` | |
| `conversationId` | `string \| undefined` | omitido | Se presente: `min(1)`; existência validada no store |

---

### ChatMetrics

| Field | Type | Constraints |
|-------|------|-------------|
| `llmCalls` | `number` | Da estratégia (inalterado) |
| `latencyMs` | `number` | Da estratégia (inalterado) |
| `historyMessages` | `number` | Inteiro; `HistoryWindow.messages.length`; 0–12 |

---

### ChatResponse

| Field | Type | Constraints |
|-------|------|-------------|
| `conversationId` | `string` | Id criado ou reutilizado; `Conversation.id` |
| `answer` | `string` | `StrategyResult.answer` |
| `trace` | `TraceEvent[]` | Inalterado |
| `metrics` | `ChatMetrics` | Inclui `historyMessages` |

---

## ConversationStore

| Operation | Input | Output | Errors |
|-----------|-------|--------|--------|
| `create` | — | `Conversation.id` | — |
| `append` | `conversationId`, `role`, `content` | `void` | `ConversationNotFoundError` se id ausente |
| `lastMessages` | `conversationId`, `limit` | `ConversationMessage[]` | `ConversationNotFoundError` se id ausente |

`MemoryConversationStore` e `SqliteConversationStore` implementam o mesmo contrato.

---

## Relationships

```text
Conversation 1 ─── * ConversationMessage
ChatTurn usa 1 Conversation
HistoryWindow ⊂ mensagens da Conversation (máx. 12)
```

---

## State / turn transitions

```text
POST /chat
  ├─ body inválido ──────────────────────────► 400 (nada gravado)
  ├─ strategy desconhecida ──────────────────► 422 (nada gravado)
  ├─ conversationId informado e inexistente ─► 404 (nada gravado)
  ├─ conversationId omitido ─► create()
  ├─ lastMessages(id, 12) ─► compose ─► strategy.run
  │     ├─ timeout ─► 504 (turno não gravado)
  │     ├─ throw   ─► 500 (turno não gravado)
  │     └─ ok      ─► append user + append assistant ─► 200
```

---

## Validation rules (from spec)

- `conversationId` vazio, só espaços ou tipo errado → `400` (`ChatRequest.conversationId`).
- `conversationId` bem formado e inexistente → `404` (`Conversation.id`).
- Pedido sem `conversationId` sempre cria conversa nova.
- Janela de 12 aplica-se só ao prompt; o store conserva o histórico completo.
- Timeout / erro interno não gravam o turno.

---

## SQLite mapping

| Domain | Column |
|--------|--------|
| `Conversation.id` | `conversations.id` |
| `Conversation.createdAt` | `conversations.created_at` |
| `ConversationMessage.id` | `messages.id` |
| `ConversationMessage.conversationId` | `messages.conversation_id` |
| `ConversationMessage.role` | `messages.role` |
| `ConversationMessage.content` | `messages.content` |
| `ConversationMessage.createdAt` | `messages.created_at` |

DDL idempotente (`CREATE TABLE IF NOT EXISTS`). Prepared statements only.
