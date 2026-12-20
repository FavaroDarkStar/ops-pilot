# Tasks: Memória Semântica

**Input**: Design documents from `/specs/009-semantic-memory/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-016, FR-017, US4 e constitution princípio 5 exigem testes `:memory:` + fake, caso semântico com MiniLM real, HTTP sem LLM remoto.

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependência de embedding e esqueleto dos módulos novos, sem comportamento de memória ainda

- [X] T001 Install `@huggingface/transformers` and record it in `package.json` / lockfile (no `dotenv`)
- [X] T002 [P] Create `src/memory/embeddings.ts` exporting placeholder `embed` and `dot` per plan.md
- [X] T003 [P] Create `src/memory/memory-store.ts` exporting placeholder `MemoryStore` and `SqliteMemoryStore` per `contracts/memory-store.md`
- [X] T004 [P] Create `src/memory/fake-memory-store.ts` exporting placeholder `FakeMemoryStore`
- [X] T005 [P] Create `src/memory/turn-context.ts` exporting placeholder ALS helpers per research Decisão 7
- [X] T006 [P] Create `src/memory/memory-store.test.ts` importing `node:test` / `node:assert/strict`
- [X] T007 [P] Create `src/tools/remember.ts`, `src/tools/forget.ts`, and `src/tools/memory-tools.test.ts` as empty modules per `contracts/tools.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Tipos, erros, embedding, contrato do store, fake, schema HTTP e harness — bloqueia todas as stories

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T008 Add `Memory` and `RecallHit` to `src/domain/types.ts` citing `data-model.md` `Memory.id`, `Memory.userId`, `Memory.fact`, `Memory.embedding`, `Memory.createdAt`, `RecallHit.id`, `RecallHit.userId`, `RecallHit.fact`, `RecallHit.score`, and `RecallHit.createdAt`
- [X] T009 Add `InvalidMemoryFactError` and `MemoryNotFoundError` to `src/domain/errors.ts` citing `data-model.md` `Memory.fact` and `Memory.id`
- [X] T010 Implement lazy singleton `embed` (`Xenova/all-MiniLM-L6-v2`, pooling `mean`, `normalize: true`) and pure `dot` in `src/memory/embeddings.ts` per research Decisão 2 citing `data-model.md` `Memory.embedding`
- [X] T011 Define `MemoryStore` (`remember` / `recall` / `forget`) in `src/memory/memory-store.ts` per `contracts/memory-store.md` citing `data-model.md` `Memory.userId`, `Memory.fact`, and `RecallHit.score`
- [X] T012 Implement `FakeMemoryStore` in `src/memory/fake-memory-store.ts` (remember, recall, forget, isolation by `userId`) citing `data-model.md` `Memory.id`, `Memory.userId`, `Memory.fact`, `RecallHit.score`, and `RecallHit.createdAt`
- [X] T013 Implement SQLite DDL (`memories`), index `idx_memories_user_id`, BLOB float32 helpers, prepared statements, and `close()` in `src/memory/memory-store.ts` citing `data-model.md` `Memory.id`, `Memory.userId`, `Memory.fact`, `Memory.embedding`, and `Memory.createdAt`
- [X] T014 Add optional `userId` to `chatRequestSchema` in `src/http/chat-schema.ts` citing `data-model.md` `ChatRequest.userId`, `ChatRequest.message`, `ChatRequest.strategy`, `ChatRequest.reflect`, and `ChatRequest.conversationId`
- [X] T015 Require `memories: MemoryStore` on `ChatAppDeps` in `src/http/server.ts`; inject `FakeMemoryStore` in existing `src/http/server.test.ts` helpers so the current `/chat` suite still compiles citing `data-model.md` `ChatRequest.userId`
- [X] T016 Implement `runWithMemoryTurn` / `currentMemoryUserId` in `src/memory/turn-context.ts` per research Decisão 7 citing `data-model.md` `MemoryTurn.userId`
- [X] T017 Run `npm run typecheck` to confirm foundational types in `src/domain/types.ts`, `src/memory/memory-store.ts`, and `src/http/chat-schema.ts`

