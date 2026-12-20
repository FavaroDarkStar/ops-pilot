# Tasks: Sumarização de Histórico

**Input**: Design documents from `/specs/012-history-summarization/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-016, FR-017, US4 e constitution princípio 5 exigem sumarizador fake, estratégia fake e store `:memory:` / em memória.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto da poda, tipos e contratos, sem ligar ainda o `/chat`

- [X] T001 Create `src/context/prune.ts` exporting placeholder `RECENT_WINDOW`, `PRUNE_BATCH`, `SUMMARY_TOKEN_TARGET`, and `selectHistoryWindow` per `contracts/summarizer.md` citing `data-model.md` `RecentWindow.limit`, `PruneBatch.size`, and `SummaryTarget.tokens`
- [X] T002 [P] Create `src/context/prune.test.ts` importing `node:test` / `node:assert/strict`
- [X] T003 [P] Create `src/context/summarizer.ts` exporting placeholder `SummarizeFn`, `createLlmSummarizer`, and summary output schema per `contracts/summarizer.md` citing `data-model.md` `SummarizeInput.previousSummary`, `SummarizeInput.batch`, and `ConversationSummary.summary`
- [X] T004 [P] Create `src/store/summary-store.ts` with `ConversationSummaryStore` (`get` / `upsert`) per `contracts/summary-store.md` citing `data-model.md` `ConversationSummary.conversationId`, `ConversationSummary.summary`, `ConversationSummary.coveredCount`, and `ConversationSummary.updatedAt`
- [X] T005 [P] Add `ConversationSummary` and `TraceEventType` `"summarize"` in `src/domain/types.ts` citing `data-model.md` `ConversationSummary.conversationId`, `ConversationSummary.summary`, `ConversationSummary.coveredCount`, `ConversationSummary.updatedAt`, `SummarizeEvent.type`, and `SummarizeEvent.content`
- [X] T006 [P] Add `listMessages(conversationId)` to `ConversationStore` in `src/store/conversation-store.ts` per `contracts/conversation-store.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Janela pura, `listMessages`, stores de resumo, sumarizador e composição — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T007 Implement `selectHistoryWindow` in `src/context/prune.ts` returning `recent`, `overflow`, and `batch | null` per research Decisão 1 citing `data-model.md` `RecentWindow.limit`, `RecentWindow.messages`, `Overflow.messages`, `PruneBatch.size`, and `PruneBatch.messages`
- [X] T008 Implement `listMessages` in `src/store/sqlite-conversation-store.ts` and `src/store/memory-conversation-store.ts` (ordem cronológica; id ausente → `ConversationNotFoundError`) per `contracts/conversation-store.md`
- [X] T009 [P] Implement `MemoryConversationSummaryStore` in `src/store/memory-summary-store.ts` citing `data-model.md` `ConversationSummary.conversationId`, `ConversationSummary.summary`, `ConversationSummary.coveredCount`, and `ConversationSummary.updatedAt`
- [X] T010 [P] Implement `SqliteConversationSummaryStore` in `src/store/sqlite-summary-store.ts` with idempotent DDL `conversation_summaries` and prepared statements per `contracts/summary-store.md` citing `data-model.md` `ConversationSummary.conversationId`, `ConversationSummary.summary`, `ConversationSummary.coveredCount`, and `ConversationSummary.updatedAt`
- [X] T011 Implement `createLlmSummarizer` in `src/context/summarizer.ts` with merge prompt, `SummaryTarget.tokens` guidance, and zod parse of non-empty `ConversationSummary.summary` citing `data-model.md` `SummarizeInput.previousSummary`, `SummarizeInput.batch`, `SummaryTarget.tokens`, and `ConversationSummary.summary`
- [X] T012 Extend `composeContextSources` in `src/http/compose-input.ts` to accept optional summary, emit `Resumo da conversa:` and keep `Histórico da conversa:` for verbatim messages citing `data-model.md` `ContextSource.kind`, `ContextSource.text`, and `HistoryWindow.summary`
- [X] T013 Extend `ChatAppDeps` in `src/http/server.ts` and `ChatTurnInput` in `src/http/run-chat.ts` with `summaries` and `summarize`; keep existing `src/http/server.test.ts` helpers compiling with in-memory fakes citing `data-model.md` `ConversationSummary.conversationId`
- [X] T014 Run `npm run typecheck` to confirm foundational types in `src/domain/types.ts`, `src/context/prune.ts`, `src/context/summarizer.ts`, `src/store/summary-store.ts`, and `src/http/compose-input.ts`

