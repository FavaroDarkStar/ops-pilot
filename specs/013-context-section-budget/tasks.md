# Tasks: Orçamento de Contexto por Seção

**Input**: Design documents from `/specs/013-context-section-budget/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-014, FR-015, US4, o pedido “tetos baixos cortam na ordem certa” e constitution princípio 5 exigem montador testado e estratégia fake.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto do montador, testes e variáveis de teto, sem ligar ainda o `/chat`

- [X] T001 Create `src/context/context-builder.ts` exporting placeholder `buildContext`, `readContextBudgets`, and `ContextBudgets` per `contracts/context-builder.md` and `contracts/context-budgets.md` citing `data-model.md` `AssembledPrompt.input`, `ContextBudgets.summary`, `ContextBudgets.window`, and `ContextBudgets.memories`
- [X] T002 [P] Create `src/context/context-builder.test.ts` importing `node:test` / `node:assert/strict`
- [X] T003 [P] Document `CONTEXT_BUDGET_SUMMARY`, `CONTEXT_BUDGET_WINDOW`, and `CONTEXT_BUDGET_MEMORIES` with defaults in `.env.example` citing `data-model.md` `SectionBudget.envName` and `SectionBudget.limit`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Leitura de tetos, tipos do montador e delegação da composição antiga — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 Implement `readContextBudgets` in `src/context/context-builder.ts` with integer `>= 0` parse and fallback to defaults per `contracts/context-budgets.md` citing `data-model.md` `SectionBudget.section`, `SectionBudget.limit`, `SectionBudget.source`, `SectionBudget.envName`, `ContextBudgets.summary`, `ContextBudgets.window`, and `ContextBudgets.memories`
- [X] T005 Implement section text helpers in `src/context/context-builder.ts` for labels `Memórias relevantes:`, `Resumo da conversa:`, `Histórico da conversa:`, and `Pedido atual:` citing `data-model.md` `ContextSection.kind`, `ContextSection.text`, `AssembledPrompt.memories`, `AssembledPrompt.summary`, `AssembledPrompt.window`, and `AssembledPrompt.currentMessage`
- [X] T006 Point `composeContextSources` and `composeStrategyInput` in `src/http/compose-input.ts` at `buildContext` so there is a single assembly path per `contracts/context-builder.md` citing `data-model.md` `AssembledPrompt.input` and `AssembledPrompt.history`
- [X] T007 Run `npm run typecheck` to confirm foundational types in `src/context/context-builder.ts` and `src/http/compose-input.ts`

**Checkpoint**: Foundation ready — tetos e esqueleto do montador existem; `/chat` ainda não orça o prompt

---

## Phase 3: User Story 1 — Plantonista Recebe um Prompt Montado com Teto por Seção (Priority: P1) 🎯 MVP

**Goal**: O chat monta um único prompt com sistema, memórias, resumo, janela e pedido atual. Seções abaixo dos tetos padrão entram inteiras. Todas as estratégias recebem esse prompt.

**Independent Test**: Montar seções de tamanho conhecido abaixo de 200/1200/300; assertar seções intactas e pedido no final; `POST /chat` com `react` e `plan-and-execute` fake recebe o mesmo input montado.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T008 [P] [US1] Test `buildContext` with system, memories, summary, window, and message below default budgets keeps every section and ends with the current message in `src/context/context-builder.test.ts` (SC-001 / FR-002) citing `data-model.md` `AssembledPrompt.input`, `AssembledPrompt.system`, `AssembledPrompt.memories`, `AssembledPrompt.summary`, `AssembledPrompt.window`, and `AssembledPrompt.currentMessage`
- [X] T009 [P] [US1] Test `buildContext` omits absent memories, summary, or window and still applies remaining budgets in `src/context/context-builder.test.ts` (US1 cenário 3) citing `data-model.md` `ContextSection.text` and `AssembledPrompt.input`
- [X] T010 [P] [US1] Test first turn without system, memories, summary, or window keeps raw `message` as `AssembledPrompt.input` in `src/context/context-builder.test.ts` citing `data-model.md` `AssembledPrompt.input` and `AssembledPrompt.currentMessage`
- [X] T011 [P] [US1] Test `POST /chat` with fake `react` and fake `plan-and-execute` delivers the same `buildContext` input in `src/http/server.test.ts` (SC-002 / FR-001) citing `data-model.md` `AssembledPrompt.input`
- [X] T012 [P] [US1] Keep existing 011/012 composition assertions in `src/http/server.test.ts` compiling against delegated `composeContextSources` in `src/http/compose-input.ts` citing `data-model.md` `AssembledPrompt.history` and `AssembledPrompt.memories`

### Implementation for User Story 1

- [X] T013 [US1] Implement `buildContext` assembly order system → memories → summary → window → currentMessage in `src/context/context-builder.ts` citing `data-model.md` `ContextSection.kind`, `AssembledPrompt.input`, `AssembledPrompt.system`, `AssembledPrompt.memories`, `AssembledPrompt.summary`, `AssembledPrompt.window`, and `AssembledPrompt.currentMessage`
- [X] T014 [US1] Apply default `ContextBudgets` inside `buildContext` when `budgets` is omitted in `src/context/context-builder.ts` citing `data-model.md` `ContextBudgets.summary`, `ContextBudgets.window`, `ContextBudgets.memories`, and `SectionBudget.limit`
- [X] T015 [US1] Call `buildContext` from `src/http/run-chat.ts` with recall hits, current summary, and `HistoryWindow.verbatim`; pass no invented system text citing `data-model.md` `AssembledPrompt.input` and `UntouchableSection.kind`
- [X] T016 [US1] Keep `ReasoningStrategy.run(input: string)` unchanged in `src/domain/types.ts` and registry names unchanged in `src/agents/index.ts` citing `data-model.md` `AssembledPrompt.input`
- [X] T017 [US1] Run US1 cases in `src/context/context-builder.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — todas as estratégias do chat recebem o prompt do montador com tetos padrão

