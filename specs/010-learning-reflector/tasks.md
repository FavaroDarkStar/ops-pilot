# Tasks: Refletor de Aprendizado

**Input**: Design documents from `/specs/010-learning-reflector/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-017, FR-018, US4 e constitution princípio 5 exigem destilador fake, estratégia fake e suíte sem LLM remoto.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto dos módulos novos, sem comportamento de aprendizado ainda

- [ ] T001 Create `src/memory/learning-reflector.ts` exporting placeholder `learningDecisionSchema`, `DistillFn`, `acceptLearning`, `learnFromTurn`, `scheduleLearning`, and `waitForPendingLearning` per `contracts/learning-reflector.md`
- [ ] T002 [P] Create `src/memory/learning-reflector.test.ts` importing `node:test` / `node:assert/strict`
- [ ] T003 [P] Create `src/tools/forget-preference.ts` exporting placeholder `createForgetPreferenceTool` per `contracts/tools.md`
- [ ] T004 [P] Create `src/tools/forget-preference.test.ts` importing `node:test` / `node:assert/strict`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Schema, portões puros, agenda de promises e injeção de `distill` — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [ ] T005 Add `LearningDecision` to `src/domain/types.ts` citing `data-model.md` `LearningDecision.hasLearning` and `LearningDecision.fact`
- [ ] T006 Implement `learningDecisionSchema`, pure `looksLikeSecret`, and pure `acceptLearning` in `src/memory/learning-reflector.ts` per research Decisão 2–3 citing `data-model.md` `LearningDecision.hasLearning`, `LearningDecision.fact`, and `DurableFact.text`
- [ ] T007 Implement `scheduleLearning` and `waitForPendingLearning` in `src/memory/learning-reflector.ts` (swallow rejection; tests can await) per research Decisão 4 citing `data-model.md` `LearningTurn.succeeded`
- [ ] T008 Add optional `distill?: DistillFn` to `ChatAppDeps` in `src/http/server.ts` and to `ChatTurnInput` in `src/http/run-chat.ts` without scheduling learning yet citing `data-model.md` `LearningTurn.message` and `LearningTurn.userId`
- [ ] T009 Keep existing `src/http/server.test.ts` helpers compiling when `distill` is omitted so the 008/009 `/chat` suite stays green citing `data-model.md` `ChatRequest.userId`
- [ ] T010 Run `npm run typecheck` to confirm foundational types in `src/domain/types.ts`, `src/memory/learning-reflector.ts`, `src/http/run-chat.ts`, and `src/http/server.ts`

**Checkpoint**: Foundation ready — schema, portões e `distill` injetável existem; `/chat` ainda não aprende

---

## Phase 3: User Story 1 — Plantonista Ensina o Copiloto Sem Pedir para Lembrar (Priority: P1) 🎯 MVP

**Goal**: Depois da resposta com `userId`, o refletor lê a última mensagem, destila fato durável e grava via `remember`. Pedido pontual e segredo não entram na memória.

**Independent Test**: Destilador fake `{ hasLearning: true, fact }`, turno com `userId`, assertar que o fato foi gravado para aquele plantonista sem o usuário pedir para lembrar.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [ ] T011 [P] [US1] Test fake distill `{ hasLearning: true, fact }` plus `userId` makes `learnFromTurn` call `remember` in `src/memory/learning-reflector.test.ts` (SC-001 / FR-005) citing `data-model.md` `LearningDecision.hasLearning`, `LearningDecision.fact`, `DurableFact.text`, `LearningTurn.userId`, `LearningTurn.message`, `Memory.userId`, and `Memory.fact`
- [ ] T012 [P] [US1] Test fake distill `{ hasLearning: false }` (pedido pontual) does not call `remember` in `src/memory/learning-reflector.test.ts` (SC-002 / FR-003) citing `data-model.md` `LearningDecision.hasLearning` and `LearningDecision.fact`
- [ ] T013 [P] [US1] Test distilled `fact` that `looksLikeSecret` rejects is not remembered in `src/memory/learning-reflector.test.ts` (SC-003 / FR-004) citing `data-model.md` `LearningDecision.fact` and `DurableFact.text`
- [ ] T014 [P] [US1] Test `hasLearning: true` with empty / whitespace `fact` and invalid structured output write nothing in `src/memory/learning-reflector.test.ts` (FR-010) citing `data-model.md` `LearningDecision.hasLearning` and `LearningDecision.fact`
- [ ] T015 [P] [US1] Test `POST /chat` with `userId` and fake distill persists the durable fact after `waitForPendingLearning` in `src/http/server.test.ts` (SC-001 / FR-001) citing `data-model.md` `ChatRequest.userId`, `ChatRequest.message`, `LearningTurn.userId`, `LearningTurn.message`, and `LearningTurn.succeeded`
- [ ] T016 [P] [US1] Test `POST /chat` without `userId` does not call the fake distill in `src/http/server.test.ts` (SC-007 / FR-008) citing `data-model.md` `ChatRequest.userId` and `LearningTurn.userId`

### Implementation for User Story 1

- [ ] T017 [US1] Implement `learnFromTurn` in `src/memory/learning-reflector.ts`: `distill(message)`, `acceptLearning`, then `memories.remember(userId, fact)` per `contracts/learning-reflector.md` citing `data-model.md` `LearningTurn.userId`, `LearningTurn.message`, `LearningDecision.hasLearning`, `LearningDecision.fact`, `DurableFact.text`, `Memory.userId`, and `Memory.fact`
- [ ] T018 [US1] Implement `createLlmDistiller(modelFactory)` in `src/memory/learning-reflector.ts` using `withStructuredOutput(learningDecisionSchema)` and the durable-fact / no-secret prompt from research Decisão 2 citing `data-model.md` `LearningDecision.hasLearning` and `LearningDecision.fact`
- [ ] T019 [US1] After successful conversation append, if `userId` and `distill` are present, call `scheduleLearning(learnFromTurn(...))` from `src/http/run-chat.ts` without changing timeout/error paths per `contracts/chat-http.md` citing `data-model.md` `LearningTurn.userId`, `LearningTurn.message`, and `LearningTurn.succeeded`
- [ ] T020 [US1] Pass `distill` from `createApp` in `src/http/server.ts` into `runChat`; keep response shape `{ conversationId, answer, trace, metrics }` per `contracts/chat-http.md` citing `data-model.md` `ChatRequest.message` and `ChatRequest.userId`
- [ ] T021 [US1] Wire `createLlmDistiller(createModel)` into `createApp` in `src/index.ts` citing `data-model.md` `LearningTurn.message`
- [ ] T022 [US1] Run US1 cases in `src/memory/learning-reflector.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — com `userId`, fato durável entra na memória depois da resposta; pedido pontual e segredo não entram

