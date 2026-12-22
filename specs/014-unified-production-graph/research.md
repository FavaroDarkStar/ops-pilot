# Research: Grafo Unificado de Produção

**Phase 0 output for** `specs/014-unified-production-graph/plan.md`

---

## Contexto

Hoje o `POST /chat` resolve `strategy` (default `react`) no registry, monta o prompt com `buildContext` em `runChat` e chama `strategy.run(input)`. O trace não tem evento `route` nem campo `node`. A spec 014 exige um grafo único de produção com nós `context`, `router`, as três estratégias e `response`.

Não restou `NEEDS CLARIFICATION` no Technical Context. Stack, `StateGraph`, `withStructuredOutput`, `buildContext`, `withReflection` e o registry já existem.

---

## Decisão 1: Grafo em `src/agents/production-graph.ts`

**Decisão**: O módulo pedido `production-graph.ts` vive em `src/agents/production-graph.ts`. Exporta `createProductionGraph(deps)` e `PRODUCTION_ROUTES`. O grafo é um `StateGraph` LangGraph com nós `context`, `router`, `react`, `plan-and-execute`, `reflect` e `response`. Fluxo: `context` → `router` → um nó de estratégia → `response`.

`runChat` deixa de receber uma `ReasoningStrategy` já resolvida. Passa a invocar o grafo compilado. A borda HTTP valida o body e entrega `strategy` opcional + `reflect`.

**Rationale**: FR-001, FR-002. Constitution: o produto é um grafo LangGraph; capacidade nova vira nó. A pasta `agents/` já concentra registry e composição do agente. HTTP permanece controller.

**Alternatives considered**:

- `src/production-graph.ts` na raiz de `src/` — o pedido não fixou pasta; `agents/` evita misturar grafo com bootstrap HTTP.
- Encadear funções sem LangGraph — contradiz a constitution e o padrão já usado em Plan-and-Execute.
- Cada estratégia continuar sendo escolhida só no registry HTTP — não há nó roteador nem grafo unificado.

---

## Decisão 2: Nó `context` monta o prompt; I/O fica em `runChat`

**Decisão**: `runChat` continua responsável por I/O do turno: conversa, janela 012, sumarização, recall 009. Em seguida invoca o grafo com as fontes já selecionadas (`memories`, `summary`, `window`, `message`) e o override opcional.

O nó `context` chama `buildContext` (feature 013) e grava `AssembledPrompt` no estado. Não inventa texto de sistema. As três estratégias recebem `AssembledPrompt.input`.

O evento `summarize`, quando existir, é prefixado por `runChat` depois do grafo, com `node: "context"`.

**Rationale**: FR-003. Constitution: domínio/grafo não faz I/O de store. O montador 013 permanece a única origem do prompt.

**Alternatives considered**:

- Mover prune/summarize/recall para dentro do nó `context` — o grafo passaria a falar com stores.
- Continuar montando o prompt só em `runChat` e o nó `context` só repassar o texto — o nó deixaria de montar o prompt, contra FR-003.

---

## Decisão 3: Roteador `{ route, reason }` com `withStructuredOutput`

**Decisão**: Schema Zod:

```typescript
routeDecisionSchema = z.object({
  route: z.enum(["react", "plan-and-execute", "reflect"]),
  reason: z.string().trim().min(1),
})
```

Produção: `createModel().withStructuredOutput(routeDecisionSchema, { includeRaw: true })`. O parse usa `routeDecisionSchema.parse`. `includeRaw` preserva `promptTokens` como na 011.

O prompt do roteador inclui a tabela:

| Tipo de pedido | Rota |
|----------------|------|
| Consulta ou ação única | `react` |
| Vários passos ou ordem explícita | `plan-and-execute` |
| Alto impacto, ação destrutiva ou conferência da resposta | `reflect` |

O user prompt do roteador recebe `AssembledPrompt.input` (contexto já montado).

Testes injetam `RouterFn`: `(input: string) => Promise<RouteDecision & { promptTokens?: number }>`.

Saída inválida, `route` fora do enum ou `reason` vazio: `InvalidRouteDecisionError`. Sem fallback silencioso para `react`. HTTP traduz para `500` `{ error: "invalid_route" }`.

**Rationale**: FR-004, FR-005, FR-006. Constitution: saída do LLM validada com zod.

**Alternatives considered**:

- Parsear texto livre — rota instável.
- Fallback para `react` se o schema falhar — a spec proíbe fallback silencioso.
- `422` para saída inválida do modelo — `422` continua reservado a `strategy` desconhecida enviada pelo cliente.

---

## Decisão 4: Override não chama o modelo do roteador

**Decisão**: Se `strategy` veio no body e é uma das três rotas, o nó `router` **não** invoca o modelo. Grava `RouteOverride` com `route` = valor do cliente e `reason` = `"override do cliente"`. O evento `route` sai mesmo assim, com `override: true`.

`strategy` omitido: o roteador decide; `override: false`.

`strategy` presente e fora das três rotas (`nope`, `reflect:react`, etc.): HTTP `422` **antes** do grafo. `strategy: ""` → `400`.

