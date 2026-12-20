# Tasks: Conversa Persistente

**Input**: Design documents from `/specs/008-persistent-conversation/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-016, US4 e constitution princípio 5 exigem testes `:memory:` + fake, sem rede.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Esqueleto dos módulos novos, sem comportamento de conversa ainda

- [X] T001 Create `src/store/conversation-store.ts` exporting placeholder `ConversationStore` per `contracts/conversation-store.md`
- [X] T002 [P] Create `src/store/memory-conversation-store.ts` exporting placeholder `MemoryConversationStore`
- [X] T003 [P] Create `src/store/sqlite-conversation-store.ts` exporting placeholder `SqliteConversationStore`
- [X] T004 [P] Create `src/http/compose-input.ts` and `src/http/run-chat.ts` as empty modules per plan.md
- [X] T005 [P] Create `src/store/sqlite-conversation-store.test.ts` importing `node:test` / `node:assert/strict`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Contrato, tipos, erro de domínio, fake, schema HTTP e harness — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T006 Add `MessageRole` and `ConversationMessage` to `src/domain/types.ts` citing `data-model.md` `MessageRole`, `ConversationMessage.conversationId`, `ConversationMessage.role`, `ConversationMessage.content`, and `ConversationMessage.createdAt`
- [X] T007 Add `ConversationNotFoundError` to `src/domain/errors.ts` citing `data-model.md` `Conversation.id`
- [X] T008 Define `ConversationStore` (`create` / `append` / `lastMessages`) in `src/store/conversation-store.ts` per `contracts/conversation-store.md` citing `data-model.md` `Conversation.id` and `ConversationMessage.role`
- [X] T009 Implement `MemoryConversationStore` in `src/store/memory-conversation-store.ts` (create, append, lastMessages, not-found) citing `data-model.md` `Conversation.id`, `ConversationMessage.role`, and `ConversationMessage.content`
- [X] T010 Implement SQLite DDL (`conversations`, `messages`), `PRAGMA foreign_keys`, prepared statements, and `close()` in `src/store/sqlite-conversation-store.ts` citing `data-model.md` `Conversation.id`, `Conversation.createdAt`, `ConversationMessage.id`, `ConversationMessage.conversationId`, `ConversationMessage.role`, `ConversationMessage.content`, and `ConversationMessage.createdAt`
- [X] T011 Add optional `conversationId` to `chatRequestSchema` in `src/http/chat-schema.ts` citing `data-model.md` `ChatRequest.conversationId`, `ChatRequest.message`, `ChatRequest.strategy`, and `ChatRequest.reflect`
- [X] T012 Require `conversations: ConversationStore` on `ChatAppDeps` in `src/http/server.ts`; inject `MemoryConversationStore` in existing `src/http/server.test.ts` helpers so the current `/chat` suite still compiles
- [X] T013 Run `npm run typecheck` to confirm foundational types in `src/domain/types.ts`, `src/store/conversation-store.ts`, and `src/http/chat-schema.ts`

**Checkpoint**: Foundation ready — stores e schema existem; `/chat` ainda não persiste conversa

---

## Phase 3: User Story 1 — Plantonista Continua o Plantão na Mesma Conversa (Priority: P1) 🎯 MVP

**Goal**: Sem `conversationId`, o chat cria conversa e devolve o id; no turno seguinte o mesmo id injeta o histórico e isola conversas distintas.

**Independent Test**: Com estratégia fake e `MemoryConversationStore`, `POST /chat` sem id, reenviar o id devolvido e assertar que o segundo input contém o primeiro turno.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T014 [P] [US1] Test `POST /chat` without `conversationId` returns `200` with new `conversationId`, `historyMessages: 0`, and persists user+assistant in `src/http/server.test.ts` (SC-001 / FR-008 / FR-009) citing `data-model.md` `ChatResponse.conversationId`, `ChatMetrics.historyMessages`, `Conversation.id`, and `ConversationMessage.role`
- [X] T015 [P] [US1] Test second `POST /chat` with the returned `conversationId` makes the fake strategy receive the first-turn history and returns the same id in `src/http/server.test.ts` (SC-002 / FR-010 / FR-012) citing `data-model.md` `ChatRequest.conversationId`, `HistoryWindow.messages`, and `ChatResponse.conversationId`
- [X] T016 [P] [US1] Test two conversations stay isolated: continuing the first does not inject messages of the second in `src/http/server.test.ts` (US1 scenario 3) citing `data-model.md` `ConversationMessage.conversationId`
- [X] T017 [P] [US1] Test unknown `conversationId` returns `404` `conversation_not_found` and does not call the fake strategy in `src/http/server.test.ts` (SC-005 / FR-011) citing `data-model.md` `Conversation.id` and `ChatRequest.conversationId`
- [X] T018 [P] [US1] Test invalid `conversationId` (empty / wrong type) returns `400` and does not call the fake in `src/http/server.test.ts` (SC-005 / FR-007) citing `data-model.md` `ChatRequest.conversationId`

### Implementation for User Story 1

- [X] T019 [US1] Implement pure `composeStrategyInput(history, message)` in `src/http/compose-input.ts` (empty history returns `message` unchanged) per research Decisão 5 citing `data-model.md` `HistoryWindow.messages`, `ConversationMessage.role`, `ConversationMessage.content`, and `ChatRequest.message`
- [X] T020 [US1] Implement `runChat` in `src/http/run-chat.ts`: create if id omitted; `lastMessages`; compose; `strategy.run(string)`; append user+assistant only after success; attach `historyMessages` per research Decisão 4 and Decisão 6 citing `data-model.md` `Conversation.id`, `HistoryWindow.limit`, `HistoryWindow.messages`, `ChatMetrics.historyMessages`, `ConversationMessage.role`, and `ChatResponse.conversationId`
- [X] T021 [US1] Wire `POST /chat` in `src/http/server.ts` to `runChat`; map `ConversationNotFoundError` to `404`; keep `400`/`422`/`504`/`500`; response includes `conversationId` per `contracts/chat-http.md` citing `data-model.md` `ChatResponse.conversationId`, `ChatResponse.answer`, `ChatResponse.trace`, `ChatResponse.metrics`, and `ChatMetrics.historyMessages`
- [X] T022 [US1] Update existing `/chat` assertions in `src/http/server.test.ts` to expect `conversationId` and `metrics.historyMessages` on `200` without breaking strategy/timeout cases citing `data-model.md` `ChatMetrics.llmCalls`, `ChatMetrics.latencyMs`, and `ChatMetrics.historyMessages`
- [X] T023 [US1] Inject `SqliteConversationStore` with the same `OPSPILOT_DB` path as `SqliteOpsStore` in `src/index.ts` citing `data-model.md` `Conversation.id`
- [X] T024 [US1] Run US1 cases in `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — plantonista abre e continua a mesma conversa via `/chat`