---

## Phase 4: User Story 2 — A Resposta do Chat Não Espera o Aprendizado (Priority: P2)

**Goal**: `POST /chat` devolve `200` sem esperar destilação nem `remember`. Falha posterior não desfaz a resposta nem o histórico. Timeout/erro da estratégia não agenda o refletor.

**Independent Test**: Destilador fake atrasado; assertar `200` antes da gravação; depois esperar o aprendizado e ver o fato na memória.

### Tests for User Story 2 ⚠️

- [ ] T023 [P] [US2] Test delayed fake distill lets `POST /chat` return `200` before `remember`, then `waitForPendingLearning` finds the fact in `src/http/server.test.ts` (SC-004 / FR-006) citing `data-model.md` `LearningTurn.succeeded`, `LearningTurn.userId`, and `Memory.fact`
- [ ] T024 [P] [US2] Test distill or `remember` failure after `200` leaves answer and conversation history intact in `src/http/server.test.ts` (SC-005 / FR-007) citing `data-model.md` `LearningTurn.succeeded` and `ChatRequest.message`
- [ ] T025 [P] [US2] Test strategy timeout / throw does not schedule learning in `src/http/server.test.ts` (FR-009) citing `data-model.md` `LearningTurn.succeeded`
- [ ] T026 [P] [US2] Test `scheduleLearning` swallows rejection and does not throw to the caller in `src/memory/learning-reflector.test.ts` citing `data-model.md` `LearningTurn.succeeded`

### Implementation for User Story 2

- [ ] T027 [US2] Confirm `src/http/run-chat.ts` never `await`s `learnFromTurn` / `scheduleLearning` on the HTTP path; skip scheduling when strategy fails citing `data-model.md` `LearningTurn.succeeded` and `LearningTurn.userId`
- [ ] T028 [US2] Confirm `scheduleLearning` in `src/memory/learning-reflector.ts` catches distill/`remember` errors so they cannot change the already built `ChatTurnResult` citing `data-model.md` `LearningTurn.succeeded`
- [ ] T029 [US2] Run US2 cases in `src/http/server.test.ts` and `src/memory/learning-reflector.test.ts` via `npm test` until green

**Checkpoint**: Resposta imediata e aprendizado best-effort observáveis

---

## Phase 5: User Story 3 — Plantonista Pede para Esquecer uma Preferência (Priority: P3)

**Goal**: Com `userId`, o agente tem `forget_preference`; a descrição localiza o melhor fato daquele plantonista e o apaga. Sem `userId`, a tool recusa. `remember` / `forget` de 009 permanecem.