O default Zod `strategy = "react"` da feature 004 é removido. Omitir `strategy` passa a significar rota automática.

**Rationale**: FR-009, FR-010, FR-011, FR-015.

**Alternatives considered**:

- Rodar o roteador e descartar a escolha — gasta chamada e a spec proíbe.
- Manter default `react` quando omitido — contradiz a rota automática.

---

## Decisão 5: Três nós de estratégia e flag `reflect`

**Decisão**:

- Nó `react` executa a estratégia `react` do registry.
- Nó `plan-and-execute` executa a estratégia `plan-and-execute` do registry.
- Nó `reflect` executa `withReflection(react)` (`FR-013`).

Flag HTTP `reflect` permanece, default `false`:

- Rota efetiva `react` ou `plan-and-execute` **e** `reflect: true` → o nó correspondente executa `withReflection` daquela base.
- Rota efetiva `reflect` → o nó `reflect` já aplica a camada; `reflect: true` **não** envolve de novo.

Eventos da estratégia recebem `node` igual ao nó visitado (`react`, `plan-and-execute` ou `reflect`).

O registry da arena/bench **não** ganha a chave `reflect`. Só o grafo de `/chat` aceita essa rota.

**Rationale**: FR-012, FR-013, Assumptions da spec. Compatibilidade com clientes que ainda mandam `reflect: true`.

**Alternatives considered**:

- Remover o flag `reflect` — quebraria o contrato 004 sem pedido explícito.
- Nó `reflect` aplicar `withReflection` sobre a última rota — o grafo precisa de um nó fixo; a spec fixou base `react`.

---

## Decisão 6: Trace com `route` e `node`

**Decisão**: `TraceEventType` ganha `"route"`. `TraceEvent` ganha:

- `node?: GraphNode` — obrigatório na resposta de `/chat`; opcional no tipo para arena/bench/estratégias isoladas continuarem compilando.
- `route?: ProductionRoute` — preenchido no evento `route`.
- `reason?: string` — preenchido no evento `route`.
- `override?: boolean` — `true` só quando o cliente mandou `strategy`.

Formato do evento `route`:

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

Override: `content` = `"plan-and-execute — override do cliente"`, `override: true`.

O grafo carimba `node` depois que a estratégia devolve o trace (estratégias internas não precisam conhecer o grafo). O nó `response` consolida; o evento `answer` da estratégia permanece com o `node` da estratégia. O nó `response` não emite evento extra.

Exatamente um evento `route` por `200`.

**Rationale**: FR-007, FR-008, US2.

**Alternatives considered**:

- Tornar `node` obrigatório no tipo — quebraria traces da arena sem necessidade, porque arena está fora de escopo.
- Só colocar rota/motivo em `content` — testes e clientes ficam mais frágeis; campos explícitos são baratos.

---

## Decisão 7: Métricas somam o roteador

**Decisão**: Quando o roteador chama o modelo:

- `llmCalls` do turno = `llmCalls` da estratégia + 1
- `promptTokens` do turno = `promptTokens` da estratégia + usage do roteador (`0` se o fake omitir)

Em override, o roteador não soma chamada.

`latencyMs` continua sendo o tempo de parede do grafo (inclui o roteador quando ele roda).

Timeout 180s cobre o grafo inteiro, inclusive o roteador.

**Rationale**: FR-014.

**Alternatives considered**:

- Esconder o custo do roteador — o plantão não veria o preço da rota automática.

---

## Decisão 8: Bootstrap, testes e regressão HTTP

**Decisão**: `src/index.ts` monta o registry atual (`react`, `plan-and-execute`), cria o grafo com `createLlmRouter(createModel)` e `withReflection` via `reflectionOpts`, e injeta o grafo em `createApp`.

`ChatAppDeps` passa a aceitar `router?: RouterFn` (testes) além do `registry`. Sem `router`, produção usa o LLM.

Testes HTTP:

- default do `withServer`: router fake `{ route: "react", reason: "teste" }` para os casos que omitem `strategy` e ainda esperam a fake `react`
- casos novos cobrem as três rotas, override, `422`, `route`, `node`, tabela no prompt (teste unitário do roteador com spy) e soma de `llmCalls`

Testes unitários do grafo em `src/agents/production-graph.test.ts` com estratégias fake e router fake. Sem rede.

Testes 004 que enviavam `strategy` omitido e assumiam default `react` passam a depender do router fake `react`, não de um default Zod.

**Rationale**: FR-016, FR-017, US5. Constitution: teste junto da lógica; sem LLM remoto na suíte.

**Alternatives considered**:

- Atualizar todos os testes HTTP para mandar `strategy: "react"` — perderia a cobertura do caminho omitido.
- Router real nos testes — flake e rede.

---

## Decisão 9: Arena, bench e MCP fora do grafo

**Decisão**: Arena, bench e MCP continuam como estão. Não passam pelo `production-graph`. Não ganham evento `route` nem `node` obrigatório.

**Rationale**: Assumptions da spec; mesmo recorte das features 011–013.

**Alternatives considered**:

- Arena também rotear — fora de escopo; a arena existe para comparar estratégias lado a lado.
