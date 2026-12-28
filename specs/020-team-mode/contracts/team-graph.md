# Contract: Grafo da equipe (`src/team`)

**Phase 1 output for** `specs/020-team-mode/plan.md`

## Superfície

```ts
createTeamGraph(deps: TeamGraphDeps): ReasoningStrategy
```

`name` = `"team"`. `run(input: string)` devolve `{ answer, trace, metrics }` como as outras estratégias.

## Dependências injetáveis

| Campo | Uso |
|-------|-----|
| `supervisor` | `SupervisorFn` — testes fake; default LLM |
| `analista` / `planejador` / `executor` | papéis; testes fake |
| `modelFactory` | `createModel` no default |
| `readTools` | bind do analista (e leitura do executor) |
| `execTools` | bind do executor (leitura + mutáveis com gate) |

## Estado e fluxo

Ver [data-model.md](../data-model.md) `TeamState`.

1. Inicializa blackboard com `pedido = input`
2. Nó `supervisor` (contrato [supervisor.md](./supervisor.md))
3. Aresta condicional `(s) => s.next` → `analista` | `planejador` | `executor` | `done`
4. Papel atualiza blackboard e volta ao supervisor
5. `done` ou teto 8: `answer` a partir de `brief` (`done`) ou do blackboard

## Teto

Máximo 8 handoffs para papel. O 9º despacho não ocorre.

## `node`

Antes de devolver ao grafo de produção, todos os eventos do modo equipe recebem `node: "team"` (ou o nó `team` do production-graph carimba).

## Fora deste contrato

Arena, bench, MCP. Persistência do blackboard.
