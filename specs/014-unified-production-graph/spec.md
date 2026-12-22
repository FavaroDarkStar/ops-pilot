# Feature Specification: Grafo Unificado de Produção

**Feature Branch**: `014-unified-production-graph`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Grafo unificado: production-graph.ts: nós contexto, roteador, as 3 estratégias como nós e resposta. Roteador: withStrucutedOutput(route, reason); tabela no prompt; evento \"route\" e campo node em todo evento de trace. /chat: strategy opcional(se vier, é oreride no trace)"

**Depends on**: `001-reasoning-nucleus` (`ReasoningStrategy`, trace tipado), `003-reflection-layer` (`withReflection`), `004-chat-api` (`POST /chat`, registry), `013-context-section-budget` (`buildContext`, prompt único das estratégias).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Envia o Pedido e o Copiloto Escolhe o Caminho (Priority: P1)

Um plantonista envia uma mensagem ao chat sem dizer qual estratégia usar. O copiloto monta o contexto do turno, consulta um roteador que escolhe entre as três estratégias do plantão e devolve a resposta. O plantonista não precisa saber se o pedido pedia consulta direta, plano com vários passos ou conferência da resposta.

**Why this priority**: Sem o grafo unificado, o chat continua exigindo que alguém escolha a estratégia. O valor desta feature é um único caminho de produção: contexto, decisão de rota, execução e resposta.

**Independent Test**: Com roteador fake e estratégias fake, enviar `POST /chat` só com `message`; assertar que o contexto foi montado, que o roteador escolheu uma das três rotas, que só essa estratégia rodou e que a resposta `200` traz `answer`, `trace` e `metrics`.

**Acceptance Scenarios**:

1. **Given** o servidor de chat ativo e `strategy` omitido, **When** o plantonista envia `POST /chat` com `{"message":"liste alertas ativos"}`, **Then** o grafo de produção executa os nós contexto, roteador, a estratégia escolhida e resposta, e devolve `200` com `answer`, `trace` e `metrics`.
2. **Given** o mesmo turno sem `strategy`, **When** o roteador escolhe `react`, `plan-and-execute` ou `reflect`, **Then** só o nó da estratégia escolhida executa o pedido; as outras duas estratégias não rodam.
3. **Given** um turno sem `strategy`, **When** o contexto do turno é montado, **Then** o nó de contexto entrega às estratégias o mesmo prompt já orçado da feature 013 (sistema, memórias, resumo, janela e pedido atual, com os tetos vigentes).

---

### User Story 2 — O Trace Mostra a Rota e o Nó de Cada Passo (Priority: P2)

Quem audita o plantão abre o `trace` da resposta e vê por que aquela estratégia rodou. Há um evento `route` com a rota escolhida e o motivo. Todo evento do trace, inclusive os que já existiam (`thought`, `action`, `observation`, `plan`, `critique`, `answer`, `summarize`), carrega o campo `node` com o nó do grafo que o produziu.

**Why this priority**: Sem o evento `route` e sem `node` em cada evento, a escolha automática fica invisível e o plantão não consegue auditar o caminho.

**Independent Test**: Executar um turno com roteador fake de rota e motivo conhecidos; assertar que o trace contém um evento `route` com essa rota e esse motivo, e que cada evento do trace tem `node` preenchido com o nó correspondente.

**Acceptance Scenarios**:

1. **Given** um turno em que o roteador escolhe uma rota com um motivo, **When** o cliente recebe `200`, **Then** o `trace` contém um evento `type: "route"` cujo conteúdo identifica a rota e o motivo.
2. **Given** qualquer turno bem-sucedido, **When** o `trace` é inspecionado, **Then** todo evento possui o campo `node` com o nome do nó do grafo que o originou (`context`, `router`, `react`, `plan-and-execute`, `reflect` ou `response`).
3. **Given** um turno em que houve resumo de histórico, **When** o evento `summarize` entra no trace, **Then** esse evento também carrega `node`.

---

### User Story 3 — Cliente Força a Estratégia e o Trace Registra o Override (Priority: P3)

