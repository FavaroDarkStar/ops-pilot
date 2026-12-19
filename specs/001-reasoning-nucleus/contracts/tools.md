# Tool Contracts: Operational Tools

**Phase 1 output for** `specs/001-reasoning-nucleus/plan.md`

Três tools em `src/agents/tools.ts`. Schema zod na fronteira; store injetado (`createTools(store: IStore)`).

---

## Tool: `list_alerts`

### Input

```typescript
z.object({
  status: z.enum(["firing", "resolved"]).describe(
    'Filter alerts by status. Use "firing" for active alerts, "resolved" for cleared alerts.'
  ),
})
```

### Output (string ao agente)

Sucesso com itens:

```
Found 3 firing alert(s):
- [alert-001] payment-api | critical | High error rate on /checkout
- [alert-002] auth-service | high | JWT validation failures spike
- [alert-003] order-service | critical | DB connection pool exhausted
```

Lista vazia:

```
No firing alerts found.
```

Sem erro de domínio para lista vazia.

---

## Tool: `open_incident`

### Input

```typescript
z.object({
  title: z.string().min(1).describe("Short descriptive title for the incident"),
  service: z.string().min(1).describe("Name of the affected service"),
  severity: z.enum(["critical", "high", "medium", "low"]).describe(
    "Severity level of the incident"
  ),
})
```

### Output

```
Incident created successfully. ID: inc-1722103456789-a3f2
Title: High error rate on /checkout
Service: payment-api
Severity: critical
Status: open
```

Falha de zod: mensagem de validação devolvida ao agente (não derruba o grafo).

---

## Tool: `resolve_incident`

### Input

```typescript
z.object({
  id: z.string().min(1).describe("The incident identifier to resolve"),
})
```

### Output — sucesso

```
Incident inc-1722103456789-a3f2 has been resolved.
Service: payment-api
Resolved at: 2026-12-19T19:00:00.000Z
```

### Output — não encontrado

```
Error: Incident not found: inc-unknown-id
```

`IncidentNotFoundError` é capturado na tool e virá string (borda do grafo).

---

## Registration

```typescript
export function createTools(store: IStore): StructuredToolInterface[] {
  return [
    createListAlertsTool(store),
    createOpenIncidentTool(store),
    createResolveIncidentTool(store),
  ];
}
```

Arquivo: `src/agents/tools.ts`.