**Checkpoint**: Foundation ready — janela, stores, sumarizador e composição existem; `/chat` ainda não poda o histórico

---

## Phase 3: User Story 1 — Plantonista Continua o Plantão Sem Perder o que Saiu da Janela (Priority: P1) 🎯 MVP

**Goal**: O contexto leva no máximo 8 mensagens recentes por extenso; overflow de 1–7 permanece por extenso; no primeiro lote de 8 o resumo (~150 tokens) entra no contexto junto com as 8 recentes.

**Independent Test**: Estratégia fake + sumarizador fake; gravar 16 mensagens com decisão plantada; `POST /chat`; assertar resumo + 8 recentes no input e decisão no resumo.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T015 [P] [US1] Test `selectHistoryWindow` with 0–8 messages keeps all in `recent` and `batch = null` in `src/context/prune.test.ts` (SC-001 / FR-001) citing `data-model.md` `RecentWindow.limit`, `RecentWindow.messages`, and `PruneBatch.messages`
- [X] T016 [P] [US1] Test `selectHistoryWindow` with 9–15 messages and `coveredCount = 0` keeps overflow verbatim and `batch = null` in `src/context/prune.test.ts` (FR-002) citing `data-model.md` `Overflow.messages` and `RecentWindow.messages`
- [X] T017 [P] [US1] Test `POST /chat` with at most 8 stored messages injects them verbatim, calls no summarizer, and omits `summarize` in `src/http/server.test.ts` (SC-001 / FR-001 / FR-007) citing `data-model.md` `RecentWindow.messages`, `HistoryWindow.summary`, and `ChatMetrics.historyMessages`
- [X] T018 [P] [US1] Test `POST /chat` with 16 stored messages and a planted decision injects fake summary plus 8 recent messages and keeps the decision in the summary text in `src/http/server.test.ts` (SC-002 / FR-003 / FR-004 / FR-007) citing `data-model.md` `PruneBatch.messages`, `ConversationSummary.summary`, `HistoryWindow.summary`, `HistoryWindow.verbatim`, and `SummaryTarget.tokens`
- [X] T019 [P] [US1] Update legacy window-12 assertions in `src/http/server.test.ts` so 9–15 stored messages keep overflow + 8 recent (`historyMessages` = verbatim count) citing `data-model.md` `ChatMetrics.historyMessages`, `Overflow.messages`, and `RecentWindow.limit`

### Implementation for User Story 1

- [X] T020 [US1] Change `HISTORY_WINDOW` to `RECENT_WINDOW` and load `listMessages` plus current summary in `src/http/run-chat.ts` citing `data-model.md` `RecentWindow.limit` and `ConversationSummary.coveredCount`
- [X] T021 [US1] In `src/http/run-chat.ts`, when `PruneBatch` exists call `summarize` before `strategy.run` and compose summary + verbatim citing `data-model.md` `PruneBatch.messages`, `SummarizeInput.previousSummary`, `SummarizeInput.batch`, `HistoryWindow.summary`, and `HistoryWindow.verbatim`
- [X] T022 [US1] Persist the new summary only after strategy success in `src/http/run-chat.ts` (`coveredCount` += `PruneBatch.size`) citing `data-model.md` `ConversationSummary.summary`, `ConversationSummary.coveredCount`, and `ConversationSummary.updatedAt`
- [X] T023 [US1] Set `metrics.historyMessages` to verbatim length and `contextBreakdown.history` from composed history text including summary in `src/http/run-chat.ts` citing `data-model.md` `ChatMetrics.historyMessages`, `HistoryWindow.historyMessages`, `ContextBreakdown.history`, and `ContextSource.text`
- [X] T024 [US1] Inject `MemoryConversationSummaryStore` and fake `summarize` from `src/http/server.test.ts` helpers; production wiring stays for later citing `data-model.md` `ConversationSummary.conversationId`
- [X] T025 [US1] Run US1 cases in `src/context/prune.test.ts` and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — conversa longa não perde o lote que saiu da janela; resumo entra no contexto

---

