# Tasks: Trace Persistido e Logs JSON

**Input**: Design documents from `/specs/016-persisted-trace-logs/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-021, FR-022, US5 e constitution princípio 5 exigem HTTP, store e logger testados com fakes.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto de logger, store, erros e tipos, sem ligar ainda `requestId` no `/chat`

- [X] T001 Create `src/obs/logger.ts` exporting placeholder `logEvent` per `contracts/logger.md` citing `data-model.md` `ObsLogEvent.ts`, `ObsLogEvent.level`, `ObsLogEvent.event`, and `ObsLogEvent.requestId`
- [X] T002 [P] Create `src/obs/logger.test.ts` importing `node:test` / `node:assert/strict`
- [X] T003 [P] Create `src/store/request-store.ts` with `RequestStore.save` and `RequestStore.get` per `contracts/request-store.md` citing `data-model.md` `RequestRecord.requestId`, `RequestRecord.metrics`, `TraceEventRecord.seq`, and `RequestLookup.trace`
- [X] T004 [P] Create `src/store/memory-request-store.ts` exporting placeholder `MemoryRequestStore`
- [X] T005 [P] Create `src/store/sqlite-request-store.ts` exporting placeholder `SqliteRequestStore`
- [X] T006 [P] Create `src/store/memory-request-store.test.ts` importing `node:test` / `node:assert/strict`
- [X] T007 [P] Create `src/store/sqlite-request-store.test.ts` importing `node:test` / `node:assert/strict`
- [X] T008 [P] Add `RequestNotFoundError` and `IncompleteTraceEventError` in `src/domain/errors.ts` citing `data-model.md` `RequestNotFoundError.name`, `RequestNotFoundError.requestId`, `IncompleteTraceEventError.name`, and `IncompleteTraceEventError.message`
- [X] T009 [P] Add `RequestRecord`, `TraceEventRecord`, `RequestLookup`, and `ObsLogEvent` in `src/domain/types.ts` citing `data-model.md` `RequestRecord.requestId`, `RequestRecord.conversationId`, `RequestRecord.status`, `RequestRecord.createdAt`, `RequestRecord.metrics`, `TraceEventRecord.requestId`, `TraceEventRecord.seq`, `TraceEventRecord.node`, `TraceEventRecord.payload`, `RequestLookup.requestId`, `RequestLookup.conversationId`, `RequestLookup.status`, `RequestLookup.createdAt`, `RequestLookup.metrics`, `RequestLookup.trace`, and `ObsLogEvent.event`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Store em memória e SQLite, injeção no `createApp` e helper HTTP — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T010 Implement `MemoryRequestStore.save` and `MemoryRequestStore.get` in `src/store/memory-request-store.ts` per `contracts/request-store.md` citing `data-model.md` `RequestRecord.requestId`, `TraceEventRecord.seq`, `TraceEventRecord.node`, `TraceEventRecord.payload`, `RequestLookup.trace`, and `GraphNode.id`
- [X] T011 Implement `SqliteRequestStore` DDL, `save` transaction, and `get` ordered by `seq` in `src/store/sqlite-request-store.ts` per `data-model.md` Persistence mapping citing `data-model.md` `RequestRecord.requestId`, `RequestRecord.conversationId`, `RequestRecord.status`, `RequestRecord.createdAt`, `RequestRecord.metrics`, `TraceEventRecord.requestId`, `TraceEventRecord.seq`, `TraceEventRecord.node`, and `TraceEventRecord.payload`
- [X] T012 Reject `save` with `IncompleteTraceEventError` when an event lacks a valid `node` in `src/store/memory-request-store.ts` and `src/store/sqlite-request-store.ts` citing `data-model.md` `TraceEvent.node`, `TraceEventRecord.node`, `GraphNode.id`, and `IncompleteTraceEventError.name`
- [X] T013 Add `requests: RequestStore` to `ChatAppDeps` in `src/http/server.ts` and default a `MemoryRequestStore` in `withServer` in `src/http/server.test.ts`
- [X] T014 Instantiate `SqliteRequestStore` with `OPSPILOT_DB` in `src/index.ts` and pass it to `createApp`
- [X] T015 Extend `postChat` in `src/http/server.test.ts` to return response headers including `x-request-id`
- [X] T016 Run `npm run typecheck` to confirm foundational types in `src/domain/types.ts`, `src/domain/errors.ts`, `src/store/request-store.ts`, `src/store/memory-request-store.ts`, `src/store/sqlite-request-store.ts`, `src/obs/logger.ts`, `src/http/server.ts`, and `src/index.ts`

**Checkpoint**: Foundation ready — stores e injeção existem; `/chat` ainda não ecoa `requestId`

---

## Phase 3: User Story 1 — Plantonista Recebe o Identificador do Pedido no Chat (Priority: P1) 🎯 MVP

**Goal**: Todo `POST /chat` gera `requestId` no servidor e o devolve no corpo e no cabeçalho `x-request-id`, inclusive nos erros.

**Independent Test**: Com estratégia fake, enviar `POST /chat` e assertar que o `200` traz `requestId` no corpo e o mesmo valor no cabeçalho `x-request-id`.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T017 [P] [US1] Test `POST /chat` `200` includes the same `requestId` in the JSON body and in header `x-request-id` in `src/http/server.test.ts` (SC-001 / FR-001 / FR-003) citing `data-model.md` `RequestId.value`
- [X] T018 [P] [US1] Test two successful `POST /chat` calls return distinct `requestId` values in `src/http/server.test.ts` (US1 cenário 2 / FR-001) citing `data-model.md` `RequestId.value`
- [X] T019 [P] [US1] Test `POST /chat` `400`, `404`, `422`, `503`, and `504` include `requestId` in the error body and in header `x-request-id` in `src/http/server.test.ts` (US1 cenário 3 / FR-002) citing `data-model.md` `RequestId.value`
- [X] T020 [P] [US1] Test `POST /chat` ignores inbound `x-request-id` and returns a server-generated id in `src/http/server.test.ts` (FR-004) citing `data-model.md` `RequestId.value`
- [X] T021 [P] [US1] Test invalid JSON `POST /chat` still returns `requestId` in the `400` body and header in `src/http/server.test.ts` (FR-002) citing `data-model.md` `RequestId.value`

### Implementation for User Story 1

- [X] T022 [US1] Generate `crypto.randomUUID()` in middleware before `express.json()`, store it in `res.locals.requestId`, and set header `x-request-id` in `src/http/server.ts` citing `data-model.md` `RequestId.value`
- [X] T023 [US1] Add `requestId` to the `POST /chat` `200` body in `src/http/server.ts` citing `data-model.md` `RequestId.value`
- [X] T024 [US1] Add `requestId` to every `/chat` error JSON in the error middleware in `src/http/server.ts` citing `data-model.md` `RequestId.value`
- [X] T025 [US1] Ignore inbound header `x-request-id` in `src/http/server.ts` citing `data-model.md` `RequestId.value`
- [X] T026 [US1] Update existing `200` assertions in `src/http/server.test.ts` to accept the new `requestId` field
- [X] T027 [US1] Run US1 cases in `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — o plantonista correlaciona o turno pelo `requestId`; persistência e GET ainda não precisam estar no HTTP

