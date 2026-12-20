# Research: Sumarização de Histórico

**Phase 0 output for** `specs/012-history-summarization/plan.md`

---

## Contexto

O `POST /chat` persiste a conversa e injeta `lastMessages(conversationId, 12)` no prompt (`HISTORY_WINDOW = 12`). A spec 012 reduz a janela recente para 8, resume em lote o que saiu dessa janela, persiste o resumo em `conversation_summaries` e injeta o resumo no contexto. O sumarizador só roda quando 8 mensagens novas saem da janela.

Não restou `NEEDS CLARIFICATION` no Technical Context. Stack, `ConversationStore`, `composeContextSources` e `estimateTokens` já existem.

---

## Decisão 1: Janela recente 8, lote 8, overflow por extenso

**Decisão**: Constantes em `src/context/prune.ts`:

- `RECENT_WINDOW = 8`
- `PRUNE_BATCH = 8`
- `SUMMARY_TOKEN_TARGET = 150`

`selectHistoryWindow(messages, coveredCount)` é função pura:

- `recent` = últimas `min(8, n)` mensagens
- mensagens ainda não cobertas e fora da janela recente = `messages.slice(coveredCount, max(coveredCount, n - 8))`
- se esse recorte tiver `>= 8` mensagens, `batch` = as 8 primeiras desse recorte; senão `overflow` = o recorte inteiro e `batch = null`

`HISTORY_WINDOW` em `run-chat.ts` passa a `8` (alias de `RECENT_WINDOW`).

**Rationale**: FR-001–FR-003, FR-008. Spec: janela e lote contam mensagens, não turnos. Overflow de 1–7 permanece no contexto.

**Alternatives considered**:

- Manter janela 12 e só resumir o que passar de 12 — contradiz o pedido de 8 mensagens recentes.
- Descartar overflow até o lote fechar — o plantão perderia o intervalo entre resumos.
- Resumir a cada mensagem que sai da janela — a spec proíbe refazer a cada request.

---

## Decisão 2: Cursor `coveredCount` e `listMessages`

**Decisão**: O cursor persistido é `coveredCount`: quantidade de mensagens já cobertas pelo resumo, na ordem cronológica. Sem resumo, `coveredCount = 0`. Cada lote bem-sucedido soma `8`.

`ConversationStore` ganha `listMessages(conversationId)` devolvendo todas as mensagens da conversa em ordem cronológica. `lastMessages` permanece. `ConversationMessage` não ganha `id` nesta feature: o cursor por contagem basta porque mensagens não são apagadas.

**Rationale**: FR-006, FR-010. `lastMessages(8)` não enxerga overflow nem o lote.

**Alternatives considered**:

- Cursor = `messages.id` do SQLite — exigiria expor `id` no domínio e inventar ids no store em memória.
- `lastMessages(n)` com `n` enorme — funciona, mas esconde a intenção de ler o histórico completo para a poda.

---

## Decisão 3: Store próprio `ConversationSummaryStore`

**Decisão**: Contrato separado:

- `get(conversationId): Promise<ConversationSummary | null>`
- `upsert(summary: ConversationSummary): Promise<void>`

Implementações: `SqliteConversationSummaryStore` e `MemoryConversationSummaryStore`. SQLite abre o mesmo `OPSPILOT_DB`, DDL idempotente da tabela `conversation_summaries` (`conversation_id` PK, `summary`, `covered_count`, `updated_at`). Sem FK para `conversations`: cada store já abre o próprio `DatabaseSync`, e `:memory:` não é compartilhado entre conexões. Isolamento continua por `conversation_id`.

**Rationale**: FR-006, FR-010, constitution (store atrás de interface; HTTP não fala com SQLite). O padrão de vários stores no mesmo arquivo já existe (`SqliteOpsStore`, `SqliteConversationStore`, `SqliteMemoryStore`).

**Alternatives considered**:

- Colocar `getSummary` / `upsertSummary` em `ConversationStore` — mistura dois agregados e infla o contrato 008.
- FK obrigatória — quebra o teste `:memory:` isolado do store de resumo.

---

## Decisão 4: Sumarizador injetável; LLM em produção; fake nos testes

**Decisão**:

```typescript
type SummarizeFn = (input: {
  previousSummary: string | null;
  batch: ConversationMessage[];
}) => Promise<string>;
```

Produção: `createLlmSummarizer(createModel)` em `src/context/summarizer.ts`. Prompt pede cerca de 150 tokens (`floor(chars/4)`), preservação de decisões, fatos e pendências, e mescla com o resumo anterior quando houver. Saída validada com zod (`summary` string `min(1)` após trim). Texto vazio ou falha → tratar como falha da spec (FR-013).

