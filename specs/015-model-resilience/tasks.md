# Tasks: Resiliência de Modelo

**Input**: Design documents from `/specs/015-model-resilience/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-017, FR-018, US5 e constitution princípio 5 exigem fábrica e `/chat` testados com runnables fake.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto da fábrica, ALS, erro de domínio, tipos e `.env.example`, sem ligar ainda o retry no `/chat`

- [X] T001 Create `src/llm/models.ts` exporting placeholder `createModel` and `ResilientChatModel` per `contracts/models.md` citing `data-model.md` `ResilientChatModel.invoke`, `ResilientChatModel.withStructuredOutput`, and `ResilientChatModel.bindTools`
- [X] T002 [P] Create `src/llm/models.test.ts` importing `node:test` / `node:assert/strict`
- [X] T003 [P] Create `src/llm/turn-context.ts` with placeholder `runWithModelTurn` and `currentModelTurn` citing `data-model.md` `ModelTurnUsage.fallbackUsed`, `ModelTurnUsage.fallbackNode`, and `ModelTurnUsage.modelUsed`
- [X] T004 [P] Add `ModelUnavailableError` in `src/domain/errors.ts` citing `data-model.md` `ModelUnavailableError.name` and `ModelUnavailableError.message`
- [X] T005 [P] Extend `TraceEventType` with `"fallback"`, add optional `from` / `to` on `TraceEvent`, and add `modelUsed` on `ChatMetrics` in `src/domain/types.ts` citing `data-model.md` `TraceEvent.type`, `TraceEvent.from`, `TraceEvent.to`, `TraceEvent.node`, `FallbackEvent.type`, and `ChatMetrics.modelUsed`
- [X] T006 [P] Add `OPENROUTER_MODEL_FALLBACK=` to `.env.example` citing `data-model.md` `LlmConfig.OPENROUTER_MODEL_FALLBACK`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Config da reserva, reexport da fábrica antiga, tipo `modelFactory` e ALS — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T007 Make `createModel` in `src/llm/models.ts` throw `ConfigError` when `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, or `OPENROUTER_MODEL_FALLBACK` is missing or empty citing `data-model.md` `LlmConfig.OPENROUTER_MODEL_FALLBACK`, `PrimaryModel.id`, and `FallbackModel.id`
- [X] T008 Re-export `createModel` from `src/llm/models.ts` in `src/llm/factory.ts` per `contracts/models.md`
- [X] T009 Change `modelFactory` from `() => ChatOpenAI` to `() => ResilientChatModel` in `src/strategies/react.ts`, `src/strategies/plan-execute.ts`, `src/strategies/reflect.ts`, `src/agents/production-graph.ts`, `src/context/summarizer.ts`, and `src/memory/learning-reflector.ts` citing `data-model.md` `ResilientChatModel.invoke`, `ResilientChatModel.withStructuredOutput`, and `ResilientChatModel.bindTools`
- [X] T010 Point production imports of `createModel` to `src/llm/models.ts` in `src/index.ts`, `src/http/server.ts`, `src/strategies/react.ts`, `src/strategies/plan-execute.ts`, `src/arena.ts`, and `src/bench.ts`
- [X] T011 Implement `runWithModelTurn`, `currentModelTurn`, `recordPrimarySuccess`, and `recordFallbackSuccess` in `src/llm/turn-context.ts` citing `data-model.md` `ModelTurnUsage.fallbackUsed`, `ModelTurnUsage.fallbackNode`, and `ModelTurnUsage.modelUsed`
- [X] T012 Run `npm run typecheck` to confirm foundational types in `src/llm/models.ts`, `src/llm/turn-context.ts`, `src/domain/types.ts`, `src/domain/errors.ts`, and the updated `modelFactory` signatures

**Checkpoint**: Foundation ready — tipos, config e ALS existem; o principal ainda não aplica `withRetry`

---

## Phase 3: User Story 1 — Plantonista Recebe Resposta Mesmo com Falha Transitória do Modelo Principal (Priority: P1) 🎯 MVP

