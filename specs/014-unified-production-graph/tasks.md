# Tasks: Grafo Unificado de Produção

**Input**: Design documents from `/specs/014-unified-production-graph/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-016, FR-017, US5 e constitution princípio 5 exigem grafo e `/chat` testados com router fake e estratégias fake.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto do grafo, tipos e erro de rota, sem ligar ainda o `/chat`

- [X] T001 Create `src/agents/production-graph.ts` exporting placeholder `createProductionGraph`, `PRODUCTION_ROUTES`, `RouterFn`, and `routeDecisionSchema` per `contracts/production-graph.md` and `contracts/router.md` citing `data-model.md` `GraphNode.id`, `ProductionRoute.name`, and `ProductionGraphState.message`
- [X] T002 [P] Create `src/agents/production-graph.test.ts` importing `node:test` / `node:assert/strict`
- [X] T003 [P] Add `InvalidRouteDecisionError` in `src/domain/errors.ts` per `contracts/router.md`
- [X] T004 [P] Extend `TraceEventType` with `"route"` and add optional `node`, `route`, `reason`, and `override` on `TraceEvent` in `src/domain/types.ts` citing `data-model.md` `TraceEvent.type`, `TraceEvent.node`, `TraceEvent.route`, `TraceEvent.reason`, and `TraceEvent.override`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema HTTP, estado do grafo, deps do app e helper de carimbo — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T005 Make `strategy` optional without default `"react"` in `src/http/chat-schema.ts`; keep empty string invalid citing `data-model.md` `ChatRequest.strategy` and `ProductionRoute.name`
- [X] T006 Define `ProductionGraphState` fields and `ProductionGraphInput` in `src/agents/production-graph.ts` citing `data-model.md` `ProductionGraphState.memories`, `ProductionGraphState.summary`, `ProductionGraphState.window`, `ProductionGraphState.message`, `ProductionGraphState.assembled`, `ProductionGraphState.override`, `ProductionGraphState.reflect`, `ProductionGraphState.decision`, and `ProductionGraphState.result`
- [X] T007 Add `stampNode` helper in `src/agents/production-graph.ts` that copies a strategy trace and sets `TraceEvent.node` citing `data-model.md` `TraceEvent.node` and `GraphNode.id`
- [X] T008 Extend `ChatAppDeps` in `src/http/server.ts` with optional `router?: RouterFn` and keep `registry` for the three strategy bases citing `data-model.md` `ProductionRoute.name`
- [X] T009 Default `withServer` in `src/http/server.test.ts` to a fake `RouterFn` `{ route: "react", reason: "teste" }` so omitted `strategy` still hits the fake `react` citing `data-model.md` `RouteDecision.route` and `RouteDecision.reason`
- [X] T010 Run `npm run typecheck` to confirm foundational types in `src/agents/production-graph.ts`, `src/domain/types.ts`, `src/http/chat-schema.ts`, and `src/http/server.ts`

**Checkpoint**: Foundation ready — tipos, schema e esqueleto existem; `/chat` ainda não percorre o grafo

---

## Phase 3: User Story 1 — Plantonista Envia o Pedido e o Copiloto Escolhe o Caminho (Priority: P1) 🎯 MVP

**Goal**: Sem `strategy`, o grafo monta o contexto, o roteador escolhe uma das três estratégias, só essa estratégia roda e o cliente recebe `200` com `answer`, `trace` e `metrics`.

**Independent Test**: Router fake e estratégias fake; `POST /chat` só com `message`; assertar prompt montado, uma única estratégia chamada e `200`.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T011 [P] [US1] Test `createProductionGraph` with omitted strategy runs `context` → fake router → only the chosen fake strategy and returns `answer` / `trace` / `metrics` in `src/agents/production-graph.test.ts` (SC-001 / FR-002) citing `data-model.md` `ProductionGraphState.assembled`, `ProductionGraphState.decision`, `ProductionGraphState.result`, and `ProductionRoute.name`
- [X] T012 [P] [US1] Test router fake choosing `react`, `plan-and-execute`, or `reflect` invokes only that strategy fake in `src/agents/production-graph.test.ts` (SC-002 / FR-002) citing `data-model.md` `RouteDecision.route` and `ProductionRoute.name`
- [X] T013 [P] [US1] Test the `context` node delivers `buildContext` input (013 budgets) to the chosen strategy in `src/agents/production-graph.test.ts` (US1 cenário 3 / FR-003) citing `data-model.md` `ProductionGraphState.assembled`, `ProductionGraphState.memories`, `ProductionGraphState.summary`, `ProductionGraphState.window`, and `ProductionGraphState.message`
- [X] T014 [P] [US1] Test `POST /chat` with only `message` returns `200` `{ conversationId, answer, trace, metrics }` in `src/http/server.test.ts` (SC-001 / FR-009) citing `data-model.md` `ChatRequest.strategy` and `ChatMetrics.llmCalls`
- [X] T015 [P] [US1] Update the existing omitted-strategy case in `src/http/server.test.ts` so it no longer expects Zod default `react` and instead relies on the default fake router citing `data-model.md` `ChatRequest.strategy` and `RouteDecision.route`

### Implementation for User Story 1

- [X] T016 [US1] Implement `StateGraph` nodes `context`, `router`, `react`, `plan-and-execute`, `reflect`, and `response` with flow context → router → one strategy → response in `src/agents/production-graph.ts` citing `data-model.md` `GraphNode.id`, `ProductionGraphState.assembled`, `ProductionGraphState.decision`, and `ProductionGraphState.result`
- [X] T017 [US1] Make the `context` node call `buildContext` and store `AssembledPrompt` in `src/agents/production-graph.ts` citing `data-model.md` `ProductionGraphState.assembled` and `ProductionGraphState.message`
- [X] T018 [US1] Make omitted `strategy` call injected `RouterFn` and branch to exactly one strategy node in `src/agents/production-graph.ts` citing `data-model.md` `RouteDecision.route`, `ProductionGraphState.override`, and `ProductionRoute.name`
- [X] T019 [US1] Implement the `reflect` node as `withReflection` over registry `react` in `src/agents/production-graph.ts` citing `data-model.md` `ProductionRoute.name` and `ProductionGraphState.reflect`
- [X] T020 [US1] Change `runChat` in `src/http/run-chat.ts` to collect 012/009 sources and call `graph.run` instead of a pre-resolved `ReasoningStrategy` citing `data-model.md` `ProductionGraphState.memories`, `ProductionGraphState.summary`, `ProductionGraphState.window`, and `ProductionGraphState.message`
- [X] T021 [US1] Stop resolving a default strategy in `src/http/server.ts`; pass optional `strategy` and `reflect` into `runChat` citing `data-model.md` `ChatRequest.strategy` and `ProductionGraphState.reflect`
- [X] T022 [US1] Wire `createProductionGraph` with registry strategies and router in `src/index.ts` and `src/http/server.ts` citing `data-model.md` `ProductionRoute.name`
- [X] T023 [US1] Keep `ReasoningStrategy.run(input: string)` unchanged in `src/domain/types.ts` citing `data-model.md` `ProductionGraphState.assembled`
- [X] T024 [US1] Run US1 cases in `src/agents/production-graph.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — `POST /chat` sem `strategy` percorre o grafo e responde

