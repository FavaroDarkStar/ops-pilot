# Feature Specification: Conversa Persistente

**Feature Branch**: `008-persistent-conversation`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Conversa persistente: ConversationStore (append/lastMessages/create) + tabela messages como no SqliteOpsStore; /chat: conversationId opcional devolvido na resposta; 12 ultimas mensagens no prompt via composição; métrica historyMessages; testes \":memory:\" + fake"

**Depends on**: `004-chat-api` (`POST /chat`, contrato `{ answer, trace, metrics }`), `005-sqlite-ops-store` (`SqliteOpsStore`, `OPSPILOT_DB`, `:memory:` nos testes).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Continua o Plantão na Mesma Conversa (Priority: P1)

Um plantonista envia uma mensagem ao chat sem identificador de conversa. O sistema abre uma conversa nova, responde e devolve o identificador. Nas mensagens seguintes, o plantonista reenvia esse identificador: o copiloto lembra o que já foi dito e age com esse contexto, sem o plantonista repetir o histórico.

**Why this priority**: Sem memória entre turnos, cada `POST /chat` é um plantão isolado. Continuar a conversa é o valor central desta feature.

**Independent Test**: Com estratégia falsa determinística e store de conversa em memória, enviar um primeiro `POST /chat` sem `conversationId`, reenviar o identificador devolvido numa segunda mensagem e assertar que a segunda execução recebeu o histórico do primeiro turno.

**Acceptance Scenarios**:

1. **Given** o chat ativo e nenhum `conversationId` no pedido, **When** o plantonista envia `POST /chat` com `message` válida, **Then** o sistema cria uma conversa, responde `200` com `answer`, `trace`, `metrics` e um `conversationId` novo, e grava o turno (mensagem do plantonista e resposta do agente).
2. **Given** uma conversa já existente com pelo menos um turno gravado, **When** o plantonista envia nova `message` com o mesmo `conversationId`, **Then** a resposta `200` devolve o mesmo `conversationId` e o agente recebe no prompt as mensagens anteriores daquela conversa.
3. **Given** duas conversas distintas, **When** o plantonista continua só a primeira, **Then** o histórico injetado contém apenas mensagens da primeira conversa.

---

### User Story 2 — Histórico Sobrevive ao Reinício do Processo (Priority: P2)

O plantonista fecha o OpsPilot e sobe de novo. A conversa gravada no arquivo de dados continua disponível: o mesmo `conversationId` recupera as mensagens anteriores.

**Why this priority**: “Persistente” só se cumpre se a memória não some com o processo, no mesmo espírito da persistência operacional já existente.

**Independent Test**: Gravar uma conversa num arquivo de dados, reabrir o store no mesmo arquivo e ler as últimas mensagens — o histórico permanece.

**Acceptance Scenarios**:

1. **Given** uma conversa com turnos gravados no arquivo de dados, **When** o processo reinicia apontando para o mesmo arquivo, **Then** um `POST /chat` com aquele `conversationId` ainda injeta o histórico anterior.
2. **Given** o store de conversa inicializado, **When** se cria uma conversa, acrescenta mensagens e pede as últimas N, **Then** a leitura devolve as mensagens na ordem cronológica, no máximo N, daquela conversa.

---

### User Story 3 — Prompt Recebe no Máximo as 12 Últimas Mensagens (Priority: P3)

Conversas longas não podem inflar o prompt sem limite. A composição do chat carrega no máximo as 12 últimas mensagens da conversa e informa em `metrics.historyMessages` quantas mensagens de histórico entraram naquele turno.

**Why this priority**: Teto de contexto e métrica observável; o plantonista e os testes conseguem ver se o histórico foi usado.

**Independent Test**: Com store falso ou em memória, gravar mais de 12 mensagens numa conversa, chamar `/chat` com estratégia fake e assertar que o input da estratégia contém só as 12 últimas e que `historyMessages` é 12.

**Acceptance Scenarios**:

1. **Given** uma conversa nova (zero mensagens anteriores), **When** ocorre o primeiro turno, **Then** o prompt não inclui histórico e `metrics.historyMessages` é `0`.
2. **Given** uma conversa com 1 a 12 mensagens gravadas, **When** ocorre um novo turno, **Then** todas essas mensagens entram no prompt, na ordem em que foram ditas, e `historyMessages` é igual a essa quantidade.
3. **Given** uma conversa com mais de 12 mensagens gravadas, **When** ocorre um novo turno, **Then** só as 12 mais recentes entram no prompt e `historyMessages` é `12`. As mensagens mais antigas permanecem gravadas, mas ficam de fora daquele prompt.

---