## Phase 4: User Story 2 — O Resumo Só É Refeito em Lote de 8, Nunca a Cada Pedido (Priority: P2)

**Goal**: Com 1–7 mensagens novas fora da janela o sumarizador não roda. No lote seguinte, uma mescla substitui o resumo. `summarize` aparece só no turno que persistiu o resumo.

**Independent Test**: Fake que conta invocações; turnos com overflow 1–7 → 0 chamadas; lote seguinte → 1 chamada com `previousSummary`.

### Tests for User Story 2 ⚠️

- [X] T026 [P] [US2] Test after a persisted summary, 1–7 newly uncovered messages do not call the summarizer and keep the stored text in `src/http/server.test.ts` (SC-003 / FR-008) citing `data-model.md` `Overflow.messages`, `ConversationSummary.summary`, and `ConversationSummary.coveredCount`
- [X] T027 [P] [US2] Test the next full batch calls the summarizer once with `previousSummary` and the 8-message batch, then replaces the stored summary in `src/http/server.test.ts` (SC-004 / FR-005 / FR-006) citing `data-model.md` `SummarizeInput.previousSummary`, `SummarizeInput.batch`, `PruneBatch.messages`, and `ConversationSummary.summary`
- [X] T028 [P] [US2] Test `200` without a new summary has no `summarize` event, and `200` that persisted a summary includes `SummarizeEvent` in `src/http/server.test.ts` (SC-005 / FR-009) citing `data-model.md` `SummarizeEvent.type` and `SummarizeEvent.content`
- [X] T029 [P] [US2] Test summarizer throw or empty text still returns `200`, keeps the previous summary, and omits `summarize` in `src/http/server.test.ts` (FR-013) citing `data-model.md` `ConversationSummary.summary` and `SummarizeEvent.type`
- [X] T030 [P] [US2] Test strategy timeout on a batch-eligible turn returns `504` and does not advance `coveredCount` in `src/http/server.test.ts` (FR-014) citing `data-model.md` `ConversationSummary.coveredCount`

### Implementation for User Story 2

- [X] T031 [US2] In `src/http/run-chat.ts`, skip `summarize` when `selectHistoryWindow` returns `batch = null` and reuse the stored summary citing `data-model.md` `Overflow.messages` and `ConversationSummary.summary`
- [X] T032 [US2] Pass stored `ConversationSummary.summary` as `previousSummary` on later batches in `src/http/run-chat.ts` citing `data-model.md` `SummarizeInput.previousSummary` and `ConversationSummary.summary`
- [X] T033 [US2] Prefix `{ type: "summarize", content }` on the `200` trace only after a successful upsert in `src/http/run-chat.ts` citing `data-model.md` `SummarizeEvent.type` and `SummarizeEvent.content`
- [X] T034 [US2] On summarizer failure or empty output, keep previous summary + uncovered verbatim messages in `src/http/run-chat.ts` citing `data-model.md` `ConversationSummary.summary` and `HistoryWindow.verbatim`
- [X] T035 [US2] Keep 400 / 404 / 422 paths in `src/http/server.ts` from calling `summarize` citing `data-model.md` `ConversationSummary.coveredCount`
- [X] T036 [US2] Run US2 cases in `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Lote de 8 e evento `summarize` observáveis; pedidos intermediários reutilizam o resumo

---

## Phase 5: User Story 3 — Resumo Sobrevive ao Reinício e Fica Isolado por Conversa (Priority: P3)

**Goal**: Resumo e cursor sobrevivem ao reabrir o arquivo de dados; outra conversa não herda o resumo; mensagens originais permanecem.

**Independent Test**: Upsert em arquivo temporário; reabrir o store; `get` devolve o mesmo resumo; outra conversa continua `null`; `listMessages` ainda traz o lote.

### Tests for User Story 3 ⚠️

- [X] T037 [P] [US3] Test `SqliteConversationSummaryStore(":memory:")` upsert/get/replace in `src/store/sqlite-summary-store.test.ts` (US4 cenário 1) citing `data-model.md` `ConversationSummary.conversationId`, `ConversationSummary.summary`, `ConversationSummary.coveredCount`, and `ConversationSummary.updatedAt`
- [X] T038 [P] [US3] Test `get` without a row returns `null` in `src/store/sqlite-summary-store.test.ts` citing `data-model.md` `ConversationSummary.conversationId`
- [X] T039 [P] [US3] Test summary survives close/reopen of the same file in `src/store/sqlite-summary-store.test.ts` (SC-006) citing `data-model.md` `ConversationSummary.summary` and `ConversationSummary.coveredCount`
- [X] T040 [P] [US3] Test two conversations keep isolated summaries in `src/store/sqlite-summary-store.test.ts` and `src/store/memory-summary-store.test.ts` (SC-006) citing `data-model.md` `ConversationSummary.conversationId`
- [X] T041 [P] [US3] Test `listMessages` still returns original batch messages after prune in `src/store/sqlite-conversation-store.test.ts` and `src/http/server.test.ts` (FR-010) citing `data-model.md` `PruneBatch.messages`

### Implementation for User Story 3

- [X] T042 [US3] Wire `SqliteConversationSummaryStore` and `createLlmSummarizer(createModel)` in `src/index.ts` on the same `OPSPILOT_DB` citing `data-model.md` `ConversationSummary.conversationId`
- [X] T043 [US3] Confirm `src/http/run-chat.ts` never deletes conversation messages when advancing `coveredCount` citing `data-model.md` `ConversationSummary.coveredCount` and `PruneBatch.messages`
- [X] T044 [US3] Run US3 cases in `src/store/sqlite-summary-store.test.ts`, `src/store/memory-summary-store.test.ts`, and `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Persistência e isolamento do resumo verificáveis sem LLM remoto

