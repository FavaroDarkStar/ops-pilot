# Contract: RequestStore

**Phase 1 output for** `specs/016-persisted-trace-logs/plan.md`

Contrato interno de persistência de observabilidade. Não é API HTTP.

---

## Interface

```typescript
interface RequestStore {
  save(record: RequestRecord, events: TraceEvent[]): Promise<void>;
  get(requestId: string): Promise<RequestLookup | null>;
}
```

Campos: [data-model.md](../data-model.md) (`RequestRecord`, `TraceEventRecord`, `RequestLookup`, `TraceEvent`).

---

## Semântica

| Método | Sucesso | Falha |
|--------|---------|-------|
| `save(record, events)` | Grava `requests` e, na mesma transação, um `trace_events` por evento com `seq` 0..n-1 | `IncompleteTraceEventError` se algum evento não tiver `node` válido (`GraphNode.id`); erro de I/O propaga |
| `get(requestId)` | `RequestLookup` com `trace` ordenado por `seq`; `null` se o id não existe | — |

`save` de um `requestId` já existente não faz parte do contrato: cada `POST /chat` gera id novo.

Lista `events` vazia é válida (falha de validação ou execução sem trace).

---

## Implementações

| Classe | Uso | Storage |
|--------|-----|---------|
| `SqliteRequestStore` | Produção HTTP; testes do store | `OPSPILOT_DB` (default `./data/opspilot.db`); testes `:memory:`; reinício com arquivo temporário |
| `MemoryRequestStore` | Fake dos testes de `/chat` e `GET /requests/:id` | Mapas em memória |

DDL: [data-model.md](../data-model.md) (Persistence mapping). Prepared statements only. `node` obrigatório.

---

## Fora deste contrato

- Listar ou apagar pedidos
- `OpsStore`, conversas, resumos, memórias
- Abrir SQLite a partir do grafo ou do domínio
