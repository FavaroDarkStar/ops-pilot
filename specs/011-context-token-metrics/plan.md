# Implementation Plan: Medição de Contexto

**Branch**: `011-context-token-metrics` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/011-context-token-metrics/spec.md`

**Depends on**: `004-chat-api`, `008-persistent-conversation`, `009-semantic-memory`, `010-learning-reflector`

## Summary

Instrumentar a medição de contexto do turno HTTP. `src/context/tokens.ts` estima tokens com `floor(chars/4)` e lê o uso real de prompt do LangChain (`usage_metadata.input_tokens` e formatos equivalentes). `POST /chat` passa a devolver `metrics.promptTokens` (soma real das chamadas do turno) e `metrics.contextBreakdown` (estimativa por pedido, histórico e memórias). Os roteiros `conversa-longa` já imprimem `promptTokens` por turno; esta feature torna o valor real e cobre a medição com testes sem rede.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, LangChain (`AIMessage.usage_metadata`, `withStructuredOutput(..., { includeRaw: true })` em planner/replanner/crítico), `@langchain/openai`, `@langchain/langgraph`. Sem dependência npm nova. Sem `dotenv`. Sem tiktoken: a spec fixa `chars/4` para estimativa e o usage do provedor para o real.

**Storage**: N/A — medição efêmera no `200` do turno. Sem tabela nova. Testes HTTP com stores em memória / `FakeMemoryStore`.

**Testing**: `node:test` via `tsx`; dublês de mensagens LangChain; estratégia fake com `promptTokens` injetável; `FakeMemoryStore`; sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`) + roteiros `scripts/conversa-longa.{sh,ps1,cmd}`

**Project Type**: Web service — medição na borda do chat + módulo puro de tokens + CLI de conversa longa

**Performance Goals**: Cálculo de breakdown e soma de usage em memória, desprezível frente à latência do modelo; `POST /chat` continua devolvendo o `200` no mesmo caminho

**Constraints**: `run(string)` e registry inalterados; `promptTokens` nunca substituído pela estimativa; breakdown nunca apresentado como usage real; arena/bench/MCP fora do contrato HTTP; nunca ler `.env`; destilação 010 ocorre depois do `200` e não entra no `promptTokens` daquele turno

**Scale/Scope**: 1 módulo `src/context/`; extensão de `ExecutionMetrics` / `ChatMetrics`; leitura de usage em react, plan-execute e reflect; breakdown em `runChat`; roteiros já existentes. Fora de escopo: orçamento/corte de contexto, `completionTokens`, arena/bench/MCP

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Medição observa o grafo; não vira tool nem nó. Usage sai das mensagens/respostas do modelo |
| 2. Camadas explícitas (MVC) | ✅ PASS | HTTP/`runChat` monta breakdown; estratégias lêem usage; `src/context/` é função pura. HTTP não fala com SQLite |
| 3. Validação na fronteira | ✅ PASS | Request continua no `chatRequestSchema`. Usage ausente/inválido vira `0`, sem falhar o turno |
| 4. Erros de domínio | ✅ PASS | 400/404/422/504/500 inalterados; sem métricas de contexto no erro |
| 5. Teste é parte da tarefa | ✅ PASS | FR-012 / FR-013 / US4 |
| 6. Funções puras | ✅ PASS | `estimateTokens`, leitura de usage e breakdown a partir de textos já compostos |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; métricas não incluem conteúdo de prompt |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Tokens + métricas HTTP + roteiros; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, LangChain já instalado. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos de tokens, `/chat` e `conversa-longa`; data-model (`TokenEstimate`, `PromptUsage`, `TurnPromptTokens`, `ContextBreakdown`, `ChatMetrics`). `run(string)` intacto; `promptTokens` entra em `StrategyResult.metrics`. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/011-context-token-metrics/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── tokens.md
│   ├── chat-http.md
│   └── conversa-longa.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── context/
│   ├── tokens.ts                     # NOVO: estimateTokens / estimate_tokens, promptTokensFromUsage, sumPromptTokens
│   └── tokens.test.ts                # NOVO: chars/4, usage real, soma, ausência → 0
├── domain/
│   └── types.ts                      # ← ExecutionMetrics.promptTokens?; ChatMetrics + contextBreakdown
├── http/
│   ├── compose-input.ts              # ← composeContextSources (textos por fonte)
│   ├── run-chat.ts                   # ← promptTokens da estratégia + contextBreakdown
│   ├── server.ts                     # inalterado no shape; devolve metrics já montadas
│   └── server.test.ts                # ← promptTokens real/0; breakdown com/sem histórico e memória
├── strategies/
│   ├── react.ts                      # ← soma usage das AIMessages
│   ├── plan-execute.ts               # ← includeRaw no planner/replanner; soma executor
│   ├── reflect.ts                    # ← includeRaw no crítico; soma base + crítico
│   └── reflect.test.ts               # ← soma de promptTokens na reflexão
├── trace/builder.ts                  # inalterado
├── arena.ts                          # inalterado (campo extra em metrics, se presente, é ignorado)
├── bench.ts                          # inalterado
└── mcp/server.ts                     # inalterado

scripts/
├── conversa-longa.sh                 # já imprime promptTokens; manter n/a se ausente
├── conversa-longa.ps1                # idem
└── conversa-longa.cmd                # delega ao .ps1
```

**Structure Decision**: Projeto único. Pasta nova `src/context/` para a medição pura, alinhada ao pedido (`src/context/tokens.ts`). Breakdown na borda `src/http/`. Usage real nas estratégias, porque só elas vêem as respostas do modelo. Testes co-localizados.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
