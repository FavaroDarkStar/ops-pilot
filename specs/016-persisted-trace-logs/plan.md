# Implementation Plan: Trace Persistido e Logs JSON

**Branch**: `016-persisted-trace-logs` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/016-persisted-trace-logs/spec.md`

**Depends on**: `004-chat-api`, `005-sqlite-ops-store`, `011-context-token-metrics`, `014-unified-production-graph`, `015-model-resilience`

## Summary

Dar ao plantão um rastro que sobrevive ao `POST /chat`: o servidor gera `requestId` (UUID), ecoa no corpo e no cabeçalho `x-request-id`, persiste o pedido em SQLite (`requests` com métricas, `trace_events` com `node` e payload) e expõe `GET /requests/:id` com o registro e o trace ordenado. `src/obs/logger.ts` emite uma linha JSON por evento, só com metadados. Testes com estratégia fake, `MemoryRequestStore` no HTTP e SQLite `:memory:` / arquivo temp no store.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, `node:sqlite` (`DatabaseSync`), `crypto.randomUUID()`. Sem dependência npm nova. Sem `dotenv`.

**Storage**: SQLite no mesmo `OPSPILOT_DB` (default `./data/opspilot.db`); tabelas novas `requests` e `trace_events`. Testes de store: `:memory:`. Testes HTTP: `MemoryRequestStore`. Reinício: arquivo temporário.

**Testing**: `node:test` via `tsx`; HTTP com estratégia/grafo fake; store SQLite isolado; logger com write fake ou captura de stdout; sem rede e sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`)

**Project Type**: Web service — observabilidade HTTP + store SQLite; o grafo não ganha nó novo

**Performance Goals**: Persistência síncrona antes do `200`; GET imediato encontra o turno. Sem meta nova de throughput

**Constraints**: Ignorar `x-request-id` de entrada; log sem payload/conteúdo; `503`/`504` não gravam conversa; falha de `save` impede `200`; falha de log não derruba o turno; nunca ler `.env`; MVC (HTTP → store)

**Scale/Scope**: 1 middleware de id, 1 store, 2 tabelas, 1 rota GET, 1 logger, extensão do contrato `/chat`. Fora de escopo: listagem, retenção, auth, arena/bench/MCP, log em arquivo

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Observabilidade é infraestrutura de suporte ao grafo já existente; não cria capacidade operacional nova nem nó de agente |
| 2. Camadas explícitas (MVC) | ✅ PASS | `server` gera id, traduz erros e chama `RequestStore`; o grafo não abre SQLite |
| 3. Validação na fronteira | ✅ PASS | Body do `/chat` permanece zod; `:id` de `GET /requests/:id` validado com zod |
| 4. Erros de domínio | ✅ PASS | `RequestNotFoundError` → 404; `IncompleteTraceEventError` → 500 na borda |
| 5. Teste é parte da tarefa | ✅ PASS | FR-021 / FR-022 / US5 — HTTP, store e logger com fakes |
| 6. Funções puras | ✅ PASS | Montagem de `ObsLogEvent` e ordenação do trace são puras; HTTP, SQLite e stdout nas bordas |
| 7. Segurança por padrão | ✅ PASS | Log sem payload, mensagem ou segredo; nunca ler `.env` |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Store + HTTP + logger; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, Express, `node:sqlite`. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos de `/chat`, `GET /requests/:id`, `RequestStore` e logger; data-model (`RequestId`, `RequestRecord`, `TraceEventRecord`, `RequestLookup`, `ObsLogEvent`, `RequestNotFoundError`, `IncompleteTraceEventError`). Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/016-persisted-trace-logs/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── chat-http.md
│   ├── requests-http.md
│   ├── request-store.md
│   └── logger.md
└── tasks.md          # gerado por /speckit.tasks
```

### Source Code (repository root)

```text
src/
├── obs/
│   ├── logger.ts                      # NOVO: logEvent, uma linha JSON, só metadados
│   └── logger.test.ts                 # NOVO: linha JSON; ausência de payload/conteúdo
├── store/
│   ├── request-store.ts               # NOVO: interface RequestStore
│   ├── sqlite-request-store.ts        # NOVO: DDL requests + trace_events
│   ├── sqlite-request-store.test.ts   # NOVO: save/get, ordem, :memory:, reabrir arquivo
│   ├── memory-request-store.ts        # NOVO: fake HTTP
│   └── memory-request-store.test.ts   # NOVO
├── domain/
│   ├── types.ts                       # ← RequestRecord, RequestLookup se necessário
│   └── errors.ts                      # ← RequestNotFoundError, IncompleteTraceEventError
├── http/
│   ├── server.ts                      # ← middleware requestId; persistir; GET /requests/:id; requestId nos erros
│   ├── chat-schema.ts                 # ← schema do param :id se ficar aqui
│   └── server.test.ts                 # ← requestId, GET, persistência, logs
└── index.ts                           # ← SqliteRequestStore(OPSPILOT_DB)
```

**Structure Decision**: Projeto único. Observabilidade em `src/obs/`. Persistência em `src/store/`, no padrão dos outros stores. HTTP continua controller. Testes co-localizados. Arena, bench e MCP inalterados.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
