# Implementation Plan: Conversa Persistente

**Branch**: `008-persistent-conversation` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/008-persistent-conversation/spec.md`

**Depends on**: `004-chat-api`, `005-sqlite-ops-store`

## Summary

Persistir o diálogo do plantão com `ConversationStore` (`create` / `append` / `lastMessages`) em SQLite (`conversations` + `messages`) no mesmo `OPSPILOT_DB` do store operacional. `POST /chat` aceita `conversationId` opcional, devolve o id e `metrics.historyMessages`. A composição `runChat` carrega as 12 últimas mensagens, serializa o histórico numa string e chama `strategy.run(input)` sem mudar o registry. O turno só é gravado após sucesso. Testes: SQLite `:memory:` no store; `MemoryConversationStore` + estratégia fake no HTTP.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, `node:sqlite` (`DatabaseSync`), estratégias existentes (`react`, `plan-and-execute`, `withReflection`). Sem dependência nova. Sem `dotenv`.

**Storage**: SQLite no mesmo arquivo `OPSPILOT_DB` (default `./data/opspilot.db`); tabelas `conversations` e `messages`; testes do store com `:memory:`; fake `MemoryConversationStore` nos testes de `/chat`

**Testing**: `node:test` via `tsx`; store `:memory:`; HTTP com estratégia fake + `MemoryConversationStore`; persistência em arquivo temporário no teste de reabertura; sem rede e sem LLM

**Target Platform**: Node.js processo local (servidor HTTP `dev`)

**Project Type**: Web service — extensão da borda HTTP + novo store de conversa

**Performance Goals**: Happy path com fake < 5s; janela fixa de 12 mensagens no prompt; sem meta de throughput multi-writer

**Constraints**: Prepared statements; DDL idempotente; `:memory:` nos testes do store; `run(string)` inalterado; turno gravado só após `200`; `404` se `conversationId` desconhecido; arena/bench/MCP fora de escopo; nunca ler `.env`

**Scale/Scope**: 1 contrato de store; 2 implementações (SQLite + memória); 1 rota HTTP estendida; composição `runChat`; métrica `historyMessages`. Fora de escopo: listar/apagar conversas, auth, streaming, histórico na Arena/MCP

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Histórico entra no input do grafo; não há tool operacional nova. SQLite continua infra de suporte |
| 2. Camadas explícitas (MVC) | ✅ PASS | `http/server.ts` → `runChat` → `ConversationStore`. HTTP não fala com `DatabaseSync`. Estratégias não leem o store |
| 3. Validação na fronteira | ✅ PASS | `conversationId` entra no schema zod de `/chat` antes de `runChat` |
| 4. Erros de domínio | ✅ PASS | `ConversationNotFoundError` traduzido para `404` na borda HTTP |
| 5. Teste é parte da tarefa | ✅ PASS | FR-016 / US4 — `:memory:` + fake; constitution exige teste em lógica nova |
| 6. Funções puras | ✅ PASS | `composeStrategyInput` é pura; I/O só no store e no HTTP |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; path via `OPSPILOT_DB`; sem SQL concatenado |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Store + composição + contrato HTTP; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, SQLite via `node:sqlite`. Sem ORM.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos do store e de `/chat`, data-model (`Conversation`, `ConversationMessage`, `HistoryWindow`) e quickstart mantêm HTTP como controller, store atrás da interface e estratégias com `run(string)`. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/008-persistent-conversation/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── conversation-store.md
│   └── chat-http.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── types.ts                      # ← MessageRole, ConversationMessage (se no domínio)
│   └── errors.ts                     # ← ConversationNotFoundError
├── store/
│   ├── conversation-store.ts         # NOVO: interface ConversationStore
│   ├── sqlite-conversation-store.ts  # NOVO: DDL conversations+messages, prepared stmts
│   ├── sqlite-conversation-store.test.ts  # NOVO: :memory: + reabertura de arquivo
│   ├── memory-conversation-store.ts  # NOVO: fake in-memory
│   └── sqlite-ops-store.ts           # inalterado
├── http/
│   ├── chat-schema.ts                # ← conversationId opcional
│   ├── compose-input.ts              # NOVO: composeStrategyInput (puro)
│   ├── run-chat.ts                   # NOVO: create/last 12/run/append/historyMessages
│   ├── server.ts                     # ← injeta ConversationStore; 404; resposta com conversationId
│   └── server.test.ts                # ← fake store + casos de conversa
├── index.ts                          # ← SqliteConversationStore no mesmo OPSPILOT_DB
├── arena.ts                          # inalterado (sem conversationId)
├── bench.ts                          # inalterado
└── mcp/server.ts                     # inalterado
```

**Structure Decision**: Projeto único. Store de conversa em `src/store/`, ao lado do ops store. Composição em `src/http/` porque é borda do chat, não tool do grafo. Testes co-localizados. Arena, bench e MCP não ganham memória de conversa.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
