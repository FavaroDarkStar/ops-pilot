# Implementation Plan: Servidor MCP do OpsPilot

**Branch**: `007-mcp-ops-server` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/007-mcp-ops-server/spec.md`

**Depends on**: `001-reasoning-nucleus`, `004-chat-api`, `005-sqlite-ops-store`

## Summary

Expor um servidor MCP `opspilot` em `src/mcp/server.ts` com `@modelcontextprotocol/sdk` (linha 1.x) e transporte stdio. O servidor registra só `list_alerts`, `open_incident` e `resolve_incident`, reutilizando o mesmo `OpsStore`, os mesmos schemas/descrições zod e o mesmo `invoke` das tools do agente. Script `npm run mcp` carrega `.env` via `--env-file`. Stdout fica exclusivo do protocolo; diagnóstico vai para stderr; zero `console.log` no servidor. Testes sobem o servidor em memória e validam a lista de tools (e, na mesma suíte, a invocação).

## Technical Context

**Language/Version**: Node.js 22.23.2, TypeScript ESM (`"type": "module"`, `strict: true`, `moduleResolution: NodeNext`)

**Primary Dependencies**: `@modelcontextprotocol/sdk` ^1.32.3 (`McpServer`, `StdioServerTransport`, `Client`, `InMemoryTransport`), zod ^4.6.7 (já no projeto; peer do SDK), tools LangChain existentes. Sem `@modelcontextprotocol/server` v2, sem `dotenv`.

**Storage**: Mesmo `SqliteOpsStore` / `OPSPILOT_DB` (default `./data/opspilot.db`); seed igual ao HTTP; testes com `:memory:`.

**Testing**: `node:test` via `tsx`; `Client` + `InMemoryTransport.createLinkedPair()` contra `createMcpServer(store)`; lista de tools obrigatória; invocação e validação na mesma suíte. Sem LLM e sem rede.

**Target Platform**: Processo Node local spawnado por cliente MCP (stdio)

**Project Type**: Nova borda de controlador (`src/mcp/`), ao lado de `http/` e CLI

**Performance Goals**: `tools/list` e as três tools respondem no mesmo tempo das tools atuais (I/O SQLite local). Sem meta de throughput.

**Constraints**: Nome `opspilot`; exatamente 3 tools; schemas/descrições exportados das tools (fonte única); stdout só protocolo; nunca ler `.env`; `--env-file` no script `mcp`; MCP não fala com SQLite direto

**Scale/Scope**: 1 servidor MCP; 3 tools reexpostas; extração de contratos das 3 tools; script npm; testes co-localizados. Fora de escopo: outras 3 tools, resources, prompts, HTTP/SSE, auth MCP.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Não há capacidade operacional nova: o MCP reexpõe tools já existentes do grafo. O agente continua o centro; MCP é borda, como HTTP |
| 2. Camadas explícitas (MVC) | ✅ PASS | `src/mcp/` é Controller. Fluxo: MCP → tools (`invoke`) → `OpsStore`. Sem salto MCP → SQLite |
| 3. Validação na fronteira | ✅ PASS | Mesmos schemas zod das tools; SDK valida `inputSchema` antes do handler |
| 4. Erros de domínio | ✅ PASS | `resolve_incident` continua devolvendo `Error: ...` da tool; falha de bootstrap vai para stderr |
| 5. Teste é parte da tarefa | ✅ PASS | FR-010 — teste sobre o servidor valida a lista de tools; `:memory:` |
| 6. Funções puras | ✅ PASS | Contratos e formatação permanecem nas tools; I/O só em store/stdio |
| 7. Segurança por padrão | ✅ PASS | Sem secret novo; MCP não exige OpenRouter; `--env-file` sem ler `.env` |
| 8. Spec antes de código | ✅ PASS | plan; sem implementação neste comando |
| 9. Pequeno e reversível | ✅ PASS | Extração de contratos + servidor + script + testes; decomposição em `/speckit.tasks` |

**Stack**: ✅ Node 22, TypeScript ESM, zod, `node:test`, SQLite. Dependência nova justificada pelo pedido: `@modelcontextprotocol/sdk`.

**Gate result: ALL PASS** — Complexity Tracking não necessário.

**Post-design**: contratos MCP, data-model das 3 tools e quickstart mantêm o MCP como controller, schemas únicos e testes in-process. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/007-mcp-ops-server/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   └── mcp-server.md
└── tasks.md          # /speckit.tasks — NÃO criado por este comando
```

### Source Code (repository root)

```text
src/
├── tools/
│   ├── list-alerts.ts          # ← exporta name, description, schema (fonte única)
│   ├── open-incident.ts        # ← idem
│   ├── resolve-incident.ts     # ← idem
│   └── tools.test.ts           # catálogo do agente permanece com 6 tools
├── mcp/
│   ├── server.ts               # NOVO: createMcpServer(store) + stdio no main
│   └── server.test.ts          # NOVO: listTools (+ invoke) via InMemoryTransport
├── index.ts                    # HTTP inalterado
└── store/                      # SqliteOpsStore / seed inalterados
package.json                    # ← script "mcp": "tsx --env-file=.env src/mcp/server.ts"
```

**Structure Decision**: Projeto único. MCP em `src/mcp/` como controller. Contratos das três tools saem dos arquivos atuais em `src/tools/` para o agente e o MCP importarem a mesma definição. Testes co-localizados. Sem pasta `tests/` separada.

## Complexity Tracking

> Nenhuma violação — seção vazia de propósito.
