# Data Model: Grafo Unificado de Produção

**Phase 1 output for** `specs/014-unified-production-graph/plan.md`

Estende o modelo 001 (`TraceEvent`, `StrategyResult`) e o 013 (`AssembledPrompt`). Não cria tabela SQLite.

---

## Entities

### GraphNode

Identificador do nó do grafo de produção.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `"context" \| "router" \| "react" \| "plan-and-execute" \| "reflect" \| "response"` | Enum fechado (`GraphNode.id`) |

---

### ProductionRoute

Rota efetiva do turno.

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `"react" \| "plan-and-execute" \| "reflect"` | Enum fechado (`ProductionRoute.name`); único valor aceito em `strategy` e em `RouteDecision.route` |

---

### RouteDecision

Decisão do roteador quando o cliente omite `strategy`.

| Field | Type | Constraints |
|-------|------|-------------|
| `route` | `ProductionRoute.name` | Obrigatório (`RouteDecision.route`) |
| `reason` | `string` | Texto após trim com comprimento `>= 1` (`RouteDecision.reason`) |
| `promptTokens` | `number` | Usage da chamada; `0` se ausente (`RouteDecision.promptTokens`) |

Validação: `routeDecisionSchema.parse`. Falha → `InvalidRouteDecisionError`. Sem fallback.

---

### RouteOverride

Escolha explícita do cliente.

| Field | Type | Constraints |
|-------|------|-------------|
| `route` | `ProductionRoute.name` | Valor de `strategy` no body (`RouteOverride.route`) |
| `reason` | `"override do cliente"` | Literal fixo (`RouteOverride.reason`) |
| `override` | `true` | Sempre verdadeiro (`RouteOverride.override`) |

Quando presente, o roteador não chama o modelo.

---

### RouteTable

Tabela fixa no prompt do roteador.

| Field | Type | Constraints |
|-------|------|-------------|
| `rows` | `{ when: string; route: ProductionRoute.name }[]` | Três linhas (`RouteTable.rows`): consulta/ação única → `react`; vários passos/ordem explícita → `plan-and-execute`; alto impacto/destrutivo/conferência → `reflect` |

---

### ProductionGraphState

Estado de um turno no grafo.

| Field | Type | Constraints |
|-------|------|-------------|
| `memories` | `RecallHit[]` | Já selecionados pelo recall 009 (`ProductionGraphState.memories`) |
| `summary` | `string \| null` | Resumo 012 vigente (`ProductionGraphState.summary`) |
| `window` | `ConversationMessage[]` | `HistoryWindow.verbatim` (`ProductionGraphState.window`) |
| `message` | `string` | Pedido atual (`ProductionGraphState.message`) |
| `assembled` | `AssembledPrompt \| null` | Preenchido pelo nó `context` (`ProductionGraphState.assembled`) |
| `override` | `ProductionRoute.name \| null` | `strategy` do body, ou `null` (`ProductionGraphState.override`) |
| `reflect` | `boolean` | Flag HTTP; default `false` (`ProductionGraphState.reflect`) |
| `decision` | `RouteDecision \| RouteOverride \| null` | Preenchido pelo nó `router` (`ProductionGraphState.decision`) |
| `result` | `StrategyResult \| null` | Preenchido pelo nó da estratégia (`ProductionGraphState.result`) |

---

### TraceEvent (extensão 001/012)

| Field | Type | Constraints |
|-------|------|-------------|
| `type` | existente + `"route"` | `"route"` só no grafo de `/chat` (`TraceEvent.type`) |
| `content` | `string` | No evento `route`: `` `${route} — ${reason}` `` (`TraceEvent.content`) |
| `node` | `GraphNode.id` | Obrigatório em todo evento do `200` de `/chat` (`TraceEvent.node`) |
| `route` | `ProductionRoute.name` | Só no evento `route` (`TraceEvent.route`) |
| `reason` | `string` | Só no evento `route`; igual a `RouteDecision.reason` ou `RouteOverride.reason` (`TraceEvent.reason`) |
| `override` | `boolean` | Só no evento `route` (`TraceEvent.override`) |

Carimbo de `node`:

| Origem | `TraceEvent.node` |
|--------|-------------------|
| `summarize` | `context` |
| `route` | `router` |
| eventos da estratégia visitada | `react` \| `plan-and-execute` \| `reflect` |
| evento `answer` consolidado | permanece o `node` da estratégia |

---

### ChatRequest (extensão 004)

| Field | Type | Constraints |
|-------|------|-------------|
| `message` | `string` | Obrigatório, não vazio (inalterado) |
| `strategy` | `string` opcional | Sem default. Ausente → roteador. Presente e ∉ `ProductionRoute.name` → `422`. `""` → `400` (`ChatRequest.strategy`) |
| `reflect` | `boolean` | Default `false` (inalterado) |
| `conversationId` / `userId` | inalterados | |

---

### ChatMetrics (extensão)

| Field | Type | Constraints |
|-------|------|-------------|
| `llmCalls` | `number` | Estratégia + `1` se o roteador chamou o modelo (`ChatMetrics.llmCalls`) |
| `promptTokens` | `number` | Estratégia + `RouteDecision.promptTokens` quando o roteador rodou (`ChatMetrics.promptTokens`) |
| `latencyMs` | `number` | Tempo de parede do grafo (`ChatMetrics.latencyMs`) |

`historyMessages` e `contextBreakdown` permanecem os da 013, lidos de `AssembledPrompt`.

---

## Relationships

```text
ChatRequest.strategy ──────────► RouteOverride.route   (se presente)
                                 senão RouterFn ──────► RouteDecision
RouteDecision.route / RouteOverride.route ─► nó react | plan-and-execute | reflect
ProductionGraphState.assembled.input ─────► estratégia.run
RouteDecision / RouteOverride ────────────► TraceEvent (type=route, node=router)
StrategyResult.trace ─────────────────────► TraceEvent.node = nó visitado
summarize ────────────────────────────────► TraceEvent.node = context
```

---

## State / turn transitions

```text
POST /chat
  ├─ body inválido ──────────────────────────► 400 (grafo não roda)
  ├─ strategy ∉ rotas ───────────────────────► 422 (grafo não roda)
  ├─ conversationId inexistente ─────────────► 404
  ├─ janela 012 + resumo + recall
  ├─ grafo
  │     ├─ context: buildContext
  │     ├─ router: override OU withStructuredOutput
  │     │     └─ schema inválido ─► InvalidRouteDecisionError ─► 500 invalid_route
  │     ├─ um nó de estratégia
  │     └─ response: answer + trace (route, node) + metrics
  ├─ timeout / throw da estratégia ─► 504/500 (turno não gravado)
  └─ ok ─► append; 200
```

---

## Validation rules (from spec)

- Três rotas apenas (`ProductionRoute.name`).
- `reason` não vazio (`RouteDecision.reason`).
- Override não chama o modelo (`RouteOverride.override`).
- Um único evento `route` por sucesso (`TraceEvent.type`).
- Todo evento do `200` tem `node` (`TraceEvent.node`).
- `reflect: true` não duplica o nó `reflect`.
- 400 / 404 / 422 não executam o grafo.

---

## Persistence mapping

Sem persistência nova. Sem DDL. O grafo não grava rota em SQLite nesta feature.
