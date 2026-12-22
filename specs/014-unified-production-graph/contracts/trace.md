# Contract: Trace (`route` e `node`)

**Phase 1 output for** `specs/014-unified-production-graph/plan.md`

Estende o trace 001/012 na resposta de `POST /chat`.

---

## Evento `route`

Obrigatório, exatamente um, em todo `200`.

```json
{
  "type": "route",
  "content": "react — consulta pontual de alertas",
  "node": "router",
  "route": "react",
  "reason": "consulta pontual de alertas",
  "override": false
}
```

Override:

```json
{
  "type": "route",
  "content": "plan-and-execute — override do cliente",
  "node": "router",
  "route": "plan-and-execute",
  "reason": "override do cliente",
  "override": true
}
```

Ordem no trace do `200`:

1. `summarize` (se a 012 resumiu neste turno), `node: "context"`
2. `route`
3. eventos da estratégia, `node` = nó visitado

---

## Campo `node`

Todo evento do `200` inclui `node` ∈ `context | router | react | plan-and-execute | reflect | response`.

O nó `response` consolida e não precisa emitir evento próprio. O `answer` da estratégia mantém o `node` da estratégia.

Arena, bench e traces internos das estratégias podem omitir `node`. O contrato obrigatório é o `trace` de `/chat`.

---

## Tipos existentes

`thought`, `action`, `observation`, `plan`, `critique`, `answer`, `summarize` permanecem. Só ganham `node` no caminho HTTP.