**Checkpoint**: Foundation ready — store, fake, embedding e `userId` no schema existem; `/chat` ainda não injeta recall

---

## Phase 3: User Story 1 — Plantonista Recebe Fatos Relevantes no Chat (Priority: P1) 🎯 MVP

**Goal**: Com `userId`, o chat recupera até 3 fatos daquele plantonista e coloca no prompt; sem `userId`, o contrato 008 permanece.

**Independent Test**: Gravar um fato no `FakeMemoryStore`, `POST /chat` com esse `userId` e assertar que a estratégia fake recebeu o fato no input.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T018 [P] [US1] Test `POST /chat` with `userId` and a stored fact makes the fake strategy input include that fact in `src/http/server.test.ts` (SC-001 / FR-011) citing `data-model.md` `ChatRequest.userId`, `ChatRequest.message`, `MemoryTurn.hits`, `RecallHit.id`, and `RecallHit.fact`
- [X] T019 [P] [US1] Test `POST /chat` without `userId` keeps the 008 prompt (no memory block) in `src/http/server.test.ts` (SC-007 / FR-012) citing `data-model.md` `ChatRequest.userId`, `ChatRequest.message`, and `MemoryTurn.hits`
- [X] T020 [P] [US1] Test invalid `userId` (empty / spaces / wrong type) returns `400` and does not call the fake in `src/http/server.test.ts` (FR-013) citing `data-model.md` `ChatRequest.userId`
- [X] T021 [P] [US1] Test `userId` with no stored facts still returns `200` and does not invent a memory block in `src/http/server.test.ts` (US2 scenario 3) citing `data-model.md` `MemoryTurn.userId` and `MemoryTurn.hits`
- [X] T022 [P] [US1] Test conversation history and recalled facts can both appear in the fake input in `src/http/server.test.ts` citing `data-model.md` `ChatRequest.conversationId`, `ChatRequest.message`, and `MemoryTurn.hits`

### Implementation for User Story 1