### User Story 4 — Desenvolvedor Valida Store e Chat Sem Rede (Priority: P4)

Quem desenvolve a feature precisa de testes determinísticos: criar conversa, acrescentar e ler as últimas mensagens, continuar o chat com histórico, teto de 12 e métrica `historyMessages` — com store `:memory:` (ou fake equivalente) e estratégia falsa, sem LLM e sem rede.

**Why this priority**: Princípio “teste é parte da tarefa”; o pedido exige testes `:memory:` + fake.

**Independent Test**: Executar a suíte do store de conversa e a integração de `/chat` com estratégia fake; nenhuma chamada de rede.

**Acceptance Scenarios**:

1. **Given** um store de conversa em `:memory:`, **When** os testes de `create`, `append` e `lastMessages` rodam, **Then** passam sem arquivo em disco e sem rede.
2. **Given** o servidor de chat com estratégia fake e store de conversa isolado, **When** os testes de integração cobrem conversa nova, continuação, `conversationId` inválido/desconhecido e teto de 12, **Then** passam sem rede e a estratégia fake registra o input composto recebido.
3. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- `conversationId` presente mas vazio, só espaços ou de tipo errado: falha de validação (`400`), sem criar conversa e sem executar estratégia.
- `conversationId` bem formado mas inexistente: o sistema MUST NOT criar conversa silenciosamente com esse id; responde erro de conversa não encontrada (`404`) e não executa estratégia.
- Pedido sem `conversationId`: sempre cria conversa nova; não reutiliza a última conversa do processo.
- Timeout (`504`) ou erro interno da estratégia: o turno MUST NOT ser gravado (nem a mensagem do plantonista nem uma resposta parcial), para o histórico não ficar pela metade.
- Estratégia desconhecida (`422`) ou body inválido (`400`): nenhuma conversa nova é criada e nada é acrescentado.
- Mais de 12 mensagens gravadas: o teto aplica-se só ao prompt; o store conserva o histórico completo da conversa.
- `lastMessages` com conversa recém-criada e ainda sem mensagens: devolve lista vazia.
- `append` em conversa inexistente: falha de domínio (conversa não encontrada), sem criar a conversa implicitamente.
- Arena, bench e MCP: fora do contrato de `conversationId` desta feature; continuam sem memória de conversa HTTP.
- Duas requisições simultâneas no mesmo `conversationId`: fora de escopo de serialização; o aceite cobre turnos sequenciais.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer um contrato `ConversationStore` com as operações `create`, `append` e `lastMessages`.
- **FR-002**: `create` MUST abrir uma conversa nova e devolver o seu identificador.
- **FR-003**: `append` MUST acrescentar uma mensagem (papel e conteúdo) a uma conversa existente.
- **FR-004**: `lastMessages` MUST devolver as últimas N mensagens da conversa, em ordem cronológica (da mais antiga para a mais recente entre essas N).
- **FR-005**: A implementação persistente MUST gravar mensagens numa tabela `messages`, no mesmo estilo do `SqliteOpsStore` (SQLite via `node:sqlite`, DDL idempotente na construção, prepared statements, caminho `OPSPILOT_DB` com default `./data/opspilot.db`).
- **FR-006**: Testes do store de conversa MUST usar `:memory:`. MUST existir também um fake/in-memory do `ConversationStore` para testes de composição e de `/chat`.
- **FR-007**: `POST /chat` MUST aceitar `conversationId` opcional no body, validado na fronteira junto com os campos já existentes (`message`, `strategy`, `reflect`).
- **FR-008**: Em sucesso, a resposta `200` MUST incluir `conversationId` além de `answer`, `trace` e `metrics`.
- **FR-009**: Quando `conversationId` estiver ausente, o sistema MUST criar uma conversa nova e devolver o identificador criado.
- **FR-010**: Quando `conversationId` for informado e existir, o sistema MUST continuar essa conversa e devolver o mesmo identificador.
- **FR-011**: Quando `conversationId` for informado e não existir, o sistema MUST responder `404` sem executar estratégia e sem criar conversa.
- **FR-012**: Antes de executar a estratégia, a composição do chat MUST carregar `lastMessages(conversationId, 12)` e incluir essas mensagens no prompt/input da estratégia, junto com a `message` atual.
- **FR-013**: Depois de um turno bem-sucedido, o sistema MUST acrescentar à conversa a mensagem do plantonista e a resposta do agente (`answer`).
- **FR-014**: `metrics` MUST incluir `historyMessages`: inteiro ≥ 0 igual à quantidade de mensagens de histórico injetadas naquele turno (0 a 12). `llmCalls` e `latencyMs` permanecem.
- **FR-015**: A composição MUST NOT alterar o registry de estratégias; o histórico entra pelo input montado na borda do chat.
- **FR-016**: Testes MUST cobrir o store (`:memory:`) e o fluxo `/chat` com estratégia fake, sem rede: conversa nova, continuação, isolamento entre conversas, teto de 12, `historyMessages` e rejeição de `conversationId` desconhecido.
- **FR-017**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **Conversation**: Sessão de diálogo do plantonista com o copiloto. Atributo: identificador estável (`conversationId`), devolvido no chat e reutilizado nos turnos seguintes.
- **Message**: Fala gravada numa conversa. Atributos: conversa a que pertence, papel (`user` | `assistant`), conteúdo textual, ordem temporal.
- **ConversationStore**: Contrato de persistência da conversa. Operações: `create`, `append`, `lastMessages`.
- **ChatTurn**: Um `POST /chat`. Entrada: `message` e `conversationId` opcional. Saída em sucesso: `answer`, `trace`, `metrics` (incluindo `historyMessages`) e `conversationId`.
- **HistoryWindow**: Recorte das no máximo 12 últimas mensagens da conversa, montado pela composição antes da estratégia.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos primeiros turnos de teste sem `conversationId`, o cliente recebe um identificador de conversa e consegue reutilizá-lo no turno seguinte.
- **SC-002**: No segundo turno da mesma conversa, o copiloto recebe as mensagens do primeiro turno; `historyMessages` é igual ao número de mensagens anteriores injetadas.
- **SC-003**: Com mais de 12 mensagens gravadas, o turno seguinte usa exatamente as 12 mais recentes e `historyMessages` é 12.
- **SC-004**: Depois de reiniciar o processo no mesmo arquivo de dados, 100% das conversas gravadas continuam recuperáveis com o mesmo histórico.
- **SC-005**: 100% dos `conversationId` desconhecidos retornam conversa não encontrada sem executar o agente; `conversationId` inválido é rejeitado na entrada.
- **SC-006**: Um plantonista consegue completar dois turnos da mesma conversa (abrir + continuar) e ver `historyMessages` coerente com o histórico usado.