---

## Phase 4: User Story 2 — O Turno Fica Gravado com Métricas e Trace (Priority: P2)

**Goal**: Depois do `POST /chat`, o pedido fica em `requests` com métricas e cada evento do trace fica em `trace_events` com `node` e payload.

**Independent Test**: Executar um `POST /chat` com estratégia fake, ler o mesmo store e assertar métricas do turno e eventos com `node` e payload na ordem do `trace`.

### Tests for User Story 2 ⚠️

- [X] T028 [P] [US2] Test `MemoryRequestStore.save` then `get` returns metrics and ordered events in `src/store/memory-request-store.test.ts` (FR-006 / FR-007) citing `data-model.md` `RequestRecord.metrics`, `TraceEventRecord.seq`, `TraceEventRecord.node`, `TraceEventRecord.payload`, and `RequestLookup.trace`
- [X] T029 [P] [US2] Test `SqliteRequestStore` `:memory:` persists `ChatMetrics` and `TraceEvent` payload with `node` in `src/store/sqlite-request-store.test.ts` (US2 cenário 1–2 / FR-006 / FR-010) citing `data-model.md` `RequestRecord.metrics`, `ChatMetrics.llmCalls`, `ChatMetrics.latencyMs`, `ChatMetrics.historyMessages`, `ChatMetrics.promptTokens`, `ChatMetrics.modelUsed`, `ChatMetrics.contextBreakdown`, `TraceEventRecord.node`, `TraceEventRecord.payload`, `TraceEvent.type`, `TraceEvent.content`, `TraceEvent.tool`, `TraceEvent.toolArgs`, `TraceEvent.reason`, and `TraceEvent.override`
- [X] T030 [P] [US2] Test `SqliteRequestStore` reopens a temp file and still `get`s the saved request in `src/store/sqlite-request-store.test.ts` (SC-006) citing `data-model.md` `RequestRecord.requestId` and `RequestLookup.trace`
- [X] T031 [P] [US2] Test `save` throws `IncompleteTraceEventError` when `node` is missing in `src/store/sqlite-request-store.test.ts` and `src/store/memory-request-store.test.ts` citing `data-model.md` `TraceEvent.node`, `GraphNode.id`, and `IncompleteTraceEventError.name`
- [X] T032 [P] [US2] Test successful `POST /chat` persists `requests` metrics and `trace_events` in production order, including `route` / `summarize` / `fallback` when present, in `src/http/server.test.ts` (US2 cenário 3 / FR-008 / FR-009) citing `data-model.md` `RequestRecord.status`, `RequestRecord.metrics`, `TraceEventRecord.seq`, `TraceEventRecord.node`, `TraceEvent.route`, `TraceEvent.from`, and `TraceEvent.to`
- [X] T033 [P] [US2] Test failed `POST /chat` (`400`, `503`) persists `RequestRecord.status` and empty or partial trace in `src/http/server.test.ts` (FR-005) citing `data-model.md` `RequestRecord.status`, `RequestRecord.metrics`, and `RequestLookup.trace`
- [X] T034 [P] [US2] Test `RequestStore.save` failure after a completed turn returns `500` with `requestId` and does not return `200` in `src/http/server.test.ts` (FR-020) citing `data-model.md` `RequestId.value`