---

## Phase 4: User Story 2 — Histórico Sobrevive ao Reinício do Processo (Priority: P2)

**Goal**: Conversas gravadas no arquivo SQLite continuam legíveis depois de fechar e reabrir o store.

**Independent Test**: Gravar conversa em arquivo temporário, reabrir `SqliteConversationStore` no mesmo path e ler `lastMessages`.

### Tests for User Story 2 ⚠️

- [X] T025 [P] [US2] Test `create` + `append` + `lastMessages` order and limit on `SqliteConversationStore(":memory:")` in `src/store/sqlite-conversation-store.test.ts` (US2 scenario 2 / FR-004) citing `data-model.md` `Conversation.id`, `ConversationMessage.role`, `ConversationMessage.content`, and `ConversationMessage.createdAt`
- [X] T026 [P] [US2] Test `lastMessages` on a newly created empty conversation returns `[]` in `src/store/sqlite-conversation-store.test.ts` citing `data-model.md` `Conversation.id`
- [X] T027 [P] [US2] Test `append` and `lastMessages` on unknown id throw `ConversationNotFoundError` in `src/store/sqlite-conversation-store.test.ts` citing `data-model.md` `Conversation.id`
- [X] T028 [P] [US2] Test CHECK rejects `role` outside `user` \| `assistant` in `src/store/sqlite-conversation-store.test.ts` citing `data-model.md` `MessageRole` and `ConversationMessage.role`
- [X] T029 [P] [US2] Test write, `close()`, reopen the same temp file, and `lastMessages` returns the same history in `src/store/sqlite-conversation-store.test.ts` (SC-004 / US2 scenario 1) citing `data-model.md` `Conversation.id` and `ConversationMessage.content`

### Implementation for User Story 2

