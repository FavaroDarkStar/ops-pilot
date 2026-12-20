# Implementation Plan: Sumarização de Histórico

**Branch**: `012-history-summarization` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/012-history-summarization/spec.md`

**Depends on**: `004-chat-api`, `008-persistent-conversation`, `011-context-token-metrics`

## Summary

Podar o histórico do chat: a janela recente passa a 8 mensagens; o que sai dela só vira resumo quando 8 mensagens novas ainda não cobertas se acumulam. O resumo (~150 tokens, decisões/fatos/pendências) é mesclado ao anterior, persistido em `conversation_summaries` e injetado no contexto. `runChat` chama o sumarizador antes da estratégia e só persiste resumo/cursor após sucesso. O `trace` ganha o evento `summarize`. Testes: store `:memory:`, sumarizador fake e estratégia fake.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, LangChain (`createModel` / `ChatOpenAI`) já usados no distiller 010, `node:sqlite`. Sem dependência npm nova. Sem `dotenv`.

**Storage**: SQLite no mesmo `OPSPILOT_DB` (default `./data/opspilot.db`); tabela nova `conversation_summaries`; testes do store com `:memory:`; `MemoryConversationSummaryStore` nos testes de `/chat`

**Testing**: `node:test` via `tsx`; `SqliteConversationSummaryStore(":memory:")`; HTTP com estratégia fake + sumarizador fake; reabertura em arquivo temporário; sem rede e sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`)

**Project Type**: Web service — poda na borda do chat + store de resumo + sumarizador injetável

**Performance Goals**: Sumarizador no caminho crítico só quando o lote de 8 fecha (a cada 4 turnos depois do primeiro resumo); turnos intermediários reutilizam o resumo persistido sem chamada extra

**Constraints**: `run(string)` e registry inalterados; prepared statements; DDL idempotente; `:memory:` nos testes do store; persistir resumo só após sucesso da estratégia; nunca resumir a cada request; arena/bench/MCP fora de escopo; nunca ler `.env`

**Scale/Scope**: 1 função pura de janela; 1 contrato de store de resumo; 2 implementações; 1 sumarizador LLM + fake; extensão de `ConversationStore.listMessages`; composição e `runChat`; evento `summarize`. Fora de escopo: apagar mensagens, arena/bench/MCP, orçamento rígido de tokens

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Poda alimenta o input do grafo; não vira tool operacional. SQLite e o sumarizador são suporte de contexto |
| 2. Camadas explícitas (MVC) | ✅ PASS | HTTP/`runChat` → `ConversationStore` / `ConversationSummaryStore` / `SummarizeFn`. HTTP não fala com `DatabaseSync` |
| 3. Validação na fronteira | ✅ PASS | Request 008 inalterado. Saída do sumarizador validada com zod (`summary` não vazio) |
| 4. Erros de domínio | ✅ PASS | 400/404/422/504/500 inalterados. Falha do sumarizador não vira erro HTTP |
| 5. Teste é parte da tarefa | ✅ PASS | FR-016 / FR-017 / US4 — fake + `:memory:` |
| 6. Funções puras | ✅ PASS | `selectHistoryWindow` e composição de contexto são puras; I/O no store, LLM e HTTP |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; mesmo `OPSPILOT_DB`; sem SQL concatenado |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Janela + store + sumarizador + composição; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, SQLite via `node:sqlite`, LangChain já instalado. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos de store de resumo, sumarizador, `ConversationStore.listMessages` e `/chat`; data-model (`ConversationSummary`, `RecentWindow`, `PruneBatch`, `Overflow`, `SummarizeEvent`). `run(string)` intacto. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/012-history-summarization/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── conversation-store.md
│   ├── summary-store.md
│   ├── summarizer.md
│   └── chat-http.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── context/
│   ├── tokens.ts                          # inalterado (estimateTokens)
│   ├── prune.ts                           # NOVO: RECENT_WINDOW, PRUNE_BATCH, selectHistoryWindow
│   ├── prune.test.ts                      # NOVO: janela 8, overflow, lote
│   ├── summarizer.ts                      # NOVO: SummarizeFn, createLlmSummarizer, schema zod
│   └── summarizer.test.ts                 # NOVO: fake + rejeição de texto vazio
├── domain/
│   └── types.ts                           # ← ConversationSummary; TraceEventType + summarize
├── store/
│   ├── conversation-store.ts              # ← listMessages
│   ├── sqlite-conversation-store.ts       # ← listMessages
│   ├── memory-conversation-store.ts       # ← listMessages
│   ├── sqlite-conversation-store.test.ts  # ← listMessages
│   ├── memory-conversation-store.test.ts  # ← listMessages
│   ├── summary-store.ts                   # NOVO: ConversationSummaryStore
│   ├── sqlite-summary-store.ts            # NOVO: DDL conversation_summaries
│   ├── sqlite-summary-store.test.ts       # NOVO: :memory: + reabertura
│   ├── memory-summary-store.ts            # NOVO: fake in-memory
│   └── memory-summary-store.test.ts       # NOVO
├── http/
│   ├── compose-input.ts                   # ← bloco Resumo da conversa; history inclui resumo
│   ├── run-chat.ts                        # ← janela 8, lote, persistência pós-sucesso, evento
│   ├── server.ts                          # ← injeta summaries + summarize
│   └── server.test.ts                     # ← janela 8/12 antiga; casos 012; fake summarizer
├── index.ts                               # ← SqliteConversationSummaryStore + createLlmSummarizer
├── arena.ts                               # inalterado
├── bench.ts                               # inalterado
└── mcp/server.ts                          # inalterado
```

**Structure Decision**: Projeto único. Poda pura em `src/context/`, ao lado da medição 011. Persistência do resumo em `src/store/`. Composição na borda `src/http/`. Testes co-localizados. Arena, bench e MCP não ganham poda de conversa HTTP.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