---

## Phase 4: User Story 2 — Tetos Baixos Cortam na Ordem Certa (Priority: P2)

**Goal**: Teto baixo de janela remove as mensagens mais antigas; teto baixo de memórias remove o menor `score`; sistema e pedido atual permanecem; resumo acima do teto é truncado pelo fim.

**Independent Test**: Montar com tetos artificialmente baixos e assertar a ordem de corte de cada seção, sem cortar sistema nem pedido atual.

### Tests for User Story 2 ⚠️

- [X] T018 [P] [US2] Test low window budget drops oldest messages first and keeps the newest in `src/context/context-builder.test.ts` (SC-003 / FR-007) citing `data-model.md` `WindowCut.messages`, `WindowCut.text`, and `ContextBudgets.window`
- [X] T019 [P] [US2] Test low memories budget drops lowest `RecallHit.score` first, then older `createdAt`, then smaller `id`, and keeps the highest score in `src/context/context-builder.test.ts` (SC-004 / FR-008) citing `data-model.md` `MemoryCut.hits` and `MemoryCut.text`
- [X] T020 [P] [US2] Test long system and long current message stay identical under low budgets in `src/context/context-builder.test.ts` (SC-005 / FR-004 / FR-005) citing `data-model.md` `UntouchableSection.kind`, `UntouchableSection.text`, `ContextSection.untouchable`, and `AssembledPrompt.system`
- [X] T021 [P] [US2] Test summary above budget is truncated from the end, keeps the prefix, and fits `ContextBudgets.summary.limit` in `src/context/context-builder.test.ts` (SC-006 / FR-006) citing `data-model.md` `SummaryCut.text`, `SummaryCut.body`, and `SectionBudget.limit`
- [X] T022 [P] [US2] Test overflowing only the window budget leaves memories and summary intact in `src/context/context-builder.test.ts` (FR-009) citing `data-model.md` `WindowCut.messages`, `MemoryCut.hits`, and `SummaryCut.body`
- [X] T023 [P] [US2] Test a single remaining window message or highest-score memory stays even if it still exceeds the budget in `src/context/context-builder.test.ts` citing `data-model.md` `WindowCut.messages` and `MemoryCut.hits`