**Goal**: O principal falha de forma transitória, a fábrica tenta de novo o mesmo modelo e o plantonista recebe a resposta sem acionar a reserva.

**Independent Test**: Runnable principal fake que falha uma vez e depois responde; assertar sucesso e que a reserva não foi chamada.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T013 [P] [US1] Test injected primary fake that fails once then succeeds returns the answer and never calls the fallback fake in `src/llm/models.test.ts` (SC-001 / FR-004) citing `data-model.md` `PrimaryModel.retryAttempts` and `ResilientChatModel.invoke`
- [X] T014 [P] [US1] Test injected primary fake that succeeds on the first call never invokes the fallback fake in `src/llm/models.test.ts` (US1 cenário 2 / FR-006) citing `data-model.md` `PrimaryModel.id` and `FallbackModel.id`
- [X] T015 [P] [US1] Test `withStructuredOutput` and `bindTools` keep retry-on-primary before fallback in `src/llm/models.test.ts` (US1 cenário 3 / FR-004) citing `data-model.md` `ResilientChatModel.withStructuredOutput`, `ResilientChatModel.bindTools`, and `PrimaryModel.retryAttempts`
- [X] T016 [P] [US1] Test production `ChatOpenAI` construction uses `maxRetries: 0` for primary and fallback in `src/llm/models.test.ts` citing `data-model.md` `PrimaryModel.maxRetries` and `FallbackModel.maxRetries`

### Implementation for User Story 1

- [X] T017 [US1] Build primary and fallback `ChatOpenAI` with temperature 0, OpenRouter base URL, and `maxRetries: 0` in `src/llm/models.ts` citing `data-model.md` `PrimaryModel.id`, `PrimaryModel.maxRetries`, `FallbackModel.id`, and `FallbackModel.maxRetries`
- [X] T018 [US1] Apply `withRetry({ stopAfterAttempt: 3 })` on the primary runnable for `invoke`, `withStructuredOutput`, and `bindTools` in `src/llm/models.ts` citing `data-model.md` `PrimaryModel.retryAttempts`, `ResilientChatModel.invoke`, `ResilientChatModel.withStructuredOutput`, and `ResilientChatModel.bindTools`
- [X] T019 [US1] Keep the fallback unused while the primary retry still succeeds in `src/llm/models.ts` citing `data-model.md` `FallbackModel.id` and `PrimaryModel.retryAttempts`
- [X] T020 [US1] Allow injecting fake primary/fallback runnables into the factory used by `src/llm/models.test.ts` without network per `contracts/models.md`
- [X] T021 [US1] Run US1 cases in `src/llm/models.test.ts` via `npm test` until green

**Checkpoint**: MVP — falha transitória do principal é retentada; a reserva ainda não precisa atender o turno

---

## Phase 4: User Story 2 — Plantonista Continua Atendido Quando o Modelo Principal Esgota as Tentativas (Priority: P2)

**Goal**: Depois de esgotar o retry do principal, a única reserva atende e o plantonista recebe a resposta sem reenviar o pedido.

**Independent Test**: Principal fake que sempre falha e reserva fake que responde; assertar sucesso pela reserva.

### Tests for User Story 2 ⚠️

- [X] T022 [P] [US2] Test primary fake that always fails then fallback fake succeeds in `src/llm/models.test.ts` (SC-002 / FR-005) citing `data-model.md` `PrimaryModel.retryAttempts`, `FallbackModel.id`, and `ResilientChatModel.invoke`
- [X] T023 [P] [US2] Test `withFallbacks` receives a single-element list with the reserve runnable in `src/llm/models.test.ts` (US2 cenário 2 / FR-005) citing `data-model.md` `FallbackModel.id`
- [X] T024 [P] [US2] Test fallback is not wrapped in its own `withRetry` in `src/llm/models.test.ts` citing `data-model.md` `FallbackModel.id` and `PrimaryModel.retryAttempts`
- [X] T025 [P] [US2] Test `withStructuredOutput` and `bindTools` use the reserve after primary retry exhaustion in `src/llm/models.test.ts` citing `data-model.md` `ResilientChatModel.withStructuredOutput` and `ResilientChatModel.bindTools`