- [X] T030 [US2] Finish `SqliteConversationStore.create` / `append` / `lastMessages` in `src/store/sqlite-conversation-store.ts` (id `conv-<epochMs>-<hex>`, last N chronological, not-found) per `contracts/conversation-store.md` citing `data-model.md` `Conversation.id`, `Conversation.createdAt`, `ConversationMessage.conversationId`, `ConversationMessage.role`, `ConversationMessage.content`, and `ConversationMessage.createdAt`
- [X] T031 [US2] Confirm production bootstrap in `src/index.ts` opens `SqliteConversationStore` on `process.env.OPSPILOT_DB ?? "./data/opspilot.db"` (same file as ops store) citing `data-model.md` `Conversation.id`
- [X] T032 [US2] Run US2 cases in `src/store/sqlite-conversation-store.test.ts` via `npm test` until green

**Checkpoint**: Histórico SQLite sobrevive a reabrir o arquivo

---

## Phase 5: User Story 3 — Prompt Recebe no Máximo as 12 Últimas Mensagens (Priority: P3)

**Goal**: A composição injeta no máximo 12 mensagens anteriores e expõe `metrics.historyMessages`.

**Independent Test**: Gravar mais de 12 mensagens no fake, chamar `/chat` e assertar que o input da estratégia contém só as 12 últimas e `historyMessages === 12`.

### Tests for User Story 3 ⚠️

- [X] T033 [P] [US3] Test first turn reports `historyMessages: 0` and fake input equals the raw `message` in `src/http/server.test.ts` (US3 scenario 1) citing `data-model.md` `ChatMetrics.historyMessages` and `ChatRequest.message`
- [X] T034 [P] [US3] Test a conversation with 1–12 stored messages injects all of them in order and `historyMessages` equals that count in `src/http/server.test.ts` (US3 scenario 2 / SC-002) citing `data-model.md` `HistoryWindow.messages`, `HistoryWindow.limit`, and `ChatMetrics.historyMessages`
- [X] T035 [P] [US3] Test more than 12 stored messages injects only the 12 most recent, `historyMessages` is 12, and older messages remain in the store in `src/http/server.test.ts` (US3 scenario 3 / SC-003) citing `data-model.md` `HistoryWindow.limit`, `HistoryWindow.messages`, and `ChatMetrics.historyMessages`

### Implementation for User Story 3