Um operador ou um teste de laboratório quer repetir o mesmo pedido numa estratégia específica. Envia `strategy` no corpo. O grafo respeita essa escolha: o roteador não decide o caminho. O evento `route` registra que houve override, com a estratégia pedida e o motivo do override.

**Why this priority**: O pedido torna `strategy` opcional e, se vier, override no trace. Sem isso, o laboratório perde o controle determinístico e o plantão não distingue rota automática de rota forçada.

**Independent Test**: Enviar `POST /chat` com `strategy` explícito e roteador fake que escolheria outra rota; assertar que a estratégia pedida rodou, que a rota do roteador não prevaleceu e que o evento `route` marca o override.

**Acceptance Scenarios**:

1. **Given** o servidor ativo, **When** o cliente envia `strategy: "plan-and-execute"`, **Then** o nó `plan-and-execute` executa o pedido e o evento `route` registra essa rota como override.
2. **Given** o cliente envia `strategy` com um nome válido, **When** o turno termina, **Then** o roteador não escolhe outra estratégia para aquele pedido; o override prevalece.
3. **Given** o cliente envia `strategy` com nome fora das três rotas (`react`, `plan-and-execute`, `reflect`), **When** `POST /chat` é chamado, **Then** o sistema responde `422` de estratégia desconhecida e o grafo não executa.

---

### User Story 4 — Roteador Decide com Saída Estruturada e Tabela no Prompt (Priority: P4)

Quando o cliente não envia `strategy`, o roteador lê o pedido (e o contexto já montado) e devolve uma decisão estruturada com `route` e `reason`. O prompt do roteador inclui uma tabela que associa o tipo de pedido a cada uma das três estratégias. A saída é validada antes de o grafo seguir para o nó da estratégia.

**Why this priority**: Sem saída estruturada e sem a tabela, a rota vira texto livre e o grafo não tem um critério estável para escolher o nó.

**Independent Test**: Inspecionar o prompt entregue ao roteador fake e a decisão `{ route, reason }`; assertar que a tabela das três rotas está no prompt, que `route` só aceita as três estratégias e que `reason` entra no evento `route`.

**Acceptance Scenarios**:

1. **Given** um turno sem override, **When** o nó roteador decide, **Then** a decisão tem exatamente os campos `route` e `reason`, obtidos por saída estruturada do modelo.
2. **Given** o prompt do roteador, **When** o nó roteador é invocado, **Then** o prompt contém a tabela das três estratégias e o critério de quando usar cada uma.
3. **Given** uma decisão válida `{ route, reason }`, **When** o grafo segue, **Then** o nó correspondente a `route` executa e o evento `route` carrega `route` e `reason`.

---

### User Story 5 — Desenvolvedor Valida o Grafo Sem Rede de Modelo (Priority: P5)

Quem desenvolve a feature exercita o grafo, o roteador, o override, o evento `route` e o campo `node` com testes determinísticos. A suíte não depende do provedor remoto. A integração de `/chat` usa roteador fake e estratégias fake.

**Why this priority**: O princípio do projeto é teste junto da lógica; o roteador real chamaria o modelo e tornaria o aceite instável.