### Implementation for User Story 2

- [X] T026 [US2] Chain `withFallbacks([reserva])` after the primary retry for `invoke`, `withStructuredOutput`, and `bindTools` in `src/llm/models.ts` citing `data-model.md` `FallbackModel.id`, `ResilientChatModel.invoke`, `ResilientChatModel.withStructuredOutput`, and `ResilientChatModel.bindTools`
- [X] T027 [US2] Mark reserve success through a `RunnableLambda` wrapper in `src/llm/models.ts` that calls `recordFallbackSuccess` from `src/llm/turn-context.ts` citing `data-model.md` `ModelTurnUsage.fallbackUsed` and `FallbackModel.id`
- [X] T028 [US2] Record primary success with `recordPrimarySuccess` in `src/llm/models.ts` citing `data-model.md` `ModelTurnUsage.modelUsed` and `PrimaryModel.id`
- [X] T029 [US2] Run US2 cases in `src/llm/models.test.ts` via `npm test` until green

**Checkpoint**: Principal esgotado → reserva atende; o `/chat` ainda não expõe o evento nem `modelUsed`

---

## Phase 5: User Story 3 — O Trace e as Métricas Mostram Qual Modelo Atendeu o Turno (Priority: P3)

**Goal**: Todo `200` traz `metrics.modelUsed`. Se a reserva atendeu, o `trace` traz um evento `fallback` com `node`.

**Independent Test**: Um turno só com principal e outro só com reserva; assertar `modelUsed` nos dois e `fallback` só no segundo.

### Tests for User Story 3 ⚠️

- [X] T030 [P] [US3] Test `POST /chat` `200` includes `metrics.modelUsed` equal to the primary id when only the primary answered in `src/http/server.test.ts` (SC-003 / FR-011 / FR-012) citing `data-model.md` `ChatMetrics.modelUsed` and `PrimaryModel.id`
- [X] T031 [P] [US3] Test `POST /chat` `200` includes one `type: "fallback"` event and `metrics.modelUsed` equal to the fallback id when the reserve answered in `src/http/server.test.ts` (SC-004 / FR-009 / FR-013) citing `data-model.md` `FallbackEvent.type`, `FallbackEvent.content`, `FallbackEvent.from`, `FallbackEvent.to`, `FallbackEvent.node`, and `ChatMetrics.modelUsed`
- [X] T032 [P] [US3] Test fallback event `node` matches the first node whose call the reserve served in `src/http/server.test.ts` (US3 cenário 3 / FR-010) citing `data-model.md` `FallbackEvent.node` and `ModelTurnUsage.fallbackNode`
- [X] T033 [P] [US3] Test successful primary retry does not emit `fallback` in `src/http/server.test.ts` citing `data-model.md` `ModelTurnUsage.fallbackUsed` and `FallbackEvent.type`
- [X] T034 [P] [US3] Test summarizer or router fallback still emits `fallback` while `modelUsed` stays the answering model in `src/http/server.test.ts` citing `data-model.md` `ModelTurnUsage.fallbackUsed`, `ModelTurnUsage.modelUsed`, and `ChatMetrics.modelUsed`

### Implementation for User Story 3