- [X] T036 [US3] Enforce `HISTORY_WINDOW = 12` in `src/http/run-chat.ts` (`lastMessages(conversationId, 12)`) and set `metrics.historyMessages` to `history.length` citing `data-model.md` `HistoryWindow.limit`, `HistoryWindow.conversationId`, and `ChatMetrics.historyMessages`
- [X] T037 [US3] Keep `composeStrategyInput` in `src/http/compose-input.ts` listing history oldest→newest with `user:` / `assistant:` prefixes per research Decisão 5 citing `data-model.md` `ConversationMessage.role` and `ConversationMessage.content`
- [X] T038 [US3] Run US3 cases in `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: Teto de 12 e métrica `historyMessages` observáveis

---

## Phase 6: User Story 4 — Desenvolvedor Valida Store e Chat Sem Rede (Priority: P4)

**Goal**: Suíte determinística cobre store `:memory:`, fake HTTP, falhas que não gravam turno, e `npm test` / `typecheck` verdes.

**Independent Test**: `npm test` e `npm run typecheck` sem LLM e sem rede.

### Tests for User Story 4 ⚠️

- [X] T039 [P] [US4] Test timeout (`504`) does not append the failed turn in `src/http/server.test.ts` citing `data-model.md` `Conversation.id` and `ConversationMessage.content`
- [X] T040 [P] [US4] Test strategy throw (`500`) does not append the failed turn in `src/http/server.test.ts` citing `data-model.md` `ConversationMessage.role`
- [X] T041 [P] [US4] Test `MemoryConversationStore` create/append/lastMessages/not-found in `src/http/server.test.ts` or a colocated store test using the fake from `src/store/memory-conversation-store.ts` citing `data-model.md` `Conversation.id` and `ConversationMessage.content`
- [X] T042 [P] [US4] Confirm HTTP conversation tests use `MemoryConversationStore` + fake strategy and SQLite store tests use `:memory:` (no network) in `src/http/server.test.ts` and `src/store/sqlite-conversation-store.test.ts`

### Implementation for User Story 4

- [X] T043 [US4] Ensure `src/http/server.ts` does not append on timeout or handler error (append only after successful `runChat`) citing `data-model.md` `ConversationMessage.role`
- [X] T044 [US4] Run full `npm test` and `npm run typecheck` until green (FR-017 / SC-006)

**Checkpoint**: Suíte `:memory:` + fake verde, sem rede

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, memória do projeto e higiene

- [X] T045 [P] Walk the automated section of `specs/008-persistent-conversation/quickstart.md` and fix gaps in `src/http/server.ts`, `src/http/run-chat.ts`, and `src/store/sqlite-conversation-store.ts`
- [X] T046 [P] Point `.cursor/rules/opspilot.mdc` SPECKIT block to `specs/008-persistent-conversation/plan.md` and mention `ConversationStore` under `store/`
- [X] T047 Confirm `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` remain without `conversationId` / conversation history
- [X] T048 Final review: no secrets; prepared statements only in `src/store/sqlite-conversation-store.ts`; `run(string)` unchanged in `src/domain/types.ts` citing `data-model.md` `ChatRequest.conversationId` and `HistoryWindow.limit`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP do chat com conversa
- **User Story 2 (Phase 4)**: Depends on Foundational (SQLite store); independently testable via arquivo temporário; bootstrap HTTP já ligado em US1
- **User Story 3 (Phase 5)**: Depends on US1 (`runChat` + `/chat`); teto de 12
- **User Story 4 (Phase 6)**: Depends on US1–US3 para a suíte completa; casos de timeout/500
- **Polish (Phase 7)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — fake store basta; não depende de US2
- **US2 (P2)**: After Foundational — testa SQLite direto; não depende do HTTP
- **US3 (P3)**: Needs US1 composition path
- **US4 (P4)**: Needs US1 HTTP harness; fecha regressão e falhas

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- Store/schema before `runChat`
- `composeStrategyInput` before wiring `/chat`
- Persistência SQLite (US2) pode seguir em paralelo ao HTTP (US1) depois da Phase 2, em arquivos diferentes

### Parallel Opportunities

- T002–T005 in Setup
- T006–T007 (types/errors) then T008–T011 em arquivos distintos quando as dependências de tipo existirem
- T014–T018 US1 tests in parallel
- T025–T029 US2 tests in parallel
- T033–T035 US3 tests in parallel
- T039–T042 US4 tests in parallel
- T045–T046 polish in parallel
- After Phase 2: US1 (HTTP) and US2 (SQLite) can proceed in parallel

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T019–T021):
Task: "Test POST /chat without conversationId in src/http/server.test.ts"
Task: "Test continuation with returned conversationId in src/http/server.test.ts"
Task: "Test conversation isolation in src/http/server.test.ts"
Task: "Test unknown conversationId 404 in src/http/server.test.ts"
Task: "Test invalid conversationId 400 in src/http/server.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test SQLite lastMessages order/limit in src/store/sqlite-conversation-store.test.ts"
Task: "Test empty conversation lastMessages in src/store/sqlite-conversation-store.test.ts"
Task: "Test unknown id throws in src/store/sqlite-conversation-store.test.ts"
Task: "Test role CHECK in src/store/sqlite-conversation-store.test.ts"
Task: "Test reopen temp file persistence in src/store/sqlite-conversation-store.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test historyMessages 0 on first turn in src/http/server.test.ts"
Task: "Test historyMessages equals stored count ≤12 in src/http/server.test.ts"
Task: "Test window of 12 when more messages exist in src/http/server.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: abrir conversa + continuar com o id; fake vê o histórico
5. Demo via `POST /chat`; persistência em arquivo fecha em US2

### Incremental Delivery

1. Setup + Foundational → contrato, fake, DDL, schema
2. US1 → `/chat` com `conversationId` e histórico (MVP)
3. US2 → SQLite `:memory:` + reabertura de arquivo
4. US3 → janela de 12 + `historyMessages`
5. US4 → falhas sem gravar turno; suíte verde
6. Polish → quickstart + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`runChat` + `/chat`)
   - Dev B: US2 (`SqliteConversationStore` + testes `:memory:`)
3. US3 after US1; US4 after US1–US3

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Spec FR-013: gravar o turno só após sucesso — o rascunho que faz `append` user antes de `strategy.run` **não** entra nas tasks
- Estratégias permanecem `run(input: string)`; histórico entra por `composeStrategyInput`
- Total: 48 tasks (T001–T048)