## Assumptions

- O identificador de conversa é opaco, gerado pelo sistema em `create`, no mesmo espírito dos ids de incidente já existentes. O cliente não escolhe o id.
- Papéis gravados nesta feature: `user` (a `message` do plantonista) e `assistant` (o `answer` da estratégia). Trace, tool calls e eventos intermediários não entram na tabela `messages`.
- A janela de 12 conta mensagens gravadas (pares user/assistant), não turnos. Doze mensagens equivalem a seis turnos completos.
- A `message` do turno atual entra no prompt além da janela; ela ainda não está no store no momento de `lastMessages`. Por isso `historyMessages` não a inclui.
- A composição formata o histórico de modo que a estratégia continue recebendo um único input textual (`run(input: string)`), com papéis distinguíveis. O formato exato da serialização fica para o plano.
- `historyMessages` é preenchido na borda do chat depois da estratégia, para a métrica refletir o histórico realmente injetado, independentemente de `react` ou `plan-and-execute`.
- Persistência de conversa usa o mesmo arquivo `OPSPILOT_DB` do store operacional, para um único artefato de dados do processo. DDL da tabela `messages` (e da identidade da conversa, se necessária para `create`/`404`) é idempotente como no `SqliteOpsStore`.
- `create` persiste a identidade da conversa mesmo antes da primeira mensagem, para um `conversationId` devolvido e ainda sem turno continuar válido; `lastMessages` nesse estado devolve lista vazia.
- Turno só é gravado após sucesso (`200`). Timeout, `422`, `400` e erro interno não acrescentam mensagens. Se `conversationId` estava ausente e a execução falha depois de `create`, a conversa vazia pode permanecer; o plano pode adiar o `create` até o sucesso se isso for mais simples, desde que um `200` sem `conversationId` prévio sempre devolva um id utilizável no turno seguinte.
- `404` para conversa inexistente é o default desta spec (não reciclar id do cliente nem criar outra conversa no lugar).
- Arena, bench e servidor MCP ficam fora de escopo: não ganham `conversationId` nem janela de histórico.
- Autenticação por conversa, exclusão/listagem de conversas, paginação HTTP do histórico, streaming e retenção/TTL ficam fora de escopo.
- Testes de persistência em arquivo podem usar um arquivo temporário; a suíte padrão do store usa `:memory:`, conforme a constitution.
- A composição injeta o `ConversationStore` na criação do app HTTP, no mesmo padrão em que o store operacional já é injetado no bootstrap.