---

## Phase 4: User Story 2 — O Trace Mostra a Rota e o Nó de Cada Passo (Priority: P2)

**Goal**: Todo `200` traz um evento `route` com rota e motivo. Todo evento do trace HTTP tem `node`.

**Independent Test**: Router fake com rota e motivo conhecidos; assertar evento `route` e `node` em cada evento, inclusive `summarize`.

### Tests for User Story 2 ⚠️

- [X] T025 [P] [US2] Test successful graph run emits exactly one `type: "route"` event with `route`, `reason`, `content`, and `node: "router"` in `src/agents/production-graph.test.ts` (SC-003 / FR-007) citing `data-model.md` `TraceEvent.type`, `TraceEvent.content`, `TraceEvent.node`, `TraceEvent.route`, `TraceEvent.reason`, and `TraceEvent.override`
- [X] T026 [P] [US2] Test every event in a successful graph trace has `node` matching the producing node in `src/agents/production-graph.test.ts` (SC-004 / FR-008) citing `data-model.md` `TraceEvent.node` and `GraphNode.id`
- [X] T027 [P] [US2] Test `POST /chat` `200` trace events all include `node` and a single `route` event in `src/http/server.test.ts` (SC-003 / SC-004) citing `data-model.md` `TraceEvent.node` and `TraceEvent.type`
- [X] T028 [P] [US2] Test a 012 summarize turn prefixes `summarize` with `node: "context"` in `src/http/server.test.ts` citing `data-model.md` `TraceEvent.node` and `TraceEvent.type`