### Implementation for User Story 2

- [X] T035 [US2] Persist successful `/chat` turns with status `200`, `conversationId`, metrics, and full trace via `RequestStore.save` before sending `200` in `src/http/server.ts` citing `data-model.md` `RequestRecord.requestId`, `RequestRecord.conversationId`, `RequestRecord.status`, `RequestRecord.createdAt`, `RequestRecord.metrics`, `TraceEventRecord.seq`, `TraceEventRecord.node`, and `TraceEventRecord.payload`
- [X] T036 [US2] Persist failed `/chat` outcomes with the HTTP status in the error middleware in `src/http/server.ts` citing `data-model.md` `RequestRecord.status` and `RequestRecord.conversationId`
- [X] T037 [US2] Map `IncompleteTraceEventError` and `save` I/O failure after a completed turn to `500` with `requestId` in `src/http/server.ts` citing `data-model.md` `IncompleteTraceEventError.name` and `RequestId.value`
- [X] T038 [US2] Keep conversation `append` skipped on `503` and `504` while still saving the observability record in `src/http/server.ts` and `src/http/run-chat.ts` citing `data-model.md` `RequestRecord.status`
- [X] T039 [US2] Run US2 cases in `src/store/memory-request-store.test.ts`, `src/store/sqlite-request-store.test.ts`, and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: O turno sobrevive no store; a consulta HTTP ainda pode faltar

---

