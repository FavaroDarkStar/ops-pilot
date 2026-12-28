# Contract: POST /chat — HTTP 202 (aprovação pendente)

Estende [016 persisted chat](../../016-persisted-trace-logs/contracts/chat-http.md).

## When

Durante `POST /chat`, antes de executar `open_incident` ou `resolve_incident`, o gate de aprovação cria pendência e interrompe com **202 Accepted** (não persiste turno completo como 200).

## Response 202

Headers: `x-request-id` (mesmo fluxo existente)

```json
{
  "requestId": "…",
  "conversationId": "conv-…",
  "pendingApprovalId": "…",
  "summary": "Abrir incidente «Payments down» em payments (critical)",
  "tool": "open_incident",
  "toolArgs": {
    "title": "Payments down",
    "service": "payments",
    "severity": "critical"
  },
  "trace": []
}
```

`trace` pode conter eventos parciais se disponíveis; pode ser `[]`.

## Request body extension (opcional)

```json
{
  "message": "…",
  "conversationId": "…",
  "grantedApprovalId": "…"
}
```

`grantedApprovalId` presente apenas na reexecução após aprovação em `/approvals/:id/decide`.