**Independent Test**: Rodar os testes do grafo e a integração de `/chat` com fakes; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** roteador fake e estratégias fake, **When** os testes cobrem rota automática, override, evento `route`, campo `node` e `422` de estratégia desconhecida, **Then** passam sem rede do provedor.
2. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- `strategy` omitido: o roteador escolhe; o evento `route` registra a decisão automática, sem marca de override.
- `strategy` presente e válido: override; o evento `route` registra a estratégia pedida e que a origem foi o cliente.
- `strategy` presente e inválido: `422`; o grafo não roda; nenhum evento `route` é devolvido nesse erro.
- `strategy` string vazia: falha de validação (`400`).
- `reflect: true` junto com rota automática ou override: a reflexão continua envolvendo a estratégia escolhida, como na feature 004; o nó `reflect` do grafo é o caminho em que a reflexão já faz parte da rota.
- `reflect: true` e override `strategy: "reflect"`: a reflexão não é aplicada duas vezes.
- Saída do roteador fora do schema, `route` desconhecida ou `reason` ausente: o turno falha de forma controlada na borda; o grafo não escolhe uma estratégia por conta própria.
- Roteador escolhe `reflect`: o nó `reflect` executa a estratégia base `react` sob `withReflection`.
- Override `strategy: "reflect"`: o mesmo nó `reflect` executa; o trace marca override.
- Flag `reflect` omitido: `false`, salvo quando a rota efetiva for o nó `reflect`.
- Timeout (`504`) ou erro da estratégia: o turno não é gravado; o trace parcial não é devolvido no `200`.
- Evento `summarize` gerado na borda do chat: recebe `node` do nó de contexto.
- Eventos produzidos dentro de uma estratégia: recebem `node` igual ao nome dessa estratégia (`react`, `plan-and-execute` ou `reflect`).
- Evento `route`: `node` é `router`.
- Evento final de resposta, se o nó de resposta o emitir ou reafirmar: `node` é `response`.
- Arena, bench e MCP: fora do contrato HTTP desta feature; continuam invocando estratégias pelo registry, sem o grafo de produção.
- Nome `reflect:react` enviado em `strategy`: continua `422`, como na feature 004; a reflexão HTTP entra pelo flag `reflect` ou pela rota `reflect`.
- Validação de body, conversa inexistente: o grafo não executa.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer, no módulo `production-graph.ts`, o grafo unificado de produção usado por `POST /chat`.
- **FR-002**: O grafo MUST ter os nós `context`, `router`, as três estratégias (`react`, `plan-and-execute`, `reflect`) e `response`. O fluxo MUST ser: contexto → roteador → um único nó de estratégia → resposta.
- **FR-003**: O nó `context` MUST montar o prompt do turno com o montador já existente (`buildContext`) e as regras de teto da feature 013. As três estratégias MUST receber esse prompt montado.
- **FR-004**: O nó `router` MUST decidir a rota com saída estruturada `{ route, reason }`. A implementação MUST usar `withStructuredOutput` com esse formato. `route` MUST ser um de `react`, `plan-and-execute`, `reflect`. `reason` MUST ser texto não vazio.
- **FR-005**: O prompt do roteador MUST incluir uma tabela que associa o tipo de pedido a cada estratégia: consulta ou ação única → `react`; pedido com vários passos ou ordem explícita → `plan-and-execute`; pedido de alto impacto, ação destrutiva ou que exige conferir a resposta → `reflect`.
- **FR-006**: A saída do roteador MUST ser validada na fronteira antes de o grafo entrar no nó da estratégia. Saída inválida MUST NOT escolher rota por fallback silencioso.
- **FR-007**: Cada execução bem-sucedida do grafo MUST acrescentar ao trace um evento `type: "route"` com a rota efetiva e o motivo.
- **FR-008**: Todo evento do trace MUST carregar o campo `node` com o nó do grafo que o produziu. Isso vale para os tipos já existentes e para `route`.
- **FR-009**: `POST /chat` MUST aceitar `strategy` como campo opcional. Quando `strategy` estiver ausente, o nó `router` MUST escolher a rota.
- **FR-010**: Quando `strategy` vier no corpo e for uma das três rotas, essa estratégia MUST prevalecer sobre o roteador. O evento `route` MUST registrar o override (rota pedida e motivo de override). O roteador MUST NOT substituir essa escolha.
- **FR-011**: Quando `strategy` vier com nome fora das três rotas, o sistema MUST responder `422` sem executar o grafo.
- **FR-012**: O flag `reflect` MUST permanecer opcional, com padrão `false`. Com `reflect: true`, a estratégia efetiva MUST rodar sob reflexão, salvo quando a rota efetiva já for o nó `reflect`.
- **FR-013**: O nó `reflect` MUST executar `withReflection` sobre a estratégia base `react`.
- **FR-014**: O nó `response` MUST consolidar `answer`, `trace` (com `route` e `node`) e `metrics` do turno. `metrics.llmCalls` e `metrics.promptTokens` MUST incluir a chamada do roteador quando ela ocorrer.
- **FR-015**: Em override, o roteador MUST NOT chamar o modelo só para descartar a decisão; o evento `route` ainda MUST existir, com a marca de override.
- **FR-016**: Testes MUST cobrir rota automática, as três rotas, override, `422` de estratégia desconhecida, evento `route`, campo `node` em todos os eventos, tabela no prompt do roteador, validação da saída estruturada e inclusão do custo do roteador nas métricas. A integração MUST usar roteador fake e estratégia fake, sem rede do provedor de linguagem.
- **FR-017**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **ProductionGraph**: Caminho único de um turno de produção. Nós: contexto, roteador, três estratégias, resposta.
- **RouteDecision**: Decisão do roteador. Atributos: `route` (`react` | `plan-and-execute` | `reflect`), `reason` (motivo em texto).
- **RouteOverride**: Escolha explícita do cliente em `strategy`. Prevalece sobre `RouteDecision` e aparece no evento `route`.
- **RouteTable**: Tabela no prompt do roteador que liga o tipo de pedido a cada estratégia.
- **TraceEvent**: Evento do rastro. Passa a incluir `node` em todo evento e o tipo novo `route`.
- **GraphNode**: Identificador do nó: `context`, `router`, `react`, `plan-and-execute`, `reflect`, `response`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste sem `strategy`, o plantonista recebe `200` com `answer`, `trace` e `metrics` depois de o grafo percorrer contexto, roteador, uma estratégia e resposta.
- **SC-002**: Em 100% dos turnos de teste sem `strategy`, só a estratégia escolhida pelo roteador executa o pedido.
- **SC-003**: Em 100% dos turnos de teste bem-sucedidos, o `trace` contém exatamente um evento `route` com a rota efetiva e o motivo.
- **SC-004**: Em 100% dos eventos de `trace` dos turnos de teste, o campo `node` está presente e corresponde ao nó que produziu o evento.
- **SC-005**: Em 100% dos turnos de teste com `strategy` válido, a estratégia pedida executa e o evento `route` registra o override.
- **SC-006**: Em 100% dos pedidos de teste com `strategy` desconhecido, a API responde `422` e nenhuma estratégia executa.
- **SC-007**: Em 100% das invocações de teste do roteador, o prompt contém a tabela das três estratégias e a decisão chega como `{ route, reason }`.
- **SC-008**: A suíte do grafo unificado passa sem rede do provedor de linguagem.

