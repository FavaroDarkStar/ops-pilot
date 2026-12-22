# Implementation Plan: Resiliência de Modelo

**Branch**: `015-model-resilience` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/015-model-resilience/spec.md`

**Depends on**: `001-reasoning-nucleus`, `004-chat-api`, `014-unified-production-graph`

## Summary

Tornar a fábrica de modelo resiliente: `src/llm/models.ts` cria o principal (`OPENROUTER_MODEL`) com `withRetry({ stopAfterAttempt: 3 })` e encadeia `withFallbacks([reserva])` (`OPENROUTER_MODEL_FALLBACK`). `ChatOpenAI` usa `maxRetries: 0` para o retry ficar só no `withRetry`. O `/chat` registra o turno em ALS: evento `fallback` quando a reserva atende, `metrics.modelUsed` com o modelo da resposta final. Falha total vira `ModelUnavailableError` → `503` `{ error: "model_unavailable" }`. Testes com runnables fake, sem LLM remoto.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: `@langchain/openai` (`ChatOpenAI`), `@langchain/core` (`withRetry`, `withFallbacks`, `RunnableLambda`), Express ^5.3.0, zod ^4.6.7. Sem dependência npm nova. Sem `dotenv`.

**Storage**: N/A. Persistência 008/009/012 permanece. `503` não grava o turno. Testes HTTP continuam com stores em memória / `:memory:`.

**Testing**: `node:test` via `tsx`; `src/llm/models.test.ts` com runnables fake; HTTP com grafo/estratégia fake e, nos casos de fábrica, injeção do modelo resiliente; sem rede e sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`; arena/bench herdam a fábrica)

**Project Type**: Web service — fábrica em `src/llm/`, contrato observável em `POST /chat`

**Performance Goals**: Caminho feliz = 1 chamada ao principal. Falha transitória = até 3 tentativas no principal. Contingência = +1 chamada à reserva. Timeout 180s cobre retry e fallback

**Constraints**: Retry só no principal; uma reserva; `createReactAgent` continua recebendo objeto com `bindTools`; saída zod inválida não troca de modelo; nunca ler `.env`; MCP sem modelo

**Scale/Scope**: 1 fábrica, 1 variável de ambiente, 1 erro de domínio, extensão de `TraceEvent` e `ChatMetrics`, adaptação dos `catch` que hoje engolem falha de modelo. Fora de escopo: várias reservas, retry na reserva, contrato `modelUsed` na arena/bench

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | A capacidade nova é a fábrica resiliente usada pelo grafo e pelas estratégias; HTTP só traduz `503` |
| 2. Camadas explícitas (MVC) | ✅ PASS | `server` traduz `ModelUnavailableError`; `runChat` abre o ALS do turno; a fábrica fala com o provedor |
| 3. Validação na fronteira | ✅ PASS | Env vazia → `ConfigError`; schemas zod das saídas do modelo permanecem; `503` não inventa `answer` |
| 4. Erros de domínio | ✅ PASS | `ModelUnavailableError` → 503; `ConfigError` no bootstrap; timeout → 504 |
| 5. Teste é parte da tarefa | ✅ PASS | FR-017 / FR-018 / US5 — fábrica e `/chat` com fakes |
| 6. Funções puras | ✅ PASS | Montagem do evento `fallback` e escolha de `modelUsed` são puras; LLM e ALS nas bordas |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; nunca ler `.env`; `.env.example` só com o nome da variável |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Fábrica + HTTP + trace; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, LangChain já existente. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos da fábrica, do trace e de `/chat`; data-model (`PrimaryModel`, `FallbackModel`, `ResilientChatModel`, `ModelTurnUsage`, `FallbackEvent`, `ModelUsed`, `ModelUnavailableError`). `run(string)` intacto. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/015-model-resilience/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── models.md
│   ├── trace.md
│   └── chat-http.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── llm/
│   ├── models.ts                 # NOVO: createModel resiliente, ResilientChatModel
│   ├── models.test.ts            # NOVO: retry, fallback, ConfigError, ModelUnavailableError
│   ├── factory.ts                # ← reexporta createModel de models.ts
│   └── turn-context.ts           # NOVO: ALS do turno (fallback + modelUsed)
├── domain/
│   ├── types.ts                  # ← TraceEventType "fallback"; from/to; ChatMetrics.modelUsed
│   └── errors.ts                 # ← ModelUnavailableError
├── agents/production-graph.ts    # ← modelFactory ResilientChatModel; relança ModelUnavailableError
├── strategies/
│   ├── react.ts                  # ← tipo do modelFactory
│   ├── plan-execute.ts           # ← tipo; relança ModelUnavailableError no planner/replanner
│   └── reflect.ts                # ← tipo; crítico relança ModelUnavailableError
├── context/summarizer.ts         # ← tipo; invoke no modelo resiliente
├── memory/learning-reflector.ts  # ← tipo; falha pós-200 não altera status
├── http/
│   ├── run-chat.ts               # ← runWithModelTurn; evento fallback; modelUsed; não engole 503 no resumo
│   ├── server.ts                 # ← 503 model_unavailable
│   └── server.test.ts            # ← retry/fallback observáveis; 503; modelUsed
├── index.ts                      # ← assertLlmConfig exige OPENROUTER_MODEL_FALLBACK; importa models.ts
├── arena.ts                      # ← exige OPENROUTER_MODEL_FALLBACK; importa models.ts
├── bench.ts                      # ← idem
└── mcp/server.ts                 # inalterado
```

**Structure Decision**: Projeto único. Fábrica em `src/llm/models.ts`. ALS do modelo ao lado, no mesmo padrão de `memory/turn-context.ts`. HTTP continua controller. Testes co-localizados. MCP inalterado.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
