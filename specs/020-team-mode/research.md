# Research: Modo equipe

**Feature**: `020-team-mode` | **Date**: 2026-12-28

## 1. Onde vive o grafo da equipe

**Decision**: Módulo `src/team/` com grafo LangGraph próprio (`TeamState`, nós `supervisor`, `analista`, `planejador`, `executor`). O grafo de produção ganha o nó `team` que invoca esse grafo e segue para `response`.

**Rationale**: A spec pede `src/team` e a constitution pede capacidade nova como nó do grafo de produção. Separar o ciclo supervisor/papéis do `production-graph.ts` evita inflar o roteador e permite injetar supervisor/papéis fake nos testes.

**Alternatives considered**:
- Registrar `team` no `StrategyRegistry` como `ReasoningStrategy` — funciona, mas esconde o nó `team` no grafo unificado e mistura registry da arena com um caminho só de `/chat`.
- Expandir `production-graph.ts` com os quatro nós de papel — viola o recorte `src/team` e mistura teto de handoff com roteamento de estratégia.

## 2. Identificadores `next` (override do exemplo de implementação)

**Decision**: Schema do supervisor:

```ts
z.object({
  next: z.enum(["analista", "planejador", "executor", "done"]),
  brief: z.string().describe("instrução de trabalho para o próximo papel(nó) ou resumo final se done"),
})
```

Aresta condicional: `(s) => s.next` mapeia para os nós `analista`, `planejador`, `executor` e `done` (`END` / consolidação da resposta).

**Rationale**: O comando `/speckit-implement` fixou esses nomes em português e `done` (não `analyst`/`finish` da spec). O contrato observável do plantão é o mesmo; só os ids no schema e nas arestas mudam.

**Alternatives considered**:
- Manter `analyst`/`planner`/`executor`/`finish` da spec — rejeitado pelo exemplo obrigatório da implementação.
- Aceitar os dois vocabulários — ambíguo na fronteira zod.

## 3. Supervisor e `withStructuredOutput`

**Decision**: Nó `supervisor` chama `createModel().withStructuredOutput(nextSchema)` (typo do exemplo: `withStrucutredOutput`) com `SUPERVISOR_PROMPT` (papéis + critérios de sequência) e `blackboardAsText(state)`. Valida com zod; inválido → erro de domínio, sem fallback. Emite `handoff` `{ type, from: "supervisor", to: verdict.next, brief }` e devolve `{ next, brief }`.

**Rationale**: Replica o padrão do roteador 014 (`includeRaw: true` para `promptTokens`) e o snippet pedido. Testes injetam `SupervisorFn` fake e não chamam o modelo.

**Alternatives considered**:
- Texto livre + parser — viola validação na fronteira.
- Supervisor fora do grafo (loop JS) — perde a aresta condicional pedida.

## 4. Blackboard no estado

**Decision**: `TeamState` carrega `blackboard` (pedido, achados, plano, resultados, recusas) e helpers puros `blackboardAsText` / `applyRoleOutput`. Não há tabela SQLite nem store novo.

**Rationale**: Spec: “blackboard no estado”. O supervisor precisa ver o quadro atual a cada ciclo.

**Alternatives considered**:
- Mensagens LangGraph como único quadro — mais difícil de testar e de limitar o analista a tópicos.
- Persistência `team_blackboards` — fora do pedido.

## 5. Restrições dos papéis

**Decision**:
- `analista`: ReAct (ou agente pré-construído) só com tools de leitura (`list_alerts`, `list_incidents`, `consultar_runbook`, `check_provider_status`). Prompt factual (exemplo da implementação). Não propõe solução; mutáveis nem entram no bind.
- `planejador`: LLM sem tools; escreve o plano no blackboard.
- `executor`: tools de leitura + `open_incident` / `resolve_incident` já envolvidos no `ToolApprovalGate` do bootstrap HTTP. Sem segundo portão e sem bypass.

**Rationale**: FR-005–007 e o prompt do analista. O gate 018 já interrompe mutação com `ApprovalPendingError` → `202`.

**Alternatives considered**:
- Analista com as mutáveis “instruído a não usar” — o modelo pode ignorar; a spec exige impossibilidade.
- Planejador com leitura — o pedido diz sem tools.

## 6. Teto 8 e `done`

**Decision**: Contar handoffs supervisor → papel (`analista` | `planejador` | `executor`). No 8º, o próximo ciclo do supervisor não despacha papel: força consolidação (`done`) a partir do blackboard. `next: "done"` encerra antes do teto. Handoff para `done` é emitido (snippet) mas **não** conta no teto.

**Rationale**: Alinha teto do Plan-and-Execute (8 passos) com o snippet que sempre emite `handoff`, inclusive para `done`.

**Alternatives considered**:
- Contar ciclos do supervisor (incluindo `done`) — um `done` imediato consumiria orçamento à toa.
- Loop infinito até `done` — viola FR-012.

## 7. Integração no grafo de produção e HTTP

**Decision**: `PRODUCTION_ROUTES` passa a incluir `team`. Tabela do roteador ganha linha de coordenação. `strategy: "team"` é override. `reflect: true` **não** envolve `team` com `withReflection`. Nó `team` carimba `node: "team"` nos eventos do modo equipe (handoffs inclusive). Evento `route` continua `node: "router"`. `metrics` somam supervisor + papéis. Arena/bench/MCP fora.

**Rationale**: Sem rota no grafo o modo equipe não chega ao plantão. Reflection duplicaria conferência sobre um supervisor.

**Alternatives considered**:
- Só override, sem o roteador escolher `team` — o plantonista teria de saber o nome da rota.
- Envolver `team` com `withReflection` — contradiz a spec.

## 8. Trace `handoff` e war room

**Decision**: `TraceEventType` ganha `"handoff"`. Campos já previstos `from`, `to`, conteúdo = `brief`. Logger 016 continua só metadados (pode logar `type: handoff` e `node`, nunca `brief`). War room: `TraceDrawer` mostra `handoff` na ordem, rótulo, briefing, origem/destino (`from`/`to`). Persistência 016: `GraphNode` inclui `team`.

**Rationale**: US3 e o snippet. O drawer já lista `event.type` e `content`; falta meta `from`/`to`.

**Alternatives considered**:
- Reusar `thought` com texto “handoff” — some o tipo auditável.
- Painel separado de equipe — fora do “ver raciocínio”.

## 9. Testes

**Decision**: `src/team/*.test.ts` com supervisor e papéis fake; `production-graph.test.ts` e `server.test.ts` com `team` fake; teste de drawer/schema web para `handoff`. Sem rede. Executor de integração HTTP reusa o gate 018.

**Rationale**: Constituição + US5.

## Resoluções vs spec 020

| Spec | Implementação |
|------|----------------|
| `analyst` / `planner` / `executor` / `finish` | `analista` / `planejador` / `executor` / `done` |
| `withStructuredOutput` | idem (`withStrucutredOutput` era typo) |
| `stc/team` | `src/team` |
