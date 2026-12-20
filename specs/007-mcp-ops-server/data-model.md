# Data Model: Servidor MCP do OpsPilot

**Phase 1 output for** `specs/007-mcp-ops-server/plan.md`

Esta feature não cria tabelas novas. Reusa `Alert` e `Incident` já persistidos pelo `OpsStore`. O modelo abaixo é o contrato da borda MCP.

---

## Entities

### McpServerInfo

Identidade anunciada no handshake MCP.

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `string` | Required; constante `opspilot` |
| `version` | `string` | Required; `0.1.0` (versão do pacote) |
| `transport` | `string` | Constante `stdio` no processo `npm run mcp` |

**Validation**: o nome MUST ser exatamente `opspilot`. Transporte de produção MUST ser stdio.

---

### McpTool

Operação descoberta em `tools/list`. Só três instâncias nesta feature.

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `McpToolName` | Required; enum `list_alerts` \| `open_incident` \| `resolve_incident` |
| `description` | `string` | Required; **igual** à description da tool LangChain correspondente (fonte única) |
| `inputSchema` | JSON Schema | Derivado do `z.object` exportado da tool; campos com description |

Ordem de contrato em `tools/list`: `list_alerts`, `open_incident`, `resolve_incident`.

MUST NOT aparecer: `list_incidents`, `consultar_runbook`, `check_provider_status`.

---

### ListAlertsInput

Input de `list_alerts`. Mesmo schema da tool do agente.

| Field | Type | Constraints |
|-------|------|-------------|
| `status` | `AlertStatus` | Required; enum `firing` \| `resolved`; sem default |

Valor omitido ou fora do enum falha na fronteira **antes** de ler o store.

---

### OpenIncidentInput

Input de `open_incident`.

| Field | Type | Constraints |
|-------|------|-------------|
| `title` | `string` | Required; `min(1)` |
| `service` | `string` | Required; `min(1)` |
| `severity` | `Severity` | Required; enum `critical` \| `high` \| `medium` \| `low` |

String vazia ou severidade fora do enum falha na fronteira; nenhum incidente é criado.

---

### ResolveIncidentInput

Input de `resolve_incident`.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | Required; `min(1)` |
| `summary` | `string` | Optional; se presente, `min(1)` |

`id` inexistente **não** falha o schema: a tool devolve `ToolResult.text` de erro (`Error: ...`).

---

### ToolResult

Texto devolvido ao cliente MCP, idêntico ao da tool do agente.

| Field | Type | Constraints |
|-------|------|-------------|
| `text` | `string` | Required; mesmo conteúdo que `tool.invoke(...)` |

Envelope MCP: um bloco `{ type: "text", text: ToolResult.text }`.

---

### OpsStore (existente)

O MCP não redefine o store. Leituras/escritas passam pelas tools:

| Operação MCP | Efeito no store |
|--------------|-----------------|
| `list_alerts` | `getAlerts(ListAlertsInput.status)` |
| `open_incident` | `createIncident({ title, service, severity })` |
| `resolve_incident` | `resolveIncident(id, summary)` |

Arquivo de produção: `OPSPILOT_DB` default `./data/opspilot.db`. Testes: `:memory:`.

---

## Relationships

```text
McpServerInfo 1 ──expõe──► McpTool (exatamente 3)
McpTool.list_alerts ──valida──► ListAlertsInput ──lê──► Alert[]
McpTool.open_incident ──valida──► OpenIncidentInput ──grava──► Incident
McpTool.resolve_incident ──valida──► ResolveIncidentInput ──atualiza──► Incident
McpTool ──devolve──► ToolResult
```

`McpTool.description` e os schemas de input são os mesmos objetos exportados pelas tools em `src/tools/`.

---

## State / validation rules

Não há máquina de estados nova. Cada `tools/call`:

1. SDK valida args contra o schema compartilhado.
2. Handler chama `invoke` da tool LangChain com o mesmo store.
3. Texto da tool vira `ToolResult`.

| Evento | Store | Resultado |
|--------|-------|-----------|
| `ListAlertsInput.status` inválido/omitido | intacto | rejeição de fronteira |
| `OpenIncidentInput` inválido | intacto | rejeição de fronteira |
| `resolve_incident` id desconhecido | intacto | `ToolResult.text` = `Error: ...` |
| tool fora de `McpTool.name` | intacto | tool desconhecida (protocolo) |
