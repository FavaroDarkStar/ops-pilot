# Implementation Plan: Memória Semântica

**Branch**: `009-semantic-memory` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/009-semantic-memory/spec.md`

**Depends on**: `004-chat-api`, `005-sqlite-ops-store`, `008-persistent-conversation`

## Summary

Guardar fatos de longo prazo por `userId` com `MemoryStore` (`remember` / `recall` / `forget`) em SQLite (`memories`) no mesmo `OPSPILOT_DB`. Embedding local `all-MiniLM-L6-V2` (`@huggingface/transformers`, pooling `mean`, `normalize: true`) em lazy singleton; vetor em BLOB. `remember` ignora duplicata com produto escalar `> 0.92`. `recall` devolve até 3 fatos com score `>= 0.3`. `POST /chat` aceita `userId` opcional, injeta o recall no prompt e, nesse turno, oferece tools `remember` / `forget` via contexto ALS — sem mudar o registry nem `run(string)`. Testes: `:memory:` + embedder fake nos limiares; MiniLM real no caso “sem palavra em comum”; HTTP com fake.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, `node:sqlite` (`DatabaseSync`), estratégias existentes. **Nova**: `@huggingface/transformers` (embedding local). Sem `dotenv`.

**Storage**: SQLite no mesmo `OPSPILOT_DB` (default `./data/opspilot.db`); tabela `memories` (`id`, `user_id`, `fact`, `embedding` BLOB, `created_at`); testes do store com `:memory:`; `FakeMemoryStore` nos testes de `/chat`

**Testing**: `node:test` via `tsx`; limiares com embedder fake; um teste de recall semântico com MiniLM real; HTTP com estratégia fake; persistência em arquivo temporário; sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`)

**Project Type**: Web service — store de memória + extensão da borda HTTP + tools do turno

**Performance Goals**: Happy path HTTP com fake < 5s; recall varre só as memórias daquele `userId`; primeira carga do MiniLM pode ser mais lenta (download/cache)

**Constraints**: Prepared statements; DDL idempotente; `:memory:` nos testes do store; `run(string)` e registry inalterados; `userId` opcional; arena/bench/MCP fora de escopo; nunca ler `.env`; BLOB float32 384-d

**Scale/Scope**: 1 contrato `MemoryStore`; 2 tools novas no chat; 1 campo HTTP `userId`; composição de prompt. Fora de escopo: auth, CRUD HTTP de memórias, Arena/MCP, tool `recall`

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Recall entra no input do grafo; `remember` / `forget` são tools do turno |
| 2. Camadas explícitas (MVC) | ✅ PASS | `http/` → `runChat` → `MemoryStore`. HTTP não fala com `DatabaseSync`. Estratégias não leem o store |
| 3. Validação na fronteira | ✅ PASS | `userId` no schema zod; `fact` / `id` das tools com zod |
| 4. Erros de domínio | ✅ PASS | `InvalidMemoryFactError`, `MemoryNotFoundError`; `userId` inválido → `400` na borda |
| 5. Teste é parte da tarefa | ✅ PASS | FR-016 / FR-017 / US4 |
| 6. Funções puras | ✅ PASS | `dot`, ranking, `composeStrategyInput`; I/O em embeddings, store, HTTP |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; path via `OPSPILOT_DB`; prepared statements; `forget` escopado por `userId` |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Store + embeddings + chat + tools; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, SQLite via `node:sqlite`. Dependência extra `@huggingface/transformers` exigida pela spec (embedding local), sem ORM.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos do store, `/chat` e tools; data-model (`Memory`, `RecallHit`, `MemoryTurn`); ALS para `userId` do turno. HTTP continua controller; estratégias seguem `run(string)`. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/009-semantic-memory/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── memory-store.md
│   ├── chat-http.md
│   └── tools.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── domain/
│   ├── types.ts                      # ← Memory, RecallHit (se no domínio)
│   └── errors.ts                     # ← InvalidMemoryFactError, MemoryNotFoundError
├── memory/
│   ├── embeddings.ts                 # NOVO: lazy singleton MiniLM, embed, dot
│   ├── memory-store.ts               # NOVO: MemoryStore + SqliteMemoryStore
│   ├── fake-memory-store.ts          # NOVO: fake HTTP
│   ├── memory-store.test.ts          # NOVO: :memory: + limiares + caso semântico
│   └── turn-context.ts               # NOVO: AsyncLocalStorage do userId
├── tools/
│   ├── remember.ts                   # NOVO
│   ├── forget.ts                     # NOVO
│   ├── memory-tools.test.ts          # NOVO
│   └── index.ts                      # createTools operacional inalterado; HTTP concatena memory tools
├── http/
│   ├── chat-schema.ts                # ← userId opcional
│   ├── compose-input.ts              # ← bloco Memórias relevantes
│   ├── run-chat.ts                   # ← recall + ALS
│   ├── server.ts                     # ← injeta MemoryStore
│   └── server.test.ts                # ← userId / recall
├── index.ts                          # ← SqliteMemoryStore + tools de memória
├── arena.ts                          # inalterado
├── bench.ts                          # inalterado
├── mcp/server.ts                     # inalterado
└── store/in-memory-store.ts          # MemoryStore do bench inalterado
```

**Structure Decision**: Projeto único. Memória semântica em `src/memory/` (pedido da spec), distinta do `store/` operacional. Composição em `src/http/`. Tools de memória só no bootstrap HTTP. Testes co-localizados.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
