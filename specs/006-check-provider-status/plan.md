# Implementation Plan: Status de Provedores Externos

**Branch**: `006-check-provider-status` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-check-provider-status/spec.md`

**Depends on**: `001-reasoning-nucleus`, `004-chat-api`, `005-sqlite-ops-store`

## Summary

Expor a tool `check_provider_status` no catálogo `src/tools/` para o agente distinguir falha interna de falha do GitHub ou da Cloudflare. A tool consulta a statuspage pública (statuspage.io, sem chave), aplica timeout de 5s por tentativa, retenta uma vez em falha de rede ou 5xx, valida o corpo com zod e devolve uma linha (`provedor: indicator — description`) ou uma string `Error: ...`. Fetch é injetável; testes usam fake fetch, sem rede.

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: `@langchain/core` (`tool`), zod ^4.6.7, `fetch` nativo do Node, `AbortSignal.timeout`. Sem cliente HTTP extra e sem chave de API.

**Storage**: N/A — a tool não lê nem grava o `OpsStore`. O store continua injetado em `createTools` só pelas tools operacionais existentes.

**Testing**: `node:test` via `tsx`; fetch falso injetado; casos mínimos: sucesso, timeout, resposta inválida. Sem rede e sem LLM.

**Target Platform**: Node.js processo local (dev / arena / bench / HTTP)

**Project Type**: Biblioteca de agente + web service; esta feature é uma tool do grafo

**Performance Goals**: Cada tentativa aborta em 5s; no pior caso (timeout + retry) a tool devolve erro em cerca de 10s. Testes de timeout não esperam os 5s reais (fake rejeita na hora).

**Constraints**: Timeout via `AbortSignal.timeout(5000)`; exatamente um retry em rede/5xx; 4xx e corpo inválido sem retry; zod na fronteira de entrada e na resposta; falha final vira string da tool; catálogo permanece em `src/tools/`; nunca ler `.env`

**Scale/Scope**: 1 tool nova; 2 provedores (`github`, `cloudflare`); registro em `createTools`; testes co-localizados. Fora de escopo: outros provedores, cache, histórico de incidentes da statuspage, componentes individuais.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Nova capacidade vira tool do grafo (`check_provider_status`) |
| 2. Camadas explícitas (MVC) | ✅ PASS | Tool em `src/tools/`; fetch HTTP é efeito de borda da tool, como o store nas tools atuais. Domínio e store não mudam. Sem salto HTTP → store |
| 3. Validação na fronteira | ✅ PASS | zod no parâmetro `provider` e no corpo `{ status: { indicator, description } }` |
| 4. Erros de domínio | ✅ PASS | Falha previsível da statuspage vira string `Error: ...` na borda da tool (mesmo padrão de `consultar_runbook` / `resolve_incident`); o grafo não cai |
| 5. Teste é parte da tarefa | ✅ PASS | FR-011 / US3 — sucesso, timeout, resposta inválida, fetch falso, sem rede |
| 6. Funções puras | ✅ PASS | Mapa provedor→URL, parse zod e formatação da linha são puros; fetch só na tool |
| 7. Segurança por padrão | ✅ PASS | API pública sem chave; nenhum secret novo; URLs fixas (sem URL vinda do modelo) |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Uma tool + registro + testes; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`; SQLite inalterado.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contrato da tool, data-model (`Provider`, `ProviderStatus`, `ToolResult`) e quickstart mantêm fetch na borda, validação zod e testes offline. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/006-check-provider-status/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── tools.md
└── tasks.md          # /speckit.tasks — NÃO criado aqui
```

### Source Code (repository root)

```text
src/
├── tools/
│   ├── check-provider-status.ts       # NOVO: createCheckProviderStatusTool(fetchFn?)
│   ├── check-provider-status.test.ts  # NOVO: sucesso, timeout, inválido, retry (fake fetch)
│   ├── index.ts                       # ← createTools registra a 6ª tool
│   └── tools.test.ts                  # ← ordem do catálogo passa a 6 tools
├── index.ts                           # createTools(store) inalterado na assinatura de produção
├── arena.ts                           # idem
└── bench.ts                           # idem (tool nova entra no catálogo; bench não depende de rede nos checks atuais)
```

**Structure Decision**: Projeto único. Tool nova em `src/tools/check-provider-status.ts`, no mesmo padrão das tools existentes. O pedido citava `src/agents/tools.ts`; o catálogo deste repo permanece em `src/tools/` (research Decisão 1). Testes co-localizados. Sem pasta `tests/` separada. Store, HTTP e estratégias não mudam de contrato.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.
