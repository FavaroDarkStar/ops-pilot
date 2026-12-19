# Tasks: Arena CLI Parse

**Input**: `specs/002-arena-cli-parse/`

**Tests**: obrigatórios (FR-007). **Não** alterar grafo/tools/store (FR-008).

## Phase 1: Setup

- [X] T001 Confirm files in `src/arena.ts`, `src/domain/errors.ts`, `src/arena.test.ts` per `specs/002-arena-cli-parse/plan.md`

---

## Phase 2: Foundational

- [X] T002 Add `CliParseError` in `src/domain/errors.ts` citing `data-model.md` (`CliParseError.message`, `CliParseError.name`)
- [X] T003 Export `ArenaArgs` type in `src/arena.ts` citing `data-model.md` (`ArenaArgs.strategies`, `ArenaArgs.input`, `ArenaArgs.maxIterations`)

---

## Phase 3: User Story 1 — Comando da aula (P1) 🎯 MVP

**Independent Test**: `parseArgs(["abra tres incidentes sev2 ...", "--strategies", "plan-and-execute"])` → input = pedido.

- [X] T004 [P] [US1] Write failing tests in `src/arena.test.ts`: positional + `--strategies plan-and-execute`; vários positionals concatenados
- [X] T005 [US1] Collect non-`--` tokens as positionals in `parseArgs` in `src/arena.ts` (FR-001, FR-003)

---

## Phase 4: User Story 2 — `--input` prevalece (P1)

**Independent Test**: `--input` sozinho; `--input` + positional; só `--strategies` → default 001.

- [X] T006 [P] [US2] Add tests in `src/arena.test.ts` for `--input` win, `--input` only, default `Quais serviços têm alertas ativos?` citing `ArenaArgs.input`
- [X] T007 [US2] Resolve `input` order `--input` → positional → default in `src/arena.ts` (FR-002, FR-004)

---

## Phase 5: User Story 3 — Erro humano (P2)

**Independent Test**: sem strategies / nome inválido / vazio → `CliParseError`, sem `too_small`.

- [X] T008 [P] [US3] Add tests in `src/arena.test.ts` for missing/empty/unknown `--strategies`
- [X] T009 [US3] Throw `CliParseError` from `parseArgs` and print `Error: <message>` in `main` catch in `src/arena.ts` (FR-006)

---

## Phase 6: Polish

- [X] T010 Run `npm test` and `npm run typecheck`; do not change `src/agents/` or `src/services/`

---

## Dependencies

T002 → T005/T007/T009. T004 before T005 (TDD). T006 with T007. T008 with T009. T010 last.

**MVP**: T001–T007.

**Parallel**: T004+T006+T008 after T002 (same `arena.test.ts` → sequential in practice if one agent).
