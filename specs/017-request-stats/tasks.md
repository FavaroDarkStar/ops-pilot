# Tasks: Estatísticas de Pedidos

**Input**: Design documents from `/specs/017-request-stats/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-017, FR-018, US5 e constitution princípio 5 exigem agregação, store e HTTP testados com fakes.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Tipos, esqueleto de agregação e arquivos de teste, sem ainda expor `GET /stats`

- [X] T001 Add `StatsFact`, `LatencyPercentiles`, `StatsGroup`, `BillableTurn`, and `RequestStats` in `src/domain/types.ts` citing `data-model.md` `StatsFact.status`, `StatsFact.createdAt`, `StatsFact.metrics`, `StatsFact.route`, `LatencyPercentiles.p50`, `LatencyPercentiles.p95`, `StatsGroup.total`, `StatsGroup.errors`, `StatsGroup.tokens`, `StatsGroup.cost`, `StatsGroup.latencyMs`, `BillableTurn.modelUsed`, `BillableTurn.promptTokens`, `BillableTurn.cost`, `RequestStats.since`, `RequestStats.total`, `RequestStats.errors`, `RequestStats.tokens`, `RequestStats.cost`, `RequestStats.latencyMs`, `RequestStats.byRoute`, and `RequestStats.byModel`
- [X] T002 [P] Create `src/obs/stats.ts` exporting placeholder `parseSince`, `turnCost`, `nearestRank`, and `aggregateStats`
- [X] T003 [P] Create `src/obs/stats.test.ts` importing `node:test` / `node:assert/strict`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: `listSince` nos stores, query `since` validada e relógio injetável — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 Add `listSince(sinceMs: number): Promise<StatsFact[]>` to `RequestStore` in `src/store/request-store.ts` per `contracts/request-store.md` citing `data-model.md` `StatsFact.status`, `StatsFact.createdAt`, `StatsFact.metrics`, `StatsFact.route`, and `StatsWindow.sinceMs`
- [X] T005 Implement `MemoryRequestStore.listSince` in `src/store/memory-request-store.ts` citing `data-model.md` `StatsFact.status`, `StatsFact.createdAt`, `StatsFact.metrics`, `StatsFact.route`, and `StatsWindow.sinceMs`
- [X] T006 Implement `SqliteRequestStore.listSince` reading `requests` and the `route` payload in `src/store/sqlite-request-store.ts` citing `data-model.md` `StatsFact.status`, `StatsFact.createdAt`, `StatsFact.metrics`, `StatsFact.route`, and `StatsWindow.sinceMs`
- [X] T007 [P] Test `MemoryRequestStore.listSince` includes the window bound and extracts `route` in `src/store/memory-request-store.test.ts` citing `data-model.md` `StatsFact.createdAt`, `StatsFact.route`, and `StatsWindow.sinceMs`
- [X] T008 [P] Test `SqliteRequestStore.listSince` includes the window bound and extracts `route` in `src/store/sqlite-request-store.test.ts` citing `data-model.md` `StatsFact.createdAt`, `StatsFact.route`, and `StatsWindow.sinceMs`
- [X] T009 Add `statsQuerySchema` with optional `since` in `src/http/chat-schema.ts` citing `data-model.md` `StatsSince.value`
- [X] T010 Implement `parseSince` in `src/obs/stats.ts` citing `data-model.md` `StatsSince.value`, `StatsWindow.since`, `StatsWindow.sinceMs`, and `StatsWindow.durationMs`
- [X] T011 Add optional `now?: () => number` to `ChatAppDeps` in `src/http/server.ts` citing `data-model.md` `StatsWindow.sinceMs`
- [X] T012 Run `npm run typecheck` to confirm foundational types in `src/domain/types.ts`, `src/store/request-store.ts`, `src/store/memory-request-store.ts`, `src/store/sqlite-request-store.ts`, `src/obs/stats.ts`, `src/http/chat-schema.ts`, and `src/http/server.ts`

**Checkpoint**: Foundation ready — stores listam fatos; `/stats` ainda não responde

---

## Phase 3: User Story 1 — Operador Vê o Volume e os Erros da Janela (Priority: P1) 🎯 MVP

**Goal**: `GET /stats?since=24h` devolve `total` e `errors` só com os pedidos da janela.

**Independent Test**: Gravar pedidos conhecidos dentro e fora da janela, consultar `since=24h` e assertar `total` e `errors`.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T013 [P] [US1] Test `aggregateStats` counts `total` and `errors` for in-window facts in `src/obs/stats.test.ts` (SC-001 / FR-006 / FR-007) citing `data-model.md` `RequestStats.total`, `RequestStats.errors`, `StatsFact.status`, and `StatsGroup.errors`
- [X] T014 [P] [US1] Test `GET /stats?since=24h` returns `total` 3 and `errors` 1 for three persisted requests with one error in `src/http/server.test.ts` (US1 cenário 1 / SC-001) citing `data-model.md` `RequestStats.total`, `RequestStats.errors`, and `StatsWindow.since`
- [X] T015 [P] [US1] Test `GET /stats?since=24h` excludes a request older than 24 hours in `src/http/server.test.ts` (US1 cenário 2 / FR-005) citing `data-model.md` `StatsWindow.sinceMs` and `StatsFact.createdAt`
- [X] T016 [P] [US1] Test `GET /stats` with an empty window returns `total` 0 and `errors` 0 in `src/http/server.test.ts` (US1 cenário 3 / SC-006) citing `data-model.md` `RequestStats.total` and `RequestStats.errors`
- [X] T017 [P] [US1] Test a request whose `createdAt` equals the window start is included in `src/http/server.test.ts` (FR-005) citing `data-model.md` `StatsWindow.sinceMs` and `StatsFact.createdAt`

### Implementation for User Story 1

- [X] T018 [US1] Implement `aggregateStats` counting `total` and `errors` in `src/obs/stats.ts` citing `data-model.md` `RequestStats.total`, `RequestStats.errors`, `StatsFact.status`, `StatsGroup.total`, and `StatsGroup.errors`
- [X] T019 [US1] Expose `GET /stats` in `src/http/server.ts` that validates `since`, calls `listSince`, and returns `aggregateStats` without persisting a request citing `data-model.md` `RequestStats.since`, `RequestStats.total`, `RequestStats.errors`, `StatsWindow.since`, and `StatsWindow.sinceMs`
- [X] T020 [US1] Run US1 cases in `src/obs/stats.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: User Story 1 should be fully functional and testable independently

