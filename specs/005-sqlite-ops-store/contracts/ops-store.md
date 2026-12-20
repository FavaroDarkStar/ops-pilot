# Contract: OpsStore

**Phase 1 output for** `specs/005-sqlite-ops-store/plan.md`

Implementações: `SqliteOpsStore`, `MemoryStore`.

O contrato é **assíncrono** (`Promise`), alinhado ao `IStore` atual deste repositório.

---

## Constructor / config (`SqliteOpsStore`)

| Input | Behavior |
|-------|----------|
| `path?: string` | Default `process.env.OPSPILOT_DB ?? "./data/opspilot.db"` |
| `":memory:"` | DB efêmero (testes) |
| path em arquivo | `mkdirSync` no diretório pai se necessário; abre `DatabaseSync` |

No construct: DDL idempotente (4 tabelas). Prepared statements cacheados como campos privados.

`/** @internal */ readonly database: DatabaseSync` — só testes de CHECK.

---

## Methods

### `upsertService(service: Service): Promise<void>`

- PK `name`. Idempotente (insert ou ignore/replace de `tier`).
- Seed usa ignore-on-conflict para não duplicar.

### `upsertAlert(alert: Alert): Promise<void>`

- PK `id`. Idempotente no seed.

### `upsertRunbook(runbook: Runbook): Promise<void>`

- PK `service`. Idempotente no seed.

### `getAlerts(status?: AlertStatus): Promise<Alert[]>`

- Sem `status`: todos.
- Com `status`: filtra `firing` ou `resolved`.
- Retorna cópias / rows mapeadas.

### `getIncidents(status?: IncidentStatus): Promise<Incident[]>`

- Sem `status`: todos (`all` na tool).
- Com `status`: filtra `open` ou `resolved`.
- Ordenação: `created_at ASC`.

### `createIncident({ title, service, severity }): Promise<Incident>`

- Gera `id` (`inc-<timestamp>-<hex>`), `status="open"`, `createdAt=now`, `resolvedAt=null`, `summary=null`.
- Persistência imediata.

### `resolveIncident(id, summary?): Promise<Incident>`

- Se não existe → `IncidentNotFoundError`.
- Seta `resolved`, `resolvedAt=now`, `summary=summary ?? null`.

### `getRunbook(service): Promise<Runbook>`

- Se não existe → `RunbookNotFoundError`.
- Retorna `{ service, content }`.

---

## Seed helper

`seedStore(store: OpsStore): Promise<void>`

- Lê `src/store/seed-data.json` (Mercadinho).
- Valida com zod antes de gravar.
- Upsert de services, alerts, runbooks.
- Não remove incidentes existentes.
- Segunda chamada não duplica PKs.

O bench **não** chama este helper de produção; carrega `src/store/bench-seed.json` em `MemoryStore`.

---

## Invariants

- Nenhuma query com concatenação de valores de input.
- Domínios fechados rejeitados no SQL (CHECK) mesmo se a API de domínio for contornada nos testes internos.
- `MemoryStore` espelha a mesma semântica (sem CHECK SQL; seed validado com zod).
