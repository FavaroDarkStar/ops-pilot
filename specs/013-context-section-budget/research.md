# Research: Orçamento de Contexto por Seção

**Phase 0 output for** `specs/013-context-section-budget/plan.md`

---

## Contexto

O `POST /chat` seleciona a janela 012, o resumo persistido e o recall 009, depois chama `composeContextSources` em `src/http/compose-input.ts`. Esse texto vira `strategy.run(input)` para qualquer estratégia. A spec 013 exige um montador único em `src/context/context-builder.ts` com teto por seção.

Não restou `NEEDS CLARIFICATION` no Technical Context. Stack, `estimateTokens`, `composeContextSources`, janela 8 e `RecallHit.score` já existem.

---

## Decisão 1: Montador único em `src/context/context-builder.ts`

**Decisão**: `buildContext(input)` é a única função que monta o prompt das estratégias do chat. `runChat` chama `buildContext`. `composeContextSources` / `composeStrategyInput` passam a delegar ao montador, para os testes 011/012 que importam a composição antiga continuarem compilando, sem um segundo algoritmo de montagem.

Entrada:

- `system?: string | null`
- `memories: RecallHit[]`
- `summary: string | null`
- `window: ConversationMessage[]` (overflow + janela recente já selecionados pela 012)
- `message: string`
- `budgets?: ContextBudgets` (testes injetam; produção lê o ambiente)

Saída: `AssembledPrompt` com `input`, textos das seções já cortadas, `historyMessages` e os hits/mensagens que permaneceram.

**Rationale**: FR-001, FR-013. Pedido: `src/context/context-builder.ts` monta o prompt de TODAS as estratégias.

**Alternatives considered**:

- Deixar a composição em `src/http/compose-input.ts` e só aplicar tetos lá — contradiz o caminho pedido.
- Cada estratégia montar o próprio prompt — quebra o registry e o `run(string)`.
- Apagar `compose-input.ts` de imediato — possível, mas a delegação preserva os testes 011 sem segundo montador.

---

## Decisão 2: Ordem das seções e primeiro turno cru

**Decisão**: Quando houver qualquer seção além do pedido cru, o prompt segue:

1. sistema (se o texto existir)
2. memórias (`Memórias relevantes:`)
3. resumo (`Resumo da conversa:`)
4. janela (`Histórico da conversa:`)
5. pedido atual (`Pedido atual:`)

Seção ausente é omitida. Primeiro turno sem sistema, sem memórias, sem resumo e sem janela: `input` continua sendo o pedido cru, como 008/011/012. `currentMessage` nesse caso estima o pedido cru.

HTTP de produção **não** inventa texto de sistema: `runChat` passa `system` ausente. As instruções internas de Plan-and-Execute e do crítico continuam dentro da estratégia, intocáveis e fora deste corte. Testes do montador passam `system` explícito para provar a intocabilidade.

**Rationale**: FR-002, FR-004, Assumptions da spec. Compatibilidade com o breakdown 011 do primeiro turno (`currentMessage = estimateTokens(message)`).

**Alternatives considered**:

- Sempre prefixar um system prompt novo do copiloto — a spec diz que nada é inventado se a estratégia não fornecer sistema.
- Mudar o primeiro turno para `Pedido atual:` — quebraria 011 sem necessidade.

---

## Decisão 3: Tetos `CONTEXT_BUDGET_*` e unidade `floor(chars/4)`

**Decisão**:

| Variável | Padrão | Seção |
|----------|--------|--------|
| `CONTEXT_BUDGET_SUMMARY` | 200 | resumo |
| `CONTEXT_BUDGET_WINDOW` | 1200 | janela |
| `CONTEXT_BUDGET_MEMORIES` | 300 | memórias |

`readContextBudgets(env)` aceita só inteiro `>= 0`. Ausente, vazio, não numérico, negativo ou não inteiro → padrão daquela seção. Sistema e pedido atual não têm variável efetiva.

A unidade é `estimateTokens` (`floor(chars/4)`). Rótulos da seção entram na conta, como no `contextBreakdown` 011.

`.env.example` documenta as três variáveis com os padrões. O código lê `process.env`, nunca o arquivo `.env`.

**Rationale**: FR-003, FR-010, FR-011. Pedido: teto por seção via `CONTEXT_BUDGET_*`.

**Alternatives considered**:

- Teto em caracteres — a 011 já mediu contexto em tokens estimados.
- Falhar o boot se a variável for inválida — a spec manda cair no padrão e não derrubar o plantão.
- Orçamento global somando seções — fora de escopo.

---

## Decisão 4: Algoritmo de corte por seção

