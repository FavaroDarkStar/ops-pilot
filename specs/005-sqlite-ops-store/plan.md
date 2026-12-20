# Implementation Plan: Persistência Real de Operações

**Branch**: `005-sqlite-ops-store` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/005-sqlite-ops-store/spec.md`

**Depends on**: `001-reasoning-nucleus`, `002-arena-cli-parse`, `003-reflection-layer`, `004-chat-api`

## Summary

Substituir JSON/Postgres da composição por `SqliteOpsStore` (`node:sqlite` / `DatabaseSync`), com schema idempotente de 4 tabelas, seed Mercadinho idempotente (incl. runbooks), prepared statements only, e composição via `OPSPILOT_DB`. Ampliar o contrato `OpsStore` (ex-`IStore`, ainda assíncrono) com listagem de incidentes e consulta de runbook; expor tools `list_incidents` e `consultar_runbook`; alinhar as descrições em `src/tools/` às 6 regras. `MemoryStore` permanece no bench com `bench-seed.json` para C1–C3 reproduzíveis; testes de store/tools SQLite usam `:memory:`.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: `node:sqlite` (`DatabaseSync`, `StatementSync`), zod ^4.6.7, LangChain tools existentes; **remover** `sequelize`, `pg` e `@types/sequelize` (fora da constitution v2.0.0)

**Storage**: SQLite arquivo (`OPSPILOT_DB`, default `./data/opspilot.db`); `:memory:` em testes do store/tools SQLite; `MemoryStore` + `src/store/bench-seed.json` no bench

**Testing**: `node:test` via `tsx`; sem rede; CHECKs exercitados via INSERT inválido no `:memory:`; tools existentes passam a rodar sobre SQLite `:memory:`

**Target Platform**: Node.js processo local (dev / arena / bench / HTTP)

**Project Type**: Biblioteca de agente + web service; esta feature é camada `store` + tools

**Performance Goals**: Seed + queries de listagem em `:memory:` < 1s na suíte; sem meta de throughput multi-writer

**Constraints**: Prepared statements only; DDL/seed idempotentes; `data/` no `.gitignore`; camadas `http/cli → agent → tools → store`; validação zod nas tools; constitution stack SQLite; nunca ler `.env`

**Scale/Scope**: 1 implementação SQLite nova; extensão de domínio/tools/seed; 4 tabelas; 2 tools novas; remoção de JSON/Postgres/Sequelize do caminho de produção

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Capacidades novas viram tools do grafo (`list_incidents`, `consultar_runbook`); SQLite é infra de suporte |
| 2. Camadas explícitas (MVC) | ✅ PASS | `SqliteOpsStore` em `store/`; tools consomem `OpsStore`; domínio sem `DatabaseSync` direto |
| 3. Validação na fronteira | ✅ PASS | Schemas zod nas tools (enums + `.describe()`); CHECK no SQL como segunda linha de defesa |
| 4. Erros de domínio | ✅ PASS | `IncidentNotFoundError`, `RunbookNotFoundError`; tools devolvem string descritiva ao agente |
| 5. Teste é parte da tarefa | ✅ PASS | FR-013/FR-014 — `:memory:`, filtros, CHECKs, tools |
| 6. Funções puras | ✅ PASS | Mapeamento row→domínio no store; I/O só em SQLite/arquivo |
| 7. Segurança por padrão | ✅ PASS | Sem secrets; path via env; sem SQL concatenado (FR-007) |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Fatia store + tools + seed + wire bootstrap; decomposição em `/speckit.tasks` |

**Stack**: ✅ SQLite via `node:sqlite`; sem Sequelize/PostgreSQL.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos `OpsStore` + 5 tools + data-model mantêm store atrás da interface e tools no grafo. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/005-sqlite-ops-store/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── ops-store.md
│   └── tools.md
└── tasks.md          # /speckit.tasks — NÃO criado aqui
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── types.ts                 # ← OpsStore (ex-IStore), Runbook, Service.tier, Incident.summary
│   └── errors.ts                # ← RunbookNotFoundError
├── store/
│   ├── sqlite-ops-store.ts      # NOVO: SqliteOpsStore (DDL, prepared stmts)
│   ├── sqlite-ops-store.test.ts # NOVO: :memory: seed/CRUD/filtros/CHECK
│   ├── in-memory-store.ts       # ← implementa OpsStore (bench + parity)
│   ├── in-memory-store.test.ts
│   ├── seed.ts                  # ← seed idempotente OpsStore + runbooks
│   ├── seed-data.json           # NOVO: Mercadinho (produção)
│   ├── bench-seed.json          # NOVO: mock C1–C3 (bench)
│   ├── store.ts                 # ← OpsStore
│   ├── json-*.ts / postgres-store.ts  # remover do caminho de produção
├── models/                      # remover (Sequelize)
├── tools/
│   ├── list-alerts.ts           # ← 6 regras
│   ├── open-incident.ts         # ← 6 regras (quando usar)
│   ├── resolve-incident.ts      # ← 6 regras + summary opcional
│   ├── list-incidents.ts        # NOVO
│   ├── consultar-runbook.ts     # NOVO
│   ├── tools.test.ts            # NOVO: 5 tools sobre :memory:
│   └── index.ts                 # ← createTools devolve 5 tools
├── index.ts                     # ← bootstrap injeta SqliteOpsStore + seed
├── arena.ts                     # ← SqliteOpsStore + seed
├── bench.ts                     # MUST permanecer MemoryStore + bench-seed.json
└── scripts/seed.ts              # ← seed SQLite

.gitignore                       # ← data/
.env.example                     # ← OPSPILOT_DB; remover DATABASE_URL
package.json                     # ← remover sequelize, pg, @types/sequelize
```

**Structure Decision**: Projeto único. Persistência nova em `src/store/sqlite-ops-store.ts`. Interface e tipos em `domain/`. Tools permanecem em `src/tools/` (mapa atual deste repo). Testes co-localizados. Sem pasta `tests/` separada. Sem `src/models/` após a troca de stack.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.