---

## Phase 6: User Story 4 — Desenvolvedor Valida Poda e Resumo Sem Rede de Modelo (Priority: P4)

**Goal**: A suíte cobre store `:memory:`, janela, lote, mescla, evento, isolamento e falha do fake; `npm test` e `npm run typecheck` verdes.

**Independent Test**: `npm test` nos stores + HTTP fake; nenhuma chamada ao provedor de linguagem.

### Tests for User Story 4 ⚠️

- [X] T045 [P] [US4] Test `listMessages` chronological / empty / unknown id in `src/store/sqlite-conversation-store.test.ts` and `src/store/memory-conversation-store.test.ts` per `contracts/conversation-store.md`
- [X] T046 [P] [US4] Test `MemoryConversationSummaryStore` get/upsert/isolation in `src/store/memory-summary-store.test.ts` citing `data-model.md` `ConversationSummary.conversationId` and `ConversationSummary.summary`
- [X] T047 [P] [US4] Test summarizer output schema rejects empty text and fake records `previousSummary` + batch in `src/context/summarizer.test.ts` (FR-016) citing `data-model.md` `ConversationSummary.summary`, `SummarizeInput.previousSummary`, and `SummarizeInput.batch`
- [X] T048 [P] [US4] Confirm HTTP prune tests in `src/http/server.test.ts` use fake strategy and fake summarizer only (no remote LLM) citing `data-model.md` `SummarizeInput.batch` and `ChatMetrics.historyMessages`
- [X] T049 [P] [US4] Test `contextBreakdown.history` includes injected summary text in `src/http/server.test.ts` (FR-012) citing `data-model.md` `ContextBreakdown.history` and `ContextSource.text`

### Implementation for User Story 4

- [X] T050 [US4] Keep production summarizer on `createLlmSummarizer` in `src/context/summarizer.ts`; tests inject fakes via `src/http/server.test.ts` citing `data-model.md` `SummaryTarget.tokens` and `ConversationSummary.summary`
- [X] T051 [US4] Confirm `src/http/run-chat.ts` does not add summarizer usage to `metrics.promptTokens` citing `data-model.md` `ChatMetrics.promptTokens`
- [X] T052 [US4] Run full `npm test` and `npm run typecheck` until green (FR-017)

**Checkpoint**: Aceite da suíte sem LLM remoto

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, memória do projeto e higiene