**Decisão**: Cortes independentes. Um teto estourado não mexe nas outras seções.

**Janela** (`WindowCut`):

- Texto = rótulo + linhas `role: content` das mensagens em ordem cronológica.
- Enquanto `estimateTokens(texto) > teto` e restar mais de uma mensagem, remover a mais antiga.
- Se restar uma mensagem e ainda passar do teto, essa mensagem permanece.
- Teto `0`: a seção é omitida, salvo a preservação da mensagem mais recente quando a janela não estava vazia.

**Memórias** (`MemoryCut`):

- Ordenar para corte: menor `score` primeiro; empate → `createdAt` mais antigo; empate → `id` menor.
- Remover nessa ordem enquanto o texto (rótulo + linhas `- [id] fact`) passar do teto e restar mais de um fato.
- O último fato (maior pontuação restante) permanece mesmo acima do teto.
- Teto `0`: omite a seção, salvo o fato de maior pontuação se havia recall.

**Resumo**:

- Texto = `Resumo da conversa:\n` + corpo.
- Se passar do teto, truncar o corpo pelo fim, caractere a caractere, até caber ou o corpo esvaziar.
- Se só o rótulo já passar do teto, ou teto `0`, omitir a seção resumo.
- Preservar o início do corpo.

**Sistema e pedido atual**: copiados por inteiro. Sem truncar, mesmo acima de qualquer teto.

**Rationale**: FR-004–FR-009, edge cases da spec, teste “tetos baixos cortam na ordem certa”.

**Alternatives considered**:

- Partir mensagem ou fato no meio — a spec pede itens inteiros na janela e nas memórias.
- Esvaziar a janela se a última mensagem passar do teto — o plantão perderia o turno mais recente.
- Truncar o resumo pelo início — perderia decisões condensadas no começo.

---

## Decisão 5: Métricas depois do corte

**Decisão**: `runChat` usa o `AssembledPrompt` devolvido pelo montador:

- `historyMessages` = quantidade de mensagens da janela que permaneceram
- `contextBreakdown.history` = `estimateTokens` do texto de resumo cortado + janela cortada (concatenados como hoje na fonte `history`)
- `contextBreakdown.memories` = `estimateTokens` do bloco de memórias cortado
- `contextBreakdown.currentMessage` = estimativa do pedido (cru no primeiro turno; com rótulo quando o prompt é composto)

Seleção 012 (janela 8, overflow, lote) acontece **antes** do montador. O teto 1200 só recorta o que a 012 já escolheu para ir por extenso.

**Rationale**: FR-012. A medição 011 continua fiel ao que a estratégia recebeu.

**Alternatives considered**:

- Breakdown sobre o texto pré-corte — mentiria o contexto injetado.
- Nova fonte `contextBreakdown.summary` — 012 já colocou o resumo em `history`.

---

## Decisão 6: Todas as estratégias pelo mesmo `runChat`

**Decisão**: `react`, `plan-and-execute` e `reflect` continuam recebendo só `run(input: string)`. O registry não muda. Como o HTTP resolve a estratégia e chama `runChat`, as três vêem o mesmo montador. Testes HTTP cobrem pelo menos `react` e um segundo nome de estratégia com fake, assertando o mesmo input montado.

Arena, bench e MCP seguem com input cru, fora de escopo.

**Rationale**: FR-001, FR-013, SC-002. Assumptions: “TODAS as estratégias” = as do chat.

**Alternatives considered**:

- Montar o prompt dentro de cada estratégia — duplicaria tetos e quebraria fakes HTTP.
- Aplicar o montador também na arena — fora de escopo da spec.

---

## Decisão 7: Testes de tetos baixos

**Decisão**: `src/context/context-builder.test.ts` é o aceite principal da ordem de corte:

- tetos padrão não cortam seções pequenas
- janela baixa: mensagens antigas somem, recentes ficam
- memórias baixas: menor `score` some, maior fica
- sistema e pedido longos permanecem idênticos
- resumo longo cabe no teto e conserva o prefixo
- cortes independentes
- `readContextBudgets` com env ausente / inválido / válido

HTTP: estratégia fake; `CONTEXT_BUDGET_*` baixos no processo de teste (restaurar depois); assertar input da fake, `historyMessages` e `contextBreakdown`. Sem LLM remoto.

**Rationale**: FR-014, US2, US4, pedido “Teste: tetos baixos cortam na ordem certa”.

**Alternatives considered**:

- Só teste HTTP — a ordem de corte fica mais clara no montador puro.
- Teste com OpenRouter — a suíte não pode depender de rede.
