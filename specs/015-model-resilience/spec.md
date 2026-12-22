# Feature Specification: Resiliência de Modelo

**Feature Branch**: `015-model-resilience`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Resiliencia de modelo: - .env: OPENROUTER_MODEL_FALLBACK - fabrica models.ts: withRetry no primario; withFallbacks([reserva]) - trace: evento \"fallback\"; metrics.modelUsed - caso nada funcione, 503"

**Depends on**: `001-reasoning-nucleus` (fábrica de modelo, `OPENROUTER_MODEL`, trace e metrics), `004-chat-api` (`POST /chat`, erros HTTP na borda), `014-unified-production-graph` (grafo de produção, `node` em todo evento de trace, `metrics` do turno).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Recebe Resposta Mesmo com Falha Transitória do Modelo Principal (Priority: P1)

Um plantonista envia um pedido ao chat. O modelo principal falha de forma transitória. O copiloto tenta de novo o mesmo modelo principal. Se essa nova tentativa funcionar, o plantonista recebe a resposta normalmente, sem precisar reenviar o pedido.

**Why this priority**: Falhas curtas do provedor são o caso mais comum de plantão. Sem nova tentativa no modelo principal, o turno cai por um soluço que se resolveria sozinho.

**Independent Test**: Com um modelo principal fake que falha uma vez e depois responde, enviar `POST /chat` e assertar `200` com `answer`; o modelo de reserva não é usado.

**Acceptance Scenarios**:

1. **Given** o modelo principal falha na primeira chamada e responde na seguinte, **When** o plantonista envia `POST /chat`, **Then** o sistema responde `200` com `answer`, `trace` e `metrics`.
2. **Given** o modelo principal responde na primeira chamada, **When** o turno termina com sucesso, **Then** o modelo de reserva não é acionado e o plantonista recebe a resposta do modelo principal.
3. **Given** a fábrica de modelo do plantão, **When** um turno de produção pede uma chamada de linguagem, **Then** a chamada usa o modelo principal com nova tentativa antes de qualquer troca para a reserva.

---

### User Story 2 — Plantonista Continua Atendido Quando o Modelo Principal Esgota as Tentativas (Priority: P2)

O modelo principal falha em todas as tentativas. Existe um modelo de reserva configurado. O copiloto passa a usar a reserva e o plantonista ainda recebe a resposta do turno. O atendimento do plantão não depende de um único modelo.

**Why this priority**: Depois da nova tentativa, a reserva é o que impede o plantão de ficar sem copiloto quando o modelo principal está indisponível.

**Independent Test**: Com principal fake que sempre falha e reserva fake que responde, enviar `POST /chat` e assertar `200` com `answer` produzido pela reserva.

**Acceptance Scenarios**:

1. **Given** o modelo principal esgota as tentativas e a reserva responde, **When** o plantonista envia `POST /chat`, **Then** o sistema responde `200` com `answer`, `trace` e `metrics`.
2. **Given** a reserva configurada em `OPENROUTER_MODEL_FALLBACK`, **When** a fábrica monta o modelo do plantão, **Then** a reserva entra como único modelo de contingência depois do principal.
3. **Given** o principal esgotou as tentativas, **When** a reserva conclui o turno, **Then** o plantonista não precisa reenviar o pedido nem escolher o modelo manualmente.

---

### User Story 3 — O Trace e as Métricas Mostram Qual Modelo Atendeu o Turno (Priority: P3)

Quem audita o plantão abre a resposta e vê qual modelo produziu o turno. Se a reserva foi usada, o `trace` traz um evento `fallback`. As métricas trazem `modelUsed` com o identificador do modelo que de fato atendeu. Quando só o principal respondeu, `modelUsed` é o principal e não há evento `fallback`.

**Why this priority**: Sem o evento e sem `modelUsed`, a troca de modelo fica invisível e o plantão não consegue auditar custo, qualidade nem indisponibilidade.

**Independent Test**: Executar um turno em que o principal responde e outro em que só a reserva responde; assertar `metrics.modelUsed` em ambos e o evento `fallback` só no segundo.

