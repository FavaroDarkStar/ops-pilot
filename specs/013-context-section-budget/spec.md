# Feature Specification: Orçamento de Contexto por Seção

**Feature Branch**: `013-context-section-budget`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "ContextBuilder com orçamento por seção: src/context/context-builder.ts monta o prompt de TODAS as estrategias com teto por seçÃo via env CONTEXT_BUDGET_*: system e mensagem intocaveis, resumo 200, janela 1200 (corta as mais antigas), memorias 300 (corta menor scrote). Teste: tetos baixos cortam na ordem certa"

**Depends on**: `004-chat-api` (`POST /chat`, estratégias `react`, `plan-and-execute` e `reflect`), `008-persistent-conversation` (histórico da conversa), `009-semantic-memory` (recall com `score`), `011-context-token-metrics` (`estimateTokens` / `floor(chars/4)`, `contextBreakdown`), `012-history-summarization` (resumo, janela recente de 8, overflow por extenso).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Recebe um Prompt Montado com Teto por Seção (Priority: P1)

Um plantonista envia um turno. Antes de qualquer estratégia raciocinar, o copiloto monta um único prompt com as seções do plantão: instruções de sistema, memórias recuperadas, resumo da conversa, janela de mensagens e o pedido atual. Cada seção orçável respeita um teto de tokens. O sistema e o pedido atual entram inteiros. O resumo cabe no teto de 200. A janela cabe em 1200, perdendo primeiro as mensagens mais antigas. As memórias cabem em 300, perdendo primeiro as de menor pontuação. Todas as estratégias recebem esse mesmo tipo de prompt montado.

**Why this priority**: Sem um montador único com teto por seção, o contexto cresce sem regra comum e cada estratégia vê um recorte diferente. O valor desta feature é entregar ao plantão um prompt previsível, curto o bastante e igual para todas as estratégias.

**Independent Test**: Com seções de tamanho conhecido, montar o prompt e assertar que sistema e pedido atual permanecem intactos, que resumo, janela e memórias não ultrapassam os tetos padrão, e que o texto montado é o input entregue a cada estratégia.

**Acceptance Scenarios**:

1. **Given** um turno com sistema, memórias, resumo, janela e pedido atual abaixo dos tetos, **When** o prompt é montado, **Then** todas as seções entram por inteiro e o pedido atual permanece no final.
2. **Given** o mesmo conjunto de seções, **When** o turno usa `react`, `plan-and-execute` ou `reflect`, **Then** cada estratégia recebe o prompt montado pelo mesmo montador, com as mesmas regras de teto.
3. **Given** um turno sem memórias, sem resumo ou sem histórico, **When** o prompt é montado, **Then** a seção ausente não aparece e as demais continuam sujeitas aos tetos.

---

### User Story 2 — Tetos Baixos Cortam na Ordem Certa (Priority: P2)

Quem opera o laboratório baixa os tetos. O montador corta só o que precisa, na ordem definida: na janela, saem primeiro as mensagens mais antigas e permanecem as mais recentes; nas memórias, saem primeiro as de menor pontuação e permanecem as mais relevantes. Sistema e pedido atual não são cortados, mesmo com teto baixo. O resumo, se passar do teto, é reduzido até caber.

**Why this priority**: O pedido exige o teste “tetos baixos cortam na ordem certa”. Sem essa ordem, um teto baixo poderia apagar o pedido atual, o fato mais relevante ou a mensagem mais recente do plantão.

**Independent Test**: Montar um prompt com tetos artificialmente baixos e assertar: sistema e pedido atual intactos; janela sem as mensagens mais antigas e com as mais recentes; memórias sem as de menor pontuação e com as de maior pontuação; resumo dentro do teto.

**Acceptance Scenarios**:

1. **Given** uma janela cujo tamanho estimado passa do teto, **When** o prompt é montado, **Then** as mensagens mais antigas saem primeiro e as mais recentes permanecem, até a janela caber no teto ou restar só a mensagem mais recente.
2. **Given** memórias cuja soma estimada passa do teto, **When** o prompt é montado, **Then** as de menor pontuação saem primeiro e as de maior pontuação permanecem, até as memórias caberem no teto ou restar só a de maior pontuação.
3. **Given** sistema e pedido atual maiores que qualquer teto configurado, **When** o prompt é montado, **Then** os dois entram por inteiro, sem corte.
4. **Given** um resumo maior que o teto, **When** o prompt é montado, **Then** o texto do resumo é reduzido até caber no teto e o início do resumo é preservado.

