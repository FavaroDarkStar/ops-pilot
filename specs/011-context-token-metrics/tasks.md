# Tasks: Medição de Contexto

**Input**: Design documents from `/specs/011-context-token-metrics/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-012, FR-013, US4 e constitution princípio 5 exigem dublês de usage, estratégia fake e suíte sem LLM remoto.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`; roteiros em `scripts/`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto do módulo de tokens e tipos de métrica, sem ligar ainda o `/chat`

- [X] T001 Create `src/context/tokens.ts` exporting placeholder `CHARS_PER_TOKEN`, `estimateTokens`, `estimate_tokens`, `promptTokensFromUsage`, and `sumPromptTokens` per `contracts/tokens.md`
- [X] T002 [P] Create `src/context/tokens.test.ts` importing `node:test` / `node:assert/strict`
- [X] T003 [P] Add optional `promptTokens` to `ExecutionMetrics` and required `promptTokens` plus `contextBreakdown` to `ChatMetrics` in `src/domain/types.ts` citing `data-model.md` `ChatMetrics.llmCalls`, `ChatMetrics.latencyMs`, `ChatMetrics.historyMessages`, `ChatMetrics.promptTokens`, and `ChatMetrics.contextBreakdown`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Estimativa, leitura de usage e textos por fonte — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 Implement `estimateTokens` / `estimate_tokens` in `src/context/tokens.ts` as `Math.floor(length / 4)` with empty → `0` per research Decisão 1 citing `data-model.md` `TokenEstimate.text` and `TokenEstimate.tokens`
- [X] T005 Implement `promptTokensFromUsage` and `sumPromptTokens` in `src/context/tokens.ts` with the fallback order in research Decisão 2; invalid → `0` citing `data-model.md` `PromptUsage.promptTokens` and `TurnPromptTokens.promptTokens`
- [X] T006 Implement `composeContextSources` in `src/http/compose-input.ts` returning `currentMessage`, `history`, `memories`, and strategy `input` per research Decisão 4 citing `data-model.md` `ContextSource.kind` and `ContextSource.text`
- [X] T007 Keep `composeStrategyInput` in `src/http/compose-input.ts` producing the same concatenated prompt as today, derived from `composeContextSources` citing `data-model.md` `ContextSource.text`
- [X] T008 Keep existing `src/http/server.test.ts` helpers compiling when fake strategies omit `promptTokens` citing `data-model.md` `ChatMetrics.promptTokens`
- [X] T009 Run `npm run typecheck` to confirm foundational types in `src/domain/types.ts`, `src/context/tokens.ts`, and `src/http/compose-input.ts`

**Checkpoint**: Foundation ready — estimativa, usage e fontes existem; `/chat` ainda não expõe os campos novos

---

## Phase 3: User Story 1 — Operador Vê o Uso Real de Contexto de Cada Turno (Priority: P1) 🎯 MVP

**Goal**: `POST /chat` devolve `metrics.promptTokens` com o usage real somado do turno. Sem usage, o campo vale `0`. A estimativa `chars/4` não substitui esse número.

**Independent Test**: Estratégia fake com `promptTokens` conhecido; `POST /chat`; assertar que `metrics.promptTokens` é exatamente esse valor, distinto de `estimateTokens(message)`.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T010 [P] [US1] Test `POST /chat` with fake strategy `promptTokens: 42` returns `metrics.promptTokens === 42` and not `estimateTokens(message)` in `src/http/server.test.ts` (SC-001 / FR-004 / FR-007) citing `data-model.md` `ChatMetrics.promptTokens` and `TurnPromptTokens.promptTokens`
- [X] T011 [P] [US1] Test `POST /chat` with fake strategy omitting usage returns `metrics.promptTokens === 0` and keeps `llmCalls`, `latencyMs`, `historyMessages` in `src/http/server.test.ts` (SC-002 / SC-006 / FR-008) citing `data-model.md` `ChatMetrics.promptTokens`, `ChatMetrics.llmCalls`, `ChatMetrics.latencyMs`, and `ChatMetrics.historyMessages`
- [X] T012 [P] [US1] Test timeout / strategy error / 400 / 404 still return no context metrics in `src/http/server.test.ts` (FR-009) citing `data-model.md` `ChatMetrics.promptTokens`
- [X] T013 [P] [US1] Test `withReflection` sums base `promptTokens` across critic rounds in `src/strategies/reflect.test.ts` (FR-002) citing `data-model.md` `TurnPromptTokens.promptTokens` and `PromptUsage.promptTokens`