**Independent Test**: Gravar preferência, invocar `forget_preference` com a descrição, assertar que o recall seguinte não a devolve; sem `userId` nada é apagado.

### Tests for User Story 3 ⚠️

- [ ] T030 [P] [US3] Test `forget_preference` with a matching description deletes the best hit and a later `recall` misses it in `src/tools/forget-preference.test.ts` (SC-006 / FR-013) citing `data-model.md` `PreferenceForget.preference`, `PreferenceForget.userId`, `Memory.id`, `Memory.userId`, and `RecallHit.score`
- [ ] T031 [P] [US3] Test `forget_preference` never deletes another `userId` memory in `src/tools/forget-preference.test.ts` (FR-014) citing `data-model.md` `PreferenceForget.userId` and `Memory.userId`
- [ ] T032 [P] [US3] Test `forget_preference` without ALS `userId` refuses and deletes nothing in `src/tools/forget-preference.test.ts` (FR-012) citing `data-model.md` `PreferenceForget.userId`
- [ ] T033 [P] [US3] Test empty / whitespace `preference` is rejected and no hit `>= 0.3` returns not-found without deleting in `src/tools/forget-preference.test.ts` citing `data-model.md` `PreferenceForget.preference` and `RecallHit.score`
- [ ] T034 [P] [US3] Test two eligible memories delete only the highest `RecallHit.score` in `src/tools/forget-preference.test.ts` citing `data-model.md` `RecallHit.score`, `RecallHit.id`, and `Memory.id`
- [ ] T035 [P] [US3] Keep `remember` / `forget` tool cases green in `src/tools/memory-tools.test.ts` (FR-015) citing `data-model.md` `Memory.fact` and `Memory.id`

### Implementation for User Story 3

- [ ] T036 [US3] Implement `createForgetPreferenceTool` in `src/tools/forget-preference.ts` with 6-rule description, `preference` `.describe()`, ALS `userId`, `recall` then `forget(hits[0].id)` per `contracts/tools.md` citing `data-model.md` `PreferenceForget.preference`, `PreferenceForget.userId`, `RecallHit.score`, `RecallHit.id`, `Memory.id`, and `Memory.userId`
- [ ] T037 [US3] Concatenate `forget_preference` onto the HTTP strategy tool list in `src/index.ts` without changing `createTools` used by `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` citing `data-model.md` `PreferenceForget.userId`
- [ ] T038 [US3] Keep `runChat` in `src/http/run-chat.ts` wrapping `strategy.run` in the existing memory ALS so `forget_preference` sees the turn `userId` citing `data-model.md` `LearningTurn.userId` and `PreferenceForget.userId`
- [ ] T039 [US3] Run US3 cases in `src/tools/forget-preference.test.ts` and `src/tools/memory-tools.test.ts` via `npm test` until green

**Checkpoint**: Esquecer preferência pela descrição, com isolamento por `userId`

---

## Phase 6: User Story 4 — Desenvolvedor Valida o Refletor Sem Rede de Modelo de Linguagem (Priority: P4)

**Goal**: A suíte cobre destilação, recusas, async e `forget_preference` com dublês; `npm test` e `npm run typecheck` verdes.

**Independent Test**: `npm test` no refletor + HTTP fake; nenhuma chamada ao provedor de linguagem.

### Tests for User Story 4 ⚠️

- [ ] T040 [P] [US4] Confirm reflector unit tests use fake `DistillFn` and `FakeMemoryStore` (no remote LLM) in `src/memory/learning-reflector.test.ts` citing `data-model.md` `LearningTurn.message` and `LearningDecision.fact`
- [ ] T041 [P] [US4] Confirm HTTP learning tests use fake strategy + fake distill and call `waitForPendingLearning` instead of sleeping on the real model in `src/http/server.test.ts` citing `data-model.md` `LearningTurn.succeeded`
- [ ] T042 [P] [US4] Confirm `forget_preference` tests invoke the tool with ALS and `FakeMemoryStore` in `src/tools/forget-preference.test.ts` citing `data-model.md` `PreferenceForget.preference` and `PreferenceForget.userId`

### Implementation for User Story 4

- [ ] T043 [US4] Keep production `createLlmDistiller` only on the `src/index.ts` path; tests inject fake distill via `ChatAppDeps` in `src/http/server.ts` citing `data-model.md` `LearningTurn.message`
- [ ] T044 [US4] Run full `npm test` and `npm run typecheck` until green (FR-018)

**Checkpoint**: Aceite da suíte sem LLM remoto

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, memória do projeto e higiene

