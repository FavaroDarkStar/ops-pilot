# Data Model: Persistência Real de Operações

**Phase 1 output for** `specs/005-sqlite-ops-store/plan.md`

---

## Entities

### Service

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `string` | PK; required; unique |
| `tier` | `ServiceTier` | Required; CHECK ∈ `critical` \| `high` \| `standard` |

**Seed de produção (Mercadinho)** — `src/store/seed-data.json`:

| name | tier |
|------|------|
| `checkout` | `critical` |
| `payments` | `critical` |
| `auth` | `high` |
| `catalog` | `standard` |
| `inventory` | `standard` |

**Seed do bench** — `src/store/bench-seed.json`: mock atual (`payment-api`, `auth-service`, `order-service`, `inventory-api`, `notification-worker`) com `tier` preenchido; 6 alertas; sem runbooks.

---

### Alert

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | PK (ex. `alert-001`) |
| `service` | `string` | Required; nome de serviço |
| `description` | `string` | Required |
| `severity` | `Severity` | CHECK ∈ `critical` \| `high` \| `medium` \| `low` |
| `status` | `AlertStatus` | CHECK ∈ `firing` \| `resolved` |

**Seed Mercadinho**: 6 alertas — 3 `firing`, 3 `resolved`.

| id | service | description | severity | status |
|----|---------|-------------|----------|--------|
| alert-001 | payments | High error rate on /checkout | critical | firing |
| alert-002 | auth | JWT validation failures spike | high | firing |
| alert-003 | checkout | DB connection pool exhausted | critical | firing |
| alert-004 | inventory | Cache hit rate below threshold | medium | resolved |
| alert-005 | catalog | Email delivery queue stalled | high | resolved |
| alert-006 | payments | Latency p99 > 2s | medium | resolved |

---

### Incident

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | PK; gerado (`inc-<ts>-<hex>`) |
| `title` | `string` | Required |
| `service` | `string` | Required |
| `severity` | `Severity` | CHECK |
| `status` | `IncidentStatus` | CHECK ∈ `open` \| `resolved`; default `open` |
| `createdAt` | `Date` | Domínio; SQL `created_at INTEGER` epoch ms; NOT NULL |
| `resolvedAt` | `Date \| null` | SQL `resolved_at INTEGER`; NULL se aberto |
| `summary` | `string \| null` | NULL até resolução (ou se omitido) |

**State transitions**:

```text
open ──► resolved
```

`resolveIncident(id, summary?)` seta `status=resolved`, `resolvedAt=now`, `summary=summary ?? null`. Lança `IncidentNotFoundError` se id ausente.

---

### Runbook

| Field | Type | Constraints |
|-------|------|-------------|
| `service` | `string` | PK |
| `content` | `string` | Required; texto operacional |

**Seed**: runbooks para `checkout`, `payments`, `auth` apenas.

`getRunbook(service)` lança `RunbookNotFoundError` se não houver linha.

---

## Closed Domains (TypeScript + SQL CHECK)

| Domain | Values |
|--------|--------|
| `ServiceTier` | `critical`, `high`, `standard` |
| `Severity` | `critical`, `high`, `medium`, `low` |
| `AlertStatus` | `firing`, `resolved` |
| `IncidentStatus` | `open`, `resolved` |

---

## Relationships

```text
Service ──< Alert      (logical; service name string)
Service ──< Incident
Service ──1 Runbook    (optional; only some services)
```

Sem FK SQL obrigatória nesta fatia (research Decisão 3).

---

## OpsStore Contract (logical)

Ver [contracts/ops-store.md](./contracts/ops-store.md).

O contrato deste repo permanece **assíncrono** (`Promise`), ao contrário de um store sync. `SqliteOpsStore` adapta `DatabaseSync`.

---

## SQLite DDL (referência)

```sql
CREATE TABLE IF NOT EXISTS services (
  name TEXT PRIMARY KEY,
  tier TEXT NOT NULL CHECK (tier IN ('critical', 'high', 'standard'))
);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  service TEXT NOT NULL,
  description TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL CHECK (status IN ('firing', 'resolved'))
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  service TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('critical', 'high', 'medium', 'low')),
  status TEXT NOT NULL CHECK (status IN ('open', 'resolved')),
  created_at INTEGER NOT NULL,
  resolved_at INTEGER,
  summary TEXT
);

CREATE TABLE IF NOT EXISTS runbooks (
  service TEXT PRIMARY KEY,
  content TEXT NOT NULL
);
```

Mapeamento TS ↔ SQL: `createdAt` ↔ `created_at`, `resolvedAt` ↔ `resolved_at`.

---

## Domain Errors

| Class | When |
|-------|------|
| `IncidentNotFoundError` | `resolveIncident` com id desconhecido |
| `RunbookNotFoundError` | `getRunbook` sem linha para o serviço |

---

## Module Layout

```text
src/domain/types.ts              → Service (+ tier), Alert, Incident (+ summary), Runbook, OpsStore
src/domain/errors.ts             → IncidentNotFoundError, RunbookNotFoundError
src/store/sqlite-ops-store.ts    → SqliteOpsStore
src/store/in-memory-store.ts     → MemoryStore implements OpsStore
src/store/seed.ts                → load/validate seed-data.json; seedStore(store)
src/store/seed-data.json         → Mercadinho payload (produção)
src/store/bench-seed.json        → mock C1–C3 (bench)
```
