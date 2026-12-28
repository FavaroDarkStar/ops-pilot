# Research: War room web

## CORS no Express sem novo pacote

- **Decision**: Middleware `src/http/cors.ts` com allowlist `OPSPILOT_CORS_ORIGINS` (vírgula), reflexo de `Origin`, `OPTIONS` → 204, métodos `GET,POST,OPTIONS`, header `Content-Type`.
- **Rationale**: `cors` já é transitivo via MCP mas não é dep direta; middleware curto atende FR-010 e constitution (sem deps extras).
- **Alternatives considered**: `npm install cors` — rejeitado para manter superfície mínima.

## Base path `/opspilote/`

- **Decision**: `vite.config.ts` `base: '/opspilote/'`; React Router `basename="/opspilote"` se usado; dev e build consistentes.
- **Rationale**: Requisito explícito da spec; Vite reescreve assets automaticamente.
- **Alternatives considered**: `homepage` no package.json — redundante com `base`.

## HTTP 202 e retomada

- **Decision**: Tools `open_incident` e `resolve_incident` passam por wrapper que chama `PendingApprovalStore.create` e lança `ApprovalPendingError` salvo `grantedApprovalId` válido. `POST /chat` captura → `202`. `POST /approvals/:id/decide` com `{ decision: "approve"|"deny" }` — deny retorna `200` com mensagem; approve reexecuta `runChat` com mesma mensagem/conversa e `grantedApprovalId`.
- **Rationale**: Resume real após aprovação sem refatorar LangGraph; estado mínimo na pendência.
- **Alternatives considered**: Pausar grafo mid-execution — complexidade alta; stub 202 no client — não testável nem seguro.

## Persistência de pendências

- **Decision**: `MemoryPendingApprovalStore` no processo (Map + TTL opcional em testes).
- **Rationale**: Fatia reversível; SQLite pode virar feature futura.
- **Alternatives considered**: Tabela SQLite — fora do escopo mínimo.

## Stack frontend

- **Decision**: Vite 6 + React 19 + TypeScript strict; CSS variables para tokens design; sem UI kit pesado.
- **Rationale**: Spec do usuário; tokens alinhados a design.instructions.md.
- **Alternatives considered**: Next.js — excesso para SPA estática sob `/opspilote/`.

## URL da API no client

- **Decision**: `localStorage` key `opspilot.apiBaseUrl`, default `http://localhost:3000`, validação `zod.url()` no save.
- **Rationale**: FR-008; troca de URL limpa `conversationId` no hook.
- **Alternatives considered**: Proxy Vite único — não atende staging/prod configurável.