# Implementation Plan: Refletor de Aprendizado

**Branch**: `010-learning-reflector` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/010-learning-reflector/spec.md`

**Depends on**: `004-chat-api`, `008-persistent-conversation`, `009-semantic-memory`

## Summary

Depois de cada `POST /chat` bem-sucedido com `userId`, um refletor destila a última mensagem do plantonista com `withStructuredOutput({ hasLearning, fact })`, aceita só fato durável (nunca pedido pontual, nunca segredo) e chama `memories.remember` em segundo plano — o HTTP não espera. A tool `forget_preference` esquece pela descrição via `recall` + `forget` do mesmo `userId`. Registry e `run(string)` intactos. Testes com destilador fake, estratégia fake e `FakeMemoryStore`; sem LLM remoto.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: Express ^5.3.0, zod ^4.6.7, LangChain (`withStructuredOutput` já usado em `plan-execute` e `reflect`), `@langchain/openai`, `MemoryStore` de 009. Sem dependência npm nova. Sem `dotenv`.

**Storage**: Reusa SQLite `memories` no mesmo `OPSPILOT_DB`. Nenhuma tabela nova. Testes HTTP com `FakeMemoryStore`; store SQLite continua `:memory:` nos testes de 009.

**Testing**: `node:test` via `tsx`; destilador fake; estratégia fake; `waitForPendingLearning` na suíte; sem LLM remoto

**Target Platform**: Node.js processo local (servidor HTTP `dev`)

**Project Type**: Web service — refletor na borda do chat + tool do turno

**Performance Goals**: `POST /chat` devolve `200` sem esperar o segundo LLM do refletor; aprendizado best-effort no mesmo processo

**Constraints**: Validar saída do LLM com zod; fire-and-forget após append; `run(string)` e registry inalterados; `userId` opcional; arena/bench/MCP fora de escopo; nunca ler `.env`; nunca gravar segredo

**Scale/Scope**: 1 módulo refletor; 1 tool nova; extensão de `runChat` / `createApp` / `index.ts`. Fora de escopo: auth, CRUD HTTP de memórias, aprendizado a partir do histórico, Arena/MCP

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Aprendizado após o turno; `forget_preference` é tool do grafo |
| 2. Camadas explícitas (MVC) | ✅ PASS | `http/` → `runChat` → refletor → `MemoryStore`. HTTP não fala com SQLite |
| 3. Validação na fronteira | ✅ PASS | `{ hasLearning, fact }` e `preference` com zod |
| 4. Erros de domínio | ✅ PASS | Falha de aprendizado não vira status HTTP; tools devolvem texto |
| 5. Teste é parte da tarefa | ✅ PASS | FR-017 / FR-018 / US4 |
| 6. Funções puras | ✅ PASS | `acceptLearning`, `looksLikeSecret`; I/O no distill, store, HTTP |
| 7. Segurança por padrão | ✅ PASS | Portão de segredo; sem secret novo; `forget_preference` escopado por `userId` |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Refletor + tool; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, SQLite via `node:sqlite`. Sem ORM. Sem pacote novo.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos do refletor, `/chat` e `forget_preference`; data-model (`LearningDecision`, `DurableFact`, `LearningTurn`, `PreferenceForget`). HTTP continua controller; estratégias seguem `run(string)`. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/010-learning-reflector/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── learning-reflector.md
│   ├── chat-http.md
│   └── tools.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── domain/
│   └── types.ts                      # ← LearningDecision (se no domínio)
├── memory/
│   ├── learning-reflector.ts         # NOVO: schema, distill LLM, acceptLearning, schedule
│   ├── learning-reflector.test.ts    # NOVO: fake distill + portões
│   ├── memory-store.ts               # inalterado (remember/recall/forget)
│   ├── fake-memory-store.ts          # inalterado
│   └── turn-context.ts               # inalterado (ALS userId)
├── tools/
│   ├── forget-preference.ts          # NOVO
│   ├── forget-preference.test.ts     # NOVO (ou memory-tools.test.ts)
│   ├── remember.ts                   # inalterado
│   ├── forget.ts                     # inalterado
│   └── index.ts                      # createTools operacional inalterado
├── http/
│   ├── run-chat.ts                   # ← scheduleLearning após append
│   ├── server.ts                     # ← distill opcional em ChatAppDeps
│   └── server.test.ts                # ← 200 antes do remember; falha posterior
├── index.ts                          # ← distiller LLM + tool forget_preference
├── arena.ts                          # inalterado
├── bench.ts                          # inalterado
└── mcp/server.ts                     # inalterado
```

**Structure Decision**: Projeto único. Refletor em `src/memory/` junto do store. Composição em `src/http/`. Tool nova só no bootstrap HTTP. Testes co-localizados.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.

## Phase 0 / Phase 1

Concluídas neste comando: [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md).