## Phase 5: User Story 3 — Auditor Recupera o Pedido e o Trace Ordenado (Priority: P3)

**Goal**: `GET /requests/:id` devolve o registro com métricas e o trace na ordem de produção.

**Independent Test**: Depois de um `POST /chat` `200`, chamar `GET /requests/:id` com o `requestId` e assertar que o registro e o trace coincidem com o turno, na mesma ordem.

### Tests for User Story 3 ⚠️

- [X] T040 [P] [US3] Test `GET /requests/:id` after a successful chat returns `200` with record, metrics, and `trace` in the same order as the chat `200` in `src/http/server.test.ts` (SC-002 / SC-003 / FR-011 / FR-014) citing `data-model.md` `RequestLookup.requestId`, `RequestLookup.conversationId`, `RequestLookup.status`, `RequestLookup.createdAt`, `RequestLookup.metrics`, `RequestLookup.trace`, and `TraceEventRecord.seq`
- [X] T041 [P] [US3] Test `GET /requests/:id` for an unknown id returns `404` `request_not_found` in `src/http/server.test.ts` (SC-004 / FR-012) citing `data-model.md` `RequestNotFoundError.name` and `RequestNotFoundError.requestId`
- [X] T042 [P] [US3] Test `GET /requests/:id` with blank or whitespace id returns `400` `validation_error` in `src/http/server.test.ts` (FR-013) citing `data-model.md` `RequestIdParam.id`
- [X] T043 [P] [US3] Test `GET /requests/:id` for a persisted failed chat returns the failure `status` and available `trace` in `src/http/server.test.ts` citing `data-model.md` `RequestLookup.status`, `RequestLookup.metrics`, and `RequestLookup.trace`

### Implementation for User Story 3

- [X] T044 [US3] Add zod schema for `RequestIdParam.id` in `src/http/chat-schema.ts` citing `data-model.md` `RequestIdParam.id`
- [X] T045 [US3] Implement `GET /requests/:id` in `src/http/server.ts` returning `RequestLookup` per `contracts/requests-http.md` citing `data-model.md` `RequestLookup.requestId`, `RequestLookup.conversationId`, `RequestLookup.status`, `RequestLookup.createdAt`, `RequestLookup.metrics`, and `RequestLookup.trace`
- [X] T046 [US3] Map invalid `:id` to `400` and missing store row to `RequestNotFoundError` → `404` in `src/http/server.ts` citing `data-model.md` `RequestIdParam.id`, `RequestNotFoundError.name`, and `RequestNotFoundError.requestId`
- [X] T047 [US3] Run US3 cases in `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: O auditor recupera o turno sem ter guardado o corpo do chat

---

## Phase 6: User Story 4 — Operador Acompanha o Turno por Logs JSON Sem Conteúdo Sensível (Priority: P4)

**Goal**: Cada evento observável vira uma linha JSON em `src/obs/logger.ts` só com metadados, correlacionada por `requestId`.

**Independent Test**: Executar um turno com mensagem e payload de tool conhecidos; capturar as linhas e assertar JSON válido, uma linha por evento de trace e ausência de mensagem, resposta e payload.

### Tests for User Story 4 ⚠️

- [X] T048 [P] [US4] Test `logEvent` writes exactly one JSON line with allowed metadata fields in `src/obs/logger.test.ts` (FR-015 / FR-016) citing `data-model.md` `ObsLogEvent.ts`, `ObsLogEvent.level`, `ObsLogEvent.event`, `ObsLogEvent.requestId`, `ObsLogEvent.type`, and `ObsLogEvent.node`
- [X] T049 [P] [US4] Test `logEvent` output omits `content`, `payload`, `toolArgs`, chat `message`, and `answer` in `src/obs/logger.test.ts` (FR-017) citing `data-model.md` `ObsLogEvent.event` and `TraceEvent.content`
- [X] T050 [P] [US4] Test a successful `POST /chat` with N trace events emits at least N `chat.trace` JSON lines sharing the response `requestId` in `src/http/server.test.ts` (SC-005 / FR-018) citing `data-model.md` `ObsLogEvent.event`, `ObsLogEvent.requestId`, `ObsLogEvent.type`, and `ObsLogEvent.node`
- [X] T051 [P] [US4] Test captured `/chat` log lines do not contain the request message, `answer`, or tool payload in `src/http/server.test.ts` (FR-017) citing `data-model.md` `ObsLogEvent.requestId` and `TraceEvent.toolArgs`
- [X] T052 [P] [US4] Test logger write failure does not change a successful `/chat` `200` in `src/http/server.test.ts` citing `data-model.md` `ObsLogEvent.event`

### Implementation for User Story 4

- [X] T053 [US4] Implement `logEvent` in `src/obs/logger.ts` writing one stdout JSON line and swallowing write errors per `contracts/logger.md` citing `data-model.md` `ObsLogEvent.ts`, `ObsLogEvent.level`, `ObsLogEvent.event`, `ObsLogEvent.requestId`, `ObsLogEvent.type`, `ObsLogEvent.node`, `ObsLogEvent.status`, `ObsLogEvent.conversationId`, `ObsLogEvent.llmCalls`, `ObsLogEvent.latencyMs`, and `ObsLogEvent.promptTokens`
- [X] T054 [US4] Emit `chat.start`, one `chat.trace` per trace event, `chat.finish`, and `chat.persist_error` from `src/http/server.ts` citing `data-model.md` `ObsLogEvent.event`, `ObsLogEvent.requestId`, `ObsLogEvent.type`, `ObsLogEvent.node`, and `ObsLogEvent.status`
- [X] T055 [US4] Run US4 cases in `src/obs/logger.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: O operador filtra o plantão por `requestId` sem ver o conteúdo do incidente no log

