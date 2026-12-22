# Contract: Production graph

**Phase 1 output for** `specs/014-unified-production-graph/plan.md`

Grafo LangGraph de um turno de `POST /chat`. Módulo: `src/agents/production-graph.ts`.

---

## `createProductionGraph`

```typescript
createProductionGraph(deps: {
  strategies: {
    react: ReasoningStrategy;
    "plan-and-execute": ReasoningStrategy;
  };
  router: RouterFn;
  reflectionOpts?: ReflectionOpts;
}): {
  run(input: ProductionGraphInput): Promise<StrategyResult>;
}
```

### `ProductionGraphInput`

| Campo | Origem |
|-------|--------|
| `memories` | Recall 009 ou `[]` |
| `summary` | Resumo 012 ou `null` |
| `window` | Janela verbatim 012 |
| `message` | Pedido atual |
| `strategy` | Override do body, ou omitido |
| `reflect` | Flag HTTP |

---

## Nós e arestas

```text
START → context → router → react
                         → plan-and-execute
                         → reflect
              react / plan-and-execute / reflect → response → END
```

| Nó | Responsabilidade |
|----|------------------|
| `context` | `buildContext`; grava `AssembledPrompt` |
| `router` | Override **ou** `RouterFn(AssembledPrompt.input)` |
| `react` | `strategies.react.run(input)`; se `reflect: true`, `withReflection` |
| `plan-and-execute` | idem com a base `plan-and-execute` |
| `reflect` | `withReflection(strategies.react).run(input)`; não envolve de novo |
| `response` | Consolida `answer`, carimba `node`, prefixa evento `route`, soma métricas do roteador |

Só o nó da rota efetiva executa. As outras duas estratégias não são chamadas.

---

## Garantias

- Prompt das estratégias = `AssembledPrompt.input` da 013.
- Override não chama `RouterFn`.
- Sucesso: exatamente um evento `type: "route"` com `node: "router"`.
- Todo evento do resultado tem `node`.
- `llmCalls` / `promptTokens` incluem o roteador quando ele rodou.
- Timeout do HTTP cobre `graph.run` inteiro.

Detalhe: [data-model.md](../data-model.md), [router.md](./router.md), [trace.md](./trace.md).
