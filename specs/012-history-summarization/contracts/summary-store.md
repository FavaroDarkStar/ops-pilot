# Contract: ConversationSummaryStore

**Phase 1 output for** `specs/012-history-summarization/plan.md`

Contrato interno de persistência do resumo. Não é API HTTP.

---

## Interface

```typescript
interface ConversationSummary {
  conversationId: string;
  summary: string;
  coveredCount: number;
  updatedAt: Date;
}

interface ConversationSummaryStore {
  get(conversationId: string): Promise<ConversationSummary | null>;
  upsert(summary: ConversationSummary): Promise<void>;
}
```

Campos e restrições: [data-model.md](../data-model.md) (`ConversationSummary.conversationId`, `ConversationSummary.summary`, `ConversationSummary.coveredCount`, `ConversationSummary.updatedAt`).

---

## Semântica

| Método | Sucesso | Falha |
|--------|---------|-------|
| `get(id)` | Resumo corrente ou `null` se ainda não houver | — |
| `upsert(summary)` | Insere ou substitui o resumo daquela conversa | — |

`get` de conversa sem resumo devolve `null`, não erro. Isolamento: o resumo de uma conversa nunca aparece em `get` de outra.

---

## Implementações

| Classe | Uso | Storage |
|--------|-----|---------|
| `SqliteConversationSummaryStore` | Produção HTTP; testes do store | `OPSPILOT_DB` (default `./data/opspilot.db`); testes `:memory:` |
| `MemoryConversationSummaryStore` | Fake dos testes de `/chat` | Mapa em memória |

DDL SQLite (idempotente): tabela `conversation_summaries` em [data-model.md](../data-model.md). Prepared statements only.

---

## Fora deste contrato

- Listar ou apagar resumos
- Apagar mensagens da conversa
- `OpsStore` / `MemoryStore`
