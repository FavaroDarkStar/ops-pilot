# Implementation Plan: War room web

**Branch**: `018-war-room-web` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Depends on**: `004-chat-api`, `016-persisted-trace-logs`, design instructions `web/**`

## Summary

Entregar `web/` (Vite + React + TypeScript) como war room com chat em `POST /chat`, painel **Ver raciocínio** (trace tipado), cartões de **Aprovar/Negar** em HTTP `202`, configuração de URL da API, base `/opspilote/`, tokens CSS alinhados às design instructions. No backend: **CORS** configurável (`OPSPILOT_CORS_ORIGINS`) e fluxo **human-in-the-loop** para tools mutáveis (`open_incident`, `resolve_incident`) via store de pendências e `POST /approvals/:id/decide`.

## Technical Context

**Language/Version**: Node.js 22.23.2 + TypeScript ESM (`strict`); frontend `web/` com Vite + React 19 + TypeScript

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7 (API e validação client); React, react-dom; sem `dotenv`; CORS manual (headers) para evitar dep direta

**Storage**: Pendências de aprovação em `MemoryPendingApprovalStore` (processo) + interface para testes; persistência SQLite existente inalterada para pedidos/conversas

**Testing**: `node:test` — CORS, `202`, `/approvals/:id/decide`, regressão `/chat`; war room validado via `quickstart.md` (manual + build)

**Target Platform**: Browser (war room estático em `/opspilote/`); API Node (`npm run dev`, porta `PORT` default 3000); Vite dev `5173`

**Project Type**: Web app (`web/`) + extensões HTTP no serviço existente

**Performance Goals**: UI responsiva em plantão; chat aguarda timeout API (até 180s) com estado loading

**Constraints**: Base Vite `/opspilote/`; design tokens 4px; WCAG 2.2 AA no fluxo principal; sem auth v1; `OPSPILOT_CORS_ORIGINS` lista origens (default inclui `http://localhost:5173`)

**Scale/Scope**: 1 SPA, 2 rotas HTTP novas (`OPTIONS` implícito + decide), gate em 2 tools, ~15 componentes React

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Gate só freia tools mutáveis; grafo inalterado em estrutura |
| 2. Camadas explícitas | ✅ PASS | HTTP → runChat/store; tools → store ops; web só HTTP |
| 3. Validação na fronteira | ✅ PASS | zod em `/chat`, `/approvals`, client `web/src/api/schemas.ts` |
| 4. Erros de domínio | ✅ PASS | `ApprovalPendingError`, `ApprovalNotFoundError`, etc. |
| 5. Teste é parte da tarefa | ✅ PASS | server.test para CORS/202/decide |
| 6. Funções puras | ✅ PASS | formatação de summary de pendência pura |
| 7. Segurança por padrão | ✅ PASS | CORS allowlist; sem secrets no `localStorage` além de URL |
| 8. Spec antes de código | ✅ PASS | Esta feature |
| 9. Pequeno e reversível | ⚠️ JUSTIFIED | Novo pacote `web/` + gate — ver Complexity |

**Stack**: Backend permanece Node 22 + Express + SQLite. Frontend não viola stack obrigatória do servidor.

**Gate result: PASS** (com justificativa de segundo pacote)

**Post-design**: contratos `cors.md`, `chat-http.md` (202), `approvals-http.md`, `war-room-ui.md`; data-model local + pendências. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/018-war-room-web/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── cors.md
│   ├── chat-http-202.md
│   ├── approvals-http.md
│   └── war-room-ui.md
└── tasks.md
```

### Source Code (repository root)

```text
web/
├── package.json
├── vite.config.ts              # base: /opspilote/
├── tsconfig.json
├── index.html
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── styles/tokens.css
    ├── api/client.ts
    ├── api/chat.ts
    ├── api/approvals.ts
    ├── api/schemas.ts
    ├── hooks/useSettings.ts
    ├── hooks/useChat.ts
    └── components/
        ├── ChatThread.tsx
        ├── ChatComposer.tsx
        ├── TraceDrawer.tsx
        ├── ApprovalCard.tsx
        ├── SettingsModal.tsx
        ├── ThemeToggle.tsx
        └── states/

src/
├── domain/errors.ts            # Approval* errors
├── domain/types.ts             # PendingApproval, Chat202Response
├── http/
│   ├── cors.ts                 # middleware allowlist
│   ├── approval-schema.ts
│   ├── pending-approval-store.ts
│   ├── server.ts               # CORS, 202, /approvals
│   └── server.test.ts
├── tools/
│   ├── with-tool-approval.ts
│   └── index.ts                # wire gate
└── index.ts                    # MemoryPendingApprovalStore
```

**Structure Decision**: Monorepo leve — raiz Node existente + `web/` com npm próprio; scripts root `web:dev` / `web:build`.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Segundo pacote npm (`web/`) | Spec exige Vite/React war room | Servir HTML estático sem SPA não atende trace drawer, 202 cards, settings |
| Gate em tools | HTTP 202 com resume | Simular 202 só no client não integra plantão real nem testes de contrato |

## Phase 0 / Phase 1

Concluídas: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).