- [ ] T045 [P] Walk the automated section of `specs/010-learning-reflector/quickstart.md` and fix gaps in `src/memory/learning-reflector.ts`, `src/http/run-chat.ts`, `src/http/server.ts`, and `src/tools/forget-preference.ts`
- [ ] T046 [P] Point `.cursor/rules/opspilot.mdc` SPECKIT block to `specs/010-learning-reflector/plan.md` and mention `src/memory/learning-reflector.ts` plus tool `forget_preference`
- [ ] T047 Confirm `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` remain without learning reflector and without `forget_preference`
- [ ] T048 Update `README.md` chat notes to mention automatic learning with `userId` and `forget_preference` without changing arena/bench/MCP docs beyond scope
- [ ] T049 Final review: no secrets in repo; `run(string)` unchanged in `src/domain/types.ts`; registry names unchanged in `src/agents/index.ts`; `withReflection` in `src/strategies/reflect.ts` unchanged citing `data-model.md` `LearningTurn.message`, `LearningDecision.hasLearning`, and `PreferenceForget.preference`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP do aprendizado durável
- **User Story 2 (Phase 4)**: Depends on US1 scheduling path in `runChat`; independently testable with delayed fake distill
- **User Story 3 (Phase 5)**: Depends on Foundational ALS/`MemoryStore`; tool HTTP wiring can proceed after Phase 2; independently testable by invoking the tool
- **User Story 4 (Phase 6)**: Depends on US1–US3 fakes and harness
- **Polish (Phase 7)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — fake distill + `FakeMemoryStore` bastam
- **US2 (P2)**: Needs US1 `scheduleLearning` on the success path; tests prove HTTP does not wait
- **US3 (P3)**: After Foundational — não depende do refletor; `/chat` só precisa do ALS já existente
- **US4 (P4)**: Precisa dos fakes e da suíte de US1–US3

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- `acceptLearning` antes de `learnFromTurn`
- `learnFromTurn` antes de ligar `/chat`
- Tool `forget_preference` testável sem o refletor

### Parallel Opportunities

- T002–T004 in Setup
- T005 then T006–T009 em arquivos distintos quando o tipo existir
- T011–T016 US1 tests in parallel
- T023–T026 US2 tests in parallel
- T030–T035 US3 tests in parallel
- T040–T042 US4 tests in parallel
- T045–T046 polish in parallel
- After Phase 2: US3 (tool) can proceed in parallel with US1 (reflector), arquivos diferentes

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T017–T021):
Task: "Test learnFromTurn remembers durable fact in src/memory/learning-reflector.test.ts"
Task: "Test hasLearning false writes nothing in src/memory/learning-reflector.test.ts"
Task: "Test secret fact is not remembered in src/memory/learning-reflector.test.ts"
Task: "Test empty fact / invalid output writes nothing in src/memory/learning-reflector.test.ts"
Task: "Test POST /chat with userId persists fact after wait in src/http/server.test.ts"
Task: "Test POST /chat without userId does not distill in src/http/server.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test delayed distill returns 200 before remember in src/http/server.test.ts"
Task: "Test learning failure keeps 200 and history in src/http/server.test.ts"
Task: "Test strategy timeout/throw does not schedule learning in src/http/server.test.ts"
Task: "Test scheduleLearning swallows rejection in src/memory/learning-reflector.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test forget_preference deletes matching preference in src/tools/forget-preference.test.ts"
Task: "Test forget_preference isolation by userId in src/tools/forget-preference.test.ts"
Task: "Test forget_preference without userId refuses in src/tools/forget-preference.test.ts"
Task: "Test empty preference / no hit in src/tools/forget-preference.test.ts"
Task: "Test only best hit is deleted in src/tools/forget-preference.test.ts"
Task: "Keep remember/forget tools green in src/tools/memory-tools.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: fato durável grava com `userId`; pedido pontual e segredo não gravam; sem `userId` não destila
5. Demo via `POST /chat`; async estrito e `forget_preference` fecham em US2–US3

### Incremental Delivery

1. Setup + Foundational → schema, portões, agenda, `distill` injetável
2. US1 → aprendizado de fato durável (MVP)
3. US2 → `200` sem esperar; falha posterior inócua
4. US3 → `forget_preference` pela descrição
5. US4 → suíte fake sem LLM remoto
6. Polish → quickstart + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`learning-reflector` + `runChat`)
   - Dev B: US3 (`forget_preference`)
3. US2 after US1 schedule path; US4 after US1–US3

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Estratégias permanecem `run(input: string)`; o refletor entra depois do append; `forget_preference` entra por tool + ALS
- `withReflection` (003) não é este refletor
- Total: 49 tasks (T001–T049)
