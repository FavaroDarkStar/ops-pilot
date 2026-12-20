# Data Model: Status de Provedores Externos

**Phase 1 output for** `specs/006-check-provider-status/plan.md`

Esta feature não persiste entidades no SQLite. O modelo abaixo é o recorte em memória da tool.

---

## Entities

### Provider

Provedor externo consultável. Domínio fechado; o modelo não envia URL.

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `ProviderName` | Required; enum `github` \| `cloudflare`; default `github` |
| `statusUrl` | `string` | Derivado de `name`; constante; não é input da tool |

Mapa canônico (`Provider.name` → `Provider.statusUrl`):

| `name` | `statusUrl` |
|--------|-------------|
| `github` | `https://www.githubstatus.com/api/v2/status.json` |
| `cloudflare` | `https://www.cloudflarestatus.com/api/v2/status.json` |

**Validation**: input da tool valida só `Provider.name` com `z.enum(["github", "cloudflare"]).default("github")`. Valor fora do enum falha na fronteira zod **antes** de qualquer fetch.

---

### ProviderStatus

Recorte mínimo da statuspage pública (`GET Provider.statusUrl`).

| Field | Type | Constraints |
|-------|------|-------------|
| `indicator` | `string` | Required; `min(1)`; campo publicado pela API (não `indicador`) |
| `description` | `string` | Required; `min(1)` |

Envelope validado:

```text
{ status: { indicator, description } }
```

Campos extras do payload real (`page`, etc.) são ignorados. Ausência de `status`, `indicator` ou `description`, string vazia, ou JSON inválido → resposta inválida (sem retry).

Valores de `indicator` observados nas statuspages (`none`, `minor`, `major`, `critical`) **não** formam enum fechado nesta feature: qualquer string não vazia é aceita.

---

### ToolResult

Texto devolvido ao agente. Sempre string; nunca throw após input válido.

| Field | Type | Constraints |
|-------|------|-------------|
| `text` | `string` | Uma linha; sem `\n` |

**Sucesso**: inclui `Provider.name`, `ProviderStatus.indicator` e `ProviderStatus.description`.

Forma canônica:

```text
{Provider.name}: {ProviderStatus.indicator} — {ProviderStatus.description}
```

**Falha**: prefixo `Error: `, `Provider.name` e causa (`timeout` \| `network` \| `HTTP {status}` \| `invalid response`).

Forma canônica:

```text
Error: {Provider.name} status check failed: {cause}
```

---

## Relationships

```text
Provider 1 ──consulta──► ProviderStatus
Provider + ProviderStatus ──formata──► ToolResult (sucesso)
Provider + causa de falha ──formata──► ToolResult (erro)
```

Sem relação com `Service`, `Alert`, `Incident` ou `Runbook`. A tool não lê o `OpsStore`.

---

## State / attempt rules

Não há máquina de estados persistida. Cada invocação:

1. Resolve `Provider` a partir de `Provider.name` (default `github`).
2. Tentativa 1 com timeout 5s.
3. Retry único se a causa for rede/timeout ou HTTP 5xx.
4. Sucesso HTTP + `ProviderStatus` válido → `ToolResult` de sucesso.
5. Qualquer falha final → `ToolResult` de erro.

| Evento | Retry? | Resultado se persistir |
|--------|--------|------------------------|
| Timeout / abort | sim (1×) | `Error: ... timeout` |
| Falha de rede (throw) | sim (1×) | `Error: ... network` |
| HTTP 5xx | sim (1×) | `Error: ... HTTP {status}` |
| HTTP 4xx | não | `Error: ... HTTP {status}` |
| JSON/schema inválido | não | `Error: ... invalid response` |