## Assumptions

- Os typos do input foram corrigidos na spec: `withStrucutedOutput` = `withStructuredOutput`; `oreride` = override.
- O arquivo pedido é `production-graph.ts`. A pasta exata fica para o plano; o grafo é o caminho de `POST /chat`.
- As três estratégias do grafo são `react`, `plan-and-execute` e `reflect`. `reflect` como nó aplica `withReflection` sobre `react`, porque a reflexão no projeto é decorator e o padrão histórico do chat era `react`.
- A tabela do roteador usa o critério já documentado no README: ReAct para consulta/ação pontual, Plan-and-Execute para vários passos, Reflection quando a resposta precisa ser conferida ou o impacto é alto.
- `strategy` deixa de ter default `react`. Omitir `strategy` passa a significar rota automática. Isso altera o contrato da feature 004 de propósito.
- Override não chama o modelo do roteador: o cliente já escolheu. O evento `route` ainda sai, para o trace distinguir rota automática de override.
- Saída inválida do roteador não cai em `react` em silêncio: a constitution exige validação da saída do modelo na fronteira.
- O flag `reflect` da feature 004 permanece, para não quebrar clientes que pedem reflexão sobre `react` ou `plan-and-execute`. A rota `reflect` já inclui essa camada.
- `metrics` do turno somam a chamada do roteador quando ela ocorre, para o custo do caminho automático ficar visível.
- Arena, bench e MCP ficam fora de escopo, no mesmo recorte das features 011–013.
- Persistência, janela, resumo, memória e tetos de contexto permanecem os das features 008–013. O nó de contexto reutiliza `buildContext`; não remonta o prompt por outro caminho.
- Não há autenticação nova.
- O caminho do grafo no disco e o schema Zod exato de `{ route, reason }` ficam para o plano; esta spec fixa o comportamento observável.
