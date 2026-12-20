# Feature Specification: Medição de Contexto

**Feature Branch**: `011-context-token-metrics`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Instrumente a medição de contexto: stc/context/tokens.ts com estimate_tokens (chars/4) e o usage real do langchain; metricas do /chat com prompttokens real e contextbreakdown estimado por fontes; conversa-longa.cmd/ps1/sh imprime o prompttokens por turno. com testes"

**Depends on**: `004-chat-api` (`POST /chat`, `metrics`), `008-persistent-conversation` (`historyMessages`, janela de 12), `009-semantic-memory` (recall no prompt com `userId`), `010-learning-reflector` (contrato HTTP atual de `metrics`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Operador Vê o Uso Real de Contexto de Cada Turno (Priority: P1)

Quem opera o copiloto envia um turno a `POST /chat` e recebe, junto da resposta, o número real de tokens de prompt daquele turno. Esse número vem do uso reportado pelo modelo, não de uma estimativa local. Assim o operador consegue comparar turnos, ver o custo de contexto crescer com o histórico e saber se o plantão está se aproximando do limite da janela.

**Why this priority**: Sem o uso real, a conversa longa só mostra estimativas de pedido e resposta. O valor desta feature começa por expor o `promptTokens` verdadeiro de cada turno.

**Independent Test**: Com uma estratégia de teste que devolve uso de prompt conhecido, enviar `POST /chat` e assertar que `metrics.promptTokens` é exatamente esse valor real, distinto da estimativa `chars/4` do texto.

**Acceptance Scenarios**:

1. **Given** um turno bem-sucedido cuja execução reporta uso real de prompt, **When** o cliente recebe `200`, **Then** `metrics.promptTokens` é o total real de tokens de prompt daquele turno.
2. **Given** um turno com várias chamadas ao modelo, **When** a resposta sai, **Then** `promptTokens` soma o uso real de prompt de todas essas chamadas do turno.
3. **Given** a execução não reporta uso de prompt, **When** o cliente recebe `200`, **Then** `metrics.promptTokens` vale `0` e os demais campos atuais de `metrics` permanecem.

---

### User Story 2 — Operador Vê de Onde Veio o Contexto Estimado (Priority: P2)

No mesmo `200`, o operador recebe `contextBreakdown`: uma estimativa de tokens por fonte do contexto montado para o turno. As fontes são o pedido atual, o histórico da conversa e as memórias recuperadas. Cada fonte usa a regra `chars/4` com piso. Fonte ausente vale `0`. O operador consegue ver se o crescimento veio do histórico, das memórias ou do pedido.

**Why this priority**: O número real diz quanto o modelo cobrou; o breakdown diz qual parte do contexto o copiloto montou. Sem as duas visões, não dá para decidir o que cortar depois.

**Independent Test**: Montar um turno com histórico e memória conhecidos, calcular `floor(chars/4)` de cada fonte e assertar que `metrics.contextBreakdown` bate com esses valores, sem chamar o modelo remoto.

**Acceptance Scenarios**:

1. **Given** um primeiro turno sem histórico e sem `userId`, **When** o cliente recebe `200`, **Then** `contextBreakdown.currentMessage` estima o pedido, e `history` e `memories` valem `0`.
2. **Given** um turno seguinte da mesma conversa, **When** o histórico entra no contexto, **Then** `contextBreakdown.history` estima o texto de histórico injetado e é maior que `0`.
3. **Given** um turno com `userId` e fato recuperado, **When** a memória entra no contexto, **Then** `contextBreakdown.memories` estima o texto das memórias injetadas e é maior que `0`.
4. **Given** um turno sem `userId`, **When** o cliente recebe `200`, **Then** `contextBreakdown.memories` vale `0`.

---

### User Story 3 — Conversa Longa Mostra o promptTokens de Cada Turno (Priority: P3)

Quem estuda o crescimento do contexto dispara os roteiros `conversa-longa` (Prompt de Comando, PowerShell e shell) contra o chat. Cada turno imprime o `promptTokens` real devolvido em `metrics`. Se o campo vier ausente, o roteiro mostra um marcador de indisponível e segue. O restante do roteiro (30 turnos, mesmo `conversationId`, decisão plantada no turno 3) permanece.

**Why this priority**: A medição só vira evidência de aula quando a conversa longa deixa o uso real visível turno a turno, nos três ambientes já usados no laboratório.

**Independent Test**: Subir um chat de teste que devolve `metrics.promptTokens` crescente e rodar o roteiro; assertar que cada linha de turno contém esse valor.

**Acceptance Scenarios**:

1. **Given** o chat devolve `metrics.promptTokens` em cada `200`, **When** o roteiro `conversa-longa` conclui um turno, **Then** a linha daquele turno imprime esse `promptTokens`.
2. **Given** os três roteiros (`cmd`, `ps1` e `sh`), **When** cada um processa um turno bem-sucedido, **Then** os três imprimem `promptTokens` daquele turno.
3. **Given** um `200` sem `promptTokens`, **When** o roteiro imprime o turno, **Then** mostra indisponível (`n/a`) e continua os turnos seguintes.

---

### User Story 4 — Desenvolvedor Valida a Medição Sem Rede de Modelo (Priority: P4)

Quem desenvolve a feature exercita a estimativa `chars/4`, a leitura do uso real, o `promptTokens` e o `contextBreakdown` do `/chat` com dublês. A suíte não depende do provedor remoto. Persistência de teste usa `:memory:` ou stores em memória.

**Why this priority**: O princípio do projeto é teste junto da lógica; a medição não pode exigir OpenRouter para a suíte ficar verde.

**Independent Test**: Rodar os testes de estimativa, de uso real com mensagens dublê e de `POST /chat` com estratégia fake; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** textos de comprimento conhecido, **When** a estimativa `chars/4` roda, **Then** devolve o piso da divisão e `0` para texto vazio.
2. **Given** mensagens dublê com uso de prompt, **When** a leitura do uso real roda, **Then** soma os tokens de prompt reportados e ignora ausência de uso.
3. **Given** o servidor de chat com estratégia fake, **When** os testes cobrem `promptTokens` e `contextBreakdown` com e sem histórico e memória, **Then** passam sem rede do provedor.
4. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- Texto vazio: a estimativa vale `0`.
- Comprimento que não é múltiplo de 4: a estimativa usa piso (`floor(chars/4)`), alinhada aos roteiros de conversa longa.
- Primeiro turno sem histórico e sem memória: o input da estratégia é o pedido cru; `history` e `memories` valem `0`; `currentMessage` estima o pedido.
- Histórico com 1 a 12 mensagens: `history` estima o bloco de histórico efetivamente injetado, inclusive rótulos desse bloco.
- Mais de 12 mensagens gravadas: só as 12 últimas entram no contexto e no breakdown, como em 008.
- Turno sem `userId`: não há recall; `memories` vale `0`.
- `userId` sem fato recuperado: `memories` vale `0`.
- Várias memórias recuperadas: `memories` estima o bloco inteiro injetado, inclusive rótulos desse bloco.
- Uso real ausente, incompleto ou não numérico: aquela chamada contribui `0`; o turno não falha.
- Uso real em formatos equivalentes do provedor (`input_tokens` ou `promptTokens` / `prompt_tokens`): a leitura aceita o valor de prompt disponível.
- Reflexão ligada: `promptTokens` soma também as chamadas do crítico e das reexecuções daquele turno.
- Timeout (`504`) ou erro da estratégia: não há `200`; métricas de contexto não são devolvidas; o turno não é gravado, como hoje.
- Validação `400`, conversa inexistente `404` ou estratégia desconhecida `422`: a estratégia não roda; não há métricas de contexto.
- Estratégia fake de teste sem uso real: `promptTokens` vale `0`; `contextBreakdown` continua sendo calculado a partir das fontes do turno.
- Arena, bench e MCP: fora do contrato HTTP desta medição.
- Orçamento, corte ou resumo automático de contexto: fora de escopo; esta feature só mede.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer, em `src/context/tokens.ts`, a estimativa `estimate_tokens` (também exportável como `estimateTokens`) que devolve `floor(chars/4)` do texto. Texto vazio MUST devolver `0`.
- **FR-002**: O mesmo módulo MUST ler o uso real de prompt reportado pelo LangChain nas mensagens/respostas do modelo e MUST somar os tokens de prompt de todas as chamadas do turno.
- **FR-003**: A leitura do uso real MUST aceitar os formatos equivalentes de prompt (`input_tokens`, `promptTokens` ou `prompt_tokens`). Valor ausente, incompleto ou não numérico MUST contribuir `0`, sem falhar o turno.
- **FR-004**: `POST /chat` MUST incluir em `metrics` o campo `promptTokens` com o uso real de prompt daquele turno, agregado conforme FR-002. Sem uso reportado, `promptTokens` MUST ser `0`.
- **FR-005**: `POST /chat` MUST incluir em `metrics` o objeto `contextBreakdown` com estimativas `estimate_tokens` por fonte: `currentMessage`, `history` e `memories`.
- **FR-006**: `contextBreakdown.currentMessage` MUST estimar o pedido atual do turno. `history` MUST estimar o texto de histórico injetado (incluindo rótulos desse bloco) e MUST ser `0` quando não houver histórico. `memories` MUST estimar o texto das memórias injetadas (incluindo rótulos desse bloco) e MUST ser `0` quando não houver recall.
- **FR-007**: `contextBreakdown` MUST ser estimado; MUST NOT ser apresentado como uso real do provedor. `promptTokens` MUST ser o uso real; MUST NOT ser substituído pela estimativa `chars/4`.
- **FR-008**: Os campos atuais de `metrics` (`llmCalls`, `latencyMs`, `historyMessages`) MUST permanecer. Request, códigos de erro e persistência do turno MUST permanecer os de 010.
- **FR-009**: Timeout, erro da estratégia, validação, conversa inexistente e estratégia desconhecida MUST continuar sem devolver `200` e sem gravar o turno; nesses casos não há `promptTokens` nem `contextBreakdown` na resposta de erro.
- **FR-010**: Os roteiros `scripts/conversa-longa.sh`, `scripts/conversa-longa.ps1` e `scripts/conversa-longa.cmd` MUST imprimir, em cada turno bem-sucedido, o `promptTokens` lido de `metrics`. Campo ausente MUST aparecer como `n/a`.
- **FR-011**: A medição MUST NOT alterar o registry de estratégias nem o contrato `run(input: string)`. O breakdown nasce na borda do chat a partir das fontes já compostas; o uso real entra nas métricas da execução.
- **FR-012**: Testes MUST cobrir `estimate_tokens` (vazio, piso, múltiplo de 4), leitura e soma do uso real com dublês, `promptTokens` e `contextBreakdown` no `/chat` com e sem histórico e memória, ausência de uso (`0`) e permanência dos campos atuais de `metrics`. A integração MUST usar estratégia fake, sem rede do provedor de linguagem.
- **FR-013**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **TokenEstimate**: Estimativa local de tokens de um texto. Atributo: quantidade inteira `floor(chars/4)`.
- **PromptUsage**: Uso real de prompt de uma chamada ao modelo, lido do LangChain. Atributo: tokens de prompt daquela chamada.
- **TurnPromptTokens**: Soma do uso real de prompt de todas as chamadas do turno. É o `metrics.promptTokens` do `200`.
- **ContextBreakdown**: Estimativa de tokens por fonte do contexto montado. Atributos: `currentMessage`, `history`, `memories`.
- **ContextSource**: Origem do texto injetado no turno: pedido atual, histórico da conversa ou memórias recuperadas.
- **ChatMetrics**: Métricas já devolvidas pelo `/chat`, agora acrescidas de `promptTokens` e `contextBreakdown`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste com uso real de prompt conhecido, o cliente recebe esse total em `metrics.promptTokens`, sem troca pela estimativa local.
- **SC-002**: Em 100% dos turnos de teste sem uso reportado, `metrics.promptTokens` vale `0` e a resposta `200` continua utilizável.
- **SC-003**: Em 100% dos turnos de teste, `contextBreakdown` reproduz `floor(chars/4)` de cada fonte presente e `0` para fonte ausente.
- **SC-004**: Em um turno com histórico, o operador vê `contextBreakdown.history` maior que `0`; em um turno com memória recuperada, vê `contextBreakdown.memories` maior que `0`.
- **SC-005**: Os três roteiros de conversa longa imprimem o `promptTokens` de cada turno bem-sucedido em 100% dos turnos de verificação.
- **SC-006**: Os campos já existentes de `metrics` continuam presentes e corretos em 100% dos turnos de teste desta feature.
- **SC-007**: A suíte da medição passa sem rede do provedor de linguagem.

## Assumptions

- O caminho pedido como `stc/context/tokens.ts` é `src/context/tokens.ts`; o typo `stc` fica registrado aqui.
- `estimate_tokens` e `estimateTokens` nomeiam a mesma estimativa; o input usou snake_case, o restante do código usa camelCase.
- A regra `chars/4` usa piso, como os roteiros `conversa-longa` já fazem (`CHARS_PER_TOKEN` padrão 4).
- Fontes do breakdown são as três partes que o chat já monta hoje: pedido atual, histórico da conversa e memórias recuperadas. Prompt de sistema, esquemas de ferramentas e observações internas da estratégia entram no `promptTokens` real e não no breakdown estimado.
- Rótulos `Memórias relevantes:`, `Histórico da conversa:` e `Pedido atual:` entram na fonte correspondente quando o bloco existe. No primeiro turno sem histórico e sem memória, o input cru é só o pedido; `currentMessage` estima esse pedido.
- `promptTokens` de um turno com várias chamadas é a soma do uso real de prompt, porque o turno consumiu todas essas chamadas. Não se usa máximo, última chamada nem primeira chamada.
- Reflexão, Plan-and-Execute e ReAct entram nessa soma quando forem a estratégia do turno HTTP.
- Sem uso real (estratégia fake, limite de iteração sem mensagens, provedor omisso), `promptTokens` é `0` para o campo existir sempre no `200`.
- `completionTokens` / tokens de saída ficam fora de escopo; o pedido citou só `promptTokens`.
- Os roteiros já imprimem `promptTokens` e uma estimativa local de pedido/resposta; esta feature torna o `promptTokens` real e mantém a impressão por turno. `recalledMemories` impresso pelos roteiros não é exigido por este pedido.
- Arena, bench e MCP ficam fora de escopo.
- Orçamento de contexto, truncamento, sumarização e alerta de limite ficam fora de escopo; a unidade seguinte pode usá-los depois desta medição.
- Testes de uso real usam mensagens dublê com metadados de uso; não chamam OpenRouter.
- Não há autenticação nova.
