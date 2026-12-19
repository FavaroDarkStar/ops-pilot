# Implementation Plan: Chat HTTP API

**Branch**: `004-chat-api` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/004-chat-api/spec.md`

**Depends on**: `001-reasoning-nucleus`, `002-arena-cli-parse`, `003-reflection-layer`

## Summary

Expor `POST /chat` via Express em `src/http/server.ts`: body `{ message, strategy?, reflect? }` validado com zod (default `strategy=react`, `reflect=false`); sucesso `200` com `{ answer, trace, metrics }`; `400` com issues zod; `422` se o nome não estiver no registry; timeout 180s → `504`. Registry nome→estratégia em `src/agents/index.ts`; `reflect:true` aplica `withReflection`. Integração testada com estratégia fake determinística (sem rede). `src/index.ts` sobe o servidor (`npm run dev`).

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, `withReflection` (`src/strategies/reflect.ts`), estratégias existentes (`react`, `plan-and-execute`), `createModel` (`src/llm/factory.ts`)

**Storage**: N/A para o contrato HTTP — request/response em memória. Bootstrap de produção reutiliza o store já usado pela arena (`JsonFileStore` com fallback `MemoryStore` + seed)

**Testing**: `node:test` via `tsx`; integração HTTP com `createApp` + porta efêmera + `fetch` (sem rede LLM); timeout injetável nos testes

**Target Platform**: Node.js 22 (servidor HTTP local / processo `dev`)

**Project Type**: Web service (API HTTP) sobre a biblioteca de estratégias existente

**Performance Goals**: Happy path com fake strategy < 5s (SC-004); timeout de produção 180s

**Constraints**: Testes de contrato/integração sem rede; `typecheck` + `test` verdes; validação zod na fronteira; sem autenticação/SSE nesta fatia; nunca ler `.env`

**Scale/Scope**: 1 rota; pastas novas `src/http/` e `src/agents/`; bootstrap HTTP em `src/index.ts`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | HTTP só resolve o registry e chama `ReasoningStrategy.run`; não introduz lógica operacional fora da estratégia |
| 2. MVC | ✅ PASS | `http/server.ts` (controller) → `agents/index.ts` (resolução) → `strategies/` → tools/store; domínio sem I/O HTTP |
| 3. Validação na fronteira | ✅ PASS | Body validado com zod antes de qualquer `run()` (FR-002, FR-006) |
| 4. Erros de domínio | ✅ PASS | `UnknownStrategyError`, `ChatTimeoutError` e `ZodError` traduzidos na borda HTTP |
| 5. Teste é parte da tarefa | ✅ PASS | FR-011 / SC-002–SC-005 — integração com fake strategy sem rede |
| 6. Funções puras | ✅ PASS | `resolveStrategy` é lookup + wrap; I/O fica em HTTP, store e LLM |
| 7. Segurança | ✅ PASS | Sem novos segredos; `OPENROUTER_*` só no bootstrap de produção via `--env-file`; testes não exigem chave |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Fatia única: schema + registry + server + wire `index` + testes; decomposição em `/speckit.tasks` |

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos HTTP + registry + erros de domínio + `createApp` injetável. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/004-chat-api/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── chat-http.md
│   └── agents-registry.md
└── tasks.md          # /speckit.tasks — NÃO criado aqui
```

### Source Code (repository root)

```text
src/
├── agents/
│   └── index.ts              # NOVO: createRegistry, resolveStrategy
├── domain/
│   ├── errors.ts             # ← UnknownStrategyError, ChatTimeoutError
│   └── types.ts              # existente (StrategyResult, ReasoningStrategy)
├── http/
│   ├── chat-schema.ts        # NOVO: chatRequestSchema (zod)
│   ├── server.ts             # NOVO: createApp / startServer
│   └── server.test.ts        # NOVO: integração HTTP com fake strategy
├── llm/factory.ts            # existente — createModel no bootstrap
├── strategies/
│   ├── react.ts              # existente
│   ├── plan-execute.ts       # existente (name = plan-and-execute)
│   └── reflect.ts            # existente — withReflection
├── store/                    # existente — reutilizado no bootstrap
├── tools/                    # existente
├── arena.ts                  # intocado (CLI continua com reflect:*)
└── index.ts                  # ← bootstrap + listen (alvo npm run dev)
```

**Structure Decision**: Projeto único. Camada `http/` nova (ainda não existe). Registry em `src/agents/index.ts` conforme spec — pasta nova; as estratégias continuam em `src/strategies/`. Testes co-localizados (`server.test.ts`), padrão do repositório. Sem pasta `tests/` separada. Arena CLI não muda.

## Complexity Tracking

> Sem violações.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