### Implementation for User Story 2

- [X] T029 [US2] Emit the `route` event from the `response` node in `src/agents/production-graph.ts` using `RouteDecision` or `RouteOverride` citing `data-model.md` `TraceEvent.type`, `TraceEvent.content`, `TraceEvent.route`, `TraceEvent.reason`, `TraceEvent.override`, `RouteDecision.route`, and `RouteDecision.reason`
- [X] T030 [US2] Stamp strategy events with the visited node (`react` / `plan-and-execute` / `reflect`) in `src/agents/production-graph.ts` citing `data-model.md` `TraceEvent.node` and `GraphNode.id`
- [X] T031 [US2] Prefix persisted summarize events with `node: "context"` in `src/http/run-chat.ts` citing `data-model.md` `TraceEvent.node` and `TraceEvent.type`
- [X] T032 [US2] Run US2 cases in `src/agents/production-graph.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Trace HTTP auditável com `route` e `node`

---

## Phase 5: User Story 3 — Cliente Força a Estratégia e o Trace Registra o Override (Priority: P3)

**Goal**: `strategy` válido prevalece; o roteador não chama o modelo; o evento `route` marca override. Nome inválido continua `422`.

**Independent Test**: Enviar `strategy` explícito com router fake que escolheria outra rota; assertar a estratégia pedida, router não chamado e `override: true`.

### Tests for User Story 3 ⚠️

- [X] T033 [P] [US3] Test `strategy: "plan-and-execute"` runs that node, skips `RouterFn`, and sets `route.override === true` with reason `override do cliente` in `src/agents/production-graph.test.ts` (SC-005 / FR-010 / FR-015) citing `data-model.md` `RouteOverride.route`, `RouteOverride.reason`, `RouteOverride.override`, `TraceEvent.override`, and `ProductionGraphState.override`
- [X] T034 [P] [US3] Test `POST /chat` with valid `strategy` returns override `route` event and does not follow the fake router choice in `src/http/server.test.ts` (SC-005) citing `data-model.md` `ChatRequest.strategy`, `RouteOverride.route`, and `TraceEvent.override`
- [X] T035 [P] [US3] Test `strategy: "nope"` and `strategy: "reflect:react"` return `422` and run neither graph nor strategies in `src/http/server.test.ts` (SC-006 / FR-011) citing `data-model.md` `ChatRequest.strategy` and `ProductionRoute.name`
- [X] T036 [P] [US3] Test `strategy: ""` returns `400` in `src/http/server.test.ts` citing `data-model.md` `ChatRequest.strategy`
- [X] T037 [P] [US3] Test `strategy: "reflect"` runs the `reflect` node and `reflect: true` does not wrap it twice in `src/http/server.test.ts` citing `data-model.md` `ProductionRoute.name` and `ProductionGraphState.reflect`

### Implementation for User Story 3

- [X] T038 [US3] Honor `ProductionGraphState.override` in the `router` node without calling `RouterFn` in `src/agents/production-graph.ts` citing `data-model.md` `RouteOverride.route`, `RouteOverride.reason`, `RouteOverride.override`, and `ProductionGraphState.override`
- [X] T039 [US3] Reject `strategy` outside `PRODUCTION_ROUTES` with `UnknownStrategyError` in `src/http/server.ts` before `runChat` citing `data-model.md` `ChatRequest.strategy` and `ProductionRoute.name`
- [X] T040 [US3] Apply HTTP `reflect: true` on `react` / `plan-and-execute` nodes and skip a second wrap on the `reflect` node in `src/agents/production-graph.ts` citing `data-model.md` `ProductionGraphState.reflect` and `ProductionRoute.name`
- [X] T041 [US3] Run US3 cases in `src/agents/production-graph.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Override determinístico; `422` preservado para nome desconhecido