**Acceptance Scenarios**:

1. **Given** um turno em que o modelo principal responde, **When** o cliente recebe `200`, **Then** `metrics.modelUsed` identifica o modelo principal e o `trace` não contém evento `fallback`.
2. **Given** um turno em que a reserva responde depois da falha do principal, **When** o cliente recebe `200`, **Then** o `trace` contém um evento `type: "fallback"` e `metrics.modelUsed` identifica o modelo de reserva.
3. **Given** um turno bem-sucedido do grafo de produção, **When** o evento `fallback` entra no trace, **Then** esse evento carrega o campo `node` do nó que fez a chamada de linguagem.

---

### User Story 4 — Plantonista Recebe Indisponibilidade Clara Quando Nenhum Modelo Funciona (Priority: P4)

O modelo principal esgota as tentativas e a reserva também falha. O chat não devolve uma resposta inventada nem um erro genérico de servidor. O plantonista recebe `503`, o turno não é gravado na conversa e o plantão sabe que o copiloto está temporariamente sem modelo.

**Why this priority**: O pedido fixa o desfecho quando nada funciona. Sem `503`, a falha total se mistura com erro interno e o cliente não distingue indisponibilidade de bug.

**Independent Test**: Com principal e reserva fakes que sempre falham, enviar `POST /chat` e assertar `503`; a conversa não ganha o turno.

**Acceptance Scenarios**:

1. **Given** o modelo principal esgota as tentativas e a reserva também falha, **When** o plantonista envia `POST /chat`, **Then** o sistema responde `503` e não devolve `answer`.
2. **Given** essa falha total, **When** a conversa é consultada em seguida, **Then** o turno falho não foi gravado.
3. **Given** timeout do turno (`504`) ou body inválido (`400`), **When** esses erros já conhecidos ocorrem, **Then** o status permanece o da feature 004/014; `503` fica reservado à indisponibilidade dos modelos.

---

### User Story 5 — Desenvolvedor Valida a Resiliência Sem Rede de Modelo (Priority: P5)

Quem desenvolve a feature exercita nova tentativa, troca para a reserva, evento `fallback`, `metrics.modelUsed` e `503` com testes determinísticos. A suíte não depende do provedor remoto.

**Why this priority**: O princípio do projeto é teste junto da lógica; chamar o provedor real tornaria o aceite instável.

