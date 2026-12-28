# Implementation Plan: Modo equipe

**Branch**: `020-team-mode` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/020-team-mode/spec.md` + exemplo de supervisor/`nextSchema` e prompt do analista no `/speckit-implement`

**Depends on**: `001-reasoning-nucleus`, `004-chat-api`, `014-unified-production-graph`, `016-persisted-trace-logs`, `018-war-room-web`

## Summary

Acrescentar o modo equipe em `src/team`: grafo LangGraph com supervisor (`withStructuredOutput({ next, brief })` sobre o blackboard no estado), papéis `analista` (só leitura, não propõe), `planejador` (sem tools) e `executor` (incidentes pelo gate 018, sem bypass). Cada decisão emite `handoff` no trace, renderizado em **Ver raciocínio**. O grafo de produção ganha a rota `team` (teto 8 handoffs a papel). `next` ∈ `analista | planejador | executor | done`; aresta condicional `(s) => s.next`.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: LangGraph `StateGraph`, `withStructuredOutput` + zod (mesmo padrão 014), Express já existente, Vite/React do war room. Sem pacote npm novo. Sem `dotenv`.

**Storage**: N/A — blackboard só no estado. Persistência de `trace`/`requests` 016 inalterada, exceto aceitar `node: "team"` e tipo `handoff`.

**Testing**: `node:test` via `tsx`; fakes de supervisor e papéis; HTTP com rota `team` fake; drawer/schema web. Sem rede e sem LLM remoto.

**Target Platform**: Node.js (`npm run dev`) + war room `web/`

**Project Type**: Web service + SPA — nó `team` no grafo de produção, UI no drawer de raciocínio

**Performance Goals**: Até 8 ciclos supervisor→papel; timeout HTTP 180s cobre o turno. Override `team` não chama o roteador.

**Constraints**: Constitution MVC; validar `{ next, brief }` na fronteira; executor sem bypass do `ToolApprovalGate`; `reflect` não envolve `team`; arena/bench/MCP fora; nunca ler `.env`

**Scale/Scope**: 1 grafo de equipe, 1 rota nova, 1 tipo de trace, extensão do drawer. Fora: persistir blackboard, autenticar papéis, MCP.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Capacidade nova = grafo `src/team` + nó `team` no production-graph |
| 2. Camadas explícitas (MVC) | ✅ PASS | HTTP só dispara; domínio/grafo em `src/team` e `agents/`; stores inalterados |
| 3. Validação na fronteira | ✅ PASS | `nextSchema` zod; `strategy: team`; sem fallback |
| 4. Erros de domínio | ✅ PASS | `InvalidSupervisorDecisionError`; `ApprovalPendingError` reusado |
| 5. Teste é parte da tarefa | ✅ PASS | US5 / FR-016 / FR-017 |
| 6. Funções puras | ✅ PASS | `blackboardAsText`, teto, stamp de `node`; LLM/tools nas bordas |
| 7. Segurança por padrão | ✅ PASS | Sem secret; mutação só pelo gate 018 |
| 8. Spec antes de código | ✅ PASS | plan; implementação só no `/speckit-implement` |
| 9. Pequeno e reversível | ✅ PASS | Decomposição em `/speckit-tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, LangGraph, SQLite existente. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos do grafo da equipe, supervisor, papéis, handoff/UI e `/chat`; data-model (`TeamState`, `Blackboard`, `SupervisorDecision`, `HandoffEvent`). Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/020-team-mode/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── team-graph.md
│   ├── supervisor.md
│   ├── roles.md
│   ├── handoff-trace.md
│   └── chat-http.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── team/
│   ├── blackboard.ts              # blackboardAsText, applyRoleOutput
│   ├── blackboard.test.ts
│   ├── supervisor.ts              # nextSchema, SUPERVISOR_PROMPT, createLlmSupervisor
│   ├── supervisor.test.ts
│   ├── roles.ts                   # prompts + bind de tools
│   ├── roles.test.ts
│   ├── graph.ts                   # StateGraph, teto 8, aresta (s) => s.next
│   └── graph.test.ts
├── agents/
│   └── production-graph.ts        # rota team, nó team, tabela do roteador
├── domain/
│   ├── types.ts                   # handoff, GraphNode team, ProductionRoute team
│   └── errors.ts                  # InvalidSupervisorDecisionError
├── store/
│   └── trace-persist.ts           # node team
├── http/
│   ├── server.ts / run-chat.ts    # 500 invalid_supervisor
│   └── server.test.ts
web/src/
├── api/schemas.ts
└── components/TraceDrawer.tsx
```

**Structure Decision**: Monólito atual. Equipe em `src/team/` (pedido). Produção continua em `src/agents/production-graph.ts`. War room só no drawer.

## Complexity Tracking

> Não preenchido — Constitution Check sem violações.