- [X] T053 [P] Walk the automated section of `specs/012-history-summarization/quickstart.md` and fix gaps in `src/context/prune.ts`, `src/context/summarizer.ts`, `src/store/sqlite-summary-store.ts`, `src/http/run-chat.ts`, and `src/http/compose-input.ts`
- [X] T054 [P] Point `.cursor/rules/opspilot.mdc` SPECKIT block to `specs/012-history-summarization/plan.md` and mention janela 8, `conversation_summaries`, and evento `summarize`
- [X] T055 Confirm `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` remain without HTTP conversation pruning
- [X] T056 Update `README.md` chat notes to mention the 8-message recent window and conversation summary without changing arena/bench/MCP docs beyond scope
- [X] T057 Final review: no secrets in repo; `run(string)` unchanged in `src/domain/types.ts`; registry names unchanged in `src/agents/index.ts`; distill 010 in `src/memory/learning-reflector.ts` still runs after the `200` citing `data-model.md` `ChatMetrics.promptTokens`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP da poda com resumo no contexto
- **User Story 2 (Phase 4)**: Depends on US1 (`runChat` já resume o primeiro lote); independently testable with fake call counts
- **User Story 3 (Phase 5)**: Depends on Foundational stores; HTTP isolation can follow US1
- **User Story 4 (Phase 6)**: Depends on US1–US3 fakes and harness; unit tests of prune/store can start after Phase 2
- **Polish (Phase 7)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — fake summarizer + 16 mensagens bastam para o MVP
- **US2 (P2)**: After US1 — precisa do primeiro resumo persistido para provar reuso e mescla
- **US3 (P3)**: Store SQLite after Foundational; smoke HTTP after US1
- **US4 (P4)**: Precisa dos fakes e da suíte de US1–US3

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- `selectHistoryWindow` antes de `runChat`
- Stores e `listMessages` antes da persistência do resumo
- Sumarizar antes da estratégia; persistir só após sucesso

### Parallel Opportunities

- T002–T006 in Setup
- T009–T010 stores in parallel after T004
- T015–T019 US1 tests in parallel
- T026–T030 US2 tests in parallel
- T037–T041 US3 tests in parallel
- T045–T049 US4 tests in parallel
- T053–T054 polish in parallel
- After Phase 2: US3 store tests can proceed in parallel with US1 HTTP work (arquivos diferentes)

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T020–T024):
Task: "Test selectHistoryWindow 0-8 messages in src/context/prune.test.ts"
Task: "Test selectHistoryWindow 9-15 overflow in src/context/prune.test.ts"
Task: "Test POST /chat <=8 messages no summary in src/http/server.test.ts"
Task: "Test POST /chat 16 messages injects summary in src/http/server.test.ts"
Task: "Update legacy window-12 assertions in src/http/server.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test 1-7 overflow does not resummarize in src/http/server.test.ts"
Task: "Test second batch merges previousSummary in src/http/server.test.ts"
Task: "Test summarize event presence/absence in src/http/server.test.ts"
Task: "Test summarizer failure keeps previous summary in src/http/server.test.ts"
Task: "Test timeout does not advance coveredCount in src/http/server.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test sqlite summary store :memory: in src/store/sqlite-summary-store.test.ts"
Task: "Test get missing summary returns null in src/store/sqlite-summary-store.test.ts"
Task: "Test summary survives reopen in src/store/sqlite-summary-store.test.ts"
Task: "Test isolated summaries per conversation in store tests"
Task: "Test original messages remain after prune in store/HTTP tests"
```

## Parallel Example: User Story 4

```bash
Task: "Test listMessages in conversation store tests"
Task: "Test MemoryConversationSummaryStore in src/store/memory-summary-store.test.ts"
Task: "Test summarizer schema/fake in src/context/summarizer.test.ts"
Task: "Confirm HTTP tests use fakes in src/http/server.test.ts"
Task: "Test contextBreakdown.history includes summary in src/http/server.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: 16 mensagens → resumo + 8 recentes no contexto; decisão plantada no resumo fake
5. Demo via `POST /chat`; lote seguinte, persistência e suíte fecham em US2–US4

### Incremental Delivery

1. Setup + Foundational → janela, stores, sumarizador, composição
2. US1 → primeiro resumo no contexto (MVP)
3. US2 → lote de 8, mescla e evento `summarize`
4. US3 → SQLite, reinício e isolamento
5. US4 → suíte fake sem LLM remoto
6. Polish → quickstart + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`runChat` + HTTP)
   - Dev B: US3 store tests (`sqlite-summary-store`)
3. US2 after US1; US4 after US1–US3

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Estratégias permanecem `run(input: string)`; resumo e janela entram no input da borda
- Sumarizador no caminho do turno; persistência do cursor só após sucesso da estratégia
- Total: 57 tasks (T001–T057)
