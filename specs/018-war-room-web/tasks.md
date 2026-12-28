# Tasks: War room web

**Input**: Design documents from `/specs/018-war-room-web/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

## Phase 1: Setup

- [x] T001 Scaffold `web/` Vite React TS with `base: '/opspilote/'` in `web/vite.config.ts` and scripts `web:dev`/`web:build` in `package.json`
- [x] T002 [P] Add design tokens in `web/src/styles/tokens.css` and global styles in `web/src/styles/app.css`
- [x] T003 [P] Document CORS env in `.env.example` (`OPSPILOT_CORS_ORIGINS`)

## Phase 2: Foundational (API)

**Checkpoint**: CORS + approval store + tool gate before UI stories

- [x] T004 Add approval domain errors in `src/domain/errors.ts` (`ApprovalPendingError`, `ApprovalNotFoundError`, `ApprovalAlreadyDecidedError`)
- [x] T005 [P] Add `PendingApproval` types in `src/domain/types.ts` per `data-model.md`
- [x] T006 Implement `PendingApprovalStore` + `MemoryPendingApprovalStore` in `src/store/pending-approval-store.ts` with `src/store/memory-pending-approval-store.test.ts`
- [x] T007 Implement `src/http/cors.ts` allowlist middleware per `contracts/cors.md`
- [x] T008 Implement `src/http/approval-context.ts` and `src/tools/with-tool-approval.ts` wrapping mutating tools
- [x] T009 Extend `src/tools/index.ts` and `src/index.ts` to wire approval store into tools
- [x] T010 Extend `src/http/chat-schema.ts` with optional `grantedApprovalId`; add `src/http/approval-schema.ts`
- [x] T011 Extend `src/http/run-chat.ts` to run inside approval context with `grantedApprovalId`
- [x] T012 Extend `src/http/server.ts`: CORS, catch `ApprovalPendingError` → 202, `POST /approvals/:id/decide`
- [x] T013 Add HTTP tests in `src/http/server.test.ts` for CORS, 202 payload, approve/deny flow

## Phase 3: User Story 1 — Chat (P1) MVP

**Goal**: Enviar mensagens e ver respostas via `/chat`

**Independent Test**: URL configurada → mensagem → resposta no thread

- [x] T014 [P] [US1] Zod API schemas in `web/src/api/schemas.ts`
- [x] T015 [P] [US1] HTTP client with error mapping in `web/src/api/client.ts` and `web/src/api/chat.ts`
- [x] T016 [US1] `useSettings` hook (`UserSettings.apiBaseUrl` per `data-model.md`) in `web/src/hooks/useSettings.ts`
- [x] T017 [US1] `useChat` hook with loading/error/retry in `web/src/hooks/useChat.ts`
- [x] T018 [US1] `ChatThread.tsx` and `ChatComposer.tsx` in `web/src/components/`
- [x] T019 [US1] Wire shell in `web/src/App.tsx` and `web/src/main.tsx` with empty/error states

## Phase 4: User Story 2 — Ver raciocínio (P2)

- [x] T020 [P] [US2] `TraceDrawer.tsx` rendering typed `TraceEvent` list in `web/src/components/TraceDrawer.tsx`
- [x] T021 [US2] Attach "Ver raciocínio" on assistant messages in `web/src/components/ChatThread.tsx` with keyboard/a11y

## Phase 5: User Story 3 — HTTP 202 (P2)

- [x] T022 [P] [US3] `web/src/api/approvals.ts` for `POST /approvals/:id/decide`
- [x] T023 [US3] `ApprovalCard.tsx` and integrate 202 handling in `web/src/hooks/useChat.ts`

## Phase 6: User Story 4 — Settings (P3)

- [x] T024 [US4] `SettingsModal.tsx` with gear trigger and URL validation (`UserSettings.apiBaseUrl`)
- [x] T025 [P] [US4] `ThemeToggle.tsx` for `UserSettings.theme` in `web/src/components/ThemeToggle.tsx`

## Phase 7: User Story 5 — Base path (P3)

- [x] T026 [US5] Verify router/basename and asset paths under `/opspilote/` in `web/vite.config.ts` and `web/index.html`

## Phase 8: Polish

- [x] T027 [P] Update SPECKIT pointer in `.cursor/rules/opspilot.mdc` to `specs/018-war-room-web/plan.md`
- [x] T028 Run `npm test` and `npm run typecheck`; run `cd web && npm run build`

## Dependencies

Phase 1 → Phase 2 → US1 (MVP) → US2/US3 parallel → US4/US5 → Polish

## MVP

T001–T019 (Setup + Foundational + US1)