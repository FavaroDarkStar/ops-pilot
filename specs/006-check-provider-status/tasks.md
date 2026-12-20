# Tasks: Status de Provedores Externos

**Input**: Design documents from `/specs/006-check-provider-status/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-011 e US3 exigem testes de sucesso, timeout e resposta inválida com fetch falso, sem rede; constitution princípio 5.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Scaffold da tool nova e do arquivo de testes, sem mudar o catálogo ainda

- [X] T001 Create `src/tools/check-provider-status.ts` exporting placeholder `createCheckProviderStatusTool(fetchFn?: typeof fetch)` per `contracts/tools.md` and research Decisão 2
- [X] T002 [P] Create `src/tools/check-provider-status.test.ts` importing `node:test` / `node:assert/strict`, ready for fake-fetch cases (no real network)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Mapa de provedores, schemas zod e helper de fetch falso que todas as stories usam

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T003 Add provider URL map, input schema, and response schema in `src/tools/check-provider-status.ts` per `contracts/tools.md` citing `data-model.md` `Provider.name`, `Provider.statusUrl`, `ProviderStatus.indicator`, and `ProviderStatus.description`
- [X] T004 [P] Add fake-fetch helper (records URL/call count; returns `Response` or rejects) in `src/tools/check-provider-status.test.ts` so later tests never call the real statuspages
- [X] T005 Run `npm run typecheck` and confirm the scaffold in `src/tools/check-provider-status.ts` compiles under `strict: true`

**Checkpoint**: Foundation ready — schemas e fake fetch disponíveis; catálogo ainda com 5 tools

---

## Phase 3: User Story 1 — Plantonista Distingue Falha Nossa de Falha do Provedor (Priority: P1) 🎯 MVP

**Goal**: `check_provider_status` consulta GitHub (default) ou Cloudflare e devolve uma linha com indicador e descrição; descrição da tool diz quando usar.

**Independent Test**: Invocar `createCheckProviderStatusTool(fakeFetch)` com JSON válido; assertar a linha de sucesso e a URL chamada, sem rede.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T006 [P] [US1] Test default/`github` success: fake 200 + valid JSON → one line with indicator and description; fetch URL is GitHub in `src/tools/check-provider-status.test.ts` (SC-001 / SC-002) citing `data-model.md` `Provider.name`, `Provider.statusUrl`, `ProviderStatus.indicator`, `ProviderStatus.description`, and `ToolResult.text`
- [X] T007 [P] [US1] Test `provider=cloudflare` success: fake 200 + valid JSON → one line for Cloudflare; fetch URL is Cloudflare in `src/tools/check-provider-status.test.ts` (SC-002) citing `data-model.md` `Provider.name`, `Provider.statusUrl`, and `ToolResult.text`
- [X] T008 [P] [US1] Test invalid `provider` fails zod boundary before any fetch in `src/tools/check-provider-status.test.ts` citing `data-model.md` `Provider.name`
- [X] T009 [P] [US1] Test tool `description` mentions external suspicion / “é o nosso ou do provedor?” / dependência fora do ar in `src/tools/check-provider-status.test.ts` (US1 scenario 3)

### Implementation for User Story 1

- [X] T010 [US1] Implement success path in `src/tools/check-provider-status.ts`: resolve URL from `Provider.name`, `fetchFn(url, { signal: AbortSignal.timeout(5000) })`, parse with response schema, return one-line `ToolResult.text` per `contracts/tools.md` / FR-004 / FR-005 / FR-007 / FR-008 citing `data-model.md` `Provider.name`, `Provider.statusUrl`, `ProviderStatus.indicator`, `ProviderStatus.description`, and `ToolResult.text`
- [X] T011 [US1] Write tool `name`, `description` (quando usar / quando não usar), and `provider` `.describe()` in `src/tools/check-provider-status.ts` per `contracts/tools.md` 6 rules / FR-002 / FR-003 citing `data-model.md` `Provider.name`
- [X] T012 [US1] Register `createCheckProviderStatusTool()` as the 6th tool in `createTools` in `src/tools/index.ts` (order ends with `check_provider_status`); keep `createTools(store)` signature per research Decisão 2
- [X] T013 [US1] Update `createTools registers five tools` assertion to six names ending with `check_provider_status` in `src/tools/tools.test.ts`
- [X] T014 [US1] Run US1 cases in `src/tools/check-provider-status.test.ts` and `src/tools/tools.test.ts` via `npm test` until green

**Checkpoint**: MVP — agente pode consultar status GitHub/Cloudflare e receber uma linha curta

---

## Phase 4: User Story 2 — Agente Continua o Plantão Quando a Statuspage Falha (Priority: P2)

**Goal**: Timeout, rede, 5xx, 4xx e corpo inválido não derrubam o grafo; retry único só em rede/5xx; falha final vira `Error: ...`.

**Independent Test**: Invocar a tool com fake fetch de timeout, 5xx, 4xx e corpo inválido; assertar string de erro, contagem de chamadas e ausência de throw.

### Tests for User Story 2 ⚠️

- [X] T015 [P] [US2] Test timeout/abort on both attempts → `Error: ...` string, exactly 2 fetch calls, no throw in `src/tools/check-provider-status.test.ts` (SC-004) citing `data-model.md` `Provider.name` and `ToolResult.text`
- [X] T016 [P] [US2] Test invalid body (`{}` or missing `status.indicator` / `status.description`) → `Error: ... invalid response`, exactly 1 fetch call in `src/tools/check-provider-status.test.ts` (SC-004) citing `data-model.md` `ProviderStatus.indicator`, `ProviderStatus.description`, and `ToolResult.text`
- [X] T017 [P] [US2] Test HTTP 5xx then valid 200 → success line, exactly 2 fetch calls in `src/tools/check-provider-status.test.ts` (SC-003) citing `data-model.md` `ToolResult.text`
- [X] T018 [P] [US2] Test HTTP 4xx → `Error: ...`, exactly 1 fetch call (no retry) in `src/tools/check-provider-status.test.ts` citing `data-model.md` `ToolResult.text`
- [X] T019 [P] [US2] Test network throw then valid 200 → success line, exactly 2 fetch calls in `src/tools/check-provider-status.test.ts` (SC-003) citing `data-model.md` `ToolResult.text`

### Implementation for User Story 2

- [X] T020 [US2] Implement one retry on network/timeout/5xx and no retry on 4xx/invalid body in `src/tools/check-provider-status.ts` per `contracts/tools.md` / FR-006 citing `data-model.md` `Provider.statusUrl`
- [X] T021 [US2] Catch all final failures and return one-line `Error: {Provider.name} status check failed: {cause}` from `src/tools/check-provider-status.ts` (never throw after valid input) per FR-009 citing `data-model.md` `Provider.name` and `ToolResult.text`
- [X] T022 [US2] Run US2 cases in `src/tools/check-provider-status.test.ts` via `npm test` until green

**Checkpoint**: Statuspage instável devolve erro legível; retry único observável nos testes

---

## Phase 5: User Story 3 — Desenvolvedor Valida a Tool Sem Rede (Priority: P3)

**Goal**: Suíte determinística com fetch injetável cobrindo sucesso, timeout e resposta inválida; `npm test` e `npm run typecheck` verdes.

**Independent Test**: `npm test` nos arquivos da tool passa offline; nenhum caso usa `globalThis.fetch` real.

### Tests for User Story 3 ⚠️

- [X] T023 [P] [US3] Assert every case in `src/tools/check-provider-status.test.ts` constructs the tool with the fake fetch from T004 (no real network) (SC-005 / FR-010 / FR-011)
- [X] T024 [P] [US3] Assert success, timeout, and invalid-response cases required by FR-011 exist in `src/tools/check-provider-status.test.ts` citing `data-model.md` `ToolResult.text`

### Implementation for User Story 3

- [X] T025 [US3] Confirm `createCheckProviderStatusTool` in `src/tools/check-provider-status.ts` defaults to `globalThis.fetch` and accepts an injected `fetchFn` per FR-010 / research Decisão 2
- [X] T026 [US3] Run full `npm test` and `npm run typecheck` until green (SC-006)

**Checkpoint**: Harness offline completo; feature verificável sem statuspage real

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, 6 regras e higiene final

- [X] T027 [P] Walk automated section of `specs/006-check-provider-status/quickstart.md` and fix gaps in `src/tools/check-provider-status.ts` / tests
- [X] T028 [P] Update `README.md` tool list to include `check_provider_status` if the README enumerates tools
- [X] T029 Final review: URLs only from the `Provider.statusUrl` map in `src/tools/check-provider-status.ts`; description passes the 6 rules; `createTools` in `src/tools/index.ts` returns 6 tools; no secrets added citing `data-model.md` `Provider.name` and `Provider.statusUrl`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP da tool
- **User Story 2 (Phase 4)**: Depends on US1 (precisa do caminho de sucesso e do registro da tool)
- **User Story 3 (Phase 5)**: Depends on US1 + US2 (fecha a suíte FR-011 e o harness offline)
- **Polish (Phase 6)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — no dependency on US2/US3
- **US2 (P2)**: Needs the US1 tool module; independently testable via fake fetch once invoke exists
- **US3 (P3)**: Hardens US1/US2 — confirms injectable fetch and the three required offline cases

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- Schemas/mapa antes do fetch
- Success path antes de retry/erros
- Tool file antes do registro em `createTools`

### Parallel Opportunities

- T001–T002 in Setup (T002 is [P])
- T004 parallel with T003
- T006–T009 US1 tests in parallel
- T015–T019 US2 tests in parallel
- T023–T024 US3 checks in parallel
- T027–T028 polish in parallel

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T010–T012):
Task: "Test default/github success in src/tools/check-provider-status.test.ts"
Task: "Test cloudflare success in src/tools/check-provider-status.test.ts"
Task: "Test invalid provider zod boundary in src/tools/check-provider-status.test.ts"
Task: "Test tool description when-to-use in src/tools/check-provider-status.test.ts"
```

## Parallel Example: User Story 2

```bash
# Launch US2 tests together (expect FAIL before T020–T021):
Task: "Test timeout both attempts in src/tools/check-provider-status.test.ts"
Task: "Test invalid body no retry in src/tools/check-provider-status.test.ts"
Task: "Test 5xx then success retry in src/tools/check-provider-status.test.ts"
Task: "Test 4xx no retry in src/tools/check-provider-status.test.ts"
Task: "Test network throw then success in src/tools/check-provider-status.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Assert fake fetch only in src/tools/check-provider-status.test.ts"
Task: "Assert FR-011 cases exist in src/tools/check-provider-status.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: fake fetch success GitHub/Cloudflare; linha única; tool registrada
5. Demo via invoke direto; smoke `/chat` só se houver API key

### Incremental Delivery

1. Setup + Foundational → schemas + fake fetch
2. US1 → consulta de status com linha curta (MVP)
3. US2 → timeout, retry e erros como string
4. US3 → suíte offline + typecheck
5. Polish → quickstart + README

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`check-provider-status.ts` success + registro)
   - Dev B: can draft US2 tests against the tool factory (integrate after US1)
3. US3 after US1+US2 merge

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/URL/min-length prose in task descriptions
- Total: 29 tasks (T001–T029)