**Independent Test**: Rodar os testes da fábrica e a integração de `/chat` com modelos fake; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** modelos fake de principal e reserva, **When** os testes cobrem sucesso do principal, nova tentativa, troca para reserva, evento `fallback`, `modelUsed` e `503`, **Then** passam sem rede do provedor.
2. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- `OPENROUTER_MODEL_FALLBACK` ausente ou vazio no bootstrap de produção: o servidor não sobe; a falha é de configuração, no mesmo padrão de `OPENROUTER_MODEL`.
- `OPENROUTER_MODEL` ausente ou `OPENROUTER_API_KEY` ausente: permanece o erro de configuração já existente; a reserva não substitui o principal na configuração.
- Principal responde na primeira chamada: sem evento `fallback`; `modelUsed` é o principal.
- Principal falha e a nova tentativa no principal funciona: sem evento `fallback`; `modelUsed` é o principal.
- Principal esgota as tentativas e a reserva responde: evento `fallback`; `modelUsed` é a reserva.
- Principal e reserva falham: `503`; sem `200`; turno não gravado.
- Reserva igual ao principal: a configuração é aceita; a troca ainda ocorre depois das tentativas do principal, e `modelUsed` repete o mesmo identificador.
- Várias chamadas de linguagem no mesmo turno (roteador, estratégia, reflexão, resumo): cada chamada usa a mesma fábrica resiliente. Se qualquer chamada do turno usou a reserva com sucesso, o `200` inclui o evento `fallback`. `modelUsed` é o modelo da chamada que produziu a resposta final.
- Falha total no meio do turno, depois de chamadas anteriores terem funcionado: o turno inteiro falha com `503`; não há `200` parcial.
- Timeout global do chat (`504`) enquanto há nova tentativa ou troca de modelo: prevalece `504`; o turno não é gravado.
- Destilação de aprendizado depois do `200`: se falhar, o `200` já enviado permanece; essa falha posterior não vira `503` do turno.
- Arena, bench e MCP: a fábrica resiliente vale para quem cria modelo; o contrato `503`, o evento `fallback` no `/chat` e `metrics.modelUsed` são do HTTP. MCP continua sem modelo de linguagem.
- Testes HTTP com estratégia fake: não exigem `OPENROUTER_MODEL_FALLBACK`; a fábrica real só entra no bootstrap de produção.
- Validação de body, conversa inexistente, estratégia desconhecida: o modelo não é chamado; os status atuais permanecem.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O ambiente de produção MUST aceitar `OPENROUTER_MODEL_FALLBACK` como identificador do modelo de reserva. `.env.example` MUST listar essa variável.
- **FR-002**: O bootstrap de produção MUST exigir `OPENROUTER_MODEL_FALLBACK` preenchido, junto de `OPENROUTER_API_KEY` e `OPENROUTER_MODEL`. Ausência ou valor vazio MUST impedir a subida do servidor com erro de configuração.
- **FR-003**: A fábrica de modelo MUST viver em `models.ts` e MUST continuar sendo o único ponto de criação do modelo de linguagem do plantão (`createModel` ou equivalente exportado por essa fábrica).
- **FR-004**: A fábrica MUST criar o modelo principal a partir de `OPENROUTER_MODEL` e MUST aplicar `withRetry` nesse principal antes de qualquer contingência.
- **FR-005**: A fábrica MUST criar o modelo de reserva a partir de `OPENROUTER_MODEL_FALLBACK` e MUST encadear a contingência com `withFallbacks([reserva])` sobre o principal já com retry.
- **FR-006**: A ordem MUST ser: tentar o principal; em falha, repetir o principal conforme o retry; só então usar a reserva. A reserva MUST NOT ser o primeiro caminho de um turno saudável.
- **FR-007**: Principal e reserva MUST usar a mesma chave e o mesmo provedor já adotados pelo plantão, com temperature 0.
- **FR-008**: Todo consumidor atual da fábrica (estratégias, roteador, reflexão, resumo e destilação) MUST passar a receber o modelo resiliente, sem fábrica paralela sem retry e sem reserva.
- **FR-009**: Quando a reserva atender uma chamada de um turno `POST /chat` bem-sucedido, o `trace` MUST incluir um evento `type: "fallback"` que identifique a troca do principal para a reserva.
- **FR-010**: O evento `fallback` MUST carregar `node` com o nó do grafo que fez a chamada, no mesmo contrato de `node` da feature 014.
- **FR-011**: Todo `200` de `POST /chat` MUST incluir `metrics.modelUsed` com o identificador do modelo que produziu a resposta final do turno.
- **FR-012**: Quando só o principal atendeu, `metrics.modelUsed` MUST ser o valor de `OPENROUTER_MODEL` e o `trace` MUST NOT incluir evento `fallback`.
- **FR-013**: Quando a reserva produziu a resposta final, `metrics.modelUsed` MUST ser o valor de `OPENROUTER_MODEL_FALLBACK`.
- **FR-014**: Quando o principal esgotar o retry e a reserva também falhar, `POST /chat` MUST responder `503`. O corpo MUST indicar indisponibilidade do modelo. O turno MUST NOT ser gravado na conversa.
- **FR-015**: `503` MUST ser o desfecho de falha total dos modelos. Timeout MUST continuar `504`. Erros de validação, conversa inexistente, estratégia desconhecida e rota inválida MUST permanecer nos status já definidos.
- **FR-016**: A falha total dos modelos MUST ser um erro de domínio traduzido para `503` somente na borda HTTP.
- **FR-017**: Testes MUST cobrir retry no principal, troca para a reserva, ausência de fallback no caminho feliz, evento `fallback`, `metrics.modelUsed` nos dois modelos, `503` na falha total, exigência de `OPENROUTER_MODEL_FALLBACK` no bootstrap e não gravação do turno em `503`. A integração MUST usar modelos fake, sem rede do provedor de linguagem.
- **FR-018**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **PrimaryModel**: Modelo principal do plantão. Identificador: `OPENROUTER_MODEL`. Recebe nova tentativa antes de qualquer contingência.
- **FallbackModel**: Modelo de reserva. Identificador: `OPENROUTER_MODEL_FALLBACK`. Único item da lista de contingência.
- **ModelFactory**: Fábrica única em `models.ts`. Entrega o principal com retry, encadeado à reserva.
- **FallbackEvent**: Evento de trace `fallback`. Registra que a reserva atendeu uma chamada do turno. Inclui `node`.
- **ModelUsed**: Campo `metrics.modelUsed`. Identificador do modelo que produziu a resposta final.
- **ModelUnavailable**: Falha total depois de retry no principal e tentativa na reserva. Na borda HTTP vira `503`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste em que o principal falha uma vez e responde na nova tentativa, o plantonista recebe `200` com `answer` sem acionar a reserva.
- **SC-002**: Em 100% dos turnos de teste em que o principal esgota as tentativas e a reserva responde, o plantonista recebe `200` com `answer` sem reenviar o pedido.
- **SC-003**: Em 100% dos turnos de teste atendidos só pelo principal, `metrics.modelUsed` identifica o principal e o `trace` não contém evento `fallback`.
- **SC-004**: Em 100% dos turnos de teste atendidos pela reserva, o `trace` contém o evento `fallback` e `metrics.modelUsed` identifica a reserva.
- **SC-005**: Em 100% dos turnos de teste em que principal e reserva falham, a API responde `503` e a conversa não grava o turno.
- **SC-006**: Em 100% das subidas de produção de teste sem `OPENROUTER_MODEL_FALLBACK`, o servidor não inicia.
- **SC-007**: A suíte de resiliência de modelo passa sem rede do provedor de linguagem.