- [X] T035 [US3] Wrap summarize + `graph.run` in `runWithModelTurn` in `src/http/run-chat.ts` citing `data-model.md` `ModelTurnUsage.fallbackUsed` and `ModelTurnUsage.modelUsed`
- [X] T036 [US3] Stamp the current graph node into the ALS before router, strategy, and summarizer calls in `src/http/run-chat.ts` and `src/agents/production-graph.ts` citing `data-model.md` `ModelTurnUsage.fallbackNode` and `TraceEvent.node`
- [X] T037 [US3] Append at most one fallback event after `route` in `src/http/run-chat.ts` citing `data-model.md` `FallbackEvent.type`, `FallbackEvent.content`, `FallbackEvent.from`, `FallbackEvent.to`, and `FallbackEvent.node`
- [X] T038 [US3] Set `metrics.modelUsed` from `ModelTurnUsage.modelUsed` on every `200` in `src/http/run-chat.ts` citing `data-model.md` `ChatMetrics.modelUsed` and `ModelTurnUsage.modelUsed`
- [X] T039 [US3] Extend `metricsOf` in `src/http/server.test.ts` to read `modelUsed` citing `data-model.md` `ChatMetrics.modelUsed`
- [X] T040 [US3] Run US3 cases in `src/http/server.test.ts` and `src/llm/models.test.ts` via `npm test` until green

**Checkpoint**: Auditoria do turno — `fallback` e `modelUsed` visíveis no `200`

---

## Phase 6: User Story 4 — Plantonista Recebe Indisponibilidade Clara Quando Nenhum Modelo Funciona (Priority: P4)

**Goal**: Falha total dos modelos vira `503` `model_unavailable`; o turno não é gravado; `504`/`400`/`422` permanecem.

**Independent Test**: Principal e reserva fakes que sempre falham; `POST /chat` → `503`; conversa sem o turno.

### Tests for User Story 4 ⚠️

- [X] T041 [P] [US4] Test factory throws `ModelUnavailableError` when primary retry and fallback both fail in `src/llm/models.test.ts` (FR-014) citing `data-model.md` `ModelUnavailableError.name` and `ModelUnavailableError.message`
- [X] T042 [P] [US4] Test `POST /chat` returns `503` `{ "error": "model_unavailable" }` without `answer` when both models fail in `src/http/server.test.ts` (SC-005 / FR-014) citing `data-model.md` `ModelUnavailableError.name`
- [X] T043 [P] [US4] Test conversation messages are unchanged after `503` in `src/http/server.test.ts` (US4 cenário 2 / FR-014)
- [X] T044 [P] [US4] Test timeout remains `504` and invalid body remains `400` in `src/http/server.test.ts` (US4 cenário 3 / FR-015)
- [X] T045 [P] [US4] Test `createModel` / `assertLlmConfig` throw `ConfigError` without `OPENROUTER_MODEL_FALLBACK` in `src/llm/models.test.ts` (SC-006 / FR-002) citing `data-model.md` `LlmConfig.OPENROUTER_MODEL_FALLBACK`
- [X] T046 [P] [US4] Test planner, critic, router, and summarizer rethrow `ModelUnavailableError` instead of degrading in `src/strategies/plan-execute.ts`, `src/strategies/reflect.ts`, `src/agents/production-graph.ts`, and `src/http/run-chat.ts` via focused tests in `src/llm/models.test.ts` or the existing strategy/HTTP tests citing `data-model.md` `ModelUnavailableError.name`

### Implementation for User Story 4

