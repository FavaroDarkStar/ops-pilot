# Contract: RequestStore (`listSince`)

**Phase 1 output for** `specs/017-request-stats/plan.md`

Estende [specs/016-persisted-trace-logs/contracts/request-store.md](../../016-persisted-trace-logs/contracts/request-store.md).

---

## Interface

```typescript
interface RequestStore {
  save(record: RequestRecord, events: TraceEvent[]): Promise<void>;
  get(requestId: string): Promise<RequestLookup | null>;
  listSince(sinceMs: number): Promise<StatsFact[]>;
}
```

`StatsFact`: [data-model.md](../data-model.md).

---

## Semântica

| Método | Sucesso | Falha |
|--------|---------|-------|
| `listSince(sinceMs)` | Fatos com `createdAt.getTime() >= sinceMs`, qualquer ordem | — |

`route` é o campo `route` do primeiro evento `type: "route"` do trace; `null` se não houver. `metrics` permanece `null` quando o pedido não as tem.

Lista vazia é válida.

---

## Implementações

| Classe | Uso |
|--------|-----|
| `SqliteRequestStore` | Produção; testes `:memory:` |
| `MemoryRequestStore` | Testes HTTP |

---

## Fora deste contrato

- Agregar totais, custo ou percentis (função pura `aggregateStats`)
- DDL novo