---

## Phase 4: User Story 2 — Operador Vê Tokens, Custo e Latência Típica (Priority: P2)

**Goal**: A mesma consulta devolve `tokens`, `cost` (`:free` = 0) e `latencyMs.p50` / `p95`.

**Independent Test**: Gravar turnos com `promptTokens`, `modelUsed` e `latencyMs` conhecidos, inclusive um modelo `:free`, e assertar tokens, custo, p50 e p95.

### Tests for User Story 2 ⚠️

- [X] T021 [P] [US2] Test paid turns with 100 and 50 prompt tokens yield `tokens` 150 and `cost` 150 in `src/obs/stats.test.ts` (US2 cenário 1 / SC-002) citing `data-model.md` `RequestStats.tokens`, `RequestStats.cost`, `BillableTurn.promptTokens`, and `BillableTurn.cost`
- [X] T022 [P] [US2] Test a `:free` turn with 80 prompt tokens adds 80 to `tokens` and 0 to `cost` in `src/obs/stats.test.ts` (US2 cenário 2 / FR-009) citing `data-model.md` `BillableTurn.modelUsed`, `BillableTurn.promptTokens`, `BillableTurn.cost`, and `RequestStats.tokens`
- [X] T023 [P] [US2] Test nearest-rank p50/p95 of latencies 10, 20, 30, 40, 100 is 30 and 100 in `src/obs/stats.test.ts` (US2 cenário 3 / SC-003) citing `data-model.md` `LatencyPercentiles.p50`, `LatencyPercentiles.p95`, and `RequestStats.latencyMs`
- [X] T024 [P] [US2] Test a request without metrics adds 0 tokens and is excluded from p50/p95 in `src/obs/stats.test.ts` (FR-008 / FR-010) citing `data-model.md` `StatsFact.metrics`, `RequestStats.tokens`, `LatencyPercentiles.p50`, and `LatencyPercentiles.p95`
- [X] T025 [P] [US2] Test `GET /stats` returns tokens, cost, and latency percentiles for persisted metrics in `src/http/server.test.ts` (FR-008 / FR-009 / FR-010) citing `data-model.md` `RequestStats.tokens`, `RequestStats.cost`, and `RequestStats.latencyMs`

### Implementation for User Story 2

