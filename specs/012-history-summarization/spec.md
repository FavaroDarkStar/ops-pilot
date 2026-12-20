# Feature Specification: Sumarização de Histórico

**Feature Branch**: `012-history-summarization`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Sumarizacao de historico(pruning): tabela conversation_summaries; oq sai das 8 mensanges recentes vira resumo de ~150 tokens preservando decisoes, fatos e pendencias, MESCLADO ao resumo anterior e persistido - refeito so quando 8 novas saem da janela, nunca a cada request. Resumo entra no contexto; evento summarize.Com teste fake"

**Depends on**: `008-persistent-conversation` (conversa persistente, janela de histórico, `historyMessages`), `011-context-token-metrics` (`estimateTokens` / `floor(chars/4)`, `contextBreakdown`), `004-chat-api` (`POST /chat`, `trace`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Continua o Plantão Sem Perder o que Saiu da Janela (Priority: P1)

Um plantonista conversa numa conversa longa. O copiloto continua vendo as 8 mensagens mais recentes por extenso. O que já saiu dessa janela recente não some: vira um resumo curto que entra no contexto do turno seguinte, junto com o histórico recente. Decisões, fatos e pendências do plantão permanecem disponíveis mesmo depois de dezenas de mensagens.

**Why this priority**: Sem o resumo, a poda da janela apaga o começo do plantão. O valor desta feature é continuar o plantão com contexto curto e memória do que já foi decidido.

**Independent Test**: Com estratégia fake e sumarizador fake, gravar mensagens suficientes para 8 saírem da janela recente, enviar o turno seguinte e assertar que o input da estratégia contém o resumo persistido e as 8 mensagens recentes, e que a decisão plantada no início aparece no resumo.

**Acceptance Scenarios**:

1. **Given** uma conversa com no máximo 8 mensagens gravadas, **When** ocorre um novo turno, **Then** essas mensagens entram no contexto por extenso, nenhum resumo é gerado e o contexto não inclui bloco de resumo.
2. **Given** uma conversa em que 8 mensagens já saíram da janela recente e ainda não há resumo, **When** ocorre o turno seguinte, **Then** o sistema gera um resumo de cerca de 150 tokens preservando decisões, fatos e pendências dessas 8 mensagens, persiste o resumo e o inclui no contexto daquele turno junto com as 8 mensagens recentes.
3. **Given** uma conversa com resumo já persistido e menos de 8 mensagens novas fora da janela, **When** ocorre um novo turno, **Then** o contexto inclui o resumo persistido e as mensagens ainda não resumidas que saíram da janela, mais as 8 recentes, sem refazer o resumo.

---

### User Story 2 — O Resumo Só É Refeito em Lote de 8, Nunca a Cada Pedido (Priority: P2)

O plantonista envia vários turnos seguidos. O sistema não chama o sumarizador em todo `POST /chat`. O resumo é refeito somente quando mais 8 mensagens novas saem da janela recente. Nesse momento o texto novo é mesclado ao resumo anterior, o resultado substitui o resumo persistido daquela conversa e o lote resumido deixa de entrar por extenso.

**Why this priority**: Resumir a cada pedido encarece e atrasa o plantão. O lote de 8 é o contrato de custo e de estabilidade do resumo.

**Independent Test**: Com sumarizador fake que conta invocações, percorrer turnos em que 1 a 7 mensagens saíram da janela e assertar zero invocações; no turno em que o oitavo lote completa, assertar uma invocação que recebe o resumo anterior e as 8 mensagens do lote.

**Acceptance Scenarios**:

1. **Given** um resumo já persistido e 1 a 7 mensagens novas fora da janela recente, **When** o plantonista envia um ou mais turnos, **Then** o sumarizador não é chamado e o resumo persistido permanece o mesmo.
2. **Given** um resumo anterior e exatamente 8 mensagens novas que saíram da janela e ainda não foram resumidas, **When** ocorre o turno seguinte, **Then** o sumarizador é chamado uma vez, o novo resumo mescla o anterior com esse lote e o resultado é persistido no lugar do anterior.
3. **Given** um turno em que o resumo não foi refeito, **When** o cliente recebe `200`, **Then** o `trace` daquele turno não contém evento `summarize`.
4. **Given** um turno em que o resumo foi refeito com sucesso, **When** o cliente recebe `200`, **Then** o `trace` daquele turno contém o evento `summarize`.

---

### User Story 3 — Resumo Sobrevive ao Reinício e Fica Isolado por Conversa (Priority: P3)

O plantonista fecha o OpsPilot e sobe de novo. O resumo gravado da conversa continua disponível no mesmo identificador. Outra conversa não herda esse resumo. As mensagens originais permanecem gravadas; a poda vale para o contexto do turno, não para o arquivo da conversa.

**Why this priority**: “Persistido” só se cumpre se o resumo não some com o processo e não vaza entre plantões.

**Independent Test**: Persistir um resumo numa conversa em arquivo de dados, reabrir o armazenamento no mesmo arquivo, ler o resumo e assertar que outra conversa continua sem resumo.

**Acceptance Scenarios**:

1. **Given** uma conversa com resumo persistido no arquivo de dados, **When** o processo reinicia apontando para o mesmo arquivo, **Then** o turno seguinte dessa conversa ainda recebe esse resumo no contexto.
2. **Given** duas conversas, das quais só a primeira já teve lote resumido, **When** o plantonista continua a segunda, **Then** o contexto da segunda não inclui o resumo da primeira.
3. **Given** um lote já resumido, **When** se lê o histórico gravado da conversa, **Then** as mensagens originais desse lote continuam armazenadas.

---

### User Story 4 — Desenvolvedor Valida Poda e Resumo Sem Rede de Modelo (Priority: P4)

Quem desenvolve a feature exercita a janela de 8, o lote de 8, a mescla com o resumo anterior, a persistência, a injeção no contexto e o evento `summarize` com sumarizador fake e estratégia fake. A suíte não depende do provedor remoto. Persistência de teste usa `:memory:` ou stores em memória.

**Why this priority**: O pedido exige teste fake; o princípio do projeto é teste junto da lógica.

**Independent Test**: Rodar os testes de persistência do resumo e a integração de `/chat` com sumarizador fake e estratégia fake; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** um armazenamento de resumo em `:memory:`, **When** os testes gravam, lêem e substituem o resumo de uma conversa, **Then** passam sem arquivo em disco e sem rede.
2. **Given** o servidor de chat com estratégia fake e sumarizador fake, **When** os testes cobrem conversa curta, primeiro lote de 8, reuso sem nova sumarização, mescla do lote seguinte e evento `summarize`, **Then** passam sem rede e o fake registra o resumo anterior e as mensagens do lote.
3. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- Conversa nova ou com 1 a 8 mensagens gravadas: não há resumo; o contexto leva só essas mensagens (além do pedido atual e, se houver, das memórias).
- 9 a 15 mensagens gravadas e ainda sem resumo: as que saíram da janela de 8 (1 a 7 mensagens) continuam no contexto por extenso; o sumarizador não roda.
- 16 mensagens gravadas e ainda sem resumo: as 8 mais antigas formam o primeiro lote; o turno seguinte resume esse lote antes de montar o contexto.
- Depois de um resumo, cada turno bem-sucedido grava 2 mensagens (plantonista e copiloto). O próximo lote de 8 mensagens fora da janela completa-se a cada 4 turnos.
- Mensagens que saíram da janela e ainda não completaram o lote de 8: permanecem no contexto por extenso, para o plantão não perder o intervalo entre um resumo e o seguinte.
- Pedido atual: ainda não está gravado no momento de montar o contexto; não entra na janela nem no lote.
- Timeout (`504`) ou erro da estratégia: o turno não é gravado; um resumo já persistido antes da estratégia permanece; o lote não é desfeito.
- Falha do sumarizador: o turno segue com o resumo anterior (se houver) e com as mensagens ainda não resumidas por extenso; o resumo persistido não é substituído por texto vazio ou parcial; não há evento `summarize` de sucesso.
- Sumarizador devolve texto vazio: trata-se como falha; o resumo anterior permanece.
- `conversationId` inválido, desconhecido, body inválido ou estratégia desconhecida: a estratégia e o sumarizador não rodam.
- Duas conversas: cada uma tem o próprio resumo e o próprio cursor do que já foi resumido.
- Reinício do processo: o resumo e o cursor sobrevivem no mesmo arquivo de dados.
- Arena, bench e MCP: fora do contrato desta poda.
- Duas requisições simultâneas no mesmo `conversationId`: fora de escopo de serialização; o aceite cobre turnos sequenciais.
- Orçamento rígido de tokens, alerta de limite e exclusão das mensagens originais: fora de escopo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O contexto do turno MUST incluir no máximo as 8 mensagens mais recentes da conversa por extenso. Esta janela recente substitui a janela de 12 da feature 008 no prompt do chat.
- **FR-002**: Mensagens que saíram da janela recente e ainda não foram resumidas MUST permanecer no contexto por extenso até formarem um lote de 8.
- **FR-003**: Quando existirem 8 mensagens fora da janela recente ainda não cobertas pelo resumo persistido, o sistema MUST gerar um resumo desse lote antes de executar a estratégia daquele turno.
- **FR-004**: O resumo MUST ter alvo de cerca de 150 tokens, medidos pela estimativa já usada no projeto (`floor(chars/4)`), e MUST preservar decisões, fatos e pendências do plantão.
- **FR-005**: Se já existir resumo da conversa, o novo resumo MUST ser a mescla do resumo anterior com o lote de 8 mensagens, e não um resumo isolado só do lote nem uma concatenação dos dois textos.
- **FR-006**: O resumo mesclado MUST ser persistido na tabela `conversation_summaries`, um resumo corrente por conversa, substituindo o anterior. O cursor do que já foi resumido MUST ser persistido junto, para o lote seguinte começar depois das mensagens já cobertas.
- **FR-007**: O resumo persistido MUST entrar no contexto dos turnos seguintes daquela conversa enquanto existir. Ausência de resumo MUST NOT inventar bloco de resumo.
- **FR-008**: O sistema MUST NOT refazer o resumo a cada pedido. Com menos de 8 mensagens novas fora da janela desde o último resumo (ou desde o início, se ainda não houver resumo), o sumarizador MUST NOT ser chamado e o resumo persistido MUST ser reutilizado.
- **FR-009**: Quando o resumo for refeito com sucesso naquele turno, o `trace` do `200` MUST incluir o evento `summarize`. Quando o resumo não for refeito, esse evento MUST NOT aparecer.
- **FR-010**: As mensagens originais MUST permanecer gravadas depois da poda. A poda altera o contexto do turno, não apaga o histórico da conversa.
- **FR-011**: `metrics.historyMessages` MUST continuar sendo a quantidade de mensagens da conversa injetadas por extenso naquele turno (janela recente mais o overflow ainda não resumido). O resumo MUST NOT incrementar `historyMessages`.
- **FR-012**: A estimativa `contextBreakdown.history` MUST incluir o texto do resumo injetado e o texto das mensagens por extenso injetadas, inclusive rótulos desses blocos. Sem histórico e sem resumo, `history` MUST valer `0`.
- **FR-013**: Falha ou texto vazio do sumarizador MUST NOT falhar o turno, MUST NOT apagar o resumo anterior e MUST NOT emitir `summarize` de sucesso. O contexto MUST seguir com o resumo anterior, se houver, e com o overflow por extenso.
- **FR-014**: Timeout, erro da estratégia, validação, conversa inexistente e estratégia desconhecida MUST continuar sem gravar o turno. Nesses casos o sumarizador MUST NOT avançar o cursor.
- **FR-015**: A poda MUST NOT alterar o registry de estratégias nem o contrato `run(input: string)`. Resumo e janela entram pelo input montado na borda do chat.
- **FR-016**: Testes MUST cobrir persistência do resumo em `:memory:`, janela de 8, overflow de 1 a 7 sem sumarizar, primeiro lote de 8, reuso do resumo, mescla com o resumo anterior, injeção no contexto, evento `summarize`, isolamento entre conversas e falha do sumarizador. A integração MUST usar estratégia fake e sumarizador fake, sem rede do provedor de linguagem.
- **FR-017**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **ConversationSummary**: Resumo corrente de uma conversa. Atributos: conversa a que pertence, texto do resumo, cursor da última mensagem já coberta, instante da última atualização.
- **RecentWindow**: Recorte das no máximo 8 mensagens mais recentes, injetadas por extenso.
- **PruneBatch**: Lote de 8 mensagens que saíram da janela recente e ainda não foram cobertas pelo resumo. É a unidade que dispara a sumarização.
- **Overflow**: Mensagens que saíram da janela recente, ainda não resumidas e em quantidade menor que 8. Permanecem por extenso no contexto.
- **SummarizeEvent**: Evento de `trace` emitido no turno em que o resumo foi refeito com sucesso.
- **HistoryWindow**: Recorte efetivo do turno: resumo (se houver) + overflow + janela recente.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste com até 8 mensagens gravadas, o copiloto recebe essas mensagens por extenso e nenhum resumo é gerado.
- **SC-002**: No primeiro turno em que 8 mensagens já saíram da janela recente, o contexto contém um resumo persistido de cerca de 150 tokens e as 8 mensagens recentes; uma decisão plantada nesse lote permanece recuperável no texto do resumo de teste.
- **SC-003**: Em 100% dos turnos de teste com 1 a 7 mensagens novas fora da janela após um resumo, o sumarizador não é chamado e o texto persistido não muda.
- **SC-004**: No turno em que o lote seguinte de 8 se completa, o resumo persistido é substituído uma única vez pela mescla do resumo anterior com esse lote.
- **SC-005**: Em 100% dos turnos de teste em que o resumo é refeito com sucesso, o cliente vê o evento `summarize` no `trace`; nos demais turnos bem-sucedidos, esse evento não aparece.
- **SC-006**: Depois de reiniciar o processo no mesmo arquivo de dados, 100% dos resumos gravados continuam disponíveis na conversa de origem e ausentes nas demais.
- **SC-007**: A suíte da poda passa sem rede do provedor de linguagem.

## Assumptions

- A janela recente desta feature é 8 mensagens, conforme o pedido. Isso altera o teto de 12 da 008 somente no contexto do chat; o store continua guardando o histórico completo.
- A janela e o lote contam mensagens gravadas (pares plantonista/copiloto), não turnos. Oito mensagens equivalem a quatro turnos completos.
- “8 novas saem da janela” significa um lote de 8 mensagens ainda não cobertas pelo cursor do resumo, não 8 turnos e não uma mensagem a cada pedido.
- O overflow de 1 a 7 mensagens fica no contexto por extenso até o lote fechar. Sem isso, o plantão perderia o intervalo entre dois resumos.
- A sumarização ocorre no caminho do turno, antes da estratégia, para o resumo novo já entrar no contexto daquele pedido. Isso difere do refletor de aprendizado, que roda depois da resposta.
- O alvo de ~150 tokens usa `floor(chars/4)`, a mesma estimativa da 011. O aceite de tamanho no teste fake verifica o texto devolvido pelo dublê; o modelo remoto é orientado ao mesmo alvo.
- Decisões, fatos e pendências são o conteúdo obrigatório do resumo. Cumprimentos, rodeios e repetição de listagens longas podem sair.
- A mescla produz um único texto de cerca de 150 tokens. O resumo não cresce somando 150 tokens a cada lote.
- `conversation_summaries` guarda o resumo corrente e o cursor; não é exigido histórico de versões do resumo.
- O evento `summarize` entra no `trace` HTTP do turno. O conteúdo do evento identifica que o resumo foi refeito; o formato exato fica para o plano.
- `historyMessages` conta só mensagens por extenso, para continuar comparável à 008/011. O resumo aparece no texto de `contextBreakdown.history`.
- Persistência do resumo usa o mesmo arquivo `OPSPILOT_DB` da conversa. Testes do armazenamento usam `:memory:`.
- Em produção o sumarizador pode usar o modelo de linguagem; os testes injetam um fake determinístico, como a estratégia fake do chat.
- Falha do sumarizador não derruba o plantão: o turno responde com o contexto ainda não podado daquele lote.
- Arena, bench e MCP ficam fora de escopo.
- Não há autenticação nova.