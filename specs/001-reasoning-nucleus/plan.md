# Implementation Plan: OpsPilot Reasoning Nucleus

**Branch**: `001-reasoning-nucleus` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-reasoning-nucleus/spec.md`

## Summary

Construir o núcleo de raciocínio do OpsPilot: duas estratégias (`react` e `plan-and-execute`) sobre três ferramentas operacionais (`list_alerts`, `open_incident`, `resolve_incident`), com persistência PostgreSQL via Sequelize e store em memória para testes sem rede. A arena CLI executa 1+ estratégias no mesmo input e imprime traces e métricas.

Abordagem: `createReactAgent` de `@langchain/langgraph/prebuilt` para ReAct; `StateGraph` de três nós (planner → executor → replanner) para Plan-and-Execute (máx. 8 passos). Trace reconstruído a partir do histórico de mensagens. Fábrica única em `src/agents/models.ts` (OpenRouter, temperature 0). Tools em `src/agents/tools.ts` com schemas zod. Seed idempotente (5 serviços, 6 alertas).

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: `@langchain/langgraph` ^1.8, `@langchain/openai` ^1.9, `@langchain/core` ^1.5, `zod` ^4.6, `express` ^5.3 (fora do escopo desta feature), `sequelize` ^6.37, `pg` ^8.23

**Storage**: PostgreSQL via Sequelize na arena/seed; store em memória com o mesmo contrato `IStore` nos testes unitários

**Testing**: `node:test` via `tsx` (`npm test`); testes de store e formatação de trace sem rede

**Target Platform**: Node.js 22 CLI (`npm run arena`) + entry `src/index.ts` (esqueleto)

**Project Type**: CLI (arena) + núcleo de agente in-process

**Performance Goals**: Consulta de alertas < 30 s (SC-001)

**Constraints**: Limite de iterações via `recursionLimit` + cap de 8 passos no Plan-and-Execute; temperature 0; sem `dotenv`; testes sem rede; nunca ler `.env` no agente

**Scale/Scope**: Um processo; seed 5 serviços / 6 alertas; duas estratégias

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Grafo LangGraph é o núcleo; Express fica esqueleto; PostgreSQL/Sequelize suportam as tools |
| 2. Camadas explícitas (MVC) | ✅ PASS | `arena.ts` (controller CLI) → `agents/*` + services (domínio/grafo) → `models/` Sequelize; domínio não fala SQL direto |
| 3. Validação na fronteira | ✅ PASS | zod nas tools e nas flags da arena |
| 4. Erros são de domínio | ✅ PASS | `IncidentNotFoundError` (e similares) no service; arena formata na borda |
| 5. Teste é parte da tarefa | ✅ PASS | Store + trace builder sem rede; typecheck/test verdes |
| 6. Funções puras | ✅ PASS | Formatação de trace e parsing de plano puros; I/O nas bordas (LLM, banco) |
| 7. Segurança por padrão | ✅ PASS | `OPENROUTER_*` e `DATABASE_URL` só via env/`--env-file`; allow/deny em `.cursor/permissions.json` |
| 8. Spec antes de código | ✅ PASS | Fase de plan; sem implementação |
| 9. Pequeno e reversível | ✅ PASS | Decomposição em `/speckit.tasks` |

**Post-design re-check**: Dois adaptadores de store (memória + Postgres) são o mínimo para SC-004 e FR-010; ver Complexity Tracking. Contratos e data-model não violam a constitution.

## Project Structure

### Documentation (this feature)

```text
specs/001-reasoning-nucleus/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── tools.md
│   └── arena-cli.md
└── tasks.md             # /speckit.tasks — NÃO criado aqui
```

### Source Code (repository root)

```text
src/
├── index.ts                         # esqueleto existente
├── arena.ts                         # controller CLI (--strategies, --max-iterations)
├── domain/
│   ├── types.ts                     # Alert, Incident, Service, TraceEvent, metrics, ReasoningStrategy
│   └── errors.ts                    # IncidentNotFoundError, ConfigError
├── models/                          # Model (Sequelize)
│   ├── sequelize.ts                 # conexão via DATABASE_URL
│   ├── service.ts
│   ├── alert.ts
│   └── incident.ts
├── services/                        # Service
│   ├── store.ts                     # IStore (async)
│   ├── memory-store.ts              # testes / isolamento
│   ├── postgres-store.ts            # produção / arena
│   └── seed.ts                      # 5 serviços, 6 alertas (idempotente)
├── scripts/
│   └── seed.ts                      # npm run seed — sincroniza e popula Postgres
├── agents/
│   ├── models.ts                    # createModel() OpenRouter, temperature 0
│   ├── tools.ts                     # list_alerts, open_incident, resolve_incident
│   ├── react.ts                     # ReactStrategy + createReactAgent
│   └── plan-and-execute.ts          # StateGraph planner/executor/replanner
└── trace/
    └── builder.ts                   # funções puras: mensagens → TraceEvent[]

src/**/*.test.ts                     # memory-store + trace/builder (sem rede)
```

**Structure Decision**: Projeto único. MVC da constitution + pasta `agents/` pedida na spec (fábrica, tools, estratégias). Testes colocalizados (`src/**/*.test.ts`).

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Dois adaptadores de store (memória + Postgres) | FR-010 + SC-004: persistência real e testes sem banco/rede | Só Postgres quebraria testes determinísticos; só memória violaria a constitution |

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
