# Implementation Plan: Orçamento de Contexto por Seção

**Branch**: `013-context-section-budget` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/013-context-section-budget/spec.md`

**Depends on**: `004-chat-api`, `008-persistent-conversation`, `009-semantic-memory`, `011-context-token-metrics`, `012-history-summarization`

## Summary

Centralizar a montagem do prompt do chat em `src/context/context-builder.ts`. Todas as estratégias (`react`, `plan-and-execute`, `reflect`) recebem o mesmo texto já orçado. Tetos por seção vêm de `CONTEXT_BUDGET_*` (padrões: resumo 200, janela 1200, memórias 300), medidos com `estimateTokens`. Sistema e pedido atual são intocáveis. Janela corta as mensagens mais antigas; memórias cortam o menor `score`; resumo trunca pelo fim. `runChat` passa a usar o montador; `contextBreakdown` e `historyMessages` refletem o recorte injetado. Testes: tetos baixos cortam na ordem certa, sem LLM remoto.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, LangChain já usado nas estratégias. Sem dependência npm nova. Sem `dotenv`. Tetos lidos de `process.env` (preenchido por `--env-file` nativo).

**Storage**: N/A para esta feature. Persistência 008/009/012 permanece; o montador só recorta o que já foi selecionado para o prompt. Testes HTTP continuam com stores em memória / `:memory:`.

**Testing**: `node:test` via `tsx`; testes unitários do montador com tetos injetados; HTTP com estratégia fake; sem rede e sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`)

**Project Type**: Web service — montagem e orçamento de contexto na camada `src/context/`, consumidos pela borda HTTP

**Performance Goals**: Montagem síncrona e pura; sem chamada extra ao modelo. Corte linear no número de mensagens da janela e no top-3 do recall

**Constraints**: `run(string)` e registry inalterados; sistema e pedido atual nunca cortados; cortes independentes por seção; variável inválida cai no padrão; arena/bench/MCP fora de escopo; nunca ler `.env`

**Scale/Scope**: 1 montador puro; leitura de 3 variáveis de ambiente; adaptação de `compose-input` / `runChat`; métricas pós-corte; testes de ordem de corte. Fora de escopo: orçamento global, alerta de limite, recusa do turno por estouro, arena/bench/MCP

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | O montador alimenta o input do grafo; não vira tool operacional |
| 2. Camadas explícitas (MVC) | ✅ PASS | HTTP/`runChat` chama `context-builder` puro; store e LLM ficam fora do corte |
| 3. Validação na fronteira | ✅ PASS | Request HTTP inalterado. Tetos de ambiente são parseados com fallback; não entram no grafo como string crua |
| 4. Erros de domínio | ✅ PASS | Teto inválido não vira 400; cai no padrão. 400/404/422/504/500 inalterados |
| 5. Teste é parte da tarefa | ✅ PASS | FR-014 / FR-015 / US4 — tetos baixos + estratégia fake |
| 6. Funções puras | ✅ PASS | `buildContext` e os cortes são puros; leitura de `process.env` fica em `readContextBudgets` na borda do montador |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; nunca ler `.env`; só `CONTEXT_BUDGET_*` |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Montador + env + métricas; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, SQLite já existente. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos do montador, dos tetos e de `/chat`; data-model (`ContextSection`, `SectionBudget`, `AssembledPrompt`, `WindowCut`, `MemoryCut`, `UntouchableSection`). `run(string)` intacto. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/013-context-section-budget/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── context-builder.md
│   ├── context-budgets.md
│   └── chat-http.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── context/
│   ├── tokens.ts                          # inalterado (estimateTokens)
│   ├── prune.ts                           # inalterado (janela 8 / overflow)
│   ├── summarizer.ts                      # inalterado
│   ├── context-builder.ts                 # NOVO: buildContext, cortes, tetos
│   └── context-builder.test.ts            # NOVO: tetos padrão, tetos baixos, ordem
├── http/
│   ├── compose-input.ts                   # ← delega a buildContext (compat 011/012)
│   ├── run-chat.ts                        # ← montador + métricas pós-corte
│   ├── server.ts                          # inalterado no contrato HTTP
│   └── server.test.ts                     # ← breakdown/historyMessages após corte; fakes
├── strategies/                            # inalteradas; recebem o input já montado
├── arena.ts                               # inalterado
├── bench.ts                               # inalterado
└── mcp/server.ts                          # inalterado
.env.example                               # ← CONTEXT_BUDGET_SUMMARY/WINDOW/MEMORIES
```

**Structure Decision**: Projeto único. Montador puro em `src/context/`, ao lado de `tokens`, `prune` e `summarizer`. A borda HTTP só entrega as fontes já selecionadas (janela 012, recall 009, pedido) e consome o prompt orçado. Testes co-localizados. Arena, bench e MCP não ganham orçamento de conversa HTTP.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
