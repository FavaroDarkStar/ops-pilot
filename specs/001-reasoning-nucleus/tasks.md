# Tasks: OpsPilot Reasoning Nucleus

**Input**: Design documents from `specs/001-reasoning-nucleus/`

**Prerequisites**: plan.md ✅, spec.md ✅, research.md ✅, data-model.md ✅, contracts/ ✅

**Tests**: Incluídos — spec pede testes determinísticos de store e formatação de trace (SC-004); constitution: lógica nova nasce com teste.

**Organization**: Por user story. Constraints de campo citam `data-model.md` (`Entity.field`).

## Format: `[ID] [P?] [Story?] Description`

- **[P]**: paralelo (arquivos diferentes, sem dependência incompleta)
- **[US#]**: user story (só nas fases de story)
- Todo item tem caminho de arquivo

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Scripts, env de exemplo e pastas do `plan.md`.

- [X] T001 Create directories `src/domain`, `src/models`, `src/services`, `src/agents`, `src/trace`, `src/scripts` per `specs/001-reasoning-nucleus/plan.md`
- [X] T002 [P] Add `DATABASE_URL=` to `.env.example` and script `"seed": "tsx --env-file=.env src/scripts/seed.ts"` in `package.json` (do not read `.env`)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Tipos, erros, IStore (memória + Postgres), seed, fábrica LLM. Bloqueia todas as stories.

**⚠️ CRITICAL**: Nenhuma user story começa antes deste checkpoint.

- [X] T003 Define domain types `Service`, `Alert`, `Incident`, `TraceEvent`, `ExecutionMetrics`, `ReasoningStrategy` in `src/domain/types.ts` citing `data-model.md` (`Service.name`; `Alert.id`, `Alert.service`, `Alert.description`, `Alert.severity`, `Alert.status`; `Incident.id`, `Incident.title`, `Incident.service`, `Incident.severity`, `Incident.status`, `Incident.createdAt`, `Incident.resolvedAt`; `TraceEvent.type`, `TraceEvent.content`, `TraceEvent.tool`, `TraceEvent.toolArgs`; `ExecutionMetrics.llmCalls`, `ExecutionMetrics.latencyMs`)
- [X] T004 [P] Define `IncidentNotFoundError` and `ConfigError` in `src/domain/errors.ts` per `data-model.md` Domain Errors
- [X] T005 [P] Implement Sequelize connection from `DATABASE_URL` in `src/models/sequelize.ts`
- [X] T006 Implement Sequelize models `Service`, `Alert`, `Incident` in `src/models/service.ts`, `src/models/alert.ts`, `src/models/incident.ts` citing `data-model.md` (`Service.name`; `Alert.id`, `Alert.service`, `Alert.description`, `Alert.severity`, `Alert.status`; `Incident.id`, `Incident.title`, `Incident.service`, `Incident.severity`, `Incident.status`, `Incident.createdAt`, `Incident.resolvedAt`)
- [X] T007 Define async `IStore` in `src/services/store.ts` and implement `MemoryStore` in `src/services/memory-store.ts` (`getAlerts`, `createIncident` id `inc-<timestamp>-<rand>` citing `Incident.id`; `resolveIncident` throws `IncidentNotFoundError`)
- [X] T008 [P] Implement `PostgresStore` wrapping Sequelize models in `src/services/postgres-store.ts` (same `IStore` contract)
- [X] T009 Implement idempotent `seedStore(store)` with 5 services and 6 alerts (3 firing, 3 resolved) in `src/services/seed.ts` citing seed rows in `data-model.md` (`Alert.id` `alert-001`–`alert-006`, `Alert.status`)
- [X] T010 Write failing-then-passing unit tests for `MemoryStore` + `seedStore` in `src/services/memory-store.test.ts`: 6 alerts, 3 firing, 3 resolved, unique incident id, resolve sets `Incident.status` resolved and `Incident.resolvedAt`, unknown id throws `IncidentNotFoundError` (no network)
- [X] T011 [P] Implement `createModel()` in `src/agents/models.ts`: `ChatOpenAI`, OpenRouter `https://openrouter.ai/api/v1`, `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` required (`ConfigError`), temperature 0
- [X] T012 Implement `npm run seed` entry in `src/scripts/seed.ts`: connect, `sync` schema, `seedStore(PostgresStore)`, print 5 services / 6 alerts counts

**Checkpoint**: `npm test` (store) e `npm run typecheck` verdes.

---

## Phase 3: User Story 1 — Detectar e escalar alertas ativos via agente (Priority: P1) 🎯 MVP

**Goal**: Pergunta em linguagem natural sobre alertas ativos; ReAct consulta o store e devolve síntese + trace tipado.

**Independent Test**: `npm run arena -- --strategies react --input "Quais alertas estão ativos?"` cita `payment-api`, `auth-service`, `order-service`; trace `thought → action → observation → answer`.

### Tests

> Escrever primeiro; devem falhar até o builder existir.

- [X] T013 [P] [US1] Write unit tests for `buildTraceFromMessages` in `src/trace/builder.test.ts`: sequence `thought→action→observation→answer`; `action` has `TraceEvent.tool` and `TraceEvent.toolArgs`; last event `TraceEvent.type` `answer`

### Implementation

- [X] T014 [US1] Implement `createListAlertsTool` + `createTools(store)` in `src/agents/tools.ts` with zod `{ status }` per `contracts/tools.md`; filter `Alert.status` (`data-model.md`)
- [X] T015 [P] [US1] Implement pure `buildTraceFromMessages` in `src/trace/builder.ts` mapping messages to `TraceEvent.type` / `TraceEvent.content` / `TraceEvent.tool` / `TraceEvent.toolArgs` (`data-model.md`)
- [X] T016 [US1] Implement `ReactStrategy` (`name: "react"`) in `src/agents/react.ts`: `createReactAgent`, `recursionLimit: maxIterations * 3`, catch recursion → `answer` iteration-limit; return `ExecutionMetrics.llmCalls` and `ExecutionMetrics.latencyMs`
- [X] T017 [US1] Implement arena CLI in `src/arena.ts` per `contracts/arena-cli.md`: flags `--strategies`, `--input`, `--max-iterations`; validate with zod; `ConfigError` if OpenRouter env missing; Postgres store + seed assumed; print Trace / Metrics / Answer

**Checkpoint**: typecheck + test verdes; arena ReAct lista os 3 firing.

---

## Phase 4: User Story 2 — Abrir e resolver incidentes via agente (Priority: P1)

**Goal**: Abrir incidente (título, serviço, severidade) e resolver por id via linguagem natural; id inexistente não derruba o processo.

**Independent Test**: Arena abre incidente `payment-api` critical e devolve `inc-...`; resolve pelo id; id fake → “not found”.

### Implementation

- [X] T018 [US2] Add `createOpenIncidentTool` in `src/agents/tools.ts` per `contracts/tools.md`; zod `Incident.title`, `Incident.service`, `Incident.severity` (`data-model.md`); persist via `IStore.createIncident`
- [X] T019 [US2] Add `createResolveIncidentTool` in `src/agents/tools.ts` per `contracts/tools.md`; catch `IncidentNotFoundError` as agent string; set `Incident.status` / `Incident.resolvedAt` (`data-model.md`)
- [X] T020 [US2] Register open/resolve in `createTools()` in `src/agents/tools.ts` so ReAct can call all three tools

**Checkpoint**: open + resolve + not-found via `--strategies react`.

---

## Phase 5: User Story 3 — Comparar estratégias de raciocínio na arena (Priority: P2)

**Goal**: `--strategies react,plan-and-execute` imprime dois blocos com traces e métricas; `--max-iterations` limita.

**Independent Test**: Mesmo input nas duas estratégias; P&E tem `[plan]`; ambos têm `[answer]` e métricas.

### Implementation

- [X] T021 [US3] Implement `PlanExecuteStrategy` (`name: "plan-and-execute"`) in `src/agents/plan-and-execute.ts`: StateGraph planner / executor / replanner; max 8 steps; emit `plan` / `critique` / `answer`; count `ExecutionMetrics.llmCalls`
- [X] T022 [P] [US3] Extend `src/trace/builder.ts` (or helpers) for Plan-and-Execute `TraceEvent.type` `plan` and `critique` (`data-model.md`)
- [X] T023 [US3] Extend `src/arena.ts` to run comma-separated `--strategies`, pass `maxIterations`, print one block per strategy, exit 1 only on unhandled errors (`contracts/arena-cli.md`)

**Checkpoint**: Arena comparativa; cap de iterações não trava.

---

## Phase 6: User Story 4 — Rastrear o raciocínio passo a passo (Priority: P2)

**Goal**: Trace tipado completo; `action` mostra tool e args.

**Independent Test**: ReAct `thought→action→observation→answer`; P&E inclui `plan` + pares action/observation; última linha `answer`.

### Tests

- [X] T024 [P] [US4] Extend `src/trace/builder.test.ts` with P&E sequences `plan→action→observation→answer` and with `critique`; every `action` has `TraceEvent.tool` and `TraceEvent.toolArgs`

### Implementation

- [X] T025 [US4] Render arena action lines as `[action]  <tool>(<JSON args>)` in `src/arena.ts` per `contracts/arena-cli.md`

**Checkpoint**: Testes de trace 100% sem rede; output da arena bate o contrato.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Seed real, bootstrap, validação quickstart.

- [X] T026 [P] Wire `src/index.ts` bootstrap (store factory + `ConfigError` guard); no HTTP feature scope
- [X] T027 Run `npm run seed` against Postgres, then `npm run typecheck` and `npm test` (must stay green, no LLM in tests). Seed script falhou rápido com `ConfigError` porque `DATABASE_URL` não está no `.env`; typecheck e testes unitários passaram.
- [X] T028 [P] Walk `specs/001-reasoning-nucleus/quickstart.md` validations that do not require secrets in the agent session; document any skipped arena-with-LLM steps

---

## Dependencies & Execution Order

### Phase Dependencies

```
Phase 1 Setup
  └── Phase 2 Foundational — BLOCKS stories
        ├── Phase 3 US1 MVP
        │     └── Phase 4 US2 (mesmo tools.ts / ReAct)
        │           └── Phase 5 US3
        │                 └── Phase 6 US4
        │                       └── Phase 7 Polish
```

### User Story Dependencies

| Story | Depends on | Notes |
|-------|-----------|-------|
| US1 (P1) | Phase 2 | ReAct + `list_alerts` + arena |
| US2 (P1) | US1 | Mesmo `src/agents/tools.ts` |
| US3 (P2) | US1+US2 | Precisa das 3 tools |
| US4 (P2) | US1+US3 | Valida traces das duas estratégias |

### Within phases

- T003 → T006/T007 (tipos antes de models/store)
- T007 + T009 → T010 (testes do store)
- T004 → T011 (`ConfigError`)
- T013 falha até T015
- T014 + T015 + T016 → T017
- T018 → T019 → T020 (mesmo arquivo `tools.ts`)
- T021 + T022 → T023

### Parallel Opportunities

- Phase 1: T001, T002
- Phase 2 after T003: T004, T005, T011; T007 vs T006 after types
- US1: T013 + T014 + T015 em paralelo (arquivos distintos)
- US3: T022 paralelo a T021
- US4: T024 paralelo a T025
- Polish: T026 paralelo a T028

---

## Parallel Example: User Story 1

```text
T013 src/trace/builder.test.ts
T014 src/agents/tools.ts
T015 src/trace/builder.ts
# depois: T016 react.ts → T017 arena.ts
```

---

## Implementation Strategy

### MVP (US1)

1. Phase 1–2  
2. Phase 3 US1  
3. **STOP**: arena ReAct + `npm test`  
4. US2 incidentes  
5. US3 arena comparativa  
6. US4 traces  
7. T027 seed Postgres

### Incremental Delivery

1. Foundation → `npm test` store  
2. US1 → demo alertas  
3. US2 → demo incidentes  
4. US3 → demo arena  
5. US4 + seed → feature fechada

---

## Notes

- `[P]` = arquivos distintos
- Testes de store/trace: **zero rede**
- `npm run seed` só na implement (T012/T027); Spec Kit não executa seed nesta fase
- Commit pequeno por tarefa (constitution)
- Próximo comando: `/speckit.implement`
