# Quickstart: Servidor MCP do OpsPilot

**Phase 1 output for** `specs/007-mcp-ops-server/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz (inclui `@modelcontextprotocol/sdk`)
- Testes: **sem** LLM e **sem** rede; store `:memory:`
- `npm run mcp`: `.env` com `OPSPILOT_DB` (ver `.env.example`); **não** precisa de `OPENROUTER_*`
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/mcp-server.md](./contracts/mcp-server.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `client.listTools()` contra `createMcpServer` | exatamente `list_alerts`, `open_incident`, `resolve_incident` (`data-model.md` `McpTool.name`) |
| 2 | descriptions da lista | iguais às constantes exportadas das tools (`McpTool.description`) |
| 3 | tools do agente fora do trio | ausentes na lista MCP |
| 4 | `callTool` `list_alerts` `{ status: "firing" }` | texto com alerta semeado; mesmo estilo da tool |
| 5 | `callTool` `open_incident` válido | id no texto; incidente no store |
| 6 | `callTool` `resolve_incident` | incidente resolvido no store |
| 7 | `list_alerts` com `status` inválido | rejeição; store intacto (`ListAlertsInput.status`) |
| 8 | `resolve_incident` id inexistente | `ToolResult.text` começa com `Error:`; servidor segue vivo |
| 9 | fonte `src/mcp/server.ts` | zero `console.log` |
| 10 | suíte | sem LLM e sem rede |

---

## 2. Subir o processo stdio

```bash
npm run mcp
```

**Esperado**: o processo fica à espera em stdin. Nenhuma linha de protocolo ou banner em stdout além do que um cliente MCP escrever. Encerrar com Ctrl+C.

Smoke com Inspector (opcional, fora de `npm test`):

```bash
npx @modelcontextprotocol/inspector npx tsx --env-file=.env src/mcp/server.ts
```

**Esperado**: servidor `opspilot`; tools `list_alerts`, `open_incident`, `resolve_incident`.

---

## 3. Conferir script e regra de stdout

- `package.json` script `mcp` aponta para `src/mcp/server.ts` e usa `--env-file=.env`
- Busca por `console.log` em `src/mcp/server.ts` não encontra ocorrência

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-005 observáveis na suíte in-process
- [ ] `npm run mcp` inicia o servidor stdio `opspilot`
- [ ] Schemas das 3 tools continuam únicos (agente e MCP importam os mesmos exports)
