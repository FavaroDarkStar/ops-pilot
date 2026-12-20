# Research: Servidor MCP do OpsPilot

**Phase 0 output for** `specs/007-mcp-ops-server/plan.md`

---

## Contexto

O produto já tem 6 tools em `src/tools/`, schemas zod inline nas factories LangChain, e `SqliteOpsStore` composto em `src/index.ts`. A spec pede um servidor MCP stdio com o pacote `@modelcontextprotocol/sdk`, três tools, fonte única de schemas e zero `console.log`. Esta fase fecha pacote/API, extração de contratos, reuso de handlers, bootstrap, script npm e estratégia de teste.

Não restou `NEEDS CLARIFICATION` no Technical Context.

---

## Decisão 1: Pacote `@modelcontextprotocol/sdk` 1.x, não o split v2

**Decisão**: Instalar `@modelcontextprotocol/sdk@^1.32.3`. Imports:

- `McpServer` de `@modelcontextprotocol/sdk/server/mcp.js`
- `StdioServerTransport` de `@modelcontextprotocol/sdk/server/stdio.js`
- `Client` de `@modelcontextprotocol/sdk/client/index.js`
- `InMemoryTransport` de `@modelcontextprotocol/sdk/inMemory.js`

**Rationale**: FR-001 e o pedido do usuário fixam `@modelcontextprotocol/sdk`. A linha 1.32.3 (2026-12-17) ainda é publicada, aceita zod `^3.25 || ^4.0` (o repo já está em zod 4.6.7) e implementa stdio + `registerTool`.

**Alternatives considered**:
- `@modelcontextprotocol/server` + `@modelcontextprotocol/client` (SDK v2) — linha estável atual do upstream, mas viola o pacote pedido na spec.
- Implementar JSON-RPC na mão — desnecessário e frágil.

---

## Decisão 2: `McpServer` + `registerTool` + `StdioServerTransport`

**Decisão**:

```typescript
const server = new McpServer({ name: "opspilot", version: "0.1.0" });
server.registerTool(name, { description, inputSchema: schema.shape }, handler);
await server.connect(new StdioServerTransport());
```

`createMcpServer(store)` monta e devolve o `McpServer` já com as 3 tools. O `main` só conecta stdio quando o arquivo é o entrypoint (mesmo padrão de `src/index.ts`).

**Rationale**: API documentada da linha 1.x. `name: "opspilot"` cumpre FR-001. `version` reusa `0.1.0` do `package.json`. Factory exportada permite teste sem spawn.

**Alternatives considered**:
- `Server` de baixo nível com handlers `tools/list` / `tools/call` — mais código; perde validação zod do `McpServer`.
- SDK v2 `serveStdio` — outro pacote.

---

## Decisão 3: Fonte única — exportar name, description e schema das tools

**Decisão**: Em `list-alerts.ts`, `open-incident.ts` e `resolve-incident.ts`, extrair e exportar:

- `*_TOOL_NAME`
- `*_TOOL_DESCRIPTION`
- `*Schema` (`z.object({...})` com os `.describe()` atuais)

A factory LangChain passa a usar essas constantes. O MCP importa as mesmas constantes. `registerTool` recebe `schema.shape` (forma raw documentada na 1.x), derivado do mesmo `z.object`.

**Rationale**: FR-003 / Assumptions da spec. Duplicar `z.object({...})` no MCP criaria dois contratos.

**Alternatives considered**:
- MCP lê `tool.schema` da instância LangChain — acopla o controller ao objeto LangChain e pode perder `.describe()` na conversão.
- Copiar schemas no `server.ts` — viola fonte única.

As outras três tools do agente (`list_incidents`, `consultar_runbook`, `check_provider_status`) **não** são extraídas nesta fatia.

---

## Decisão 4: Handler MCP delega ao `invoke` da tool LangChain

**Decisão**: Para cada tool do trio:

```typescript
const tool = createListAlertsTool(store);
server.registerTool(LIST_ALERTS_TOOL_NAME, {
  description: LIST_ALERTS_TOOL_DESCRIPTION,
  inputSchema: listAlertsSchema.shape,
}, async (args) => {
  const text = String(await tool.invoke(args));
  return { content: [{ type: "text", text }] };
});
```

O MCP **não** chama `store.getAlerts` / `createIncident` / `resolveIncident` direto.

**Rationale**: FR-005 — mesmo efeito e mesmo texto da tool do agente. Camadas: MCP → tools → store. `resolve_incident` já traduz `IncidentNotFoundError` para `Error: ...`.

**Alternatives considered**:
- Reimplementar o corpo das tools no MCP — segundo plantão, drift garantido.
- MCP → store direto — salta a camada de tools (constitution princípio 2).

