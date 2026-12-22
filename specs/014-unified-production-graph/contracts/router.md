# Contract: Router

**Phase 1 output for** `specs/014-unified-production-graph/plan.md`

Decisão de rota do grafo de produção.

---

## Schema

```typescript
routeDecisionSchema = z.object({
  route: z.enum(["react", "plan-and-execute", "reflect"]),
  reason: z.string().trim().min(1),
})
```

---

## `RouterFn`

```typescript
type RouterFn = (input: string) => Promise<{
  route: "react" | "plan-and-execute" | "reflect";
  reason: string;
  promptTokens?: number;
}>
```

Produção: `createLlmRouter(modelFactory)` usa `model.withStructuredOutput(routeDecisionSchema, { includeRaw: true })`, faz `routeDecisionSchema.parse` e lê usage de `raw`.

Testes: fake que devolve rota e motivo fixos, e registra o `input` recebido.

---

## Prompt

System (inclui a tabela):

```text
Você é o roteador do OpsPilot. Escolha exatamente uma rota.

| Tipo de pedido | Rota |
| Consulta ou ação única | react |
| Vários passos ou ordem explícita | plan-and-execute |
| Alto impacto, ação destrutiva ou conferência da resposta | reflect |

Devolva route e reason. reason é uma frase curta.
```

User: o `AssembledPrompt.input` do turno.

---

## Override

Se o grafo recebeu `strategy` válido, o nó `router` **não** chama `RouterFn`. Decisão efetiva:

| Campo | Valor |
|-------|--------|
| `route` | `strategy` do cliente |
| `reason` | `override do cliente` |
| `override` | `true` |

---

## Falha

`parse` falhou, `route` inválida ou `reason` vazio → `InvalidRouteDecisionError`. Sem fallback para `react`.

HTTP: `500` `{ "error": "invalid_route" }`.
