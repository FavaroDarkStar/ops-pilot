# Data Model: Modo equipe

**Feature**: `020-team-mode`

Tipos em `src/domain/types.ts` e estado em `src/team/`. Sem tabela SQLite nova.

## TeamRole

Identificador de papel no grafo da equipe.

| Field | Type | Constraints |
|-------|------|-------------|
| id | `"analista" \| "planejador" \| "executor"` | enum fechado |

## SupervisorNext

| Field | Type | Constraints |
|-------|------|-------------|
| id | `TeamRole.id \| "done"` | `analista`, `planejador`, `executor`, `done` |

## SupervisorDecision

| Field | Type | Constraints |
|-------|------|-------------|
| next | SupervisorNext.id | obrigatório |
| brief | string | trim; não vazio quando `next` é papel; se `done`, texto do resumo final (pode ser vazio só se o blackboard já tiver resposta derivável) |
| promptTokens | number | opcional; usage da chamada estruturada |

## Blackboard

Quadro no estado do turno. Não persistido.

| Field | Type | Constraints |
|-------|------|-------------|
| pedido | string | mensagem/prompt montado do turno |
| findings | string | achados do analista; default `""` |
| plan | string | plano do planejador; default `""` |
| results | string | resultados do executor; default `""` |
| notes | string | recusas e avisos (ex.: analista tentou mutável); default `""` |

Relacionamento: 1 blackboard por execução do grafo `team`. `blackboardAsText` serializa campos não vazios para o supervisor.

## TeamState

Estado LangGraph em `src/team`.

| Field | Type | Constraints |
|-------|------|-------------|
| input | string | prompt já orçado (013) |
| blackboard | Blackboard | obrigatório |
| next | SupervisorNext.id \| null | após o supervisor |
| brief | string | briefing atual |
| handoffCount | number | 0–8; incrementa só para papel |
| answer | string | preenchido em `done` ou teto |
| trace | TraceEvent[] | concatena |
| llmCalls | number | supervisor + papéis |
| promptTokens | number | soma usage |

## HandoffEvent (TraceEvent)

| Field | Type | Constraints |
|-------|------|-------------|
| type | `"handoff"` | literal |
| content | string | igual a `brief` |
| from | string | `"supervisor"` neste recorte |
| to | SupervisorNext.id | papel ou `done` |
| brief | string | instrução ou resumo |
| node | `"team"` | no caminho HTTP |

## ProductionRoute (extensão 014)

`react | plan-and-execute | reflect | team`

## GraphNode (extensão 014)

`context | router | react | plan-and-execute | reflect | team | response`

Nós internos do grafo da equipe (`supervisor`, `analista`, `planejador`, `executor`) **não** viram `GraphNode` de produção; eventos saem com `node: "team"`.

## ChatRequest (extensão)

`strategy` opcional ∈ ProductionRoute; `"team"` válido.

## Validation rules

- `next` fora do enum → `InvalidSupervisorDecisionError`
- `brief` vazio com `next` de papel → idem
- `handoffCount >= 8` → não despacha papel; consolida resposta
- Analista: bind só tools de leitura
- Planejador: zero tools
- Executor: mutáveis passam pelo gate 018
- `reflect: true` + rota `team` → sem `withReflection`

## State transitions

```text
START → supervisor
supervisor → analista | planejador | executor | done
analista | planejador | executor → supervisor
done → END (resposta consolidada no nó team / response)
handoffCount == 8 → done (forçado)
```
