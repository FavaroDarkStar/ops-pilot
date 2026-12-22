# Contract: GET /requests/:id

**Phase 1 output for** `specs/016-persisted-trace-logs/plan.md`

Consulta o registro persistido de um `POST /chat`. Sem autenticação nova.

---

## Endpoint

| | |
|---|---|
| **Method** | `GET` |
| **Path** | `/requests/:id` |

`:id` é o `requestId` devolvido pelo chat. Validação: [data-model.md](../data-model.md) (`RequestIdParam.id`).

---

## Responses

### 200 OK

```json
{
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
  "conversationId": "conv-1730000000000-ab12",
  "status": 200,
  "createdAt": "2026-12-22T21:00:00.000Z",
  "metrics": {
    "llmCalls": 3,
    "latencyMs": 1234,
    "historyMessages": 0,
    "promptTokens": 840,
    "modelUsed": "openai/gpt-4o-mini",
    "contextBreakdown": {
      "currentMessage": 12,
      "history": 0,
      "memories": 0
    }
  },
  "trace": [
    {
      "type": "route",
      "content": "react — consulta pontual de alertas",
      "node": "router",
      "route": "react",
      "reason": "consulta pontual de alertas",
      "override": false
    },
    { "type": "answer", "content": "...", "node": "react" }
  ]
}
```

Campos: `RequestLookup.*`. `trace` está ordenado por `TraceEventRecord.seq` e, no caso de um `200` de chat, coincide com o `trace` daquela resposta.

Pedido falho persistido: `status` é o HTTP do desfecho; `metrics` pode ser `null`; `trace` pode ser `[]`.

### 400

`:id` vazio ou só espaços.

```json
{
  "error": "validation_error",
  "issues": []
}
```

### 404

Id bem formado que não existe no store.

```json
{
  "error": "request_not_found",
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6"
}
```

---

## Fora deste contrato

- `GET /requests` (listagem)
- Paginação, retenção, busca por `conversationId`
- Auth
