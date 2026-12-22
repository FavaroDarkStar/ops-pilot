# Contract: POST /chat (resiliência de modelo)

**Phase 1 output for** `specs/015-model-resilience/plan.md`

Estende [specs/014-unified-production-graph/contracts/chat-http.md](../../014-unified-production-graph/contracts/chat-http.md). O body não muda.

---

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/chat` |
| **Content-Type** | `application/json` |

Request inalterado em relação à 014.

---

## Responses

### 200 OK

```json
{
  "conversationId": "conv-1730000000000-ab12",
  "answer": "...",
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
  ],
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
  }
}
```

Quando a reserva atendeu, o `trace` inclui o evento `fallback` após `route` e `metrics.modelUsed` segue [trace.md](./trace.md).

### 400 / 404 / 422 / 500 `invalid_route` / 504

Inalterados. `503` não substitui esses status.

### 503 `model_unavailable`

Principal esgotou o retry e a reserva falhou.

```json
{ "error": "model_unavailable" }
```

Sem `answer`, `trace` ou `metrics`. Turno não gravado.

Timeout durante retry ou fallback continua `504` `{ "error": "timeout", "message": "..." }`.

---

## Composição do turno

1. Validar body
2. Se `strategy` presente e inválido → `422`
3. Resolver ou criar `conversationId`; 012 + recall como 014
4. `runWithModelTurn`: resumo + `graph.run`
5. `ModelUnavailableError` → `503`; não `append`
6. Em sucesso: `append`; persistir resumo se a 012 resumiu; incluir `fallback` e `modelUsed`
7. Destilação 010 depois do `200`, sem await; falha ali não vira `503`

---

## Bootstrap

`npm run dev` exige `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` e `OPENROUTER_MODEL_FALLBACK`. Sem a reserva o processo não sobe (`ConfigError`).

---

## Fora deste contrato

- Auth, rate limit, SSE
- Arena, bench e MCP (fábrica resiliente na arena/bench; sem `modelUsed` / `503` / evento `fallback`)
- Persistir `modelUsed` em SQLite
