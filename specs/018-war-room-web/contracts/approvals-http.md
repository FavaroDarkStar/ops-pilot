# Contract: POST /approvals/:id/decide

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/approvals/:id/decide` |
| **Content-Type** | `application/json` |

## Body

```json
{
  "decision": "approve"
}
```

`decision`: `"approve"` \| `"deny"`

## Responses

### 200 — deny

```json
{
  "requestId": "…",
  "conversationId": "…",
  "answer": "Ação negada pelo plantonista. O incidente não foi aberto.",
  "trace": [
    { "type": "answer", "content": "…", "node": "response" }
  ],
  "metrics": { "llmCalls": 0, "latencyMs": 0, "promptTokens": 0, "modelUsed": "", "historyMessages": 0, "contextBreakdown": { "currentMessage": 0, "history": 0, "memories": 0 } }
}
```

(Métricas mínimas coerentes com `ChatMetrics`.)

### 200 — approve

Mesmo envelope que `POST /chat` **200** após reexecutar o turno com `grantedApprovalId`.

### 404

Pendência inexistente ou já decidida:

```json
{ "error": "approval_not_found", "pendingApprovalId": "…", "requestId": "…" }
```

### 400

Validação zod (`decision` inválido).