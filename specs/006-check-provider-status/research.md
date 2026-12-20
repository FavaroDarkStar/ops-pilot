# Research: Status de Provedores Externos

**Phase 0 output for** `specs/006-check-provider-status/plan.md`

---

## Contexto

O catálogo atual tem 5 tools em `src/tools/`, todas dependentes de `OpsStore`. `createTools(store)` é chamado em `src/index.ts`, `src/arena.ts` e `src/bench.ts`. A spec pede uma tool que consulta statuspages públicas, com fetch injetável e testes sem rede. Esta fase fecha catálogo, forma do fetch, retry/timeout, schema da resposta e formato das strings.

Não restou `NEEDS CLARIFICATION` no Technical Context.

Amostra real (2026-12-20) de `GET /api/v2/status.json`:

- GitHub: `{ "status": { "indicator": "none", "description": "All Systems Operational" }, "page": { ... } }`
- Cloudflare: `{ "status": { "indicator": "minor", "description": "Partially Degraded Service" }, "page": { ... } }`

O campo publicado é `indicator`, não `indicador`. O objeto `page` existe e MUST ser ignorado na validação (zod object strip).

---

## Decisão 1: Catálogo em `src/tools/`, não `src/agents/tools.ts`

**Decisão**: Implementar `src/tools/check-provider-status.ts` e registrar em `createTools` (`src/tools/index.ts`). Não criar `src/agents/tools.ts` nesta fatia.

**Rationale**: Spec Assumptions e feature 005 já mapearam o pedido da disciplina ao layout atual. `src/agents/` hoje só tem o registry de estratégias.

**Alternatives considered**:
- Mover o catálogo inteiro para `src/agents/tools.ts` — alinharia ao snapshot da aula, mas mudaria o mapa de pastas sem requisito funcional.

---

## Decisão 2: Fetch injetável; `createTools(store)` permanece

**Decisão**:

```typescript
export type FetchFn = typeof fetch;

export function createCheckProviderStatusTool(
  fetchFn: FetchFn = globalThis.fetch,
): DynamicStructuredTool;

export function createTools(store: OpsStore): DynamicStructuredTool[];
// passa a incluir createCheckProviderStatusTool() com fetch nativo
```

Testes instanciam `createCheckProviderStatusTool(fakeFetch)` direto. Produção, arena e bench continuam `createTools(store)`.

**Rationale**: FR-010 pede fetch injetável. A tool não usa o store; forçar `createTools(store, fetchFn)` mudaria três entrypoints sem ganho.

**Alternatives considered**:
- Segundo argumento em `createTools` — útil se o bench precisasse de fake; os checks atuais do bench não invocam statuspage.
- Monkeypatch de `globalThis.fetch` nos testes — frágil e vaza entre testes.

---

## Decisão 3: URLs fixas por enum; sem chave

**Decisão**: Mapa constante:

| `Provider.name` | URL |
|-----------------|-----|
| `github` | `https://www.githubstatus.com/api/v2/status.json` |
| `cloudflare` | `https://www.cloudflarestatus.com/api/v2/status.json` |

O modelo só escolhe o enum. A URL nunca vem do input.

**Rationale**: FR-002 / FR-004; evita SSRF via URL livre.

**Alternatives considered**:
- Parâmetro URL livre — rejeitado (segurança e enum fechado).

---

## Decisão 4: Timeout 5s por tentativa via `AbortSignal.timeout`

**Decisão**: Cada chamada a `fetchFn(url, { signal: AbortSignal.timeout(5000) })`. Timeout/abort conta como falha de rede e dispara o único retry. O timeout vale por tentativa, não pelo par somado.

**Rationale**: FR-005 / FR-006 e Assumptions da spec.

**Alternatives considered**:
- `AbortController` + `setTimeout` manual — mais código; `AbortSignal.timeout` é o pedido.
- Timeout global de 5s para as duas tentativas — contradiz “5s por tentativa”.

Nos testes, o fake **não** espera 5s: rejeita na hora com erro de abort/timeout, ou resolve/rejeita conforme o caso. A implementação ainda passa o signal de 5s.

---

## Decisão 5: Um retry só em rede ou 5xx

**Decisão**:

1. Tentativa 1.
2. Se falha de rede (throw de fetch, abort, timeout) **ou** HTTP 5xx → tentativa 2 (mesmo URL, novo `AbortSignal.timeout(5000)`).
3. HTTP 4xx, JSON inválido ou corpo que falha no zod → **sem** retry; string de erro.
4. Se a tentativa 2 suceder → linha de sucesso.
5. Se a tentativa 2 falhar → string de erro. Nunca throw para o grafo.

**Rationale**: FR-006 / FR-009 e Assumptions. 4xx e corpo inválido não são transitórios do mesmo jeito que 5xx/rede.

**Alternatives considered**:
- Retry em qualquer falha — inflaria latência em 4xx/payload ruim.
- Retry ilimitado — contradiz “UMA nova tentativa”.

---

## Decisão 6: Validação zod da resposta

**Decisão**:

```typescript
const providerStatusSchema = z.object({
  status: z.object({
    indicator: z.string().min(1),
    description: z.string().min(1),
  }),
});
```

Fluxo: HTTP ok → `response.json()` → `safeParse`. Falha de parse JSON ou de schema → `Error: ...` sem retry. `indicator` permanece string (valores publicados hoje: `none` | `minor` | `major` | `critical`); não fechar enum para não quebrar se a statuspage acrescentar valor.

**Rationale**: FR-007. A amostra real traz `page` extra; o schema só exige o recorte da spec.

**Alternatives considered**:
- `z.enum` em `indicator` — mais estrito, mas a spec não lista o domínio fechado do indicador.
- Aceitar `indicador` — o payload real usa `indicator`.

---

## Decisão 7: Strings de uma linha

**Decisão**:

Sucesso (uma linha, sem `\n`):

```text
github: none — All Systems Operational
```

Erro (uma linha, prefixo das tools atuais):

```text
Error: github status check failed: timeout
Error: cloudflare status check failed: HTTP 503
Error: github status check failed: invalid response
Error: cloudflare status check failed: network
```

**Rationale**: FR-008 / FR-009 e Assumptions. Uma linha evita inflar o contexto do agente.

**Alternatives considered**:
- Devolver o JSON completo da statuspage — infla contexto; fora do recorte pedido.
- Throw — derruba o grafo; a spec exige string.

---

## Decisão 8: Descrição da tool (6 regras)

**Decisão**: `name` = `check_provider_status`. Description cobre: consulta status público do provedor; **quando usar** — suspeita de problema externo, “é o nosso ou do provedor?”, dependência fora do ar; **quando não usar** — alertas/incidentes/runbooks internos e provedores fora do enum. Schema:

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

**Rationale**: FR-002 / FR-003 e as 6 regras já adotadas em 005.

---

## Decisão 9: Testes sem rede

**Decisão**: Arquivo `src/tools/check-provider-status.test.ts` com fake fetch. Cobertura mínima da spec + resiliência da US2:

| Caso | Fake | Esperado |
|------|------|----------|
| Sucesso default `github` | 200 + JSON válido | linha com `github`, indicator, description; URL GitHub |
| Sucesso `cloudflare` | 200 + JSON válido | linha Cloudflare; URL Cloudflare |
| Timeout | rejeita abort/timeout nas duas tentativas | `Error: ...`; 2 chamadas |
| Resposta inválida | 200 + `{}` | `Error: ...`; **1** chamada |
| Retry 5xx depois sucesso | 503 depois 200 válido | linha de sucesso; 2 chamadas |
| 4xx | 404 | `Error: ...`; 1 chamada |

Atualizar `src/tools/tools.test.ts`: `createTools` registra 6 tools, com `check_provider_status` após `consultar_runbook`.

**Rationale**: FR-011 pede sucesso, timeout e inválido. US2 exige retry observável; incluir no mesmo arquivo mantém a suíte offline.

**Alternatives considered**:
- Teste de integração contra a statuspage real — viola “sem uso de rede”.
- Esperar 5s reais no teste de timeout — lento e desnecessário com fake.

---

## Resolução de NEEDS CLARIFICATION

Nenhum item do Technical Context ficou em aberto. Defaults da spec (catálogo `src/tools/`, campo `indicator`, timeout por tentativa, retry só rede/5xx, 4xx sem retry) foram confirmados.
