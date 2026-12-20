# Tool Contract: `check_provider_status`

**Phase 1 output for** `specs/006-check-provider-status/plan.md`

Catálogo em `src/tools/` (`createTools` em `src/tools/index.ts`). A tool nova segue as **6 regras** (nome; o quê; quando usar; quando não usar; `.describe()` em todo campo; enum fechado).

O pedido original citava `src/agents/tools.ts`; neste repositório o catálogo permanece em `src/tools/` (research Decisão 1).

As 5 tools da feature 005 permanecem inalteradas. Esta feature acrescenta a 6ª.

---

## Shared: 6 regras (checklist)

1. `name` estável snake_case
2. `description` = o que faz
3. Inclui **quando usar**
4. Inclui **quando não usar**
5. Todo campo zod com `.describe(...)`
6. Domínio fechado → `z.enum([...])`

---

## Tool: `check_provider_status` (NOVA)

**Quando usar**: suspeita de problema externo; dúvida “é o nosso ou do provedor?”; dependência (GitHub ou Cloudflare) fora do ar.  
**Quando não usar**: status interno de serviços nossos (alertas, incidentes, runbooks); provedores fora de `github` | `cloudflare`.

### Factory

```typescript
createCheckProviderStatusTool(fetchFn?: typeof fetch): DynamicStructuredTool
```

Default de `fetchFn`: `globalThis.fetch`. Testes injetam fake. Produção usa o default.

### Input

```typescript
z.object({
  provider: z
    .enum(["github", "cloudflare"])
    .default("github")
    .describe(
      'Provedor externo: "github" (default) ou "cloudflare". Use github para dependência de GitHub; cloudflare para CDN/DNS/proxy Cloudflare.',
    ),
})
```

Cita `data-model.md` `Provider.name`.

### HTTP

| `Provider.name` | Método | URL (`Provider.statusUrl`) | Auth |
|-----------------|--------|----------------------------|------|
| `github` | GET | `https://www.githubstatus.com/api/v2/status.json` | nenhuma |
| `cloudflare` | GET | `https://www.cloudflarestatus.com/api/v2/status.json` | nenhuma |

Cada tentativa: `{ signal: AbortSignal.timeout(5000) }`.

### Response schema (zod)

Cita `data-model.md` `ProviderStatus.indicator` e `ProviderStatus.description`:

```typescript
z.object({
  status: z.object({
    indicator: z.string().min(1),
    description: z.string().min(1),
  }),
})
```

### Output — sucesso

Uma linha, citando `data-model.md` `ToolResult.text`:

```text
github: none — All Systems Operational
```

```text
cloudflare: minor — Partially Degraded Service
```

### Output — falha

Uma linha `Error: ...`. Exemplos:

```text
Error: github status check failed: timeout
Error: cloudflare status check failed: HTTP 503
Error: github status check failed: invalid response
Error: cloudflare status check failed: network
```

Falha de zod no **input** (`provider` inválido) continua sendo rejeição da fronteira da tool (throw/reject do LangChain), igual às tools atuais — o fetch não ocorre.

### Retry

| Condição na tentativa 1 | Retry? |
|-------------------------|--------|
| throw de rede / abort / timeout | sim, exatamente 1 |
| HTTP 5xx | sim, exatamente 1 |
| HTTP 4xx | não |
| corpo inválido | não |
| sucesso | não |

---

## Registration

```typescript
createTools(store: OpsStore): DynamicStructuredTool[] // 6 tools na ordem:
// list_alerts, open_incident, resolve_incident, list_incidents, consultar_runbook, check_provider_status
```

`createTools` chama `createCheckProviderStatusTool()` sem argumentos (fetch nativo). A tool nova **não** recebe `store`.

Arquivos:

- `src/tools/check-provider-status.ts` (novo)
- `src/tools/index.ts` (registro)
- `src/tools/check-provider-status.test.ts` (novo)