---

## Decisão 5: Bootstrap igual ao HTTP; testes injetam store

**Decisão**: Produção (`npm run mcp`):

1. `new SqliteOpsStore(process.env.OPSPILOT_DB ?? "./data/opspilot.db")`
2. `await seedStore(store)`
3. `createMcpServer(store)` + `StdioServerTransport`

Não chama `assertLlmConfig()` — o MCP não usa OpenRouter.

Testes: `SqliteOpsStore(":memory:")` + `seedStore`, passam o store a `createMcpServer`. Sem arquivo `data/opspilot.db`.

**Rationale**: FR-009 / FR-010. Seed para o cliente ver o plantão conhecido.

**Alternatives considered**:
- MCP sem seed — `list_alerts` viria vazio no primeiro uso.
- Store em memória no processo `npm run mcp` — divergiria do HTTP e perderia persistência.

---

## Decisão 6: Script `mcp` com `--env-file=.env`

**Decisão**:

```json
"mcp": "tsx --env-file=.env src/mcp/server.ts"
```

Corrige o typo `stc` do pedido. Carrega `OPSPILOT_DB` como `dev` / `arena` / `bench`. Sem `dotenv`. Sem exigir `.env` nos testes (`npm test` continua sem `--env-file` no script atual do `package.json` de testes — o harness não sobe o processo `mcp`).

**Rationale**: FR-008 e Assumptions. O processo de produção precisa de env; o teste injeta store.

**Alternatives considered**:
- Script sem env — `OPSPILOT_DB` do `.env` seria ignorado.
- `tsx src/mcp/server.ts` e o server ler `.env` — constitution proíbe ler `.env`.

---

## Decisão 7: Stdout sagrado; zero `console.log`

**Decisão**: Em `src/mcp/server.ts` (e qualquer helper só usado pelo MCP):

- Proibido `console.log`
- Erros de bootstrap / `main().catch` → `console.error` + `process.exit(1)`
- Sem banner de “listening” em stdout
- Sem banner obrigatório em stderr (opcional; se houver, só `console.error`)

O teste US3 lê o fonte de `src/mcp/server.ts` e falha se encontrar `console.log`.

**Rationale**: FR-007. A documentação do SDK avisa que um `console.log` corrompe o JSON-RPC.

**Alternatives considered**:
- `console.log` de debug — quebra clientes stdio.
- Logger para stdout — mesmo problema.

---

## Decisão 8: Teste in-process com `InMemoryTransport`

**Decisão**: `src/mcp/server.test.ts`:

1. Store `:memory:` semeado
2. `createMcpServer(store)` + `Client` ligados por `InMemoryTransport.createLinkedPair()`
3. **Obrigatório (FR-010 / US1)**: `client.listTools()` devolve exatamente `list_alerts`, `open_incident`, `resolve_incident`; descriptions iguais às constantes exportadas; tools fora do trio ausentes
4. **Mesma suíte (US2, cabe no escopo)**: `callTool` das três operações; `list_alerts` inválido rejeitado; `resolve_incident` com id inexistente devolve texto `Error: ...`
5. Fechar client/server/store no `finally`

Não spawnar `npm run mcp` na suíte padrão (stdio + `.env` + arquivo SQLite). Quickstart pode documentar smoke manual.

**Rationale**: Spec pede teste sobre o servidor validando a lista. In-memory exercita o `McpServer` real sem poluir stdout do test runner.

**Alternatives considered**:
- Só unit test das constantes, sem `McpServer` — não cumpre “teste sobre o server”.
- Spawn stdio em todo `npm test` — mais fiel ao transporte, mas frágil no Windows e desnecessário para listar tools.

---

## Decisão 9: Resultado MCP = texto da tool

**Decisão**: Sucesso e `Error: ...` da tool viram `{ content: [{ type: "text", text }] }`. Não criar segundo formato JSON. Input inválido: o SDK rejeita na fronteira (`isError` / erro de validação) antes do `invoke`. Tool desconhecida: erro de protocolo do SDK.

**Rationale**: Assumptions da spec — o MCP não inventa formato.

**Alternatives considered**:
- `structuredContent` com o JSON do store — segundo contrato; fora do pedido.
- `isError: true` sempre que o texto começa com `Error:` — mudaria a semântica em relação ao agente; o texto já é legível.

---

## Resolução de NEEDS CLARIFICATION

Nenhum item do Technical Context ficou em aberto. Defaults da spec (path `src/mcp/server.ts`, `--env-file`, trio de tools, stderr, teste de listagem) foram confirmados. A linha 1.x do pacote pedido cobre stdio, `registerTool` e teste in-memory com o zod 4 já instalado.
