# Feature Specification: Trace Persistido e Logs JSON

**Feature Branch**: `016-persisted-trace-logs`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Trace persistido + logs JSON: - /chat: requestId no corpo e no  header x-request-id - SQLite: requests (metricas) e trace_events(node, payloads) - src/obs/logger.ts: 1 linha JSON por evento, só metadados - GET /requests/:id registro + trace ordenado"

**Depends on**: `004-chat-api` (`POST /chat`, erros HTTP na borda), `005-sqlite-ops-store` (SQLite em `OPSPILOT_DB`), `011-context-token-metrics` (`metrics.promptTokens` e `contextBreakdown`), `014-unified-production-graph` (`node` em todo evento de trace), `015-model-resilience` (`metrics.modelUsed`, evento `fallback`, `503`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Recebe o Identificador do Pedido no Chat (Priority: P1)

Um plantonista envia um turno ao chat e recebe, junto da resposta, um identificador único daquele pedido. O mesmo identificador vem no corpo e no cabeçalho `x-request-id`. Com esse número, o plantão consegue apontar o turno certo quando for auditar o que o copiloto fez.

**Why this priority**: Sem um identificador estável no corpo e no cabeçalho, o plantonista não consegue correlacionar a resposta com o registro persistido nem com os logs.

**Independent Test**: Com estratégia fake, enviar `POST /chat` e assertar que o `200` traz `requestId` no corpo e o mesmo valor no cabeçalho `x-request-id`.

**Acceptance Scenarios**:

1. **Given** o servidor de chat ativo, **When** o plantonista envia `POST /chat` com um pedido válido, **Then** a resposta `200` inclui `requestId` no corpo e o cabeçalho `x-request-id` com o mesmo valor.
2. **Given** dois turnos seguidos, **When** ambos terminam com `200`, **Then** cada resposta traz um `requestId` distinto.
3. **Given** um `POST /chat` que falha (`400` de validação, `404` de conversa, `422`, `503` ou `504`), **When** o cliente recebe o erro, **Then** o corpo de erro e o cabeçalho `x-request-id` também carregam o `requestId` daquele pedido.

---

### User Story 2 — O Turno Fica Gravado com Métricas e Trace (Priority: P2)

Depois de um turno bem-sucedido, o plantão guarda o registro do pedido com as métricas daquele turno e cada evento do trace, com o nó do grafo e o payload do evento. O rastro deixa de existir só na resposta HTTP: sobrevive ao fim do pedido e ao reinício do processo.

**Why this priority**: O pedido fixa persistência em SQLite nas tabelas `requests` (métricas) e `trace_events` (`node`, payloads). Sem isso, a auditoria depende de o cliente ter guardado o `200`.

**Independent Test**: Executar um `POST /chat` com estratégia fake, reiniciar a leitura no mesmo banco de teste e assertar que o registro do pedido contém as métricas do turno e que cada evento do trace foi gravado com `node` e payload.

**Acceptance Scenarios**:

1. **Given** um turno `POST /chat` que termina com `200`, **When** o turno é persistido, **Then** existe um registro em `requests` identificado pelo `requestId`, com as métricas daquele turno (`llmCalls`, `latencyMs`, `historyMessages`, `promptTokens`, `modelUsed` e `contextBreakdown`).
2. **Given** o mesmo turno, **When** o trace é persistido, **Then** cada evento do `trace` da resposta vira uma linha em `trace_events` com o `requestId`, a ordem do evento, o `node` e o payload completo do evento.
3. **Given** um turno em que houve `summarize`, `route` ou `fallback`, **When** os eventos são gravados, **Then** esses eventos também entram em `trace_events` com `node` e payload, na mesma ordem do `trace` devolvido no `200`.

---

### User Story 3 — Auditor Recupera o Pedido e o Trace Ordenado (Priority: P3)

Quem audita o plantão consulta `GET /requests/:id` com o `requestId` recebido no chat. A resposta traz o registro do pedido (incluindo as métricas) e o trace na ordem em que os eventos aconteceram. Não é preciso ter guardado o corpo do `POST /chat`.

**Why this priority**: O pedido fecha o ciclo de observabilidade com a leitura: registro + trace ordenado. Sem essa porta, a persistência fica invisível para o plantão.

**Independent Test**: Depois de um `POST /chat` `200`, chamar `GET /requests/:id` com o `requestId` e assertar que o registro e o trace coincidem com o turno, na mesma ordem.

**Acceptance Scenarios**:

1. **Given** um turno persistido, **When** o auditor chama `GET /requests/:id` com o `requestId` daquele turno, **Then** a resposta `200` traz o registro do pedido (identificador, conversa, status e métricas) e a lista `trace` com os mesmos eventos do `200` do chat, na mesma ordem.
2. **Given** um `requestId` que nunca foi gravado, **When** o auditor chama `GET /requests/:id`, **Then** o sistema responde `404` indicando pedido não encontrado.
3. **Given** um identificador vazio ou só com espaços, **When** `GET /requests/:id` é chamado, **Then** o sistema responde `400` de validação e não consulta o store.

---

### User Story 4 — Operador Acompanha o Turno por Logs JSON Sem Conteúdo Sensível (Priority: P4)

Enquanto o turno corre, o processo emite uma linha JSON por evento observável. Cada linha traz só metadados: instante, nível, tipo do evento, `requestId`, nó e status quando houver. O texto da mensagem, a resposta, os argumentos das tools e os payloads do trace ficam fora do log. O operador consegue filtrar o plantão por `requestId` sem vazar o conteúdo do incidente.

**Why this priority**: O pedido fixa `src/obs/logger.ts` com uma linha JSON por evento e só metadados. Sem isso, o plantão ou não tem log estruturado, ou despeja o conteúdo do turno no stdout.

**Independent Test**: Executar um turno com mensagem e payload de tool conhecidos; capturar o stdout e assertar que cada linha é JSON válido, que há uma linha por evento de trace e que nenhuma linha contém a mensagem, a resposta nem o payload.

**Acceptance Scenarios**:

1. **Given** um turno `POST /chat` bem-sucedido com N eventos no `trace`, **When** o turno termina, **Then** o logger emite pelo menos N linhas JSON, uma por evento de trace, cada uma com `requestId`, tipo do evento e `node`.
2. **Given** um evento de trace com `content`, `tool` ou `toolArgs`, **When** a linha JSON desse evento é emitida, **Then** a linha contém só metadados e não contém `content`, payload, mensagem do plantonista, `answer` nem argumentos de tool.
3. **Given** o logger em `src/obs/logger.ts`, **When** um evento observável ocorre, **Then** a saída é exatamente uma linha JSON por evento, sem texto livre misturado na mesma linha.

---

### User Story 5 — Desenvolvedor Valida a Observabilidade Sem Rede de Modelo (Priority: P5)

Quem desenvolve a feature exercita `requestId`, persistência, `GET /requests/:id` e logs JSON com testes determinísticos. A suíte não depende do provedor remoto nem do arquivo `.env`.

**Why this priority**: O princípio do projeto é teste junto da lógica; chamar o provedor real tornaria o aceite instável.

**Independent Test**: Rodar os testes HTTP, de store e de logger com estratégia fake e SQLite `:memory:`; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** estratégia fake e banco `:memory:`, **When** os testes cobrem `requestId` no corpo e no cabeçalho, persistência de `requests` e `trace_events`, `GET /requests/:id`, `404`, logs JSON só com metadados e ausência de payload no log, **Then** passam sem rede do provedor.
2. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- Cliente envia `x-request-id` no pedido: o servidor ignora o valor recebido e gera um `requestId` novo, para o identificador persistido permanecer único e sob controle do plantão.
- Dois `POST /chat` simultâneos: cada um recebe `requestId` próprio; métricas e eventos de um turno não se misturam com os do outro.
- `POST /chat` `200`: o registro e o trace são gravados antes de a resposta sair; um `GET /requests/:id` imediato já encontra o turno.
- Falha de persistência depois de o grafo ter respondido: o chat não devolve `200` como se o turno tivesse sido auditável; o cliente recebe erro interno e o `requestId` ainda aparece no corpo e no cabeçalho.
- `503` ou `504`: o turno da conversa continua sem ser gravado, como nas features 004 e 015; o pedido de observabilidade é gravado com status de falha, métricas parciais quando existirem e o trace produzido até a falha, se houver.
- `400`, `404` de conversa e `422`: o `requestId` sai no erro; o pedido é gravado com status de falha e sem eventos de trace, porque o grafo não rodou.
- JSON inválido no `POST /chat`: o servidor ainda atribui `requestId`, devolve-o no erro e no cabeçalho, e grava o pedido com status `400` e sem trace.
- `GET /requests/:id` de um pedido falho persistido: devolve o registro com o status de falha e o trace disponível (lista vazia quando o grafo não chegou a produzir eventos).
- Reinício do processo com o mesmo `OPSPILOT_DB`: `GET /requests/:id` continua encontrando pedidos gravados antes do reinício.
- Evento de trace sem `node`: não deve ocorrer no grafo de produção da feature 014; se ocorrer, a persistência recusa o evento incompleto em vez de gravar trace sem nó.
- Payload de tool com texto que parece segredo: o payload permanece no SQLite e no `trace` HTTP, como hoje; o log JSON continua sem esse payload.
- Destilação de aprendizado depois do `200`: não altera o registro já persistido do turno nem reabre o `requestId`.
- Arena, bench e MCP: fora do contrato HTTP desta feature; não ganham `requestId`, `GET /requests/:id` nem as tabelas novas.
- Logger indisponível ou stdout fechado: a falha de log não derruba o turno já concluído; a persistência e a resposta HTTP seguem o contrato acima.
- `GET /requests/:id` não exige autenticação nova; o plantão continua sem login, como o `/chat`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Todo `POST /chat` MUST atribuir um `requestId` único ao pedido, gerado pelo servidor.
- **FR-002**: Toda resposta de `POST /chat`, inclusive erros `400`, `404`, `422`, `500`, `503` e `504`, MUST incluir `requestId` no corpo JSON e o cabeçalho `x-request-id` com o mesmo valor.
- **FR-003**: O `200` de `POST /chat` MUST continuar devolvendo `conversationId`, `answer`, `trace` e `metrics`, e MUST acrescentar `requestId`.
- **FR-004**: O valor de `x-request-id` enviado pelo cliente MUST ser ignorado; o `requestId` da resposta MUST ser o gerado pelo servidor.
- **FR-005**: O sistema MUST persistir cada `POST /chat` que recebeu `requestId` na tabela SQLite `requests`, no mesmo arquivo `OPSPILOT_DB` já usado pelo plantão. Testes MUST usar `:memory:`. Pedidos que falham na validação ou na execução MUST ser gravados com o status HTTP do desfecho.
- **FR-006**: O registro em `requests` MUST guardar o `requestId`, o `conversationId` quando existir, o status HTTP do desfecho, o instante e as métricas do turno quando o turno as tiver produzido (`llmCalls`, `latencyMs`, `historyMessages`, `promptTokens`, `modelUsed`, `contextBreakdown`).
- **FR-007**: Cada evento do `trace` de um turno MUST ser persistido na tabela SQLite `trace_events`, com `requestId`, ordem estável, `node` e payload do evento.
- **FR-008**: A ordem gravada em `trace_events` MUST ser a ordem de produção dos eventos. No `200`, essa ordem MUST coincidir com o `trace` devolvido no chat.
- **FR-009**: Todo evento persistido MUST ter `node` preenchido com o nó do grafo (`context`, `router`, `react`, `plan-and-execute`, `reflect` ou `response`), no contrato da feature 014.
- **FR-010**: O payload persistido MUST preservar os campos do evento de trace (`type`, `content` e os campos opcionais já existentes, inclusive `tool`, `toolArgs`, `route`, `reason`, `override`, `from` e `to`).
- **FR-011**: `GET /requests/:id` MUST devolver `200` com o registro do pedido e a lista `trace` ordenada quando o `requestId` existir.
- **FR-012**: `GET /requests/:id` MUST devolver `404` quando o `requestId` não existir.
- **FR-013**: `GET /requests/:id` MUST validar o identificador na fronteira; identificador vazio ou só com espaços MUST resultar em `400`.
- **FR-014**: O registro devolvido por `GET /requests/:id` MUST incluir as métricas persistidas do turno quando o turno as tiver produzido.
- **FR-015**: O logger MUST viver em `src/obs/logger.ts` e MUST emitir uma linha JSON por evento observável.
- **FR-016**: Cada linha de log MUST conter só metadados: no mínimo instante, nível, nome do evento e `requestId`; eventos de trace MUST incluir também `type` e `node`.
- **FR-017**: Linhas de log MUST NOT incluir mensagem do plantonista, `answer`, `content` do trace, payload do evento, `toolArgs`, segredos nem o corpo HTTP completo.
- **FR-018**: Cada evento de trace de um `POST /chat` MUST gerar uma linha de log correspondente, correlacionada pelo mesmo `requestId` da resposta.
- **FR-019**: Persistência de `requests` e `trace_events` MUST ocorrer na borda de store; o domínio e o grafo MUST NOT abrir o SQLite diretamente.
- **FR-020**: Falha ao persistir um turno que o grafo concluiu MUST impedir o `200` e MUST ser traduzida na borda HTTP; o `requestId` MUST ainda sair no erro.
- **FR-021**: Testes MUST cobrir `requestId` no corpo e no cabeçalho, unicidade entre turnos, persistência de métricas e eventos com `node` e payload, `GET /requests/:id` com trace ordenado, `404`, `400` de identificador inválido, uma linha JSON por evento e ausência de payload/conteúdo no log. A integração MUST usar estratégia fake e SQLite `:memory:`, sem rede do provedor de linguagem.
- **FR-022**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **RequestRecord**: Pedido HTTP de chat. Identificador: `requestId`. Atributos: conversa, status do desfecho, instante e métricas do turno quando houver.
- **RequestMetrics**: Métricas já expostas no `200` do chat: `llmCalls`, `latencyMs`, `historyMessages`, `promptTokens`, `modelUsed` e `contextBreakdown`.
- **TraceEventRecord**: Evento persistido de um pedido. Atributos: `requestId`, ordem, `node` e payload do evento de trace.
- **TracePayload**: Conteúdo do evento (`type`, `content` e campos opcionais). Vive no SQLite e no HTTP; não entra no log JSON.
- **RequestId**: Identificador único do pedido, gerado pelo servidor, ecoado no corpo e no cabeçalho `x-request-id`.
- **ObsLogEvent**: Linha JSON de observabilidade. Só metadados, correlacionada por `requestId`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos `POST /chat` de teste, o cliente consegue ler o mesmo identificador do pedido no corpo e no cabeçalho `x-request-id`.
- **SC-002**: Em 100% dos turnos de teste bem-sucedidos, um auditor recupera depois o registro com as métricas daquele turno sem ter guardado o corpo do chat.
- **SC-003**: Em 100% dos turnos de teste bem-sucedidos, o trace recuperado depois tem os mesmos eventos, na mesma ordem, com o nó de cada passo.
- **SC-004**: Em 100% das consultas de teste a um identificador inexistente, o auditor recebe indicação clara de pedido não encontrado.
- **SC-005**: Em 100% dos turnos de teste, cada evento do trace gera uma linha de log estruturada correlacionada ao pedido, e nenhuma dessas linhas contém a mensagem, a resposta ou o payload do evento.
- **SC-006**: Depois de reiniciar a leitura no mesmo armazenamento de teste, 100% dos pedidos gravados continuam recuperáveis pelo identificador.
- **SC-007**: A suíte de observabilidade persistida passa sem rede do provedor de linguagem.

## Assumptions

- O `requestId` é gerado pelo servidor (UUID ou equivalente). O cabeçalho `x-request-id` de entrada não é reutilizado, para evitar colisão e identificador controlado pelo cliente.
- `requestId` entra em todo desfecho de `POST /chat`, inclusive erros, para o plantão correlacionar falha, log e consulta.
- Todo `POST /chat` que recebeu `requestId` é persistido em `requests` com o status HTTP do desfecho. Pedidos `200` levam métricas completas e trace completo. Pedidos que falham levam métricas e trace só quando o grafo chegou a produzi-los.
- `503` e `504` continuam sem gravar o turno na conversa; a persistência desta feature é a trilha de observabilidade, não o histórico do chat.
- `GET /requests/:id` devolve o registro e o `trace` ordenado. O formato JSON exato (nomes de campos, envelope) fica para o plano; esta spec fixa o comportamento observável.
- As tabelas novas vivem no mesmo SQLite de `OPSPILOT_DB`. Não há banco separado de observabilidade.
- Não há retenção, paginação nem listagem de pedidos nesta feature. Só a consulta por identificador.
- Não há autenticação nova em `GET /requests/:id`.
- O logger escreve uma linha JSON por evento no stdout do processo HTTP. Arena, bench e MCP não entram neste contrato.
- “Só metadados” significa que o log pode ter instante, nível, evento, `requestId`, `node`, `type`, status e métricas numéricas; não pode ter texto do turno nem payload.
- Falha de log não derruba o turno. Falha de persistência de um turno concluído impede o `200`.
- O schema Zod de `GET /requests/:id`, o DDL das tabelas e o formato da linha JSON ficam para o plano.
- Testes continuam injetando fakes e `:memory:`; não leem `.env`.
- O arquivo pedido é `src/obs/logger.ts`. A pasta `src/obs/` é o ponto de observabilidade desta feature.