### Implementation for User Story 2

- [X] T024 [US2] Implement `WindowCut` in `src/context/context-builder.ts` removing oldest whole messages until the window fits or one message remains citing `data-model.md` `WindowCut.messages`, `WindowCut.text`, `WindowCut.historyMessages`, and `ContextBudgets.window`
- [X] T025 [US2] Implement `MemoryCut` in `src/context/context-builder.ts` removing lowest score / oldest / smaller id until memories fit or one hit remains citing `data-model.md` `MemoryCut.hits` and `MemoryCut.text`
- [X] T026 [US2] Implement `SummaryCut` in `src/context/context-builder.ts` truncating `SummaryCut.body` from the end until `SummaryCut.text` fits citing `data-model.md` `SummaryCut.text`, `SummaryCut.body`, and `ContextBudgets.summary`
- [X] T027 [US2] Keep system and current message copies untouched in `src/context/context-builder.ts` citing `data-model.md` `UntouchableSection.text` and `ContextSection.untouchable`
- [X] T028 [US2] Run US2 cases in `src/context/context-builder.test.ts` via `npm test` until green

**Checkpoint**: Tetos baixos cortam na ordem certa no montador puro

---

## Phase 5: User Story 3 — Operador Ajusta os Tetos por Ambiente (Priority: P3)

**Goal**: `CONTEXT_BUDGET_*` altera os tetos sem mudar código. Variável ausente ou inválida usa 200/1200/300. O `200` do chat reflete o recorte em `contextBreakdown` e `historyMessages`.

**Independent Test**: Montar o mesmo conjunto com tetos padrão e com tetos baixos de ambiente; assertar o recorte; `POST /chat` com teto baixo devolve breakdown e `historyMessages` pós-corte.

### Tests for User Story 3 ⚠️

- [X] T029 [P] [US3] Test `readContextBudgets` without env vars returns summary 200, window 1200, memories 300 in `src/context/context-builder.test.ts` (SC-007 / FR-003) citing `data-model.md` `SectionBudget.limit`, `SectionBudget.source`, `ContextBudgets.summary`, `ContextBudgets.window`, and `ContextBudgets.memories`
- [X] T030 [P] [US3] Test valid `CONTEXT_BUDGET_*` values override defaults in `src/context/context-builder.test.ts` (US3 cenário 2) citing `data-model.md` `SectionBudget.envName`, `SectionBudget.limit`, and `SectionBudget.source`
- [X] T031 [P] [US3] Test empty, non-numeric, negative, or non-integer `CONTEXT_BUDGET_*` falls back to defaults in `src/context/context-builder.test.ts` (FR-011) citing `data-model.md` `SectionBudget.source` and `SectionBudget.limit`
- [X] T032 [P] [US3] Test `POST /chat` with low `CONTEXT_BUDGET_WINDOW` returns reduced `historyMessages` and `contextBreakdown.history` for the injected cut in `src/http/server.test.ts` (SC-008 / FR-012) citing `data-model.md` `ChatMetrics.historyMessages`, `ContextBreakdown.history`, `AssembledPrompt.history`, and `WindowCut.historyMessages`
- [X] T033 [P] [US3] Test `POST /chat` with low `CONTEXT_BUDGET_MEMORIES` returns `contextBreakdown.memories` for remaining hits only in `src/http/server.test.ts` citing `data-model.md` `ContextBreakdown.memories`, `AssembledPrompt.memories`, and `MemoryCut.hits`

### Implementation for User Story 3