- [X] T047 [US4] Throw `ModelUnavailableError` from `src/llm/models.ts` when `withFallbacks` exhausts the reserve citing `data-model.md` `ModelUnavailableError.name` and `ModelUnavailableError.message`
- [X] T048 [US4] Map `ModelUnavailableError` to `503` `{ "error": "model_unavailable" }` in `src/http/server.ts` citing `data-model.md` `ModelUnavailableError.name`
- [X] T049 [US4] Rethrow `ModelUnavailableError` from `createLlmRouter` in `src/agents/production-graph.ts` instead of wrapping it as `InvalidRouteDecisionError` citing `data-model.md` `ModelUnavailableError.name`
- [X] T050 [US4] Rethrow `ModelUnavailableError` from planner and replanner catches in `src/strategies/plan-execute.ts` citing `data-model.md` `ModelUnavailableError.name`
- [X] T051 [US4] Rethrow `ModelUnavailableError` from `createLLMCritic` in `src/strategies/reflect.ts` citing `data-model.md` `ModelUnavailableError.name`
- [X] T052 [US4] Rethrow `ModelUnavailableError` from `summarizeBatch` in `src/http/run-chat.ts` so a total model failure is not treated as a skipped summary citing `data-model.md` `ModelUnavailableError.name`
- [X] T053 [US4] Require `OPENROUTER_MODEL_FALLBACK` in `assertLlmConfig` in `src/index.ts` and in the env checks of `src/arena.ts` and `src/bench.ts` citing `data-model.md` `LlmConfig.OPENROUTER_MODEL_FALLBACK`
- [X] T054 [US4] Keep post-`200` distillation failures from changing the already sent status in `src/http/run-chat.ts` and `src/memory/learning-reflector.ts` citing `data-model.md` `ModelUnavailableError.name`
- [X] T055 [US4] Run US4 cases in `src/http/server.test.ts` and `src/llm/models.test.ts` via `npm test` until green

**Checkpoint**: Falha total → `503`; turno não gravado

---

## Phase 7: User Story 5 — Desenvolvedor Valida a Resiliência Sem Rede de Modelo (Priority: P5)

**Goal**: A suíte cobre retry, fallback, `fallback`, `modelUsed`, `503` e config, sem provedor remoto.

**Independent Test**: `npm test` e `npm run typecheck` verdes; nenhum teste chama OpenRouter.

### Tests for User Story 5 ⚠️

- [X] T056 [P] [US5] Confirm `src/llm/models.test.ts` covers retry, fallback, `ConfigError`, and `ModelUnavailableError` without network (SC-007 / FR-017) citing `data-model.md` `PrimaryModel.retryAttempts`, `FallbackModel.id`, `LlmConfig.OPENROUTER_MODEL_FALLBACK`, and `ModelUnavailableError.name`
- [X] T057 [P] [US5] Confirm `src/http/server.test.ts` covers `modelUsed`, evento `fallback`, `503`, and non-persistence of the failed turn with fakes (SC-007 / FR-017) citing `data-model.md` `ChatMetrics.modelUsed` and `FallbackEvent.type`
- [X] T058 [P] [US5] Confirm existing `400` / `404` / `422` / `504` / `invalid_route` cases in `src/http/server.test.ts` still skip or outrank `503` (FR-015)

### Implementation for User Story 5

- [X] T059 [US5] Keep HTTP tests that inject fake strategies/graphs independent of `OPENROUTER_MODEL_FALLBACK` in `src/http/server.test.ts` per spec edge cases
- [X] T060 [US5] Run `npm test` and `npm run typecheck` and fix remaining failures in `src/llm/models.ts`, `src/http/run-chat.ts`, `src/http/server.ts`, and related tests (FR-018)

**Checkpoint**: Suíte fake verde; SC-001–SC-007 observáveis

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Documentação, memória do projeto e validação do quickstart

- [X] T061 [P] Update `README.md` factory path to `src/llm/models.ts`, list `OPENROUTER_MODEL_FALLBACK`, and mention evento `fallback` / `metrics.modelUsed` / `503`
- [X] T062 [P] Update `.cursor/rules/opspilot.mdc` so `llm/models.ts` is the factory, `OPENROUTER_MODEL_FALLBACK` is required, and the vigente plan is `specs/015-model-resilience/plan.md`
- [X] T063 Run the automated scenarios in `specs/015-model-resilience/quickstart.md` via `npm test` and `npm run typecheck`
- [X] T064 Leave `src/mcp/server.ts` unchanged and confirm MCP still starts without OpenRouter model variables

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — can start immediately
- **Foundational (Phase 2)**: Depends on Setup — BLOCKS all user stories
- **User Stories (Phase 3+)**: All depend on Foundational
  - US1 is the MVP (retry no principal)
  - US2 depends on US1 (`withRetry` precisa existir antes de `withFallbacks`)
  - US3 depends on US2 (o evento `fallback` só existe depois da reserva atender)
  - US4 depends on US2 (falha total só existe depois da cadeia principal+reserva)
  - US5 depends on US1–US4
