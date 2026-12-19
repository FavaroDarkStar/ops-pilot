# Data Model: OpsPilot Reasoning Nucleus

**Phase 1 output for** `specs/001-reasoning-nucleus/plan.md`

---

## Entities

### Service

Sistema monitorado. Referenciado por `Alert` e `Incident`.

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `string` | PK lógico; único; required |

**Seed**: `payment-api`, `auth-service`, `order-service`, `inventory-api`, `notification-worker`

---

### Alert

Problema detectado. Status não muda nesta feature (só leitura + filtro).

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | PK (ex.: `alert-001`) |
| `service` | `string` | FK lógica → Service.name |
| `description` | `string` | required |
| `severity` | `"critical" \| "high" \| "medium" \| "low"` | required |
| `status` | `"firing" \| "resolved"` | required |

**Seed**:

| id | service | description | severity | status |
|----|---------|-------------|----------|--------|
| alert-001 | payment-api | High error rate on /checkout | critical | firing |
| alert-002 | auth-service | JWT validation failures spike | high | firing |
| alert-003 | order-service | DB connection pool exhausted | critical | firing |
| alert-004 | inventory-api | Cache hit rate below threshold | medium | resolved |
| alert-005 | notification-worker | Email delivery queue stalled | high | resolved |
| alert-006 | payment-api | Latency p99 > 2s | medium | resolved |

**Validation**: `status` e `severity` via zod enum nas tools / na borda do seed.

---

### Incident

Evento operacional aberto pelo agente. Transição única `open → resolved`.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | gerado (`inc-<timestamp>-<rand>`); unique |
| `title` | `string` | non-empty |
| `service` | `string` | references Service.name |
| `severity` | `"critical" \| "high" \| "medium" \| "low"` | required |
| `status` | `"open" \| "resolved"` | default `open` |
| `createdAt` | `Date` | set na criação |
| `resolvedAt` | `Date \| null` | set ao resolver |

**Validation**: `resolveIncident` lança `IncidentNotFoundError` se o id não existir.

---

### TraceEvent

Registro imutável de um passo de raciocínio.

| Field | Type | Constraints |
|-------|------|-------------|
| `type` | `"thought" \| "action" \| "observation" \| "plan" \| "critique" \| "answer"` | required |
| `content` | `string` | required |
| `tool` | `string \| undefined` | só se `type === "action"` |
| `toolArgs` | `Record<string, unknown> \| undefined` | só se `type === "action"` |

**ReAct**: `thought → action → observation → […]* → answer`  
**Plan-and-Execute**: `plan → [action → observation]+ [critique]* → answer`

---

### ExecutionMetrics

| Field | Type | Description |
|-------|------|-------------|
| `llmCalls` | `number` | invocações reais ao modelo |
| `latencyMs` | `number` | wall-clock do `run()` |

---

### ReasoningStrategy

```typescript
interface ReasoningStrategy {
  readonly name: string;
  run(input: string): Promise<{
    answer: string;
    trace: TraceEvent[];
    metrics: ExecutionMetrics;
  }>;
}
```

---

## Relationships

```
Service ──< Alert
Service ──< Incident
```

Postgres: FKs Sequelize `service` → `services.name`. Memória: string simples (mesmo contrato).

---

## IStore

```typescript
interface IStore {
  getAlerts(status?: "firing" | "resolved"): Promise<Alert[]>;
  createIncident(data: Pick<Incident, "title" | "service" | "severity">): Promise<Incident>;
  resolveIncident(id: string): Promise<Incident>;
}
```

---

## Domain Errors

| Class | When |
|-------|------|
| `IncidentNotFoundError` | `resolveIncident` com id desconhecido |
| `ConfigError` | `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` ou `DATABASE_URL` ausente quando exigido |

---

## Sequelize (Model)

Tabelas: `services`, `alerts`, `incidents`. Conexão: `DATABASE_URL` (postgres://). `sync` apenas no script de seed (dev); arena não recria schema a cada run.