- [X] T026 [US2] Implement `turnCost` in `src/obs/stats.ts` citing `data-model.md` `BillableTurn.modelUsed`, `BillableTurn.promptTokens`, and `BillableTurn.cost`
- [X] T027 [US2] Implement `nearestRank` and empty/single-sample percentiles in `src/obs/stats.ts` citing `data-model.md` `LatencyPercentiles.p50` and `LatencyPercentiles.p95`
- [X] T028 [US2] Extend `aggregateStats` with `tokens`, `cost`, and `latencyMs` in `src/obs/stats.ts` citing `data-model.md` `RequestStats.tokens`, `RequestStats.cost`, `RequestStats.latencyMs`, `StatsGroup.tokens`, `StatsGroup.cost`, and `StatsGroup.latencyMs`
- [X] T029 [US2] Run US2 cases in `src/obs/stats.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: User Stories 1 AND 2 should both work independently

---

## Phase 5: User Story 3 — Operador Compara Rotas e Modelos (Priority: P3)

**Goal**: A consulta inclui `byRoute` e `byModel` com os mesmos indicadores do agregado.

**Independent Test**: Gravar turnos com rotas e modelos distintos e assertar que cada grupo traz total, erros, tokens, custo e p50/p95 próprios.

### Tests for User Story 3 ⚠️

- [X] T030 [P] [US3] Test two `react` turns and one `plan-and-execute` turn produce matching `byRoute` totals in `src/obs/stats.test.ts` (US3 cenário 1 / FR-011) citing `data-model.md` `RequestStats.byRoute`, `StatsFact.route`, and `StatsGroup.total`
- [X] T031 [P] [US3] Test two distinct `modelUsed` values appear in `byModel` with their own totals, tokens, and cost in `src/obs/stats.test.ts` (US3 cenário 2 / FR-012) citing `data-model.md` `RequestStats.byModel`, `BillableTurn.modelUsed`, `StatsGroup.tokens`, and `StatsGroup.cost`
- [X] T032 [P] [US3] Test an error without metrics and without `route` lands in `unknown` for both recortes in `src/obs/stats.test.ts` (US3 cenário 3) citing `data-model.md` `RequestStats.byRoute`, `RequestStats.byModel`, `StatsFact.route`, and `StatsFact.metrics`
- [X] T033 [P] [US3] Test `GET /stats` `byRoute` and `byModel` totals sum to the overall `total` in `src/http/server.test.ts` (SC-004 / FR-014) citing `data-model.md` `RequestStats.total`, `RequestStats.byRoute`, and `RequestStats.byModel`

### Implementation for User Story 3

- [X] T034 [US3] Extend `aggregateStats` with `byRoute` and `byModel` groups in `src/obs/stats.ts` citing `data-model.md` `RequestStats.byRoute`, `RequestStats.byModel`, `StatsGroup.total`, `StatsGroup.errors`, `StatsGroup.tokens`, `StatsGroup.cost`, `StatsGroup.latencyMs`, `StatsFact.route`, and `BillableTurn.modelUsed`
- [X] T035 [US3] Run US3 cases in `src/obs/stats.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: All user stories 1–3 should be independently functional

---

## Phase 6: User Story 4 — Operador Recebe Erro Claro Quando a Janela é Inválida (Priority: P4)

**Goal**: `since` malformado devolve `400`; `since` omitido usa 24 horas.

**Independent Test**: Consultar com `since=ontem` e com `since` omitido; assertar `400` e a janela padrão.

### Tests for User Story 4 ⚠️

- [X] T036 [P] [US4] Test `GET /stats?since=ontem` returns `400` `validation_error` in `src/http/server.test.ts` (US4 cenário 1 / SC-005 / FR-004) citing `data-model.md` `StatsSince.value`
- [X] T037 [P] [US4] Test omitted `since` equals `24h` in `src/http/server.test.ts` (US4 cenário 2 / FR-003) citing `data-model.md` `StatsSince.value` and `RequestStats.since`
- [X] T038 [P] [US4] Test `since=0h`, `since=24`, and empty `since` return `400` in `src/http/server.test.ts` (FR-002 / FR-004) citing `data-model.md` `StatsSince.value`
- [X] T039 [P] [US4] Test `parseSince` accepts `1h` and `7d` and rejects `ontem` in `src/obs/stats.test.ts` (FR-002) citing `data-model.md` `StatsSince.value` and `StatsWindow.durationMs`

### Implementation for User Story 4