- **Polish (Phase 8)**: Depends on US5

### User Story Dependencies

- **User Story 1 (P1)**: After Foundational — no story dependency
- **User Story 2 (P2)**: After US1 — independently testable at factory level
- **User Story 3 (P3)**: After US2 — HTTP observability
- **User Story 4 (P4)**: After US2 — can proceed in parallel with US3 after US2
- **User Story 5 (P5)**: After US1–US4

### Within Each User Story

- Tests MUST be written and FAIL before implementation
- Factory before HTTP
- Domain error before HTTP mapping
- Story complete before moving to next priority, except US3 ∥ US4 after US2

### Parallel Opportunities

- T002–T006 in Setup
- T013–T016, T022–T025, T030–T034, T041–T046, T056–T058 as test batches
- After US2: US3 (`run-chat` / HTTP) and US4 (`server` 503 + rethrows) can overlap if they do not edit the same lines of `run-chat.ts` at once
- T061 and T062 in Polish

---

## Parallel Example: User Story 1

```bash
Task: "Test injected primary fake that fails once then succeeds in src/llm/models.test.ts"
Task: "Test injected primary fake that succeeds on the first call in src/llm/models.test.ts"
Task: "Test withStructuredOutput and bindTools keep retry-on-primary in src/llm/models.test.ts"
Task: "Test ChatOpenAI construction uses maxRetries: 0 in src/llm/models.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test primary always fails then fallback succeeds in src/llm/models.test.ts"
Task: "Test withFallbacks receives a single-element list in src/llm/models.test.ts"
Task: "Test fallback is not wrapped in its own withRetry in src/llm/models.test.ts"
Task: "Test structured output and bindTools use the reserve in src/llm/models.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test POST /chat 200 modelUsed primary in src/http/server.test.ts"
Task: "Test POST /chat fallback event and modelUsed reserve in src/http/server.test.ts"
Task: "Test fallback event node in src/http/server.test.ts"
Task: "Test primary retry does not emit fallback in src/http/server.test.ts"
```

## Parallel Example: User Story 4

```bash
Task: "Test factory throws ModelUnavailableError in src/llm/models.test.ts"
Task: "Test POST /chat 503 model_unavailable in src/http/server.test.ts"
Task: "Test conversation unchanged after 503 in src/http/server.test.ts"
Task: "Test timeout remains 504 in src/http/server.test.ts"
Task: "Test ConfigError without OPENROUTER_MODEL_FALLBACK in src/llm/models.test.ts"
```

## Parallel Example: User Story 5

```bash
Task: "Confirm models.test.ts coverage without network"
Task: "Confirm server.test.ts coverage of modelUsed, fallback, and 503"
Task: "Confirm 400/404/422/504/invalid_route still outrank 503"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: principal fake falha uma vez e responde; reserva não é chamada
5. US2–US5 fecham contingência, auditoria, `503` e suíte

### Incremental Delivery

1. Setup + Foundational → tipos, config, ALS
2. US1 → retry no principal (MVP)
3. US2 → `withFallbacks([reserva])`
4. US3 → evento `fallback` e `metrics.modelUsed`
5. US4 → `503` e bootstrap da reserva
6. US5 → suíte fake sem LLM remoto
7. Polish → README + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. US1 then US2 on the factory (`src/llm/models.ts`)
3. After US2:
   - Dev A: US3 (`run-chat` / trace / metrics)
   - Dev B: US4 (`503` / rethrows / bootstrap)
4. US5 and Polish after US3 and US4

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- `createReactAgent` continua recebendo objeto com `bindTools`
- Testes da fábrica injetam runnables fake; testes HTTP com estratégia fake não exigem `OPENROUTER_MODEL_FALLBACK`
- Total: 64 tasks (T001–T064)
