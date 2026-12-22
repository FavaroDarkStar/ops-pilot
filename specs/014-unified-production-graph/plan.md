# Implementation Plan: Grafo Unificado de Produção

**Branch**: `014-unified-production-graph` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/014-unified-production-graph/spec.md`

**Depends on**: `001-reasoning-nucleus`, `003-reflection-layer`, `004-chat-api`, `013-context-section-budget`

## Summary

Unificar o `POST /chat` num grafo LangGraph em `src/agents/production-graph.ts` com nós `context`, `router`, `react`, `plan-and-execute`, `reflect` e `response`. Sem `strategy`, o roteador decide com `withStructuredOutput({ route, reason })` e uma tabela no prompt. Com `strategy`, a escolha do cliente prevalece, o roteador não chama o modelo e o evento `route` marca o override. Todo evento do trace HTTP ganha `node`. `strategy` deixa de defaultar para `react`. Testes com router fake e estratégias fake, sem LLM remoto.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, `@langchain/langgraph` (`StateGraph`), `@langchain/openai` (`withStructuredOutput(..., { includeRaw: true })`). Sem dependência npm nova. Sem `dotenv`.

**Storage**: N/A para esta feature. Persistência 008/009/012 permanece em `runChat`. O grafo não grava rota. Testes HTTP continuam com stores em memória / `:memory:`.

**Testing**: `node:test` via `tsx`; `src/agents/production-graph.test.ts` com fakes; HTTP com registry fake + `RouterFn` fake; sem rede e sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`)

**Project Type**: Web service — grafo de produção na camada `src/agents/`, servido por `POST /chat`

**Performance Goals**: Uma chamada extra ao modelo só quando `strategy` é omitido. Override não chama o roteador. Timeout 180s cobre o grafo inteiro

**Constraints**: Estratégias continuam `run(string)`; `buildContext` 013 intacto; saída do roteador validada com zod, sem fallback silencioso; arena/bench/MCP fora de escopo; nunca ler `.env`

**Scale/Scope**: 1 grafo, 1 roteador, extensão de `TraceEvent` e do schema HTTP, adaptação de `runChat` / `server` / bootstrap. Fora de escopo: persistir rota, arena/bench/MCP no grafo, remover o flag `reflect`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | A capacidade nova é o grafo de produção com nós; HTTP só dispara o turno |
| 2. Camadas explícitas (MVC) | ✅ PASS | `server` valida e chama `runChat`; `runChat` faz I/O de conversa e invoca o grafo; stores ficam fora dos nós |
| 3. Validação na fronteira | ✅ PASS | Body com zod; `{ route, reason }` com `routeDecisionSchema.parse`; sem fallback |
| 4. Erros de domínio | ✅ PASS | `UnknownStrategyError` → 422; `InvalidRouteDecisionError` → 500 `invalid_route`; timeout → 504 |
| 5. Teste é parte da tarefa | ✅ PASS | FR-016 / FR-017 / US5 — grafo e HTTP com fakes |
| 6. Funções puras | ✅ PASS | Tabela/prompt/schema do roteador e carimbo de `node` são puros; LLM e stores nas bordas |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; nunca ler `.env` |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Grafo + HTTP + trace; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, LangGraph já existente. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos do grafo, do roteador, do trace e de `/chat`; data-model (`GraphNode`, `ProductionRoute`, `RouteDecision`, `RouteOverride`, `RouteTable`, `ProductionGraphState`, `TraceEvent`, `ChatRequest`). `run(string)` intacto. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/014-unified-production-graph/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── production-graph.md
│   ├── router.md
│   ├── trace.md
│   └── chat-http.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── agents/
│   ├── index.ts                           # registry arena/HTTP bases; resolveStrategy permanece para arena
│   ├── production-graph.ts                # NOVO: StateGraph, nós, createLlmRouter
│   └── production-graph.test.ts           # NOVO: rotas, override, node, métricas
├── domain/
│   ├── types.ts                           # ← TraceEventType "route"; node/route/reason/override
│   └── errors.ts                          # ← InvalidRouteDecisionError
├── http/
│   ├── chat-schema.ts                     # ← strategy opcional sem default
│   ├── server.ts                          # ← 422 nas três rotas; 500 invalid_route; não resolve estratégia default
│   ├── run-chat.ts                        # ← invoca o grafo; summarize com node context
│   └── server.test.ts                     # ← router fake; rota automática; override; node
├── strategies/                            # inalteradas; o grafo chama run(string)
├── context/context-builder.ts             # inalterado; chamado pelo nó context
├── index.ts                               # ← monta o grafo e injeta no app
├── arena.ts                               # inalterado
├── bench.ts                               # inalterado
└── mcp/server.ts                          # inalterado
```

**Structure Decision**: Projeto único. Grafo em `src/agents/`, ao lado do registry. HTTP continua controller. `runChat` permanece o serviço do turno: I/O de conversa/resumo/memória, depois `graph.run`. Testes co-localizados. Arena, bench e MCP não entram no grafo.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