---

## Phase 6: User Story 4 — Roteador Decide com Saída Estruturada e Tabela no Prompt (Priority: P4)

**Goal**: Sem override, o roteador devolve `{ route, reason }` via `withStructuredOutput`. O prompt contém a tabela das três rotas. Saída inválida falha sem fallback.

**Independent Test**: Inspecionar prompt do roteador e a decisão parseada; assertar tabela, enum de `route` e `reason` no evento `route`.

### Tests for User Story 4 ⚠️

- [X] T042 [P] [US4] Test `routeDecisionSchema` accepts the three routes with non-empty `reason` and rejects unknown `route` or blank `reason` in `src/agents/production-graph.test.ts` (FR-004 / FR-006) citing `data-model.md` `RouteDecision.route`, `RouteDecision.reason`, and `ProductionRoute.name`
- [X] T043 [P] [US4] Test `ROUTER_SYSTEM_PROMPT` (or equivalent) in `src/agents/production-graph.ts` contains the three `RouteTable.rows` mappings in `src/agents/production-graph.test.ts` (SC-007 / FR-005) citing `data-model.md` `RouteTable.rows` and `ProductionRoute.name`
- [X] T044 [P] [US4] Test fake `RouterFn` receives `AssembledPrompt.input` and its `{ route, reason }` appears on the `route` event in `src/agents/production-graph.test.ts` (US4 cenário 3) citing `data-model.md` `RouteDecision.route`, `RouteDecision.reason`, `TraceEvent.route`, and `TraceEvent.reason`
- [X] T045 [P] [US4] Test invalid router output raises `InvalidRouteDecisionError` and `POST /chat` returns `500` `{ error: "invalid_route" }` with no strategy run in `src/agents/production-graph.test.ts` and `src/http/server.test.ts` (FR-006) citing `data-model.md` `RouteDecision.route` and `RouteDecision.reason`
- [X] T046 [P] [US4] Test automatic route adds `1` to `metrics.llmCalls` and router `promptTokens` to `metrics.promptTokens` in `src/http/server.test.ts` (FR-014) citing `data-model.md` `ChatMetrics.llmCalls`, `ChatMetrics.promptTokens`, `ChatMetrics.latencyMs`, and `RouteDecision.promptTokens`

### Implementation for User Story 4