---

## Phase 7: User Story 5 — Desenvolvedor Valida a Observabilidade Sem Rede de Modelo (Priority: P5)

**Goal**: A suíte cobre `requestId`, persistência, GET, logs e permanece verde sem LLM remoto.

**Independent Test**: Rodar os testes HTTP, de store e de logger com estratégia fake e SQLite `:memory:`; nenhuma chamada ao provedor de linguagem.

### Tests for User Story 5 ⚠️

- [X] T056 [P] [US5] Confirm `src/http/server.test.ts` covers `requestId` body/header, uniqueness, error echo, persistence, `GET /requests/:id`, `404`, blank id `400`, and metadata-only logs (FR-021) citing `data-model.md` `RequestId.value`, `RequestLookup.trace`, and `ObsLogEvent.event`
- [X] T057 [P] [US5] Confirm `src/store/sqlite-request-store.test.ts` uses `:memory:` or a temp file and never reads `.env` citing `data-model.md` `RequestRecord.requestId`
- [X] T058 [P] [US5] Confirm `src/obs/logger.test.ts` asserts one JSON line per event without payload fields citing `data-model.md` `ObsLogEvent.ts` and `ObsLogEvent.event`
- [X] T059 [US5] Run `npm test` and `npm run typecheck` and keep both green (FR-022 / SC-007)

**Checkpoint**: Aceite da feature observável na suíte, sem rede

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentação e conferência de escopo

- [X] T060 [P] Update `README.md` with `requestId`, `x-request-id`, `GET /requests/:id`, tables `requests` / `trace_events`, and `src/obs/logger.ts`
- [X] T061 [P] Update `.cursor/rules/opspilot.mdc` folder map with `src/obs/logger.ts`, `RequestStore`, and `GET /requests/:id`
- [X] T062 Confirm arena, bench, and MCP in `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` stay out of the `requestId` / `GET /requests/:id` contract
- [X] T063 Run quickstart validation in `specs/016-persisted-trace-logs/quickstart.md` via `npm test` and `npm run typecheck`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup completion — BLOCKS all user stories
- **User Stories (Phase 3+)**: All depend on Foundational phase completion
  - US1 (P1) → US2 (P2) → US3 (P3) → US4 (P4) → US5 (P5)
  - US3 depends on US2 persistence
  - US4 can start after US1 (`requestId`); correlating `chat.trace` needs the turn events from US2
