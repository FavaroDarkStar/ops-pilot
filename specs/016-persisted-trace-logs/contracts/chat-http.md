# Contract: POST /chat (requestId)

**Phase 1 output for** `specs/016-persisted-trace-logs/plan.md`

Estende [specs/015-model-resilience/contracts/chat-http.md](../../015-model-resilience/contracts/chat-http.md). O body de entrada não muda.

---

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/chat` |
| **Content-Type** | `application/json` |

O servidor gera `requestId` (`RequestId.value`) antes de parsear o JSON. O cabeçalho `x-request-id` da requisição é ignorado. Toda resposta deste endpoint inclui o cabeçalho `x-request-id` com o id gerado.

---

## Responses

### 200 OK

Cabeçalho: `x-request-id: <requestId>`

```json
{
  "requestId": "3fa85f64-5717-4562-b3fc-2c963f66afa6",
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

`requestId` no corpo é igual ao cabeçalho. `trace` e `metrics` permanecem o contrato 015. O `200` só sai depois de `RequestStore.save` gravar o pedido e os eventos.

### Erros

Todo erro abaixo inclui `requestId` no JSON e o cabeçalho `x-request-id`.

| Status | Body (além de `requestId`) |
|--------|----------------------------|
| `400` | `{ "error": "validation_error", "issues": […], "requestId": "…" }` |
| `404` | `{ "error": "conversation_not_found", "conversationId": "…", "requestId": "…" }` |
| `422` | `{ "error": "unknown_strategy", "strategy": "…", "requestId": "…" }` |
| `500` `invalid_route` | `{ "error": "invalid_route", "requestId": "…" }` |
| `500` persistência | `{ "error": "internal_error", "message": "…", "requestId": "…" }` |
| `503` | `{ "error": "model_unavailable", "requestId": "…" }` |
| `504` | `{ "error": "timeout", "message": "…", "requestId": "…" }` |

`503` e `504` continuam sem gravar o turno na conversa. O registro de observabilidade é gravado com o status do desfecho.

---

## Composição do turno

1. Gerar `requestId`; definir `x-request-id`; log `chat.start`
2. Parse JSON / validar body; falha → persistir `400` e responder
3. Seguir o fluxo 015 (`strategy`, conversa, grafo, `503`/`504`)
4. Em sucesso: `append` da conversa; `save` de `requests` + `trace_events`; log `chat.trace` por evento; `200`
5. Falha de `save` depois do grafo ok → `500`; sem `200`
6. Destilação 010 depois do `200`, sem alterar o registro persistido

---

## Fora deste contrato

- Auth, rate limit, SSE
- Arena, bench e MCP
- Reusar `x-request-id` enviado pelo cliente
