# Contract: Trace (`fallback`) e `metrics.modelUsed`

**Phase 1 output for** `specs/015-model-resilience/plan.md`

Estende [specs/014-unified-production-graph/contracts/trace.md](../../014-unified-production-graph/contracts/trace.md).

---

## Evento `fallback`

No máximo um, só quando a reserva atendeu alguma chamada do turno.

```json
{
  "type": "fallback",
  "content": "openai/gpt-4o-mini → openai/gpt-4o-mini-fallback",
  "node": "react",
  "from": "openai/gpt-4o-mini",
  "to": "openai/gpt-4o-mini-fallback"
}
```

| Campo | Regra |
|-------|--------|
| `type` | `"fallback"` |
| `content` | `` `${from} → ${to}` `` |
| `from` | `OPENROUTER_MODEL` |
| `to` | `OPENROUTER_MODEL_FALLBACK` |
| `node` | `context` \| `router` \| `react` \| `plan-and-execute` \| `reflect` — primeira chamada do turno atendida pela reserva |

Caminho só com o principal, inclusive após retry bem-sucedido: **sem** evento `fallback`.

---

## Ordem no `200`

1. `summarize` (se a 012 resumiu), `node: "context"`
2. `route`
3. `fallback` (se houver)
4. eventos da estratégia, `node` = nó visitado

Todo evento continua com `node`.

---

## `metrics.modelUsed`

Obrigatório em todo `200`. String igual ao identificador do modelo da última chamada bem-sucedida do caminho da resposta (estratégia / reflexão).

| Caminho da resposta | `modelUsed` | Evento `fallback` |
|---------------------|-------------|-------------------|
| Principal (1ª tentativa ou retry) | `OPENROUTER_MODEL` | ausente, salvo se resumo ou roteador usaram a reserva |
| Reserva | `OPENROUTER_MODEL_FALLBACK` | presente |

Se o resumo ou o roteador usaram a reserva e a estratégia respondeu no principal: evento `fallback` presente e `modelUsed` = principal.

---

## Tipos existentes

`thought`, `action`, `observation`, `plan`, `critique`, `answer`, `summarize`, `route` permanecem.