- [X] T034 [US3] Make production `buildContext` in `src/context/context-builder.ts` call `readContextBudgets(process.env)` when budgets are omitted citing `data-model.md` `SectionBudget.envName` and `ContextBudgets.summary`
- [X] T035 [US3] Set `metrics.historyMessages` from `AssembledPrompt.historyMessages` and `contextBreakdown` from post-cut `AssembledPrompt.currentMessage`, `AssembledPrompt.history`, and `AssembledPrompt.memories` in `src/http/run-chat.ts` citing `data-model.md` `ChatMetrics.historyMessages`, `ContextBreakdown.currentMessage`, `ContextBreakdown.history`, `ContextBreakdown.memories`, and `AssembledPrompt.historyMessages`
- [X] T036 [US3] Restore `CONTEXT_BUDGET_*` after HTTP tests in `src/http/server.test.ts` so later cases keep default budgets citing `data-model.md` `SectionBudget.envName`
- [X] T037 [US3] Run US3 cases in `src/context/context-builder.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Tetos operáveis por ambiente; métricas fiéis ao prompt cortado

---

## Phase 6: User Story 4 — Desenvolvedor Valida os Cortes Sem Rede de Modelo (Priority: P4)

**Goal**: A suíte cobre tetos padrão, tetos baixos, ordem de corte, intocabilidade, fallback de env e breakdown pós-corte; `npm test` e `npm run typecheck` verdes; sem LLM remoto.

**Independent Test**: `npm test` no montador + HTTP fake; nenhuma chamada ao provedor de linguagem.

### Tests for User Story 4 ⚠️

- [X] T038 [P] [US4] Confirm `src/context/context-builder.test.ts` covers default budgets, low-budget cut order, untouchable sections, summary truncation, independent cuts, and invalid env fallback (FR-014) citing `data-model.md` `WindowCut.messages`, `MemoryCut.hits`, `SummaryCut.body`, `UntouchableSection.text`, and `SectionBudget.source`
- [X] T039 [P] [US4] Confirm HTTP budget tests in `src/http/server.test.ts` use fake strategy only (no remote LLM) citing `data-model.md` `AssembledPrompt.input` and `ChatMetrics.historyMessages`
- [X] T040 [P] [US4] Test first-turn `/chat` still reports `contextBreakdown.currentMessage = estimateTokens(message)` in `src/http/server.test.ts` citing `data-model.md` `ContextBreakdown.currentMessage` and `AssembledPrompt.currentMessage`
- [X] T041 [P] [US4] Test 400 / 404 / 422 paths in `src/http/server.test.ts` never need a successful `buildContext` result citing `data-model.md` `AssembledPrompt.input`

### Implementation for User Story 4

- [X] T042 [US4] Keep production assembly on `buildContext` in `src/http/run-chat.ts`; tests inject budgets or env via `src/context/context-builder.test.ts` and `src/http/server.test.ts` citing `data-model.md` `ContextBudgets.window` and `AssembledPrompt.input`
- [X] T043 [US4] Confirm `src/http/run-chat.ts` still does not add builder work to `metrics.promptTokens` citing `data-model.md` `ChatMetrics.historyMessages`
- [X] T044 [US4] Run full `npm test` and `npm run typecheck` until green (FR-015)

**Checkpoint**: Aceite da suíte sem LLM remoto

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, memória do projeto e higiene

- [X] T045 [P] Walk the automated section of `specs/013-context-section-budget/quickstart.md` and fix gaps in `src/context/context-builder.ts`, `src/http/run-chat.ts`, and `src/http/compose-input.ts`
- [X] T046 [P] Point `.cursor/rules/opspilot.mdc` SPECKIT block to `specs/013-context-section-budget/plan.md` and mention `context-builder`, `CONTEXT_BUDGET_*`, and tetos 200/1200/300
- [X] T047 Confirm `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` remain without HTTP conversation budgets
- [X] T048 Update `README.md` chat notes to mention per-section context budgets without changing arena/bench/MCP docs beyond scope
- [X] T049 Final review: no secrets in repo; `run(string)` unchanged in `src/domain/types.ts`; registry names unchanged in `src/agents/index.ts`; never read `.env` in `src/context/context-builder.ts` citing `data-model.md` `SectionBudget.envName`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP do prompt montado com tetos padrão
- **User Story 2 (Phase 4)**: Depends on US1 (`buildContext` já monta as seções); independently testable with injected low budgets
- **User Story 3 (Phase 5)**: Depends on US2 cuts; HTTP metrics after `runChat` uses the builder
- **User Story 4 (Phase 6)**: Depends on US1–US3 fakes and harness; unit tests of the builder can start after Phase 2
- **Polish (Phase 7)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — montador + `/chat` com tetos padrão
- **US2 (P2)**: After US1 — precisa da montagem para provar a ordem de corte
- **US3 (P3)**: After US2 — precisa dos cortes para o env e as métricas pós-corte
- **US4 (P4)**: Precisa dos fakes e da suíte de US1–US3

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- `readContextBudgets` antes de `buildContext` em produção
- Cortes no montador antes de métricas HTTP
- `runChat` só troca a composição; registry e `run(string)` ficam

### Parallel Opportunities

- T002–T003 in Setup
- T008–T012 US1 tests in parallel
- T018–T023 US2 tests in parallel
- T029–T033 US3 tests in parallel
- T038–T041 US4 tests in parallel
- T045–T046 polish in parallel
- After Phase 2: US2 unit tests of cut order can be written while US1 HTTP wiring proceeds (arquivos diferentes) once `buildContext` exists

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T013–T016):
Task: "Test buildContext keeps sections below default budgets in src/context/context-builder.test.ts"
Task: "Test buildContext omits absent sections in src/context/context-builder.test.ts"
Task: "Test first turn keeps raw message in src/context/context-builder.test.ts"
Task: "Test react and plan-and-execute receive the same built input in src/http/server.test.ts"
Task: "Keep 011/012 composeContextSources assertions in src/http/server.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test low window budget drops oldest messages in src/context/context-builder.test.ts"
Task: "Test low memories budget drops lowest score in src/context/context-builder.test.ts"
Task: "Test system and current message stay intact in src/context/context-builder.test.ts"
Task: "Test summary truncation keeps prefix in src/context/context-builder.test.ts"
Task: "Test window overflow does not cut memories in src/context/context-builder.test.ts"
Task: "Test last window message or top memory remains in src/context/context-builder.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test readContextBudgets defaults in src/context/context-builder.test.ts"
Task: "Test CONTEXT_BUDGET_* overrides in src/context/context-builder.test.ts"
Task: "Test invalid CONTEXT_BUDGET_* fallback in src/context/context-builder.test.ts"
Task: "Test POST /chat low window budget updates history metrics in src/http/server.test.ts"
Task: "Test POST /chat low memories budget updates memories breakdown in src/http/server.test.ts"
```