- [X] T040 [US4] Return `400` `{ error: "validation_error", issues }` for invalid `since` in `src/http/server.ts` citing `data-model.md` `StatsSince.value`
- [X] T041 [US4] Default omitted `since` to `24h` in `src/http/server.ts` citing `data-model.md` `StatsSince.value` and `StatsWindow.since`
- [X] T042 [US4] Run US4 cases in `src/obs/stats.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Invalid windows are rejected; omitted `since` uses 24 hours

---

## Phase 7: User Story 5 — Desenvolvedor Valida as Estatísticas Sem Rede de Modelo (Priority: P5)

**Goal**: A suíte cobre o contrato de estatísticas com store fake ou `:memory:`, sem chamar o provedor.

**Independent Test**: Rodar os testes HTTP e de agregação com store em memória ou SQLite `:memory:`.

### Tests for User Story 5 ⚠️

- [X] T043 [P] [US5] Test empty-window `GET /stats` returns zeros and empty `byRoute` / `byModel` in `src/http/server.test.ts` (SC-006) citing `data-model.md` `RequestStats.total`, `RequestStats.byRoute`, and `RequestStats.byModel`
- [X] T044 [P] [US5] Test `GET /stats` does not persist a new request in `src/http/server.test.ts` (FR-016) citing `data-model.md` `RequestStats.total`
- [X] T045 [P] [US5] Test stats HTTP cases use `MemoryRequestStore` and never call the language provider in `src/http/server.test.ts` (SC-007 / FR-017)

### Implementation for User Story 5

- [X] T046 [US5] Run `npm test` covering FR-017 cases in `src/obs/stats.test.ts`, `src/http/server.test.ts`, `src/store/memory-request-store.test.ts`, and `src/store/sqlite-request-store.test.ts`
- [X] T047 [US5] Run `npm run typecheck` (FR-018)

**Checkpoint**: The stats suite passes without the language provider

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentação, regras do agente e validação do quickstart

- [X] T048 [P] Document `GET /stats` in `README.md` citing `data-model.md` `RequestStats.since`, `RequestStats.total`, `RequestStats.errors`, `RequestStats.tokens`, `RequestStats.cost`, `RequestStats.latencyMs`, `RequestStats.byRoute`, and `RequestStats.byModel`
- [X] T049 [P] Update `.cursor/rules/opspilot.mdc` with `GET /stats` and the current plan `specs/017-request-stats/plan.md`
- [X] T050 Run the quickstart validation in `specs/017-request-stats/quickstart.md` via `npm test` and `npm run typecheck`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion — BLOCKS all user stories
- **User Stories (Phase 3+)**: All depend on Foundational phase completion
  - US1 is the MVP and should land first because `/stats` is the shared endpoint
  - US2, US3, and US4 extend the same aggregator and HTTP handler
- **Polish (Final Phase)**: Depends on all desired user stories being complete

### User Story Dependencies

- **User Story 1 (P1)**: After Foundational — no other story
- **User Story 2 (P2)**: After US1 endpoint exists; independently testable via `aggregateStats`
- **User Story 3 (P3)**: After US1 endpoint exists; independently testable via `aggregateStats`
- **User Story 4 (P4)**: After US1 endpoint exists; independently testable via query validation
- **User Story 5 (P5)**: After US1–US4 so the full contract is covered

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Models before services
- Services before endpoints
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

- T002 and T003 can run in parallel after T001
- T007 and T008 can run in parallel with each other
- US1 tests T013–T017 can run in parallel
- US2 tests T021–T025 can run in parallel
- US3 tests T030–T033 can run in parallel
- US4 tests T036–T039 can run in parallel
- US5 tests T043–T045 can run in parallel
- T048 and T049 can run in parallel

---

## Parallel Example: User Story 1

```bash
# Launch all tests for User Story 1 together:
Task: "Test aggregateStats counts total and errors in src/obs/stats.test.ts"
Task: "Test GET /stats?since=24h returns total 3 and errors 1 in src/http/server.test.ts"
Task: "Test GET /stats excludes a request older than 24 hours in src/http/server.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: Test User Story 1 independently
5. Deploy/demo if ready

### Incremental Delivery

1. Complete Setup + Foundational → Foundation ready
2. Add User Story 1 → Test independently → Deploy/Demo (MVP!)
3. Add User Story 2 → Test independently → Deploy/Demo
4. Add User Story 3 → Test independently → Deploy/Demo
5. Add User Story 4 → Test independently → Deploy/Demo
6. Add User Story 5 → Full suite green
7. Polish README and rules

### Parallel Team Strategy

With multiple developers:

1. Team completes Setup + Foundational together
2. Once Foundational is done, US2/US3 aggregation tests can proceed while US1 wires `GET /stats`

---

## Notes

- [P] tasks = different files, no dependencies
- [Story] label maps task to specific user story for traceability
- Each user story should be independently completable and testable
- Verify tests fail before implementing
- Commit after each task or logical group
- Stop at any checkpoint to validate story independently
- Avoid: vague tasks, same file conflicts, cross-story dependencies that break independence