### Implementation for User Story 1

- [X] T014 [US1] Fill `metrics.promptTokens` in `src/strategies/react.ts` by summing `promptTokensFromUsage` over `AIMessage`s; recursion-limit path uses `0` citing `data-model.md` `PromptUsage.promptTokens` and `TurnPromptTokens.promptTokens`
- [X] T015 [US1] Switch planner/replanner in `src/strategies/plan-execute.ts` to `withStructuredOutput(..., { includeRaw: true })`, parse `parsed`, and accumulate `promptTokens` from `raw` plus executor `AIMessage`s citing `data-model.md` `PromptUsage.promptTokens` and `TurnPromptTokens.promptTokens`
- [X] T016 [US1] Switch critic in `src/strategies/reflect.ts` to `includeRaw: true` and make `withReflection` sum base + critic + rerun `promptTokens` citing `data-model.md` `TurnPromptTokens.promptTokens`
- [X] T017 [US1] In `src/http/run-chat.ts`, set `metrics.promptTokens` from `result.metrics.promptTokens ?? 0` without replacing it by `estimateTokens` citing `data-model.md` `ChatMetrics.promptTokens` and `TurnPromptTokens.promptTokens`
- [X] T018 [US1] Keep `src/http/server.ts` returning `{ conversationId, answer, trace, metrics }` with the extended `ChatMetrics` citing `data-model.md` `ChatMetrics.promptTokens` and `ChatMetrics.contextBreakdown`
- [X] T019 [US1] Run US1 cases in `src/http/server.test.ts` and `src/strategies/reflect.test.ts` via `npm test` until green

**Checkpoint**: MVP — o `200` expõe o `promptTokens` real (ou `0`); campos antigos de `metrics` permanecem

---

## Phase 4: User Story 2 — Operador Vê de Onde Veio o Contexto Estimado (Priority: P2)

**Goal**: O mesmo `200` traz `contextBreakdown` com `floor(chars/4)` de pedido, histórico e memórias. Fonte ausente vale `0`.

**Independent Test**: Turno com histórico e memória conhecidos; calcular `floor(chars/4)` de cada fonte; assertar `metrics.contextBreakdown` sem modelo remoto.

### Tests for User Story 2 ⚠️

- [X] T020 [P] [US2] Test first `POST /chat` without `userId` returns `contextBreakdown.history === 0`, `memories === 0`, and `currentMessage === estimateTokens(message)` in `src/http/server.test.ts` (SC-003 / FR-006) citing `data-model.md` `ContextBreakdown.currentMessage`, `ContextBreakdown.history`, `ContextBreakdown.memories`, and `TokenEstimate.tokens`
- [X] T021 [P] [US2] Test second turn of the same conversation returns `contextBreakdown.history > 0` matching `estimateTokens` of the injected history block in `src/http/server.test.ts` (SC-004 / FR-006) citing `data-model.md` `ContextBreakdown.history`, `ContextSource.kind`, and `ContextSource.text`
- [X] T022 [P] [US2] Test `POST /chat` with `userId` and recalled fact returns `contextBreakdown.memories > 0` matching the injected memory block in `src/http/server.test.ts` (SC-004 / FR-006) citing `data-model.md` `ContextBreakdown.memories`, `ContextSource.kind`, and `ContextSource.text`
- [X] T023 [P] [US2] Test `POST /chat` without `userId` keeps `contextBreakdown.memories === 0` in `src/http/server.test.ts` (FR-006) citing `data-model.md` `ContextBreakdown.memories`
- [X] T024 [P] [US2] Test history window of 12 messages estimates only the injected block in `src/http/server.test.ts` citing `data-model.md` `ContextSource.text` and `ChatMetrics.historyMessages`

### Implementation for User Story 2

