# Tasks: Persistência Real de Operações

**Input**: Design documents from `/specs/005-sqlite-ops-store/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-013/FR-014 e US3 exigem testes `:memory:` (seed, abrir/listar/resolver, filtros, CHECKs) e tools sobre SQLite sem rede; constitution princípio 5.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Repo hygiene and scaffolds for SQLite store per plan.md

- [X] T001 Add `data/` to `.gitignore` (FR-012) in `.gitignore`
- [X] T002 [P] Document `OPSPILOT_DB` (default `./data/opspilot.db`) and remove `DATABASE_URL` in `.env.example` per research Decisão 1 / Decisão 9
- [X] T003 [P] Scaffold `src/store/sqlite-ops-store.ts` with placeholder `export class SqliteOpsStore` accepting `path?: string` per `contracts/ops-store.md`
- [X] T004 [P] Create empty `src/store/sqlite-ops-store.test.ts` and `src/tools/tools.test.ts` importing `node:test` / `node:assert/strict` ready for US1–US3 cases
- [X] T005 [P] Create `src/store/seed-data.json` with Mercadinho payload citing `data-model.md` `Service.name`, `Service.tier`, `Alert.id`, `Alert.service`, `Alert.description`, `Alert.severity`, `Alert.status`, `Runbook.service`, and `Runbook.content` per research Decisão 3
- [X] T006 [P] Create `src/store/bench-seed.json` with the current C1–C3 mock (`payment-api`, `auth-service`, `order-service`, `inventory-api`, `notification-worker`) citing `data-model.md` `Service.name`, `Service.tier`, `Alert.id`, `Alert.service`, `Alert.description`, `Alert.severity`, and `Alert.status` per research Decisão 7

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Domain contract `OpsStore`, Mercadinho seed helper, and in-memory parity that ALL stories depend on

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T007 Extend domain in `src/domain/types.ts`: rename `IStore` → `OpsStore`; add `ServiceTier`; keep async `Promise` methods; add `upsertRunbook`, filtered `getIncidents`, `getRunbook`, and `resolveIncident(id, summary?)` per `contracts/ops-store.md` citing `data-model.md` `Service.name`, `Service.tier`, `Alert.id`, `Alert.service`, `Alert.description`, `Alert.severity`, `Alert.status`, `Incident.id`, `Incident.title`, `Incident.service`, `Incident.severity`, `Incident.status`, `Incident.createdAt`, `Incident.resolvedAt`, `Incident.summary`, `Runbook.service`, and `Runbook.content`
- [X] T008 [P] Add `RunbookNotFoundError` to `src/domain/errors.ts` per `data-model.md` Domain Errors
- [X] T009 Update `src/store/seed.ts`: zod schemas for `Service.tier` + runbooks; `seedStore(store: OpsStore)` reads `src/store/seed-data.json` and upserts services/alerts/runbooks per research Decisão 5 citing `data-model.md` `Service.tier`, `Runbook.service`, and `Runbook.content`
- [X] T010 Update `src/store/in-memory-store.ts` (`MemoryStore`) to implement `OpsStore` (runbooks map, filtered `getIncidents`, `getRunbook`, `resolveIncident` with `Incident.summary`, idempotent upserts) per `contracts/ops-store.md` citing `data-model.md` `Incident.summary`, `Incident.status`, `Runbook.service`, and `Runbook.content`
- [X] T011 Update call sites / imports from `IStore` → `OpsStore` in `src/tools/list-alerts.ts`, `src/tools/open-incident.ts`, `src/tools/resolve-incident.ts`, `src/tools/index.ts`, `src/index.ts`, `src/arena.ts`, `src/bench.ts`, `src/store/in-memory-store.test.ts`, and `src/bench.test.ts`
- [X] T012 Point `src/bench.ts` and `src/bench.test.ts` at `src/store/bench-seed.json` (not `data/seed.json`) so C1–C3 stay reproducible after `data/` is ignored; keep `MemoryStore` citing `data-model.md` `Service.name` and `Alert.service`
- [X] T013 Adjust `src/store/in-memory-store.test.ts` for `OpsStore` + `Service.tier` (load Mercadinho or bench seed as appropriate) so foundation stays green citing `data-model.md` `Service.tier` and `Incident.resolvedAt`
- [X] T014 Run `npm run typecheck` and confirm domain + in-memory + seed compile under `strict: true`

**Checkpoint**: Foundation ready — SQLite persistence and new tools can begin

---

## Phase 3: User Story 1 — Plantonista Mantém Estado Entre Reinícios (Priority: P1) 🎯 MVP

**Goal**: `SqliteOpsStore` persiste services/alerts/incidents/runbooks em arquivo (`OPSPILOT_DB`); seed Mercadinho idempotente; bootstrap de produção e arena injetam SQLite.

**Independent Test**: `SqliteOpsStore(":memory:")` + seed → 5/6/3; create+resolve sobrevivem em reabrir o mesmo path de arquivo; `src/index.ts` usa `SqliteOpsStore`.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T015 [P] [US1] Test seed idempotente ×2: 5 services, 6 alerts (3 firing / 3 resolved), 3 runbooks; sem duplicar PKs in `src/store/sqlite-ops-store.test.ts` (SC-002) citing `data-model.md` `Service.name`, `Alert.id`, `Alert.status`, and `Runbook.service`
- [X] T016 [P] [US1] Test createIncident → getIncidents(`open`) → resolveIncident → getIncidents(`resolved`) with `resolvedAt` / `summary` in `src/store/sqlite-ops-store.test.ts` (SC-003) citing `data-model.md` `Incident.id`, `Incident.title`, `Incident.service`, `Incident.severity`, `Incident.status`, `Incident.createdAt`, `Incident.resolvedAt`, and `Incident.summary`
- [X] T017 [P] [US1] Test getAlerts filters (`firing` / `resolved` / all) against seeded Mercadinho in `src/store/sqlite-ops-store.test.ts` citing `data-model.md` `Alert.status` and `Alert.severity`
- [X] T018 [P] [US1] Test file persistence: create incident on a temp `.db` path, close/reopen `SqliteOpsStore` on the same path, assert same `Incident.id` and `Incident.status` in `src/store/sqlite-ops-store.test.ts` (SC-001) citing `data-model.md` `Incident.id` and `Incident.status`

### Implementation for User Story 1

- [X] T019 [US1] Implement `SqliteOpsStore` constructor in `src/store/sqlite-ops-store.ts`: open `DatabaseSync`, `mkdirSync` for file parents, idempotent DDL (4 tables + CHECKs) per `data-model.md` SQLite DDL citing `data-model.md` `Service.name`, `Service.tier`, `Alert.id`, `Alert.service`, `Alert.description`, `Alert.severity`, `Alert.status`, `Incident.id`, `Incident.title`, `Incident.service`, `Incident.severity`, `Incident.status`, `Incident.createdAt`, `Incident.resolvedAt`, `Incident.summary`, `Runbook.service`, and `Runbook.content`
- [X] T020 [US1] Implement prepared statements + async methods `upsertService`, `upsertAlert`, `upsertRunbook`, `getAlerts`, `getIncidents`, `createIncident`, `resolveIncident`, `getRunbook` in `src/store/sqlite-ops-store.ts` (no SQL concatenation; map epoch ms ↔ `Date`) per `contracts/ops-store.md` / FR-007 citing `data-model.md` `Incident.createdAt`, `Incident.resolvedAt`, and `Incident.summary`
- [X] T021 [US1] Expose `/** @internal */ readonly database: DatabaseSync` on `SqliteOpsStore` in `src/store/sqlite-ops-store.ts` for CHECK tests later per research Decisão 10
- [X] T022 [US1] Wire `src/index.ts` to construct `SqliteOpsStore(process.env.OPSPILOT_DB ?? "./data/opspilot.db")`, `seedStore(store)`, and `createTools(store)` (FR-011); remove `JsonFileStore` / `MemoryStore` fallback from this entrypoint
- [X] T023 [US1] Wire `src/arena.ts` to the same `SqliteOpsStore` + `seedStore` composition per research Decisão 7
- [X] T024 [US1] Rewrite `src/scripts/seed.ts` to open `SqliteOpsStore`, run `seedStore`, and log Mercadinho counts (5 services, 6 alerts 3/3, 3 runbooks) per research Decisão 5
- [X] T025 [US1] Run US1 cases in `src/store/sqlite-ops-store.test.ts` via `npm test` until green

**Checkpoint**: MVP — estado operacional persiste via SQLite; seed Mercadinho disponível após reinício

---

## Phase 4: User Story 2 — Agente Lista Incidentes e Consulta Runbooks (Priority: P2)

**Goal**: Tools `list_incidents` e `consultar_runbook`; as 5 tools em `src/tools/` alinhadas às 6 regras (dívida `open_incident`).

**Independent Test**: Invocar tools contra `SqliteOpsStore(":memory:")` seedado — filtros de incidentes e runbook hit/miss sem rede.

### Tests for User Story 2 ⚠️

- [X] T026 [P] [US2] Tool test `list_incidents` default `open` + filtros `resolved` / `all` in `src/tools/tools.test.ts` (SC-005) citing `data-model.md` `Incident.status`
- [X] T027 [P] [US2] Tool test `consultar_runbook` hit (`payments`) and miss (serviço sem runbook → Error string) in `src/tools/tools.test.ts` citing `data-model.md` `Runbook.service` and `Runbook.content`
- [X] T028 [P] [US2] Tool regression: `list_alerts` / `open_incident` / `resolve_incident` still work on `:memory:` SQLite in `src/tools/tools.test.ts` (FR-014) citing `data-model.md` `Alert.status`, `Incident.severity`, and `Incident.summary`
- [X] T029 [P] [US2] Tool test: `list_incidents` with invalid `status` fails zod boundary before store access in `src/tools/tools.test.ts` citing `data-model.md` `Incident.status`

### Implementation for User Story 2

- [X] T030 [US2] Revise `src/tools/list-alerts.ts`, `src/tools/open-incident.ts`, and `src/tools/resolve-incident.ts`: descriptions with quando usar / quando não usar; `.describe()` on every field; enums; optional `summary` on resolve per `contracts/tools.md` / FR-010 citing `data-model.md` `Alert.status`, `Incident.title`, `Incident.service`, `Incident.severity`, `Incident.id`, and `Incident.summary`
- [X] T031 [P] [US2] Implement `createListIncidentsTool` in `src/tools/list-incidents.ts` (`status` open|resolved|all, default open) per `contracts/tools.md` / FR-008 citing `data-model.md` `Incident.status`, `Incident.id`, `Incident.service`, and `Incident.severity`
- [X] T032 [P] [US2] Implement `createConsultarRunbookTool` in `src/tools/consultar-runbook.ts` (catch `RunbookNotFoundError` → Error string) per FR-009 citing `data-model.md` `Runbook.service` and `Runbook.content`
- [X] T033 [US2] Update `createTools` in `src/tools/index.ts` to return all 5 tools in order `list_alerts`, `open_incident`, `resolve_incident`, `list_incidents`, `consultar_runbook`
- [X] T034 [US2] Run US2 cases in `src/tools/tools.test.ts` via `npm test` until green

**Checkpoint**: Agente tem listagem de incidentes + runbooks; descrições passam nas 6 regras

---

## Phase 5: User Story 3 — Desenvolvedor Valida Persistência e Tools Sem Rede (Priority: P3)

**Goal**: CHECKs cobertos; suíte completa verde; bench permanece `MemoryStore` + `bench-seed.json` para C1–C3 reproduzíveis.

**Independent Test**: `npm test` + `npm run typecheck` verdes; INSERT inválido rejeitado; bench não depende de `./data/opspilot.db`.

### Tests for User Story 3 ⚠️

- [X] T035 [P] [US3] CHECK rejection tests (invalid `tier` / `severity` / `status`) via internal `database` prepare/run in `src/store/sqlite-ops-store.test.ts` (SC-004 / FR-013) citing `data-model.md` `Service.tier`, `Alert.severity`, `Alert.status`, `Incident.severity`, and `Incident.status`
- [X] T036 [P] [US3] Assert `src/bench.ts` still constructs `MemoryStore` and loads `src/store/bench-seed.json` (grep/smoke in `src/bench.test.ts` or `src/store/in-memory-store.test.ts`); do not switch bench to SQLite file (SC-006)

### Implementation for User Story 3

- [X] T037 [US3] Confirm `src/bench.ts` C1–C3 checks still match `bench-seed.json` (`payment-api` on C3; C2 literals `checkout` / `payment` / `catalog`) in `src/bench.ts` and `src/bench.test.ts`
- [X] T038 [US3] Run full `npm test` and `npm run typecheck` until green (SC-006)

**Checkpoint**: Harness de desenvolvimento completo e reproduzível sem rede

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Validation against quickstart, stack cleanup, and final hygiene

- [X] T039 Remove `src/store/json-store.ts`, `src/store/json-document.ts`, `src/store/postgres-store.ts`, and `src/models/` after no remaining imports; keep `MemoryStore` in `src/store/in-memory-store.ts` per research Decisão 9
- [X] T040 Remove `sequelize`, `pg`, and `@types/sequelize` from `package.json` and refresh lockfile (`npm install`) per constitution v2.0.0 / research Decisão 9
- [X] T041 [P] Update `README.md` persistence notes: SQLite/`OPSPILOT_DB`, seed Mercadinho, bench in-memory; drop Postgres/JSON as production path
- [X] T042 [P] Walk automated sections of `specs/005-sqlite-ops-store/quickstart.md` and fix gaps
- [X] T043 Optional file-persistence smoke: same `OPSPILOT_DB` across restart (SC-001) — verify with the US1 reopen test and/or manual steps in `specs/005-sqlite-ops-store/quickstart.md`
- [X] T044 Final review: no SQL string concatenation in `src/store/sqlite-ops-store.ts`; `data/` ignored in `.gitignore`; five tools registered in `src/tools/index.ts`; descriptions in `src/tools/` pass the 6 rules
- [X] T045 [US2] Replace `z.preprocess` on `list_incidents.status` with `z.enum(...).default("open")` in `src/tools/list-incidents.ts` so LangChain can bind tools to JSON Schema; cover conversion in `src/tools/tools.test.ts` citing `data-model.md` `Incident.status`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP persistence
- **User Story 2 (Phase 4)**: Depends on Foundational; practically after US1 so tools tests use real `SqliteOpsStore`
- **User Story 3 (Phase 5)**: Depends on US1 + US2 (CHECK + full suite)
- **Polish (Phase 6)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — no dependency on US2/US3
- **US2 (P2)**: Needs `SqliteOpsStore` + seed from US1 for `:memory:` tool tests; independently valuable once store exists
- **US3 (P3)**: Hardens US1/US2 with CHECK coverage and bench guarantees

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- Domain/seed before SQLite methods
- Store before tools
- Tools before cross-entrypoint polish

### Parallel Opportunities

- T002–T006 in Setup
- T008 parallel with T007; T005/T006 already created in Setup
- T015–T018 US1 tests in parallel
- T026–T029 US2 tests in parallel
- T031–T032 tool implementations in parallel (different files)
- T035–T036 US3 tests in parallel
- T041–T042 polish in parallel

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T019–T021):
Task: "Test seed idempotente ×2 in src/store/sqlite-ops-store.test.ts"
Task: "Test create → list → resolve cycle in src/store/sqlite-ops-store.test.ts"
Task: "Test getAlerts filters in src/store/sqlite-ops-store.test.ts"
Task: "Test file reopen persistence in src/store/sqlite-ops-store.test.ts"
```

## Parallel Example: User Story 2

```bash
# Launch US2 tool tests together:
Task: "list_incidents filters in src/tools/tools.test.ts"
Task: "consultar_runbook hit/miss in src/tools/tools.test.ts"
Task: "existing tools on :memory: SQLite in src/tools/tools.test.ts"

# Then implement new tools in parallel:
Task: "createListIncidentsTool in src/tools/list-incidents.ts"
Task: "createConsultarRunbookTool in src/tools/consultar-runbook.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: `:memory:` seed + CRUD green; file reopen keeps incidents; bootstrap uses SQLite
5. Demo/restart smoke with `OPSPILOT_DB` if desired

### Incremental Delivery

1. Setup + Foundational → `OpsStore` + Mercadinho seed helper + MemoryStore parity
2. US1 → SQLite persistence (MVP)
3. US2 → new tools + 6-rule descriptions
4. US3 → CHECKs + full green suite + bench guarantees
5. Polish → remove JSON/Postgres/Sequelize + quickstart validation

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`SqliteOpsStore`)
   - Dev B: can draft US2 tool schemas against `OpsStore` (integrate after US1)
3. US3 after US1+US2 merge

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate CHECK enums in task prose