---

### User Story 3 — Operador Ajusta os Tetos por Ambiente (Priority: P3)

Quem sobe o OpsPilot altera os tetos pelas variáveis `CONTEXT_BUDGET_*`, sem mudar código. Ausência da variável usa o padrão: resumo 200, janela 1200, memórias 300. Sistema e pedido atual continuam intocáveis. O `200` do chat passa a refletir, no `contextBreakdown`, só o texto que de fato entrou depois dos cortes.

**Why this priority**: O teto por seção só é operável se o laboratório puder baixar ou subir o orçamento pelo ambiente e ver o efeito no contexto medido.

**Independent Test**: Montar o mesmo conjunto de seções com tetos padrão e com tetos baixos vindos do ambiente; assertar que o segundo prompt é o recorte do primeiro segundo as regras de corte, e que o breakdown do `/chat` estima o texto efetivamente injetado.

**Acceptance Scenarios**:

1. **Given** nenhuma variável `CONTEXT_BUDGET_*` definida, **When** o prompt é montado, **Then** valem os tetos padrão: resumo 200, janela 1200, memórias 300.
2. **Given** tetos menores definidos no ambiente, **When** o prompt é montado, **Then** os cortes usam esses tetos, não os padrões.
3. **Given** um turno de `POST /chat` em que janela ou memórias foram cortadas, **When** o cliente recebe `200`, **Then** `contextBreakdown.history` e `contextBreakdown.memories` estimam só o texto que entrou no prompt depois do corte, e `historyMessages` conta só as mensagens da janela que permaneceram.

---

### User Story 4 — Desenvolvedor Valida os Cortes Sem Rede de Modelo (Priority: P4)

Quem desenvolve a feature exercita o montador, os tetos padrão, os tetos baixos, a ordem de corte da janela, a ordem de corte das memórias e a intocabilidade de sistema e pedido atual com testes determinísticos. A suíte não depende do provedor remoto. A integração de `/chat` usa estratégia fake.

**Why this priority**: O pedido exige o teste de tetos baixos; o princípio do projeto é teste junto da lógica.