## Assumptions

- O arquivo pedido é `models.ts`. A pasta exata (`src/llm/` versus o caminho histórico `src/agents/`) fica para o plano; a fábrica atual em `src/llm/factory.ts` é o ponto de partida a substituir ou reexportar.
- `OPENROUTER_MODEL_FALLBACK` é obrigatório no bootstrap de produção, no mesmo espírito de `OPENROUTER_MODEL`. Sem reserva configurada, a feature de contingência não está completa.
- Há uma única reserva. O pedido fixa `withFallbacks([reserva])`, lista de um elemento.
- `withRetry` aplica-se ao principal. A reserva não ganha uma política de retry própria além do que a biblioteca fizer por padrão nessa chamada.
- O número de tentativas do retry, o intervalo e a lista de erros retentáveis ficam para o plano; o padrão da biblioteca de modelos é o default, salvo o plano registrar outro valor.
- Qualquer falha do principal depois do retry dispara a reserva, inclusive erro do provedor e resposta inutilizável da chamada. Recusa de conteúdo do próprio plantão não é tratada como troca de modelo.
- `metrics.modelUsed` descreve o modelo da resposta final. Chamadas auxiliares (roteador, resumo, crítico, destilação) usam a mesma fábrica; se alguma delas usou a reserva, o evento `fallback` ainda aparece no `200`.
- O evento `fallback` entra no `trace` do `/chat`. Arena e bench herdam a fábrica resiliente; o contrato HTTP de `503`, `fallback` e `modelUsed` não se aplica a eles nesta feature.
- MCP permanece sem modelo de linguagem.
- Destilação após o `200` continua assíncrona: falha ali não altera o status já devolvido.
- Timeout global de 180s da feature 004 permanece; se o relógio estourar durante retry ou fallback, o cliente vê `504`.
- Testes continuam injetando fakes e `:memory:`; não leem `.env`.
- Não há autenticação nova.
- O schema Zod do evento `fallback`, o código de erro do `503` e o formato exato de `modelUsed` ficam para o plano; esta spec fixa o comportamento observável.