- [X] T047 [US4] Implement `routeDecisionSchema` and `createLlmRouter` with `withStructuredOutput(..., { includeRaw: true })` in `src/agents/production-graph.ts` citing `data-model.md` `RouteDecision.route`, `RouteDecision.reason`, and `RouteDecision.promptTokens`
- [X] T048 [US4] Put `RouteTable.rows` in the router system prompt and pass `AssembledPrompt.input` as the user prompt in `src/agents/production-graph.ts` citing `data-model.md` `RouteTable.rows` and `ProductionGraphState.assembled`
- [X] T049 [US4] Parse router output with `routeDecisionSchema` and throw `InvalidRouteDecisionError` without falling back to `react` in `src/agents/production-graph.ts` citing `data-model.md` `RouteDecision.route` and `RouteDecision.reason`
- [X] T050 [US4] Map `InvalidRouteDecisionError` to `500` `{ error: "invalid_route" }` in `src/http/server.ts` citing `data-model.md` `RouteDecision.route`
- [X] T051 [US4] Add router `llmCalls` and `promptTokens` in the `response` node in `src/agents/production-graph.ts` when the model ran citing `data-model.md` `ChatMetrics.llmCalls`, `ChatMetrics.promptTokens`, and `RouteDecision.promptTokens`
- [X] T052 [US4] Use `createLlmRouter(createModel)` in production bootstrap in `src/index.ts` citing `data-model.md` `RouteDecision.route`
- [X] T053 [US4] Run US4 cases in `src/agents/production-graph.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Roteador estruturado, tabela no prompt, falha sem fallback, custo visível

---

## Phase 7: User Story 5 — Desenvolvedor Valida o Grafo Sem Rede de Modelo (Priority: P5)

**Goal**: A suíte cobre rota automática, três rotas, override, `422`, `route`, `node`, tabela, schema e custo do roteador; `npm test` e `npm run typecheck` verdes; sem LLM remoto.

**Independent Test**: `npm test` no grafo + HTTP fake; nenhuma chamada ao provedor de linguagem.

### Tests for User Story 5 ⚠️

- [X] T054 [P] [US5] Confirm `src/agents/production-graph.test.ts` covers automatic route, three routes, override skip, `route` event, `node` stamp, table prompt, schema rejection, and router metrics (FR-016) citing `data-model.md` `RouteDecision.route`, `RouteOverride.override`, `TraceEvent.node`, `RouteTable.rows`, and `ChatMetrics.llmCalls`
- [X] T055 [P] [US5] Confirm HTTP graph tests in `src/http/server.test.ts` use fake registry strategies and fake `RouterFn` only (no remote LLM) citing `data-model.md` `ChatRequest.strategy` and `TraceEvent.node`
- [X] T056 [P] [US5] Test 400 / 404 / 422 paths in `src/http/server.test.ts` never invoke `createProductionGraph` citing `data-model.md` `ChatRequest.strategy` and `ProductionGraphState.message`
- [X] T057 [P] [US5] Keep timeout `504` covering the whole graph run, including the router, in `src/http/server.test.ts` citing `data-model.md` `ChatMetrics.latencyMs`

### Implementation for User Story 5

- [X] T058 [US5] Keep production `/chat` on `createProductionGraph` in `src/http/run-chat.ts` and `src/index.ts`; tests inject fakes via `src/http/server.test.ts` citing `data-model.md` `ProductionGraphState.result`
- [X] T059 [US5] Confirm `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` still do not import `src/agents/production-graph.ts` citing `data-model.md` `GraphNode.id`
- [X] T060 [US5] Run full `npm test` and `npm run typecheck` until green (FR-017)

**Checkpoint**: Aceite da suíte sem LLM remoto

---

## Phase 8: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, memória do projeto e higiene

- [X] T061 [P] Walk the automated section of `specs/014-unified-production-graph/quickstart.md` and fix gaps in `src/agents/production-graph.ts`, `src/http/run-chat.ts`, and `src/http/server.ts`
- [X] T062 [P] Point `.cursor/rules/opspilot.mdc` SPECKIT block to `specs/014-unified-production-graph/plan.md` and mention `production-graph`, router `{ route, reason }`, evento `route`, campo `node`, and `strategy` opcional
- [X] T063 Update `README.md` chat notes: omitted `strategy` routes automatically; explicit `strategy` is override; trace has `route` and `node`; keep arena/bench/MCP docs in scope
- [X] T064 Final review: no secrets in repo; `run(string)` unchanged in `src/domain/types.ts`; never read `.env` in `src/agents/production-graph.ts`; arena registry in `src/agents/index.ts` still has no HTTP-only `reflect` key citing `data-model.md` `ProductionRoute.name`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP do grafo com rota automática
- **User Story 2 (Phase 4)**: Depends on US1 (o grafo já devolve trace); independently testable with fake router reason
- **User Story 3 (Phase 5)**: Depends on US1/US2 (`route` event exists); override path
- **User Story 4 (Phase 6)**: Depends on US1 router node; LLM router and schema
- **User Story 5 (Phase 7)**: Depends on US1–US4 fakes and harness
- **Polish (Phase 8)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — grafo + `/chat` sem `strategy`
- **US2 (P2)**: After US1 — precisa do trace do grafo para carimbar `route` e `node`
- **US3 (P3)**: After US2 — override reusa o evento `route`
- **US4 (P4)**: After US1 — o nó `router` já existe; acrescenta schema, tabela e LLM
- **US5 (P5)**: Precisa dos fakes e da suíte de US1–US4

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- Tipos e schema antes do `StateGraph`
- Grafo antes de `runChat` / `server`
- Override e LLM router depois do caminho automático mínimo
- `run(string)` das estratégias permanece

### Parallel Opportunities

- T002–T004 in Setup
- T011–T015 US1 tests in parallel
- T025–T028 US2 tests in parallel
- T033–T037 US3 tests in parallel
- T042–T046 US4 tests in parallel
- T054–T057 US5 tests in parallel
- T061–T062 polish in parallel
- After Phase 2: US2/US4 unit tests of the graph can be written while HTTP wiring of US1 proceeds, once `createProductionGraph` exists

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T016–T022):
Task: "Test createProductionGraph omitted strategy runs one fake strategy in src/agents/production-graph.test.ts"
Task: "Test router fake choosing each of the three routes in src/agents/production-graph.test.ts"
Task: "Test context node delivers buildContext input in src/agents/production-graph.test.ts"
Task: "Test POST /chat with only message returns 200 in src/http/server.test.ts"
Task: "Update omitted-strategy default case in src/http/server.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test graph emits one route event in src/agents/production-graph.test.ts"
Task: "Test every graph trace event has node in src/agents/production-graph.test.ts"
Task: "Test POST /chat 200 trace has node and route in src/http/server.test.ts"
Task: "Test summarize event has node context in src/http/server.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test strategy override skips RouterFn in src/agents/production-graph.test.ts"
Task: "Test POST /chat override route event in src/http/server.test.ts"
Task: "Test unknown strategy 422 in src/http/server.test.ts"
Task: "Test empty strategy 400 in src/http/server.test.ts"
Task: "Test strategy reflect does not double-wrap in src/http/server.test.ts"
```

