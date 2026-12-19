# Tasks: Reflection Layer

**Input**: `specs/003-reflection-layer/`

**Tests**: obrigatórios (FR-013, SC-001). **Não** alterar grafos em `src/agents/react.ts` nem `src/agents/plan-and-execute.ts`. Decorator só.

## Phase 1: Setup

- [X] T001 Create scaffold `src/agents/reflect.ts` with placeholder exports from `contracts/reflect-decorator.md` (`withReflection`, `CriticFn`, `CritiqueResult`, `ReflectionOpts`)
- [X] T002 [P] Create `src/agents/reflect.test.ts` importing `node:test` / `node:assert/strict`

---

## Phase 2: Foundational

**⚠️ BLOCKS** US1–US3

- [X] T003 Extend `TraceEvent` in `src/domain/types.ts` with optional `round?`, `approved?`, `timestampMs?` (`data-model.md`)
- [X] T004 Define `critiqueSchema` (zod), `CritiqueResult`, `CriticFn`, `ReflectionOpts` in `src/agents/reflect.ts` (`data-model.md`)
- [X] T005 Run `npm run typecheck` — `TraceEvent` estendido não quebra consumidores

**Checkpoint**: tipos prontos.

---

## Phase 3: User Story 1 — Decorator de reflexão (P1) 🎯 MVP

**Independent Test**: mock da base + mock `critic`; approve / regenerate / teto / `maxReflections: 0`; sem rede.

### Tests (FAIL first)

- [X] T006 [P] [US1] Test immediate approval in `src/agents/reflect.test.ts` — 1× base, 1 `critique` `approved: true`
- [X] T007 [P] [US1] Test reject then regenerate in `src/agents/reflect.test.ts` — 2× base, feedback no segundo `input`, 2 `critique`
- [X] T008 [P] [US1] Test `maxReflections` default 2 always-reject in `src/agents/reflect.test.ts` — 3× base, 2 `critique` com `round` 1 e 2
- [X] T009 [P] [US1] Test `maxReflections: 0` in `src/agents/reflect.test.ts` — crítico nunca chamado
- [X] T010 [P] [US1] Test base error propagates (FR-011) in `src/agents/reflect.test.ts`
- [X] T011 [P] [US1] Test empty feedback → `(sem feedback adicional)` in `src/agents/reflect.test.ts`
- [X] T012 [P] [US1] Test `name === "reflect:<base>"` (FR-008) in `src/agents/reflect.test.ts`
- [X] T013 [P] [US1] Test critic fail-safe `approved: true` (FR-012) in `src/agents/reflect.test.ts`

### Implementation

- [X] T014 [US1] Implement `enrichInputWithFeedback` in `src/agents/reflect.ts` (`contracts/reflect-decorator.md`)
- [X] T015 [US1] Implement `createLLMCritic` in `src/agents/reflect.ts` — `withStructuredOutput(critiqueSchema)`, observações do trace, fail-safe (FR-002, FR-003, FR-012)
- [X] T016 [US1] Implement `withReflection` loop in `src/agents/reflect.ts` — crítico via `opts.critic` ou `modelFactory`; skip se nenhum; eventos `critique` (FR-001–FR-006, FR-010)
- [X] T017 [US1] Export public API from `src/agents/reflect.ts` (`withReflection`, `enrichInputWithFeedback`, types)
- [X] T018 [US1] Run US1 tests in `src/agents/reflect.test.ts` until green

**Checkpoint**: MVP programático.

---

## Phase 4: User Story 2 — Métricas (P2)

**Independent Test**: mocks `llmCalls: 1` por base e por crítica; approve → base+1; teto 2 always-reject → 5.

### Tests

- [X] T019 [P] [US2] Test `llmCalls` immediate approval = base + 1 in `src/agents/reflect.test.ts` (SC-002)
- [X] T020 [P] [US2] Test 1 regeneration: soma 2 bases + 2 críticas in `src/agents/reflect.test.ts`
- [X] T021 [P] [US2] Test `maxReflections: 2` always-reject `llmCalls === 5` in `src/agents/reflect.test.ts`
- [X] T022 [P] [US2] Test `latencyMs` is wall-clock of full `run()` in `src/agents/reflect.test.ts`

### Implementation

- [X] T023 [US2] Accumulate `llmCalls` and wall-clock `latencyMs` in `withReflection` in `src/agents/reflect.ts` (FR-007)
- [X] T024 [US2] Run metrics tests in `src/agents/reflect.test.ts` until green

**Checkpoint**: custo da reflexão visível.

---

## Phase 5: User Story 3 — Arena `reflect:*` (P2)

**Independent Test**: `parseArgs` + `createStrategy` / `name`; sem LLM.

### Tests

- [X] T025 [P] [US3] Test `parseArgs(["--strategies", "reflect:react"])` in `src/arena.test.ts`
- [X] T026 [P] [US3] Test `parseArgs` `reflect:plan-and-execute` and CSV `react,reflect:react` in `src/arena.test.ts`
- [X] T027 [P] [US3] Test unknown `reflect` still `CliParseError`; message lists four names; no `too_small` in `src/arena.test.ts`
- [X] T028 [P] [US3] Test `withReflection` names `reflect:react` / `reflect:plan-and-execute` in `src/agents/reflect.test.ts` (SC-004)

### Implementation

- [X] T029 [US3] Extend `StrategyName`, zod enum, `VALID_STRATEGIES`, `STRATEGIES_HELP` in `src/arena.ts` (`contracts/arena-cli.md`)
- [X] T030 [US3] Extend `createStrategy` in `src/arena.ts` — `withReflection(base, { modelFactory: createModel })`
- [X] T031 [US3] Run `npm test` and `npm run typecheck` until green

**Checkpoint**: CLI da aula com `reflect:*`.

---

## Phase 6: Polish

- [X] T032 Walk `specs/003-reflection-layer/quickstart.md` against `src/agents/reflect.test.ts`
- [X] T033 Run full `npm test` and `npm run typecheck` (SC-001, SC-005)
- [X] T034 Optional smoke: `npm run arena -- --strategies react,reflect:react --input "Quais serviços têm alertas ativos?"` — não bloqueia merge

---

## Dependencies

- T003 → T004 → stories
- US1 tests T006–T013 before T014–T016 (TDD)
- US2 after loop US1 (mesmo `reflect.ts`)
- US3 after `withReflection` export; `arena.ts` vs `reflect.ts` podem paralelizar após US1
- T033 last

**MVP**: T001–T018.

**Não tocar**: `react.ts`, `plan-and-execute.ts`, tools, store.

**Parallel**: T006–T013 no mesmo `reflect.test.ts` → sequencial se um agente. T025–T027 em `arena.test.ts` vs T028 em `reflect.test.ts`.
