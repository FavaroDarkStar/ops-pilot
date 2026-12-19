# Implementation Plan: Reflection Layer

**Branch**: `003-reflection-layer` | **Date**: 2026-12-19 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/003-reflection-layer/spec.md`

**Depends on**: `001-reasoning-nucleus`, `002-arena-cli-parse`

## Summary

Adicionar `withReflection(strategy, opts?)`: decorator que envolve qualquer `ReasoningStrategy`. Depois do `run` da base, um crítico (mesmo `createModel()`, saída `{ approved, feedback }` via zod) avalia a **resposta contra as observações** do trace. Se reprovar, a base roda de novo com o feedback no `input`; para em `approved` ou `maxReflections` (default 2). Eventos `critique` entram no trace; `llmCalls` e `latencyMs` somam extras. A arena aceita `reflect:react` e `reflect:plan-and-execute` no `--strategies` da 002 (erro humano, sem dump Zod). **Não** alterar o grafo interno de ReAct/P&E.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: `zod` (fronteira do crítico), `@langchain/openai` (`ChatOpenAI.withStructuredOutput`), reutiliza `createModel()` em `src/agents/models.ts`

**Storage**: N/A — reflexão volátil por execução; sem persistência

**Testing**: `node:test` via `tsx` — mocks de base e `CriticFn`; `parseArgs` sem rede

**Target Platform**: CLI `npm run arena`

**Project Type**: decorator de estratégia + emenda da arena

**Performance Goals**: `maxReflections: 0` = só a base; aprovação imediata = `llmCalls` da base + 1

**Constraints**: testes sem rede; sem mudar `ReasoningStrategy.run(input: string)`; constitution (zod, erros de domínio, typecheck/test verdes); nunca ler `.env`

**Scale/Scope**: um módulo novo em `src/agents/`, campos opcionais em `TraceEvent`, emenda de `arena.ts` / `arena.test.ts`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Decorator envolve a unidade de execução (`ReasoningStrategy`); não abre Express/Postgres; grafos ReAct/P&E intocados |
| 2. MVC | ✅ PASS | `arena.ts` (CLI) instancia; `agents/reflect.ts` é serviço de raciocínio; domínio só tipos |
| 3. Validação na fronteira | ✅ PASS | saída do crítico via zod; nomes `reflect:*` no parse da arena |
| 4. Erros de domínio | ✅ PASS | falha da base propaga; parse inválido continua `CliParseError`; crítico inválido é fail-safe, não crash |
| 5. Teste é parte da tarefa | ✅ PASS | `reflect.test.ts` + parse da arena, sem LLM |
| 6. Funções puras | ✅ PASS | `enrichInputWithFeedback` puro; I/O só no crítico LLM / `run` da base |
| 7. Segurança | ✅ PASS | mesma fábrica OpenRouter; sem env nova; não lê `.env` |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | decorator + nomes na CLI; decomposição em `/speckit.tasks` |

**Post-design**: sem violações. Campos opcionais em `TraceEvent` são o mínimo para `round`/`approved` sem union discriminada (escopo da 001).

## Project Structure

### Documentation (this feature)

```text
specs/003-reflection-layer/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── reflect-decorator.md
│   └── arena-cli.md
└── tasks.md          # /speckit.tasks — NÃO criado aqui
```

### Source Code (repository root)

```text
src/
├── domain/types.ts              # TraceEvent: round?, approved?, timestampMs?
├── agents/
│   ├── models.ts                # createModel — reutilizado, sem mudança
│   ├── react.ts                 # intocado
│   ├── plan-and-execute.ts      # intocado
│   ├── reflect.ts               # NOVO: withReflection, createLLMCritic
│   └── reflect.test.ts          # NOVO: mocks, sem rede
├── arena.ts                     # StrategyName + parseArgs + createStrategy
└── arena.test.ts                # reflect:* válidos; "reflect" ainda inválido
```

**Structure Decision**: projeto único. Decorator em `src/agents/` (não `src/strategies/` — este repo colocaliza estratégias com tools/modelo). Testes colocalizados.

## Complexity Tracking

> Sem violações.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
