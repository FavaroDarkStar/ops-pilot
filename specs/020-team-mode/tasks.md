# Tasks: Modo equipe

**Input**: Design documents from `/specs/020-team-mode/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-016, FR-017, US5 e constitution princípio 5. Supervisor/papéis fake, sem LLM remoto.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`; war room in `web/src/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Tipos, erro e esqueleto `src/team` sem ligar o grafo de produção

- [x] T001 Create `src/team/blackboard.ts` exporting `Blackboard`, `emptyBlackboard`, `blackboardAsText` citing `data-model.md` `Blackboard.pedido`, `Blackboard.findings`, `Blackboard.plan`, `Blackboard.results`, and `Blackboard.notes`
- [x] T002 [P] Create `src/team/blackboard.test.ts` importing `node:test` / `node:assert/strict`
- [x] T003 [P] Add `InvalidSupervisorDecisionError` in `src/domain/errors.ts` per `contracts/supervisor.md`
- [x] T004 [P] Extend `TraceEventType` with `"handoff"`, `GraphNode` with `"team"`, `ProductionRoute` with `"team"` in `src/domain/types.ts` citing `data-model.md` `HandoffEvent.type`, `GraphNode`, and `ProductionRoute`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema do supervisor, persistência de `node: team`, HTTP 500 — bloqueia as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [x] T005 Export `nextSchema`, `SUPERVISOR_PROMPT`, `parseSupervisorDecision`, and `SupervisorFn` in `src/team/supervisor.ts` citing `data-model.md` `SupervisorDecision.next` and `SupervisorDecision.brief` (`analista` | `planejador` | `executor` | `done`)
- [x] T006 [P] Accept `node: "team"` in `GRAPH_NODES` and `route: "team"` in `src/store/trace-persist.ts` citing `data-model.md` `GraphNode` and `ProductionRoute`
- [x] T007 [P] Map `InvalidSupervisorDecisionError` to HTTP `500` `{ error: "invalid_supervisor" }` in `src/http/server.ts` per `contracts/chat-http.md`
- [x] T008 Create placeholder `createTeamGraph` in `src/team/graph.ts` exporting a `ReasoningStrategy` named `team` per `contracts/team-graph.md`
- [x] T009 Run `npm run typecheck` to confirm types in `src/domain/types.ts`, `src/team/supervisor.ts`, and `src/store/trace-persist.ts`

**Checkpoint**: Foundation ready — tipos e schema existem; o ciclo supervisor ainda não roda

---

## Phase 3: User Story 1 — Supervisor coordena os papéis (Priority: P1) 🎯 MVP

**Goal**: Supervisor decide `{ next, brief }` sobre o blackboard; aresta `(s) => s.next`; papéis fake atualizam o quadro; turno devolve `answer`/`trace`/`metrics`.

**Independent Test**: Supervisor fake + papéis fake; `createTeamGraph.run`; assertar decisão, um papel, blackboard atualizado.

### Tests for User Story 1 ⚠️

- [x] T010 [P] [US1] Test `blackboardAsText` includes non-empty fields in `src/team/blackboard.test.ts` citing `data-model.md` `Blackboard.pedido` and `Blackboard.findings`
- [x] T011 [P] [US1] Test `parseSupervisorDecision` accepts `nextSchema` and rejects empty `brief` for a role in `src/team/supervisor.test.ts` citing `data-model.md` `SupervisorDecision.next` and `SupervisorDecision.brief`
- [x] T012 [P] [US1] Test fake supervisor `{ next: "analista", brief }` runs only that role and updates blackboard in `src/team/graph.test.ts` (SC-001 / SC-002) citing `data-model.md` `TeamState.next` and `Blackboard.findings`
- [x] T013 [P] [US1] Test supervisor sees updated blackboard on the second cycle in `src/team/graph.test.ts` citing `data-model.md` `TeamState.blackboard`

### Implementation for User Story 1

- [x] T014 [US1] Implement `applyRoleOutput` in `src/team/blackboard.ts` citing `data-model.md` `Blackboard.findings`, `Blackboard.plan`, and `Blackboard.results`
- [x] T015 [US1] Implement `createLlmSupervisor` with `withStructuredOutput(nextSchema, { includeRaw: true })` and `blackboardAsText` in `src/team/supervisor.ts` per `contracts/supervisor.md`
- [x] T016 [US1] Implement `StateGraph` nodes `supervisor`, `analista`, `planejador`, `executor`, `done` with conditional edge `(s) => s.next` in `src/team/graph.ts` citing `data-model.md` `TeamState.next` and `SupervisorNext.id`
- [x] T017 [US1] Initialize blackboard `pedido` from `run(input)` and return `answer`/`trace`/`metrics` from `done` in `src/team/graph.ts` citing `data-model.md` `Blackboard.pedido` and `TeamState.answer`
- [x] T018 [US1] Run US1 tests in `src/team/` via `npm test` until green

**Checkpoint**: MVP — ciclo supervisor → papel fake → done

---

## Phase 4: User Story 2 — Limites dos papéis (Priority: P1)

**Goal**: Analista só leitura e não propõe; planejador sem tools; executor muta incidente só pelo gate 018.

**Independent Test**: Tools fake; assertar bind do analista, zero tools no planejador, `ApprovalPendingError` no executor.

### Tests for User Story 2 ⚠️

- [x] T019 [P] [US2] Test analyst prompt and read-only tool names in `src/team/roles.test.ts` (SC-003) citing `data-model.md` `TeamRole.id` and `contracts/roles.md`
- [x] T020 [P] [US2] Test planner is invoked with no tools in `src/team/roles.test.ts` (SC-004) citing `data-model.md` `TeamRole.id`
- [x] T021 [P] [US2] Test executor mutating tool throws `ApprovalPendingError` when gate is active in `src/team/roles.test.ts` (SC-005) citing `data-model.md` `TeamRole.id`

### Implementation for User Story 2

- [x] T022 [US2] Export `ANALYST_PROMPT` (canonical text) and `createAnalystRole` bound only to read tools in `src/team/roles.ts` per `contracts/roles.md`
- [x] T023 [US2] Export `createPlannerRole` with zero tools writing `blackboard.plan` in `src/team/roles.ts` citing `data-model.md` `Blackboard.plan`
- [x] T024 [US2] Export `createExecutorRole` with read + incident tools (same gate) writing `blackboard.results` in `src/team/roles.ts` citing `data-model.md` `Blackboard.results`
- [x] T025 [US2] Record analyst mutation refusal in `blackboard.notes` in `src/team/roles.ts` citing `data-model.md` `Blackboard.notes`
- [x] T026 [US2] Wire default roles into `createTeamGraph` in `src/team/graph.ts`
- [x] T027 [US2] Run US2 tests until green

**Checkpoint**: Papéis reais respeitam o contrato; gate 018 intacto

---

## Phase 5: User Story 3 — `handoff` em Ver raciocínio (Priority: P2)

**Goal**: Cada passagem emite `handoff`; o drawer mostra tipo, briefing, `from`/`to`.

**Independent Test**: Turno team com handoff conhecido; drawer renderiza o evento.

### Tests for User Story 3 ⚠️

- [x] T028 [P] [US3] Test supervisor emit `type: "handoff"` with `from: "supervisor"`, `to`, and `brief` in `src/team/graph.test.ts` (SC-006) citing `data-model.md` `HandoffEvent.from`, `HandoffEvent.to`, and `HandoffEvent.brief`
- [x] T029 [P] [US3] Test `traceEventSchema` accepts `handoff` + `from`/`to`/`brief` in `web/src/api/schemas.ts` (or colocated test) citing `data-model.md` `HandoffEvent`

### Implementation for User Story 3

- [x] T030 [US3] Return `handoff` events from the supervisor node (including `to: "done"`) in `src/team/graph.ts` citing `data-model.md` `HandoffEvent.type` and `HandoffEvent.to`
- [x] T031 [US3] Stamp team events with `node: "team"` in `src/team/graph.ts` citing `data-model.md` `HandoffEvent.node`
- [x] T032 [US3] Extend `traceEventSchema` with optional `from`, `to`, `brief` in `web/src/api/schemas.ts`
- [x] T033 [US3] Render `handoff` with `from`/`to` meta in `web/src/components/TraceDrawer.tsx` per `contracts/handoff-trace.md`
- [x] T034 [US3] Run US3 tests until green

**Checkpoint**: Plantonista vê handoffs no raciocínio

---

## Phase 6: User Story 4 — Rota `team` e teto 8 (Priority: P2)

**Goal**: Roteador e override escolhem `team`; teto 8 handoffs a papel; `done` encerra antes.

**Independent Test**: Router fake `team`; override; supervisor que nunca encerra para no 8º.

### Tests for User Story 4 ⚠️

- [x] T035 [P] [US4] Test router table includes `team` and graph node `team` runs the team strategy in `src/agents/production-graph.test.ts` (SC-008) citing `data-model.md` `ProductionRoute`
- [x] T036 [P] [US4] Test `strategy: "team"` override in `src/http/server.test.ts` citing `data-model.md` `ChatRequest` / `ProductionRoute`
- [x] T037 [P] [US4] Test never-finishing supervisor stops after 8 role handoffs in `src/team/graph.test.ts` (SC-007) citing `data-model.md` `TeamState.handoffCount`
- [x] T038 [P] [US4] Test `next: "done"` before the cap skips further roles in `src/team/graph.test.ts` citing `data-model.md` `SupervisorNext.id`
- [x] T039 [P] [US4] Test `reflect: true` does not wrap team in `src/agents/production-graph.test.ts` citing `data-model.md` `ProductionRoute`

### Implementation for User Story 4

- [x] T040 [US4] Add `team` to `PRODUCTION_ROUTES`, router table, and `strategyForRoute` skip-reflect in `src/agents/production-graph.ts` citing `data-model.md` `ProductionRoute`
- [x] T041 [US4] Add production-graph node `team` and conditional edge mapping in `src/agents/production-graph.ts` citing `data-model.md` `GraphNode`
- [x] T042 [US4] Enforce `handoffCount` cap 8 in `src/team/graph.ts` citing `data-model.md` `TeamState.handoffCount`
- [x] T043 [US4] Inject `createTeamGraph` (or fake) via `ProductionGraphDeps` in `src/index.ts` and `src/http/server.ts`
- [x] T044 [US4] Handle `ApprovalPendingError` bubbling from team executor in `src/http/run-chat.ts` (reuse 018)
- [x] T045 [US4] Run US4 tests until green

**Checkpoint**: `/chat` alcança `team`; teto e override verdes

---

## Phase 7: User Story 5 — Validação sem rede (Priority: P3)

**Goal**: Suíte determinística; typecheck verde.

**Independent Test**: `npm test` e `npm run typecheck` sem provedor.

- [x] T046 [US5] Ensure team tests never call `createModel` (inject fakes) in `src/team/graph.test.ts` and `src/agents/production-graph.test.ts` (SC-009)
- [x] T047 [US5] Run `npm test` and `npm run typecheck` until green

**Checkpoint**: FR-017

---

## Phase 8: Polish & Cross-Cutting Concerns

- [x] T048 [P] Document rota `team` and handoff in `README.md`
- [x] T049 [P] Extend war-room contract note in `specs/018-war-room-web/contracts/war-room-ui.md` only if needed; prefer `specs/020-team-mode/contracts/handoff-trace.md`
- [x] T050 Run `specs/020-team-mode/quickstart.md` commands (`npm test`, `npm run typecheck`)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: none
- **Foundational (Phase 2)**: depends on Setup — BLOCKS stories
- **US1 (P1)**: after Phase 2 — MVP
- **US2 (P1)**: after US1 (roles bind into the same graph)
- **US3 (P2)**: after US1 (handoff emission); drawer can proceed in parallel with US2
- **US4 (P2)**: after US1 (teto + production route); uses US2 executor for 202
- **US5 / Polish**: after desired stories

### User Story Dependencies

- **US1**: no other story
- **US2**: uses US1 graph
- **US3**: uses US1 handoff
- **US4**: uses US1 graph + production-graph
- **US5**: whole suite

### Parallel Opportunities

- T002, T003, T004
- T006, T007
- T010–T013
- T019–T021
- T028–T029
- T035–T039
- T048–T049

### Parallel Example: User Story 1

```bash
Task: "Test blackboardAsText in src/team/blackboard.test.ts"
Task: "Test parseSupervisorDecision in src/team/supervisor.test.ts"
Task: "Test fake supervisor cycle in src/team/graph.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Setup + Foundational
2. US1 supervisor/blackboard/grafo
3. STOP and validate with fakes

### Incremental Delivery

1. US1 cycle
2. US2 role limits + gate
3. US3 handoff UI
4. US4 route `team` + teto 8
5. US5 + README

### Suggested MVP

US1 apenas: supervisor fake, três papéis fake, `done`, blackboard.

---

## Notes

- Ids de papel em português (`analista`, `planejador`, `executor`, `done`) conforme exemplo do implement — não os ids ingleses da spec.
- Typo `withStrucutredOutput` → `withStructuredOutput`.
- Não commitar secrets; não ler `.env`.
