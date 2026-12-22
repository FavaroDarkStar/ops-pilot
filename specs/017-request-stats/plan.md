# Implementation Plan: Estatísticas de Pedidos

**Branch**: `017-request-stats` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/017-request-stats/spec.md`

**Depends on**: `014-unified-production-graph`, `015-model-resilience`, `016-persisted-trace-logs`

## Summary

Expor `GET /stats?since=24h` sobre os pedidos persistidos: `total`, `errors`, `tokens`, `cost` (`:free` = 0, senão `promptTokens`), `latencyMs.p50`/`p95` nearest-rank, recortes `byRoute` e `byModel`. `RequestStore.listSince` lista fatos; `aggregateStats` é função pura. Query validada com zod. Testes com store fake / `:memory:` e relógio injetável.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, `node:sqlite`. Sem pacote novo.

**Storage**: Lê `requests` e `trace_events` da 016. Sem DDL novo. Testes HTTP: `MemoryRequestStore`. Store: `:memory:`.

**Testing**: `node:test` via `tsx`; agregação unitária; HTTP com fatos gravados no fake; sem LLM remoto

**Target Platform**: Node.js processo local (`npm run dev`)

**Project Type**: Web service — leitura agregada de observabilidade

**Performance Goals**: Agregar a janela em memória após `listSince`. Sem meta nova de throughput

**Constraints**: Validar `since` na fronteira; HTTP → store; agregação pura; nunca ler `.env`; `/stats` não grava request

**Scale/Scope**: 1 rota GET, 1 método de store, 1 função de agregação. Fora: auth, preço em dólar, arena/bench/MCP

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Estatística é leitura de suporte; o grafo não muda |
| 2. Camadas explícitas (MVC) | ✅ PASS | HTTP valida e chama store; agregação pura; store lista |
| 3. Validação na fronteira | ✅ PASS | `since` com zod |
| 4. Erros de domínio | ✅ PASS | Query inválida → 400 na borda |
| 5. Teste é parte da tarefa | ✅ PASS | FR-017 / FR-018 / US5 |
| 6. Funções puras | ✅ PASS | `aggregateStats`, `turnCost`, percentil |
| 7. Segurança por padrão | ✅ PASS | Sem secret; nunca ler `.env` |
| 8. Spec antes de código | ✅ PASS | plan; implementação só em `/speckit.implement` |
| 9. Pequeno e reversível | ✅ PASS | Uma rota + store + função pura |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, Express, `node:sqlite`.

**Gate result: ALL PASS**

**Post-design**: contratos `/stats` e `listSince`; data-model (`StatsSince`, `StatsFact`, `RequestStats`, `BillableTurn`, `LatencyPercentiles`). Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/017-request-stats/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── stats-http.md
│   └── request-store.md
└── tasks.md
```

### Source Code (repository root)

```text
src/
├── obs/
│   ├── stats.ts                 # NOVO: parseSince, turnCost, percentile, aggregateStats
│   └── stats.test.ts            # NOVO
├── store/
│   ├── request-store.ts         # ← listSince
│   ├── memory-request-store.ts  # ← listSince
│   ├── sqlite-request-store.ts  # ← listSince
│   └── *.test.ts                # ← listSince
├── domain/types.ts              # ← StatsFact, RequestStats, StatsGroup
├── http/
│   ├── chat-schema.ts           # ← statsQuerySchema
│   ├── server.ts                # ← GET /stats; now injetável
│   └── server.test.ts           # ← /stats
```

**Structure Decision**: Agregação em `src/obs/stats.ts`. Store só lista. HTTP valida e responde.

## Complexity Tracking

> Nenhuma violação.

## Phase 0 / Phase 1

Concluídas: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