**Independent Test**: Rodar os testes do montador com tetos baixos e a integração de `/chat` com estratégia fake; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** seções de tamanho e pontuação conhecidos e tetos baixos, **When** os testes do montador rodam, **Then** passam sem rede e comprovam a ordem de corte de cada seção.
2. **Given** o servidor de chat com estratégia fake, **When** os testes cobrem prompt montado, tetos padrão, tetos baixos e breakdown após o corte, **Then** passam sem rede do provedor.
3. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- Seção vazia (sem memórias, sem resumo, sem janela): a seção não entra no prompt; o teto dessa seção não se aplica.
- Seção abaixo do teto: nada é cortado nessa seção.
- Janela exatamente no teto: nenhuma mensagem sai.
- Memórias exatamente no teto: nenhum fato sai.
- Uma única mensagem da janela maior que o teto: essa mensagem permanece; a janela não fica vazia se havia pelo menos uma mensagem.
- Um único fato de memória maior que o teto: esse fato permanece se for o de maior pontuação restante; as de menor pontuação já terão saído.
- Empate de pontuação entre memórias: sai primeiro a de menor pontuação; no empate, sai a mais antiga; se ainda empatar, sai a de identificador menor, para o corte ser determinístico.
- Resumo maior que o teto: o texto é truncado pelo início até a estimativa caber no teto; o rótulo da seção conta no teto.
- Sistema maior que qualquer teto: permanece inteiro.
- Pedido atual maior que qualquer teto: permanece inteiro.
- Primeiro turno sem histórico, sem resumo e sem memória: o input da estratégia continua sendo o pedido atual; sistema, se houver, permanece intocável.
- Overflow de 1 a 7 mensagens ainda não resumidas: entra na seção janela, junto da janela recente; se o teto da janela estourar, essas mensagens mais antigas saem primeiro.
- Variável `CONTEXT_BUDGET_*` ausente: usa o padrão daquela seção.
- Variável `CONTEXT_BUDGET_*` vazia, não numérica, negativa ou não inteira: usa o padrão daquela seção; o turno não falha.
- Teto `0` numa seção orçável: a seção é omitida, salvo a regra de preservar a mensagem mais recente da janela e o fato de maior pontuação quando forem o último item restante.
- Arena, bench e MCP: fora do contrato HTTP desta feature; o montador é a fonte do prompt das estratégias do chat.
- Timeout (`504`) ou erro da estratégia: o turno não é gravado; os cortes valem só para o prompt daquele pedido.
- Validação, conversa inexistente ou estratégia desconhecida: a estratégia não roda; o montador não é exercido naquele pedido.
- Orçamento global único somando todas as seções, alerta de limite e recusa do turno por estouro: fora de escopo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer, em `src/context/context-builder.ts`, o montador de prompt usado por todas as estratégias do chat (`react`, `plan-and-execute` e `reflect`). Nenhuma dessas estratégias MUST receber um prompt de turno montado por outro caminho.
- **FR-002**: O montador MUST compor o prompt com as seções sistema, memórias, resumo, janela e pedido atual, nessa ordem de leitura quando a seção existir. Seção ausente MUST ser omitida.
- **FR-003**: Os tetos das seções orçáveis MUST vir das variáveis de ambiente `CONTEXT_BUDGET_*`. Os padrões MUST ser: resumo 200, janela 1200, memórias 300. A unidade do teto MUST ser a estimativa já usada no projeto (`floor(chars/4)`).
- **FR-004**: A seção sistema MUST ser intocável: o montador MUST NOT cortar, truncar nem omitir o texto de sistema por causa de teto.
- **FR-005**: A seção pedido atual MUST ser intocável: o montador MUST NOT cortar, truncar nem omitir a mensagem do plantonista por causa de teto.
- **FR-006**: A seção resumo MUST caber no teto de resumo. Se o texto estimado passar do teto, o montador MUST reduzir o resumo até caber, preservando o início do texto.
- **FR-007**: A seção janela MUST caber no teto de janela. Se o tamanho estimado passar do teto, o montador MUST remover mensagens da mais antiga para a mais recente até caber. A janela inclui o overflow ainda não resumido e a janela recente de 8.
- **FR-008**: A seção memórias MUST caber no teto de memórias. Se o tamanho estimado passar do teto, o montador MUST remover fatos da menor pontuação para a maior até caber.
- **FR-009**: Os cortes MUST ser independentes por seção. Estourar o teto da janela MUST NOT cortar memórias, resumo, sistema ou pedido atual; o mesmo vale para as demais seções orçáveis.
- **FR-010**: Rótulos de seção (`Memórias relevantes:`, `Resumo da conversa:`, `Histórico da conversa:`, `Pedido atual:`) MUST contar no tamanho estimado da seção correspondente, como já ocorre no `contextBreakdown`.
- **FR-011**: Variável `CONTEXT_BUDGET_*` ausente, vazia, não numérica, negativa ou não inteira MUST cair no padrão daquela seção, sem falhar o turno.
- **FR-012**: Depois do corte, `contextBreakdown.history` MUST estimar o resumo e a janela efetivamente injetados; `contextBreakdown.memories` MUST estimar as memórias efetivamente injetadas; `contextBreakdown.currentMessage` MUST estimar o pedido atual intocado. `historyMessages` MUST contar só as mensagens da janela que permaneceram no prompt.
- **FR-013**: O montador MUST NOT alterar o registry de estratégias nem o contrato `run(input: string)`. O prompt montado e já orçado entra pelo input da estratégia.
- **FR-014**: Testes MUST cobrir tetos padrão, tetos baixos, ordem de corte da janela (mais antigas primeiro), ordem de corte das memórias (menor pontuação primeiro), intocabilidade de sistema e pedido atual, redução do resumo, independência entre seções, fallback de variável inválida e reflexo do corte no `contextBreakdown` e em `historyMessages`. A integração MUST usar estratégia fake, sem rede do provedor de linguagem.
- **FR-015**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **ContextSection**: Uma parte do prompt do turno. Tipos: sistema, memórias, resumo, janela, pedido atual.
- **SectionBudget**: Teto de tokens estimados de uma seção orçável. Atributos: nome da seção, valor do teto, origem (padrão ou `CONTEXT_BUDGET_*`).
- **AssembledPrompt**: Texto final entregue à estratégia depois de aplicar os tetos. Inclui só as seções presentes e já cortadas.
- **WindowCut**: Recorte da janela depois de remover as mensagens mais antigas até caber no teto.
- **MemoryCut**: Recorte das memórias depois de remover os fatos de menor pontuação até caber no teto.
- **UntouchableSection**: Seção que entra por inteiro, independentemente de teto: sistema e pedido atual.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste com seções abaixo dos tetos padrão, o prompt contém sistema, memórias, resumo, janela e pedido atual por inteiro, quando essas seções existem.
- **SC-002**: Em 100% dos turnos de teste, `react`, `plan-and-execute` e `reflect` recebem o prompt produzido pelo mesmo montador, com as mesmas regras de teto.
- **SC-003**: Com teto de janela baixo, 100% dos casos de teste removem primeiro as mensagens mais antigas e preservam as mais recentes.
- **SC-004**: Com teto de memórias baixo, 100% dos casos de teste removem primeiro os fatos de menor pontuação e preservam os de maior pontuação.
- **SC-005**: Em 100% dos casos de teste com tetos baixos, sistema e pedido atual permanecem idênticos ao texto original.
- **SC-006**: Em 100% dos casos de teste com resumo acima do teto, o resumo injetado cabe no teto e conserva o início do texto original.
- **SC-007**: Sem `CONTEXT_BUDGET_*`, 100% das montagens de teste usam resumo 200, janela 1200 e memórias 300; com tetos definidos no ambiente, 100% usam esses valores.
- **SC-008**: Em 100% dos turnos de `/chat` de teste em que houve corte, o breakdown e `historyMessages` refletem só o que entrou no prompt.
- **SC-009**: A suíte do orçamento por seção passa sem rede do provedor de linguagem.

