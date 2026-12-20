# Contract: ConversationStore (extensão 012)

**Phase 1 output for** `specs/012-history-summarization/plan.md`

Estende `specs/008-persistent-conversation/contracts/conversation-store.md`. `create`, `append` e `lastMessages` permanecem.

---

## Operação nova

```typescript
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
  listMessages(conversationId: string): Promise<ConversationMessage[]>;
}
```

---

## Semântica

| Método | Sucesso | Falha |
|--------|---------|-------|
| `listMessages(id)` | Todas as mensagens da conversa, ordem cronológica | `ConversationNotFoundError` se `id` não existe; conversa vazia → `[]` |

A poda usa `listMessages` para calcular `RecentWindow`, `Overflow` e `PruneBatch`. `lastMessages` continua disponível; o prompt **não** usa mais o teto 12.

`SqliteConversationStore` e `MemoryConversationStore` implementam `listMessages`.

---

## Fora deste contrato

- Persistência do resumo (`ConversationSummaryStore`)
- Apagar mensagens após a poda
