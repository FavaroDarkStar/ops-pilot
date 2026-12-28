# Contract: Supervisor

## Schema

```ts
const nextSchema = z.object({
  next: z.enum(["analista", "planejador", "executor", "done"]),
  brief: z.string().describe(
    "instrução de trabalho para o próximo papel(nó) ou resumo final se done",
  ),
});
```

Implementação de referência (typos corrigidos: `withStructuredOutput`, `TeamState`):

```ts
async function supervisor(state: typeof TeamState.State) {
  const verdict = await createModel()
    .withStructuredOutput(nextSchema, { includeRaw: true })
    .invoke([
      ["system", SUPERVISOR_PROMPT], // papéis + critérios de sequência
      ["user", blackboardAsText(state)],
    ]);
  return {
    next: verdict.next,
    brief: verdict.brief,
  };
}
```

O evento `handoff` é anexado ao `trace` do estado (o snippet usa `trace.push`; no LangGraph o nó **retorna** o evento no reducer de `trace`).

## Prompt

`SUPERVISOR_PROMPT` lista os papéis (`analista` só leitura/diagnóstico, `planejador` sem tools, `executor` ações de incidente com aprovação humana) e a sequência típica: diagnosticar → planejar → executar → `done`. Não pede mutação ao analista nem tools ao planejador.

## Validação

`nextSchema.safeParse` na fronteira. Falha → `InvalidSupervisorDecisionError` (HTTP `500` `invalid_supervisor`, análogo a `invalid_route`). Sem fallback para `analista`.

## Aresta condicional

```ts
.addConditionalEdges("supervisor", (s) => s.next, {
  analista: "analista",
  planejador: "planejador",
  executor: "executor",
  done: "done",
})
```

Se `handoffCount >= 8` e `next` ainda for papel, o grafo redireciona para `done`.
