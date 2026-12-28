# Feature Specification: Modo equipe

**Feature Branch**: `020-team-mode`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Modo equipe em stc/team: supervisor com withStrucutedOutput({next, brief}) sobre um blackboard no estado. Papeis: analista (só leitura, não propõe), planejador (sem tools), executor (incidentes sem bypass). Evento \"handoff\" no trace, renderizado no \"ver raciocionio\". Rota \"team\" teto 8"

**Depends on**: `001-reasoning-nucleus` (trace tipado), `004-chat-api` (`POST /chat`, `strategy`), `014-unified-production-graph` (grafo de produção, roteador, evento `route`, campo `node`), `016-persisted-trace-logs` (trace persistido), `018-war-room-web` (painel **Ver raciocínio**, aprovação humana de `open_incident` e `resolve_incident`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista pede um turno de equipe e o supervisor coordena os papéis (Priority: P1)

Um plantonista envia um pedido que precisa de análise, plano e execução coordenados. O copiloto entra no modo equipe: um supervisor lê o quadro compartilhado do turno, escolhe o próximo papel e entrega um briefing. Analista, planejador e executor trabalham sobre esse mesmo quadro e devolvem o resultado ao supervisor, até a resposta ao plantonista.

**Why this priority**: Sem o supervisor e o quadro compartilhado, o modo equipe não existe. O valor é um único turno em que papéis distintos avançam o mesmo pedido sem o plantonista orquestrar cada passo.

**Independent Test**: Com supervisor fake e papéis fake, disparar a rota `team` e assertar que o supervisor decide `{ next, brief }` a partir do quadro, que o papel indicado executa, que o quadro é atualizado e que o turno devolve `answer`, `trace` e `metrics`.

**Acceptance Scenarios**:

1. **Given** o servidor de chat ativo e a rota efetiva `team`, **When** o plantonista envia um pedido operacional, **Then** o modo equipe executa o supervisor sobre o quadro do turno e devolve `200` com `answer`, `trace` e `metrics`.
2. **Given** um turno `team` em andamento, **When** o supervisor decide, **Then** a decisão tem exatamente os campos `next` e `brief`, obtidos por saída estruturada e validados antes de o papel seguinte rodar.
3. **Given** uma decisão válida com `next` igual a um dos três papéis, **When** o modo equipe segue, **Then** só esse papel executa o briefing, escreve o resultado no quadro e o supervisor volta a decidir com o quadro atualizado.
4. **Given** o quadro já contém achados ou um plano, **When** o supervisor escolhe o próximo papel, **Then** a decisão considera o conteúdo atual do quadro, não só o pedido original.

---

### User Story 2 — Cada papel respeita o próprio limite (Priority: P1)

O plantonista precisa confiar que a divisão de papéis é real. O analista só consulta e não propõe ação. O planejador monta o plano sem ferramentas. O executor trata incidentes e continua sujeito à aprovação humana: abrir ou resolver incidente não passa por um atalho do modo equipe.

**Why this priority**: Sem esses limites, o modo equipe vira um agente único com outro nome e pode mutar o plantão sem o controle já exigido no war room.

**Independent Test**: Invocar cada papel com ferramentas fake; assertar o conjunto permitido do analista, a ausência de ferramentas no planejador, e que o executor, ao abrir ou resolver incidente, cai no mesmo fluxo de aprovação humana já usado pelo chat.

**Acceptance Scenarios**:

1. **Given** o papel analista em execução, **When** ele usa ferramentas, **Then** só consulta alertas, incidentes, runbook e status de provedor; não chama `open_incident` nem `resolve_incident` e não gera proposta de aprovação.
2. **Given** o papel planejador em execução, **When** ele produz o plano, **Then** nenhuma ferramenta é invocada e o plano entra no quadro.
3. **Given** o papel executor e um briefing que pede abrir ou resolver incidente, **When** a ferramenta mutável é chamada com o portão de aprovação ativo, **Then** o incidente não é gravado de imediato: o turno segue o mesmo `202` de aprovação pendente já usado pelo chat.
4. **Given** uma aprovação já concedida para aquela ação, **When** o executor retoma, **Then** a mutação ocorre só depois dessa concessão, sem caminho paralelo que ignore o portão.

---

### User Story 3 — O raciocínio mostra cada passagem de bastão (Priority: P2)

Depois da resposta, o plantonista abre **Ver raciocínio** e vê cada handoff: de quem o turno saiu, para quem foi, e o briefing que o supervisor entregou. O evento `handoff` aparece na ordem do trace, distinguível dos tipos já existentes.

**Why this priority**: Sem o handoff visível, a coordenação da equipe fica invisível e o plantão não audita quem fez o quê.

**Independent Test**: Executar um turno `team` com pelo menos um handoff conhecido; assertar o evento `handoff` no `trace` e a renderização desse evento no painel **Ver raciocínio**, com origem, destino e briefing.

**Acceptance Scenarios**:

1. **Given** um turno `team` em que o supervisor entrega o trabalho a um papel, **When** o cliente recebe a resposta, **Then** o `trace` contém um evento `type: "handoff"` com o papel de destino e o briefing.
2. **Given** um evento `handoff` no trace, **When** o plantonista abre **Ver raciocínio**, **Then** o painel lista esse evento na ordem recebida, com rótulo `handoff`, o briefing e a indicação de origem e destino.
3. **Given** vários handoffs no mesmo turno, **When** o painel é percorrido, **Then** cada handoff aparece na sequência em que ocorreu, sem colapsar com `thought`, `action`, `plan` ou `route`.
4. **Given** um turno das rotas anteriores, sem modo equipe, **When** o plantonista abre **Ver raciocínio**, **Then** o painel continua exibindo os tipos já existentes; a ausência de `handoff` não quebra o painel.

---

### User Story 4 — A rota `team` entra no grafo e para no teto de 8 (Priority: P2)

O roteador de produção pode escolher `team` quando o pedido pede coordenação entre papéis. O cliente também pode forçar `strategy: "team"`. O ciclo supervisor → papel não ultrapassa 8 handoffs. No teto, o turno encerra com uma resposta baseada no quadro, sem um nono handoff.

**Why this priority**: Sem a rota no grafo, o modo equipe fica fora do chat de produção. Sem o teto, um supervisor indeciso pode alongar o turno sem limite.

**Independent Test**: Com roteador fake, forçar e omitir `strategy`; assertar a rota `team`, o override no evento `route`, e que um supervisor fake que sempre escolhe um papel encerra no oitavo handoff com resposta e sem o nono.

**Acceptance Scenarios**:

1. **Given** um turno sem `strategy` em que o roteador escolhe `team`, **When** o grafo segue, **Then** o nó `team` executa o modo equipe e o evento `route` registra `team` e o motivo.
2. **Given** o cliente envia `strategy: "team"`, **When** o turno termina, **Then** o modo equipe executa, o roteador não substitui essa escolha e o evento `route` marca o override.
3. **Given** um supervisor que nunca encerra, **When** o oitavo handoff do turno é concluído, **Then** o modo equipe não inicia um nono handoff e devolve uma resposta construída a partir do quadro.
4. **Given** o supervisor decide encerrar antes do teto, **When** `next` indica o fim, **Then** o turno responde com o conteúdo do quadro e não chama outro papel.

---

### User Story 5 — Desenvolvedor valida o modo equipe sem rede de modelo (Priority: P3)

Quem desenvolve a feature exercita supervisor, papéis, restrições, handoff, teto e renderização com testes determinísticos. A suíte não depende do provedor remoto.

**Why this priority**: O princípio do projeto é teste junto da lógica; o supervisor real chamaria o modelo e tornaria o aceite instável.

**Independent Test**: Rodar os testes do modo equipe, do grafo e do painel com fakes; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** supervisor fake e papéis fake, **When** os testes cobrem decisão `{ next, brief }`, os três papéis, handoff, teto 8, override `team` e `202` do executor, **Then** passam sem rede do provedor.
2. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- `strategy` omitido e roteador escolhe `team`: o modo equipe roda; o evento `route` registra a decisão automática.
- `strategy: "team"`: override; o evento `route` registra a rota pedida e o motivo de override.
- `strategy` com nome que não é `react`, `plan-and-execute`, `reflect` nem `team`: `422`; o grafo não executa.
- Saída do supervisor fora do schema, `next` desconhecido ou `brief` vazio quando um papel é escolhido: o turno falha de forma controlada na borda; o grafo não escolhe um papel por conta própria.
- `next` de encerramento no primeiro ciclo, com quadro ainda vazio: o turno ainda devolve uma resposta; não inventa handoff para um papel.
- Analista tenta ferramenta mutável: a chamada não executa; o quadro registra a recusa e o supervisor segue.
- Planejador não recebe ferramentas; uma tentativa de invocação não ocorre porque o papel não as possui.
- Executor chama ferramenta de leitura: permitido, para conferir o estado antes ou depois da ação de incidente.
- Executor chama `open_incident` ou `resolve_incident` sem aprovação prévia e com portão ativo: `202`; o incidente permanece inalterado até a decisão humana.
- Portão de aprovação ausente (arena, bench, testes sem HTTP): o comportamento mutável segue o contrato já vigente dessas bordas; o modo equipe não cria um segundo portão.
- Teto de 8 atingido: resposta a partir do quadro; o trace mostra os 8 handoffs; não há nono.
- `reflect: true` com rota `team`: o modo equipe não é envolvido de novo pelo decorator; a coordenação do supervisor já é o caminho dessa rota.
- Evento `handoff`: carrega `node` do nó `team`.
- Evento `route` com rota `team`: `node` continua `router`.
- Timeout ou erro de um papel: o turno não é gravado como sucesso; o trace parcial não é devolvido no `200`.
- Arena, bench e MCP: fora do contrato HTTP desta feature.
- Painel **Ver raciocínio** com `handoff` sem origem ou destino preenchidos: ainda mostra tipo e briefing; não omite o evento.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer o modo equipe no módulo `src/team`, usado pelo grafo de produção quando a rota efetiva for `team`.
- **FR-002**: O modo equipe MUST manter um blackboard no estado do turno. O supervisor e os três papéis MUST ler e atualizar esse blackboard; o blackboard MUST NOT ser um store persistido à parte.
- **FR-003**: O supervisor MUST decidir com saída estruturada `{ next, brief }`. A implementação MUST usar `withStructuredOutput` com esse formato. `next` MUST ser um de `analyst`, `planner`, `executor` ou `finish`. `brief` MUST ser texto; MUST ser não vazio quando `next` for um papel.
- **FR-004**: A saída do supervisor MUST ser validada na fronteira antes de o papel seguinte executar. Saída inválida MUST NOT escolher papel por fallback silencioso.
- **FR-005**: O papel `analyst` MUST ser somente leitura: MUST poder usar `list_alerts`, `list_incidents`, `consultar_runbook` e `check_provider_status`. MUST NOT invocar `open_incident` nem `resolve_incident` e MUST NOT propor ação mutável.
- **FR-006**: O papel `planner` MUST produzir o plano sem ferramentas. MUST NOT receber o conjunto de ferramentas do plantão.
- **FR-007**: O papel `executor` MUST ser o único papel do modo equipe autorizado a invocar `open_incident` e `resolve_incident`. Essas invocações MUST passar pelo mesmo portão de aprovação humana já usado por `POST /chat`. O modo equipe MUST NOT oferecer bypass desse portão.
- **FR-008**: Cada passagem do supervisor para um papel MUST acrescentar ao trace um evento `type: "handoff"` com o briefing, o papel de destino e, quando houver, a origem. O evento MUST carregar `node` do nó `team`.
- **FR-009**: O painel **Ver raciocínio** MUST renderizar o evento `handoff` na ordem do trace, com rótulo distinguível, briefing e origem/destino quando presentes.
- **FR-010**: O grafo de produção MUST aceitar a rota `team` além de `react`, `plan-and-execute` e `reflect`. O roteador MUST poder escolher `team`. `strategy: "team"` MUST ser override válido. Nome fora dessas quatro rotas MUST continuar `422`.
- **FR-011**: O prompt do roteador MUST incluir `team` na tabela de rotas: pedido que exige análise, plano e execução coordenados por papéis distintos → `team`.
- **FR-012**: O ciclo supervisor → papel MUST ter teto de 8 handoffs por turno. Ao atingir o teto, o modo equipe MUST encerrar com resposta derivada do blackboard e MUST NOT iniciar um nono handoff.
- **FR-013**: Quando `next` for `finish`, o modo equipe MUST encerrar e o nó de resposta MUST consolidar `answer`, `trace` e `metrics`.
- **FR-014**: `metrics.llmCalls` e `metrics.promptTokens` do turno `team` MUST incluir as chamadas do supervisor e dos papéis.
- **FR-015**: Com rota efetiva `team`, o flag `reflect` MUST NOT aplicar `withReflection` sobre o modo equipe.
- **FR-016**: Testes MUST cobrir decisão estruturada do supervisor, blackboard, restrições dos três papéis, evento `handoff`, renderização em **Ver raciocínio**, rota `team`, override, teto 8, `202` do executor sem bypass e validação da saída do supervisor. A integração MUST usar fakes, sem rede do provedor de linguagem.
- **FR-017**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **TeamMode**: Caminho do turno em que um supervisor coordena três papéis sobre um blackboard até a resposta ou o teto.
- **Blackboard**: Quadro compartilhado do turno. Guarda o pedido, os briefings, os achados do analista, o plano e os resultados do executor. Vive no estado; não é persistido como entidade própria.
- **SupervisorDecision**: Decisão do supervisor. Atributos: `next` (`analyst` | `planner` | `executor` | `finish`), `brief` (instrução ao papel ou texto de encerramento).
- **Analyst**: Papel de leitura. Consulta o plantão e registra achados. Não propõe mutação.
- **Planner**: Papel de plano. Escreve o plano no blackboard sem ferramentas.
- **Executor**: Papel de ação. Pode mutar incidentes somente pelo portão de aprovação humana.
- **HandoffEvent**: Evento de trace `handoff`. Registra a passagem de bastão, o briefing e os papéis envolvidos.
- **TeamRoute**: Quarta rota de produção, nome `team`, com teto de 8 handoffs.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste na rota `team`, o plantonista recebe resposta depois de o supervisor coordenar os papéis sobre o quadro compartilhado, ou depois do encerramento explícito.
- **SC-002**: Em 100% das decisões de teste do supervisor, a escolha chega como `{ next, brief }` e um `next` de papel só dispara esse papel.
- **SC-003**: Em 100% dos turnos de teste do analista, nenhuma mutação de incidente e nenhuma proposta de aprovação saem desse papel.
- **SC-004**: Em 100% dos turnos de teste do planejador, nenhuma ferramenta do plantão é invocada.
- **SC-005**: Em 100% das tentativas de teste do executor de abrir ou resolver incidente com o portão ativo e sem aprovação prévia, o incidente permanece inalterado até a decisão humana.
- **SC-006**: Em 100% dos handoffs de teste, o `trace` contém um evento `handoff` e o painel **Ver raciocínio** exibe esse evento na ordem, com briefing.
- **SC-007**: Em 100% dos turnos de teste em que o supervisor nunca encerra, o modo equipe para no oitavo handoff e ainda devolve uma resposta.
- **SC-008**: Em 100% dos pedidos de teste com `strategy: "team"`, o modo equipe executa e o evento `route` registra o override.
- **SC-009**: A suíte do modo equipe passa sem rede do provedor de linguagem.

## Assumptions

- Os typos do input foram corrigidos na spec: `stc/team` = `src/team`; `withStrucutedOutput` = `withStructuredOutput`; `ver raciocionio` = **Ver raciocínio**.
- Identificadores dos papéis no contrato estruturado: `analyst`, `planner`, `executor`. Rótulos de plantão: analista, planejador, executor.
- `next` inclui `finish` para o supervisor encerrar antes do teto. Sem esse valor, o único freio seria o teto de 8, e o pedido não descreveu um loop infinito.
- O blackboard vive só no estado do turno. Persistência nova ficaria fora do pedido (“blackboard no estado”).
- O analista consulta as quatro ferramentas de leitura já existentes e não propõe `202`. “Não propõe” significa que não gera ação pendente nem pede mutação no quadro como ordem a executar.
- O planejador não recebe ferramentas, inclusive as de leitura: o briefing e o blackboard bastam para o plano.
- O executor pode usar ferramentas de leitura para conferir o estado. A restrição pedida é sobre incidentes: só ele muta, e sem bypass do portão da feature 018.
- Teto 8 conta handoffs (passagens supervisor → papel), no mesmo espírito do teto de 8 passos do Plan-and-Execute. No teto, a resposta sai do blackboard, como o Plan-and-Execute encerra a partir do que já foi feito.
- A rota `team` entra no roteador e no override de `strategy`, porque o chat de produção já escolhe o caminho pelo grafo da feature 014. Sem isso, o modo equipe não seria alcançável no plantão.
- A linha nova da tabela do roteador é: coordenação de análise, plano e execução → `team`. Consulta pontual, vários passos lineares e alto impacto continuam nas três rotas anteriores.
- `reflect: true` não envolve a rota `team`, para não duplicar um segundo ciclo de conferência sobre um supervisor que já coordena papéis.
- Arena, bench e MCP ficam fora de escopo, no mesmo recorte das features 011–014.
- Persistência, janela, resumo, memória, tetos de contexto, `requestId` e o portão de aprovação permanecem os das features anteriores.
- Não há autenticação nova.
- O schema Zod exato de `{ next, brief }` e o formato interno do blackboard ficam para o plano; esta spec fixa o comportamento observável.