- **Polish (Final Phase)**: Depends on US1–US5

### User Story Dependencies

- **User Story 1 (P1)**: After Foundational — no dependency on other stories
- **User Story 2 (P2)**: After Foundational — uses `requestId` from US1 to persist the same id
- **User Story 3 (P3)**: Depends on US2 so GET finds a saved record
- **User Story 4 (P4)**: Depends on US1 for `requestId`; `chat.trace` lines follow US2 events
- **User Story 5 (P5)**: Depends on US1–US4 being implemented

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Store before HTTP persistence
- Persistence before GET
- Core implementation before integration
- Story complete before moving to next priority

### Parallel Opportunities

- Setup tasks T002–T009 marked [P] can run in parallel after T001 starts the obs folder, or together once files are distinct
- Foundational T010 and T011 can proceed in parallel (memory vs sqlite) after T003
- US1 tests T017–T021 in parallel
- US2 store tests T028–T031 in parallel; HTTP tests T032–T034 after `withServer` injects the store
- US3 tests T040–T043 in parallel
- US4 tests T048–T052 in parallel
- US5 confirms T056–T058 in parallel
- Polish T060–T061 in parallel

---

## Parallel Example: User Story 1

```bash
Task: "Test POST /chat 200 requestId body and header in src/http/server.test.ts"
Task: "Test two POST /chat calls return distinct requestId in src/http/server.test.ts"
Task: "Test POST /chat errors include requestId in src/http/server.test.ts"
Task: "Test inbound x-request-id is ignored in src/http/server.test.ts"
Task: "Test invalid JSON still returns requestId in src/http/server.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test MemoryRequestStore save/get in src/store/memory-request-store.test.ts"
Task: "Test SqliteRequestStore metrics and payload in src/store/sqlite-request-store.test.ts"
Task: "Test SqliteRequestStore reopen temp file in src/store/sqlite-request-store.test.ts"
Task: "Test IncompleteTraceEventError on missing node in src/store/sqlite-request-store.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test GET /requests/:id 200 ordered trace in src/http/server.test.ts"
Task: "Test GET /requests/:id 404 in src/http/server.test.ts"
Task: "Test GET /requests/:id blank id 400 in src/http/server.test.ts"
Task: "Test GET /requests/:id failed chat record in src/http/server.test.ts"
```

## Parallel Example: User Story 4

```bash
Task: "Test logEvent one JSON line in src/obs/logger.test.ts"
Task: "Test logEvent omits payload fields in src/obs/logger.test.ts"
Task: "Test POST /chat emits chat.trace lines in src/http/server.test.ts"
Task: "Test chat logs omit message and answer in src/http/server.test.ts"
```

## Parallel Example: User Story 5

```bash
Task: "Confirm server.test.ts coverage of requestId, GET, and logs"
Task: "Confirm sqlite-request-store.test.ts uses :memory: or temp file"
Task: "Confirm logger.test.ts asserts metadata-only JSON lines"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: `POST /chat` devolve o mesmo `requestId` no corpo e no cabeçalho
5. US2–US5 fecham persistência, GET, logs e suíte

### Incremental Delivery

1. Setup + Foundational → tipos, stores, injeção
2. US1 → `requestId` no `/chat` (MVP)
3. US2 → `requests` + `trace_events`
4. US3 → `GET /requests/:id`
5. US4 → logs JSON só com metadados
6. US5 → suíte fake sem LLM remoto
7. Polish → README + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. US1 on `src/http/server.ts`
3. After US1:
   - Dev A: US2 store + persistência HTTP
   - Dev B: US4 logger (depois de `requestId`; `chat.trace` espera US2)
4. US3 after US2
5. US5 and Polish after US3 and US4

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Testes HTTP injetam `MemoryRequestStore`; testes de store usam `:memory:` ou arquivo temp; nunca ler `.env`
- Total: 63 tasks (T001–T063)
