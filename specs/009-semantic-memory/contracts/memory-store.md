# Contract: MemoryStore

**Phase 1 output for** `specs/009-semantic-memory/plan.md`

Contrato interno de memória semântica. Não é API HTTP.

---

## Interface

```typescript
interface Memory {
  id: string;
  userId: string;
  fact: string;
  createdAt: Date;
}

interface RecallHit {
  id: string;
  userId: string;
  fact: string;
  score: number;
  createdAt: Date;
}

interface MemoryStore {
  remember(userId: string, fact: string): Promise<Memory>;
  recall(userId: string, query: string): Promise<RecallHit[]>;
  forget(userId: string, id: string): Promise<void>;
}
```

Campos e restrições: [data-model.md](../data-model.md) (`Memory`, `RecallHit`, `MemoryStore`).

O embedding **não** sai no contrato público do store; fica persistido em `Memory.embedding`.

---

## Semântica

| Método | Sucesso | Falha |
|--------|---------|-------|
| `remember(userId, fact)` | Novo `Memory` ou o existente se `score > 0.92` | `InvalidMemoryFactError` se `fact` vazio após trim |
| `recall(userId, query)` | 0–3 `RecallHit` com `score >= 0.3`, ordem da spec | — |
| `forget(userId, id)` | Linha apagada | `MemoryNotFoundError` se não houver linha com aquele `id` **e** `userId` |

---

## Embedding

- Função `embed(text)` em `src/memory/embeddings.ts`
- Modelo local `all-MiniLM-L6-V2` via `@huggingface/transformers` (`Xenova/all-MiniLM-L6-v2`)
- `{ pooling: "mean", normalize: true }`
- Lazy singleton
- Similaridade = produto escalar (`dot`)

---

## Implementações

| Classe | Uso | Storage |
|--------|-----|---------|
| `SqliteMemoryStore` | Produção HTTP; testes do store | `OPSPILOT_DB`; testes `:memory:` |
| `FakeMemoryStore` | Testes de `/chat` e composição | RAM; embedder fake ou hits pré-carregados |

DDL: [data-model.md](../data-model.md). Prepared statements only.

O `MemoryStore` de `src/store/in-memory-store.ts` (OpsStore do bench) **não** implementa este contrato.

---

## Fora deste contrato

- Listar memórias por HTTP
- Auth de `userId`
- `OpsStore` / `ConversationStore`