Testes: fake que registra `previousSummary` + `batch`, conta invocações e devolve texto determinístico de ~150 tokens contendo a decisão plantada.

O promptTokens da estratégia **não** soma a chamada do sumarizador: 011 mede o grafo do turno; o resumo é composição da borda.

**Rationale**: FR-004, FR-005, FR-016, pedido “com teste fake”. Validação zod na saída do LLM (constitution princípio 3).

**Alternatives considered**:

- Concatenar resumo anterior + lote sem LLM — a spec pede mescla, não concatenação.
- Falhar o `/chat` se o resumo passar de 150 tokens — o alvo é aproximado; o fake verifica o tamanho.
- Incluir usage do sumarizador em `promptTokens` — misturaria medição 011 com a poda.

---

## Decisão 5: Sumarizar antes da estratégia; persistir só após sucesso

**Decisão**: Em `runChat`, depois de `listMessages` e `get`:

1. Calcular a janela.
2. Se houver `batch`, chamar o sumarizador **antes** de `strategy.run`, para o resumo novo entrar no contexto daquele turno.
3. Se o sumarizador falhar, seguir com resumo anterior (se houver) e com overflow + lote por extenso.
4. Executar a estratégia com o contexto montado.
5. Só em sucesso: `append` do turno **e** `upsert` do resumo/cursor, se o lote foi resumido. Timeout/erro da estratégia não grava turno nem avança cursor.
6. Se o resumo foi persistido neste turno, prefixar `{ type: "summarize", content }` no `trace`.

**Rationale**: FR-003, FR-007, FR-009, FR-013, FR-014. Assumptions: sumarização no caminho do turno; falha não derruba o plantão.

**Alternatives considered**:

- Persistir o resumo antes da estratégia — timeout avançaria o cursor, contra FR-014.
- Sumarizar depois do `200` — o turno que fecha o lote não veria o resumo novo.
- Resumir depois de gravar o turno atual — o pedido atual ainda não deve entrar no lote.

---

## Decisão 6: Composição do contexto e métricas

**Decisão**: `composeContextSources(history, message, hits, summary?)`:

- Sem histórico, sem hits e sem resumo: input cru = pedido (008/009/011).
- Com resumo: bloco `Resumo da conversa:` + texto do resumo.
- Com mensagens por extenso: bloco `Histórico da conversa:` como hoje.
- `history` da fonte 011 passa a ser a concatenação do bloco de resumo (se houver) e do bloco de mensagens por extenso (se houver), para `contextBreakdown.history` cobrir o que o agente recebeu da conversa.
- `historyMessages` = quantidade de mensagens por extenso (overflow + janela recente). O resumo não incrementa.

`TraceEventType` ganha `"summarize"`. Conteúdo do evento: o texto do resumo persistido naquele turno.

**Rationale**: FR-007, FR-011, FR-012, FR-015.

**Alternatives considered**:

- Nova fonte `contextBreakdown.summary` — a spec manda o resumo entrar em `history`.
- Contar o resumo em `historyMessages` — a spec manda contar só mensagens por extenso.

---

## Decisão 7: Testes existentes da janela 12

**Decisão**: Testes 008/011 que fixam janela 12 e `historyMessages === 12` passam a refletir a poda 012:

- até 8 mensagens: todas por extenso, sem resumo
- 9–15: overflow + 8 recentes, sem chamar o sumarizador
- 16: primeiro lote; resumo + 8 recentes

`lastMessages(id, 12)` nos testes de store pode permanecer: o limite é argumento do chamador.

**Rationale**: FR-001 substitui o teto 12 no prompt do chat.

**Alternatives considered**:

- Manter os testes 008 intactos — ficariam vermelhos e contradiriam a spec 012.

---

## Decisão 8: Bootstrap HTTP

**Decisão**: `createApp` / `runChat` recebem `summaries: ConversationSummaryStore` e `summarize: SummarizeFn`. `src/index.ts` instancia `SqliteConversationSummaryStore` no mesmo `OPSPILOT_DB` e `createLlmSummarizer(createModel)`. Testes HTTP injetam `MemoryConversationSummaryStore` + fake. Arena, bench e MCP inalterados.

**Rationale**: FR-015, FR-016. Injeção no mesmo estilo de `conversations`, `memories` e `distill`.

**Alternatives considered**:

- Instanciar o store dentro de `runChat` — quebra injeção e testes.
- Sumarizador global — impede o fake.
