# Contract: ConversationStore

**Phase 1 output for** `specs/008-persistent-conversation/plan.md`

Contrato interno de persistência de conversa. Não é API HTTP.

---

## Interface

```typescript
type MessageRole = "user" | "assistant";

interface ConversationMessage {
  conversationId: string;
  role: MessageRole;
  content: string;
  createdAt: Date;
}

interface ConversationStore {
  create(): Promise<string>;
  append(
    conversationId: string,
    role: MessageRole,
    content: string,
  ): Promise<void>;
  lastMessages(
    conversationId: string,
    limit: number,
  ): Promise<ConversationMessage[]>;
}
```

Campos e restrições: [data-model.md](../data-model.md) (`Conversation`, `ConversationMessage`, `MessageRole`).

---

## Semântica

| Método | Sucesso | Falha |
|--------|---------|-------|
| `create()` | Novo `Conversation.id` persistido | — |
| `append(id, role, content)` | Mensagem acrescentada ao fim | `ConversationNotFoundError` se `id` não existe |
| `lastMessages(id, limit)` | Até `limit` mensagens, ordem cronológica | `ConversationNotFoundError` se `id` não existe; conversa vazia → `[]` |

`limit` da composição HTTP: **12** (`HistoryWindow.limit`).

---

## Implementações

| Classe | Uso | Storage |
|--------|-----|---------|
| `SqliteConversationStore` | Produção HTTP; testes do store | `OPSPILOT_DB` (default `./data/opspilot.db`); testes `:memory:` |
| `MemoryConversationStore` | Fake dos testes de `/chat` e composição | Mapas em memória |

DDL SQLite (idempotente): tabelas `conversations` e `messages` em [data-model.md](../data-model.md). Prepared statements only. CHECK em `messages.role`.

---

## Fora deste contrato

- Listar, apagar ou paginar conversas
- Gravar `trace` / tool calls
- `OpsStore` (alertas, incidentes, runbooks)