- [X] T023 [US1] Extend pure `composeStrategyInput(history, message, hits)` in `src/http/compose-input.ts` (no history and no hits returns `message` unchanged; hits listed as `- [id] fact` before history) per research Decisão 6 citing `data-model.md` `ChatRequest.message`, `RecallHit.id`, `RecallHit.fact`, and `MemoryTurn.hits`
- [X] T024 [US1] Extend `runChat` in `src/http/run-chat.ts`: if `userId` present call `recall(userId, message)`; compose with hits; wrap `strategy.run` in memory turn context; keep conversation append-after-success per research Decisão 5 citing `data-model.md` `MemoryTurn.userId`, `MemoryTurn.hits`, `ChatRequest.userId`, and `ChatRequest.message`
- [X] T025 [US1] Wire `POST /chat` in `src/http/server.ts` to pass `userId` and `memories` into `runChat`; keep `400`/`404`/`422`/`504`/`500`; response shape unchanged per `contracts/chat-http.md` citing `data-model.md` `ChatRequest.userId`
- [X] T026 [US1] Inject `SqliteMemoryStore` on the same `OPSPILOT_DB` path in `src/index.ts` and pass it to `createApp` citing `data-model.md` `Memory.id`
- [X] T027 [US1] Run US1 cases in `src/http/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — `/chat` com `userId` injeta fatos recuperados no prompt

---

## Phase 4: User Story 2 — Memória Isolada por Plantonista e Persistente (Priority: P2)

**Goal**: Recall de um `userId` não vê fatos de outro; gravar em arquivo e reabrir o store conserva os fatos.

**Independent Test**: Gravar fatos para dois `userId`, recuperar cada um, fechar/reabrir `SqliteMemoryStore` no mesmo arquivo e repetir o recall.

### Tests for User Story 2 ⚠️

- [X] T028 [P] [US2] Test `remember` + `recall` on `SqliteMemoryStore(":memory:")` with fake embedder returns the stored fact in `src/memory/memory-store.test.ts` citing `data-model.md` `Memory.id`, `Memory.userId`, `Memory.fact`, `RecallHit.fact`, and `RecallHit.score`
- [X] T029 [P] [US2] Test recall for user A never returns facts of user B in `src/memory/memory-store.test.ts` (SC-005 / US2 scenario 1) citing `data-model.md` `Memory.userId` and `RecallHit.userId`
- [X] T030 [P] [US2] Test write, `close()`, reopen the same temp file, and `recall` still finds the fact in `src/memory/memory-store.test.ts` (SC-005 / US2 scenario 2) citing `data-model.md` `Memory.embedding`, `Memory.createdAt`, and `Memory.fact`
- [X] T031 [P] [US2] Test `recall` with no row above the minimum returns `[]` in `src/memory/memory-store.test.ts` citing `data-model.md` `RecallHit.score`
- [X] T032 [P] [US2] Test four eligible facts return only the top 3 by score, with `createdAt` then `id` as tie-break, in `src/memory/memory-store.test.ts` (SC-003) citing `data-model.md` `RecallHit.score`, `RecallHit.createdAt`, and `RecallHit.id`

### Implementation for User Story 2

- [X] T033 [US2] Finish `SqliteMemoryStore.remember` / `recall` in `src/memory/memory-store.ts` (id `mem-<epochMs>-<hex>`, BLOB round-trip, filter by `user_id`, rank top 3, min score) per `contracts/memory-store.md` and research Decisão 3–4 citing `data-model.md` `Memory.id`, `Memory.userId`, `Memory.fact`, `Memory.embedding`, `Memory.createdAt`, `RecallHit.score`, `RecallHit.createdAt`, and `RecallHit.id`
- [X] T034 [US2] Confirm production bootstrap in `src/index.ts` opens `SqliteMemoryStore` on `process.env.OPSPILOT_DB ?? "./data/opspilot.db"` citing `data-model.md` `Memory.userId`
- [X] T035 [US2] Run US2 cases in `src/memory/memory-store.test.ts` via `npm test` until green

**Checkpoint**: Isolamento por `userId` e persistência SQLite observáveis

---

## Phase 5: User Story 3 — Gravar, Deduplicar e Esquecer Fatos (Priority: P3)

**Goal**: `remember` evita duplicata `> 0.92`; `forget` apaga no escopo do `userId`; com `userId` no chat o agente tem tools `remember` e `forget`.

**Independent Test**: `remember` duas vezes com fatos quase iguais deixa uma linha; `forget` faz o recall deixar de devolver o fato; tools recusam sem `userId`.

### Tests for User Story 3 ⚠️

- [X] T036 [P] [US3] Test `remember` of a new fact makes it available to `recall` in `src/memory/memory-store.test.ts` (US3 scenario 1) citing `data-model.md` `Memory.fact` and `Memory.userId`
- [X] T037 [P] [US3] Test second `remember` with score `> 0.92` does not insert a second row and keeps the original `fact` in `src/memory/memory-store.test.ts` (SC-004 / FR-003) citing `data-model.md` `Memory.embedding`, `Memory.fact`, and `Memory.id`
- [X] T038 [P] [US3] Test `remember` with empty / whitespace `fact` throws `InvalidMemoryFactError` in `src/memory/memory-store.test.ts` citing `data-model.md` `Memory.fact`
- [X] T039 [P] [US3] Test `forget` removes the fact for that `userId` and a later `recall` misses it in `src/memory/memory-store.test.ts` (SC-006 / FR-005) citing `data-model.md` `Memory.id` and `Memory.userId`
- [X] T040 [P] [US3] Test `forget` of unknown id or another user's id throws `MemoryNotFoundError` and leaves the other user's row in `src/memory/memory-store.test.ts` citing `data-model.md` `Memory.id` and `Memory.userId`
- [X] T041 [P] [US3] Test `remember` / `forget` tools invoke the store when ALS has `userId` and refuse without writing when ALS is empty in `src/tools/memory-tools.test.ts` (FR-014) citing `data-model.md` `Memory.fact`, `Memory.id`, and `MemoryTurn.userId`

### Implementation for User Story 3

- [X] T042 [US3] Finish `SqliteMemoryStore.remember` dedup (`score > 0.92`, keep existing) and `forget(userId, id)` in `src/memory/memory-store.ts` per research Decisão 4 citing `data-model.md` `Memory.embedding`, `Memory.fact`, `Memory.id`, and `Memory.userId`
- [X] T043 [P] [US3] Implement `createRememberTool` in `src/tools/remember.ts` with 6-rule description and `fact` `.describe()` per `contracts/tools.md` citing `data-model.md` `Memory.fact` and `MemoryTurn.userId`
- [X] T044 [P] [US3] Implement `createForgetTool` in `src/tools/forget.ts` with 6-rule description and `id` `.describe()` per `contracts/tools.md` citing `data-model.md` `Memory.id` and `MemoryTurn.userId`
- [X] T045 [US3] Concatenate memory tools onto the HTTP strategy tool list in `src/index.ts` without changing `createTools` used by `src/arena.ts`, `src/bench.ts`, and `src/mcp/server.ts` citing `data-model.md` `MemoryTurn.userId`
- [X] T046 [US3] Keep `runChat` in `src/http/run-chat.ts` setting ALS `userId` only for the `strategy.run` of that turn citing `data-model.md` `MemoryTurn.userId` and `ChatRequest.userId`
- [X] T047 [US3] Run US3 cases in `src/memory/memory-store.test.ts` and `src/tools/memory-tools.test.ts` via `npm test` until green

**Checkpoint**: Dedup, forget e tools do turno funcionando

---

## Phase 6: User Story 4 — Recall Semântico Sem LLM Remoto (Priority: P4)

**Goal**: A suíte prova que o recall acha fato sem palavra em comum (MiniLM real) e que o HTTP segue com fake, sem OpenRouter.

**Independent Test**: `npm test` no caso semântico + integração `/chat`; `npm run typecheck` verde.

### Tests for User Story 4 ⚠️

- [X] T048 [P] [US4] Test real MiniLM `recall` finds a stored fact when query and fact share no content words in `src/memory/memory-store.test.ts` (SC-002 / FR-016) citing `data-model.md` `Memory.fact`, `Memory.embedding`, and `RecallHit.score`
- [X] T049 [P] [US4] Test score exactly `0.3` is kept and score below `0.3` is dropped using the fake embedder in `src/memory/memory-store.test.ts` citing `data-model.md` `RecallHit.score`
- [X] T050 [P] [US4] Test score exactly `0.92` still inserts (dedup is strict `>`) in `src/memory/memory-store.test.ts` citing `data-model.md` `Memory.embedding`
- [X] T051 [P] [US4] Confirm HTTP memory tests use `FakeMemoryStore` + fake strategy and SQLite threshold tests use `:memory:` with fake embedder (no remote LLM) in `src/http/server.test.ts` and `src/memory/memory-store.test.ts`

### Implementation for User Story 4

- [X] T052 [US4] Keep `SqliteMemoryStore` defaulting to real `embed` from `src/memory/embeddings.ts` while tests inject the fake embedder, except the semantic case, citing `data-model.md` `Memory.embedding`
- [X] T053 [US4] Run full `npm test` and `npm run typecheck` until green (FR-018)

**Checkpoint**: Aceite semântico e suíte verdes

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Quickstart, memória do projeto e higiene

- [X] T054 [P] Walk the automated section of `specs/009-semantic-memory/quickstart.md` and fix gaps in `src/memory/memory-store.ts`, `src/http/run-chat.ts`, and `src/http/server.ts`
- [X] T055 [P] Point `.cursor/rules/opspilot.mdc` SPECKIT block to `specs/009-semantic-memory/plan.md` and mention `src/memory/` (`embeddings.ts`, `memory-store.ts`)
- [X] T056 Confirm `src/arena.ts`, `src/bench.ts`, `src/mcp/server.ts`, and `src/store/in-memory-store.ts` remain without semantic `userId` / memory tools
- [X] T057 Update `README.md` chat contract to mention optional `userId` without changing arena/bench/MCP docs beyond scope
- [X] T058 Final review: no secrets; prepared statements only in `src/memory/memory-store.ts`; `run(string)` unchanged in `src/domain/types.ts`; registry names unchanged in `src/agents/index.ts` citing `data-model.md` `ChatRequest.userId` and `MemoryTurn.hits`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP do chat com recall
- **User Story 2 (Phase 4)**: Depends on Foundational (SQLite store); independently testable via `:memory:` e arquivo temporário
- **User Story 3 (Phase 5)**: Depends on Foundational store; tools dependem de ALS (T016) e de `runChat` (US1) para o contexto do turno
- **User Story 4 (Phase 6)**: Depends on US2/US3 store completo; caso MiniLM real
- **Polish (Phase 7)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — `FakeMemoryStore` basta; não depende de US2
- **US2 (P2)**: After Foundational — testa SQLite direto; não depende do HTTP
- **US3 (P3)**: Store após Foundational; tools de `/chat` precisam do ALS e do `runChat` de US1
- **US4 (P4)**: Precisa do store SQLite (US2/US3) e do harness HTTP (US1)

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- Embedding e contrato antes de `SqliteMemoryStore.recall`
- `composeStrategyInput` antes de ligar `/chat`
- Persistência SQLite (US2) pode seguir em paralelo ao HTTP (US1) depois da Phase 2, em arquivos diferentes

### Parallel Opportunities

- T002–T007 in Setup
- T008–T009 (types/errors) then T010–T016 em arquivos distintos quando os tipos existirem
- T018–T022 US1 tests in parallel
- T028–T032 US2 tests in parallel
- T036–T041 US3 tests in parallel
- T043–T044 tools in parallel
- T048–T051 US4 tests in parallel
- T054–T055 polish in parallel
- After Phase 2: US1 (HTTP) and US2 (SQLite) can proceed in parallel

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T023–T025):
Task: "Test POST /chat with userId injects stored fact in src/http/server.test.ts"
Task: "Test POST /chat without userId has no memory block in src/http/server.test.ts"
Task: "Test invalid userId 400 in src/http/server.test.ts"
Task: "Test userId with empty memory still 200 in src/http/server.test.ts"
Task: "Test history plus recall in the same prompt in src/http/server.test.ts"
```