## Assumptions

- O caminho pedido é `src/context/context-builder.ts`. O montador substitui a composição hoje feita na borda do chat e passa a ser a única origem do prompt das estratégias.
- “TODAS as estratégias” significa `react`, `plan-and-execute` e as variantes `reflect` servidas pelo chat. Arena, bench e MCP ficam fora de escopo, como nas features 011 e 012.
- Os nomes completos das variáveis seguem o prefixo pedido: `CONTEXT_BUDGET_SUMMARY`, `CONTEXT_BUDGET_WINDOW` e `CONTEXT_BUDGET_MEMORIES`. Sistema e pedido atual não têm teto efetivo, porque são intocáveis.
- Os números 200, 1200 e 300 são tokens estimados por `floor(chars/4)`, a mesma regra da 011. Não são caracteres nem tokens reais do provedor.
- A seção janela é o bloco de mensagens por extenso (overflow ainda não resumido + janela recente de 8). O resumo é seção própria, com teto próprio, e deixa de disputar o mesmo orçamento da janela.
- Cortar a janela remove mensagens inteiras, da mais antiga para a mais recente. Não se parte o texto de uma mensagem no meio.
- Cortar memórias remove fatos inteiros, da menor pontuação para a maior. A pontuação é o `score` já devolvido pelo recall.
- Se o último item restante de uma seção orçável ainda passar do teto, esse item permanece, para a janela não perder a mensagem mais recente e as memórias não perderem o fato mais relevante. O teto `0` omite a seção, com a mesma preservação do último item quando a seção não estava vazia.
- O resumo é um único texto; acima do teto, reduz-se o texto pelo fim, preservando o início, onde estão decisões e fatos já condensados.
- Sistema, neste recorte, é o texto de instruções que o montador recebe para o turno. Se a estratégia não fornecer texto de sistema ao montador, a seção sistema fica ausente e nada é inventado. As instruções internas que a estratégia já envia ao modelo continuam intocáveis e fora do corte.
- Variável inválida cai no padrão para o laboratório não derrubar o plantão por um valor mal digitado no ambiente.
- `contextBreakdown` e `historyMessages` passam a descrever o prompt depois do corte, para a medição da 011 continuar fiel ao que a estratégia recebeu.
- Não há orçamento global que some todas as seções. Cada teto vale só para a sua seção.
- Persistência, janela de 8, lote de resumo e recall top-3 permanecem os das features 008, 009 e 012. Esta feature só orça o que já foi selecionado para o prompt.
- Não há autenticação nova.