- [X] T025 [US2] In `src/http/run-chat.ts`, compute `contextBreakdown` with `estimateTokens` on each `composeContextSources` text and attach it to `ChatMetrics` citing `data-model.md` `ContextBreakdown.currentMessage`, `ContextBreakdown.history`, `ContextBreakdown.memories`, `ContextSource.text`, and `ChatMetrics.contextBreakdown`
- [X] T026 [US2] Confirm `src/http/run-chat.ts` never fills `promptTokens` from `contextBreakdown` or `estimateTokens` citing `data-model.md` `TurnPromptTokens.promptTokens` and `ChatMetrics.contextBreakdown`
- [X] T027 [US2] Run US2 cases in `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Breakdown estimado por fonte observável no `200`

---

## Phase 5: User Story 3 — Conversa Longa Mostra o promptTokens de Cada Turno (Priority: P3)

**Goal**: Os três roteiros imprimem `metrics.promptTokens` em cada turno bem-sucedido; ausente → `n/a`. 30 turnos, `conversationId` e plantio no turno 3 permanecem.

**Independent Test**: Conferir que cada roteiro lê `metrics.promptTokens` e imprime o valor (ou `n/a`) na linha do turno.

### Tests for User Story 3 ⚠️

- [X] T028 [P] [US3] Assert `scripts/conversa-longa.sh` reads `metrics.promptTokens` and prints `n/a` when absent per `contracts/conversa-longa.md` citing `data-model.md` `ChatMetrics.promptTokens`
- [X] T029 [P] [US3] Assert `scripts/conversa-longa.ps1` reads `metrics.promptTokens` and prints `n/a` when absent per `contracts/conversa-longa.md` citing `data-model.md` `ChatMetrics.promptTokens`
- [X] T030 [P] [US3] Assert `scripts/conversa-longa.cmd` still delegates to `scripts/conversa-longa.ps1` per `contracts/conversa-longa.md`

### Implementation for User Story 3

- [X] T031 [US3] Keep per-turn `promptTokens` printing in `scripts/conversa-longa.sh` aligned with `contracts/conversa-longa.md` citing `data-model.md` `ChatMetrics.promptTokens`
- [X] T032 [US3] Keep per-turn `promptTokens` printing in `scripts/conversa-longa.ps1` aligned with `contracts/conversa-longa.md` citing `data-model.md` `ChatMetrics.promptTokens`
- [X] T033 [US3] Keep `scripts/conversa-longa.cmd` forwarding to `scripts/conversa-longa.ps1` without dropping the turn line
- [X] T034 [US3] Confirm the 30-message list, planted turn 3, and local `chars/4` req/res estimates remain in `scripts/conversa-longa.sh` and `scripts/conversa-longa.ps1`

**Checkpoint**: Conversa longa mostra `promptTokens` por turno nos três ambientes

---

## Phase 6: User Story 4 — Desenvolvedor Valida a Medição Sem Rede de Modelo (Priority: P4)

**Goal**: A suíte cobre estimativa, usage real com dublês, `promptTokens` e `contextBreakdown` no `/chat`; `npm test` e `npm run typecheck` verdes.

**Independent Test**: `npm test` nos módulos de tokens + HTTP fake; nenhuma chamada ao provedor de linguagem.

### Tests for User Story 4 ⚠️

- [X] T035 [P] [US4] Test `estimateTokens` empty / floor / multiple of 4 in `src/context/tokens.test.ts` (US4 / FR-001 / FR-012) citing `data-model.md` `TokenEstimate.text` and `TokenEstimate.tokens`
- [X] T036 [P] [US4] Test `promptTokensFromUsage` reads `usage_metadata.input_tokens`, `promptTokens`, `prompt_tokens`, `includeRaw.raw`, and invalid → `0` in `src/context/tokens.test.ts` (FR-003 / FR-012) citing `data-model.md` `PromptUsage.promptTokens`
- [X] T037 [P] [US4] Test `sumPromptTokens` adds two dummy messages and empty list → `0` in `src/context/tokens.test.ts` (FR-002 / FR-012) citing `data-model.md` `TurnPromptTokens.promptTokens` and `PromptUsage.promptTokens`
- [X] T038 [P] [US4] Confirm HTTP metric tests in `src/http/server.test.ts` use fake strategy only (no remote LLM) citing `data-model.md` `ChatMetrics.promptTokens` and `ChatMetrics.contextBreakdown`

### Implementation for User Story 4

- [X] T039 [US4] Keep production usage reading on strategy paths in `src/strategies/react.ts`, `src/strategies/plan-execute.ts`, and `src/strategies/reflect.ts`; tests inject fake `promptTokens` via `src/http/server.test.ts` citing `data-model.md` `TurnPromptTokens.promptTokens`
- [X] T040 [US4] Run full `npm test` and `npm run typecheck` until green (FR-013)

**Checkpoint**: Aceite da suíte sem LLM remoto

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, memória do projeto e higiene

- [X] T041 [P] Walk the automated section of `specs/011-context-token-metrics/quickstart.md` and fix gaps in `src/context/tokens.ts`, `src/http/run-chat.ts`, `src/http/compose-input.ts`, and `src/strategies/*.ts`
- [X] T042 [P] Point `.cursor/rules/opspilot.mdc` SPECKIT block to `specs/011-context-token-metrics/plan.md` and mention `src/context/tokens.ts` plus `metrics.promptTokens` / `contextBreakdown`
- [X] T043 Confirm `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` remain without a new HTTP measurement contract
- [X] T044 Update `README.md` chat notes to mention `metrics.promptTokens` and `contextBreakdown` without changing arena/bench/MCP docs beyond scope
- [X] T045 Final review: no secrets in repo; `run(string)` unchanged in `src/domain/types.ts`; registry names unchanged in `src/agents/index.ts`; distill 010 in `src/memory/learning-reflector.ts` still runs after the `200` and is excluded from that turn `promptTokens` citing `data-model.md` `TurnPromptTokens.promptTokens` and `ChatMetrics.promptTokens`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP do `promptTokens` real
- **User Story 2 (Phase 4)**: Depends on Foundational (`estimateTokens` + `composeContextSources`); independently testable with fake strategy
- **User Story 3 (Phase 5)**: Scripts already print the field; real numbers need US1 on `/chat`; independently checkable by reading the scripts
- **User Story 4 (Phase 6)**: Depends on US1–US2 fakes and harness; unit tests of tokens can start after Phase 2
- **Polish (Phase 7)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — fake com `promptTokens` basta para o HTTP; estratégias reais preenchem o usage
- **US2 (P2)**: After Foundational — não depende do usage real; só das fontes compostas
- **US3 (P3)**: Scripts already wired; valor real aparece quando US1 estiver no ar
- **US4 (P4)**: Precisa dos testes de tokens e da suíte HTTP de US1–US2

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- `estimateTokens` antes do breakdown
- Usage nas estratégias antes de `runChat` copiar `promptTokens`
- Breakdown depois de `composeContextSources`

### Parallel Opportunities

- T002–T003 in Setup
- T004 then T005; T006–T007 in `compose-input.ts` after types exist
- T010–T013 US1 tests in parallel
- T020–T024 US2 tests in parallel
- T028–T030 US3 checks in parallel
- T035–T038 US4 tests in parallel
- T041–T042 polish in parallel
- After Phase 2: US2 (breakdown) can proceed in parallel with US1 (usage), arquivos diferentes até `run-chat.ts`

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T014–T018):
Task: "Test POST /chat fake promptTokens 42 in src/http/server.test.ts"
Task: "Test POST /chat missing usage returns 0 in src/http/server.test.ts"
Task: "Test error paths return no context metrics in src/http/server.test.ts"
Task: "Test withReflection sums promptTokens in src/strategies/reflect.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test first turn breakdown zeros in src/http/server.test.ts"
Task: "Test history breakdown > 0 in src/http/server.test.ts"
Task: "Test memories breakdown > 0 in src/http/server.test.ts"
Task: "Test without userId memories === 0 in src/http/server.test.ts"
Task: "Test 12-message window breakdown in src/http/server.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Assert conversa-longa.sh prints promptTokens"
Task: "Assert conversa-longa.ps1 prints promptTokens"
Task: "Assert conversa-longa.cmd delegates to ps1"
```

## Parallel Example: User Story 4

```bash
Task: "Test estimateTokens in src/context/tokens.test.ts"
Task: "Test promptTokensFromUsage formats in src/context/tokens.test.ts"
Task: "Test sumPromptTokens in src/context/tokens.test.ts"
Task: "Confirm HTTP tests use fake strategy in src/http/server.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: `POST /chat` devolve `promptTokens` real ou `0`; estimativa não substitui o real
5. Demo via `POST /chat`; breakdown e conversa longa fecham em US2–US3

### Incremental Delivery

1. Setup + Foundational → tokens, usage e fontes
2. US1 → `promptTokens` real no `/chat` (MVP)
3. US2 → `contextBreakdown` por fonte
4. US3 → roteiros imprimem o valor por turno
5. US4 → suíte fake sem LLM remoto
6. Polish → quickstart + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`strategies` + `promptTokens` em `runChat`)
   - Dev B: US2 (`composeContextSources` + `contextBreakdown`)
3. US3 after scripts check; US4 after US1–US2

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Estratégias permanecem `run(input: string)`; `promptTokens` entra em `StrategyResult.metrics`; breakdown nasce em `runChat`
- Destilação 010 não entra no `promptTokens` do turno que já respondeu
- Total: 45 tasks (T001–T045)