## Parallel Example: User Story 4

```bash
Task: "Confirm builder unit coverage in src/context/context-builder.test.ts"
Task: "Confirm HTTP budget tests use fakes in src/http/server.test.ts"
Task: "Test first-turn currentMessage breakdown in src/http/server.test.ts"
Task: "Test 400/404/422 skip successful build in src/http/server.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: seções abaixo dos tetos padrão entram inteiras; `react` e `plan-and-execute` recebem o mesmo prompt
5. Demo via `POST /chat`; ordem de corte, env e suíte fecham em US2–US4

### Incremental Delivery

1. Setup + Foundational → tetos, esqueleto, delegação
2. US1 → prompt único com tetos padrão (MVP)
3. US2 → tetos baixos cortam na ordem certa
4. US3 → `CONTEXT_BUDGET_*` e métricas pós-corte
5. US4 → suíte fake sem LLM remoto
6. Polish → quickstart + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`buildContext` + `runChat`)
   - Dev B: US2 testes do montador (`context-builder.test.ts`) depois que T013 existir
3. US3 after US2; US4 after US1–US3

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Estratégias permanecem `run(input: string)`; o prompt orçado entra no input da borda
- HTTP de produção não inventa texto de sistema; testes do montador passam `system` explícito
- Total: 49 tasks (T001–T049)