## Parallel Example: User Story 2

```bash
Task: "Test SQLite remember+recall in src/memory/memory-store.test.ts"
Task: "Test user isolation in src/memory/memory-store.test.ts"
Task: "Test reopen temp file persistence in src/memory/memory-store.test.ts"
Task: "Test recall empty below min score in src/memory/memory-store.test.ts"
Task: "Test top 3 ranking in src/memory/memory-store.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Test remember then recall in src/memory/memory-store.test.ts"
Task: "Test dedup > 0.92 in src/memory/memory-store.test.ts"
Task: "Test empty fact rejected in src/memory/memory-store.test.ts"
Task: "Test forget removes fact in src/memory/memory-store.test.ts"
Task: "Test forget other userId fails in src/memory/memory-store.test.ts"
Task: "Test remember/forget tools with and without ALS userId in src/tools/memory-tools.test.ts"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: `/chat` com `userId` faz o fake ver o fato; sem `userId` o prompt 008 permanece
5. Demo via `POST /chat`; SQLite, dedup e tools fecham em US2–US3

### Incremental Delivery

1. Setup + Foundational → embedding, contrato, fake, DDL, schema
2. US1 → `/chat` com `userId` e recall no prompt (MVP)
3. US2 → SQLite isolamento + reabertura + top 3
4. US3 → dedup, forget, tools `remember` / `forget`
5. US4 → MiniLM real sem palavra em comum; suíte verde
6. Polish → quickstart + memória do projeto

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`runChat` + `/chat`)
   - Dev B: US2 (`SqliteMemoryStore` + testes `:memory:`)
3. US3 after store + ALS; US4 after US1–US3

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Estratégias permanecem `run(input: string)`; recall entra por `composeStrategyInput`; `remember`/`forget` entram por tools + ALS
- `src/store/in-memory-store.ts` (`MemoryStore` do bench) não é o store desta feature
- Total: 58 tasks (T001–T058)
