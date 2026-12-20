# MCP Server Contract: `opspilot`

**Phase 1 output for** `specs/007-mcp-ops-server/plan.md`

Controller em `src/mcp/server.ts`. Transporte de produção: stdio. Pacote: `@modelcontextprotocol/sdk`.

---

## Process

| Item | Contrato |
|------|----------|
| Script | `npm run mcp` → `tsx --env-file=.env src/mcp/server.ts` |
| Server name | `opspilot` (`data-model.md` `McpServerInfo.name`) |
| Server version | `0.1.0` (`data-model.md` `McpServerInfo.version`) |
| Transport | `stdio` (`data-model.md` `McpServerInfo.transport`) |
| Store | `SqliteOpsStore(OPSPILOT_DB ?? "./data/opspilot.db")` + `seedStore` |
| LLM | não usado; não exige `OPENROUTER_*` |
| stdout | exclusivo do JSON-RPC MCP |
| stderr | único canal de diagnóstico |
| `console.log` | proibido em `src/mcp/server.ts` |

Factory de teste/produção:

```typescript
createMcpServer(store: OpsStore): McpServer
```

O entrypoint só conecta `StdioServerTransport` quando o arquivo é o processo principal.

---

## Discovery — `tools/list`

Resposta MUST listar exatamente, nesta ordem (`data-model.md` `McpTool.name`):

1. `list_alerts`
2. `open_incident`
3. `resolve_incident`

Cada item MUST trazer a mesma `description` exportada pela tool LangChain correspondente (`data-model.md` `McpTool.description`) e o JSON Schema derivado do `z.object` exportado (`data-model.md` `McpTool.inputSchema`).

MUST NOT listar `list_incidents`, `consultar_runbook`, `check_provider_status`.

---

## Tools

Handlers MCP chamam `invoke` da factory LangChain com o mesmo `OpsStore`. Não duplicar SQL nem mensagens.

### `list_alerts`

**Input** (`data-model.md` `ListAlertsInput.status`):

```typescript
z.object({
  status: z.enum(["firing", "resolved"]).describe('Filtro: "firing" (ativos) ou "resolved" (encerrados).'),
})
```

Fonte: export de `src/tools/list-alerts.ts`. `registerTool` usa `schema.shape`.

**Output**: `ToolResult.text` igual ao da tool (lista textual ou `No ${status} alerts found.`).

### `open_incident`

**Input** (`data-model.md` `OpenIncidentInput.title`, `OpenIncidentInput.service`, `OpenIncidentInput.severity`):

```typescript
z.object({
  title: z.string().min(1),
  service: z.string().min(1),
  severity: z.enum(["critical", "high", "medium", "low"]),
})
```

Fonte: export de `src/tools/open-incident.ts`. Descriptions `.describe()` permanecem as atuais.

**Output**: `ToolResult.text` com `Incident created successfully. ID: ...` e o incidente persistido no store.

### `resolve_incident`

**Input** (`data-model.md` `ResolveIncidentInput.id`, `ResolveIncidentInput.summary`):

```typescript
z.object({
  id: z.string().min(1),
  summary: z.string().min(1).optional(),
})
```

Fonte: export de `src/tools/resolve-incident.ts`.

**Output**: `ToolResult.text` de sucesso, ou `Error: ...` se o id não existir. O servidor MCP não cai.

---

## Call envelope

Sucesso e erro de domínio da tool:

```typescript
{ content: [{ type: "text", text: toolResultText }] }
```

Cita `data-model.md` `ToolResult.text`.

Input que falha o schema: rejeição do SDK **antes** do `invoke`; store intacto.

---

## Test contract

Arquivo: `src/mcp/server.test.ts`

1. `createMcpServer(store)` + `Client` + `InMemoryTransport.createLinkedPair()`
2. `listTools()` — três nomes, descriptions, ausência do trio excluído (FR-010 / SC-001 / SC-002)
3. Invocação das três tools e leitura posterior no store (US2 / SC-003)
4. Input inválido e id inexistente (SC-004)
5. Store `:memory:`; sem LLM; sem rede
6. Fonte de `src/mcp/server.ts` sem `console.log` (SC-005)