## Parallel Example: User Story 4

```bash
Task: "Test routeDecisionSchema accept/reject in src/agents/production-graph.test.ts"
Task: "Test router prompt contains RouteTable rows in src/agents/production-graph.test.ts"
Task: "Test RouterFn input and route event reason in src/agents/production-graph.test.ts"
Task: "Test invalid router output 500 invalid_route in src/http/server.test.ts"
Task: "Test router llmCalls and promptTokens in src/http/server.test.ts"
```

## Parallel Example: User Story 5

```bash
Task: "Confirm graph unit coverage in src/agents/production-graph.test.ts"
Task: "Confirm HTTP graph tests use fakes in src/http/server.test.ts"
Task: "Test 400/404/422 skip the graph in src/http/server.test.ts"
Task: "Test timeout covers the whole graph in src/http/server.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: `POST /chat` só com `message` percorre o grafo; só a estratégia escolhida roda
5. Demo via `/chat`; `route`/`node`, override, schema e suíte fecham em US2–US5

### Incremental Delivery

1. Setup + Foundational → tipos, schema, esqueleto
2. US1 → grafo com rota automática (MVP)
3. US2 → evento `route` e campo `node`
4. US3 → override e `422`
5. US4 → `withStructuredOutput`, tabela, falha sem fallback, custo
6. US5 → suíte fake sem LLM remoto
7. Polish → quickstart + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`production-graph.ts` + `runChat` / `server`)
   - Dev B: US2 testes de trace depois que T016 existir
3. US3 after US2; US4 after US1; US5 after US1–US4

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Estratégias permanecem `run(input: string)`; o grafo chama o nó escolhido
- Testes HTTP injetam `RouterFn` fake; default `{ route: "react", reason: "teste" }`
- Total: 64 tasks (T001–T064)
