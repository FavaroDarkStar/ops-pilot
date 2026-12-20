# Data Model: Orçamento de Contexto por Seção

**Phase 1 output for** `specs/013-context-section-budget/plan.md`

Estende o modelo 011 (`ContextSource`, `ChatMetrics`) e o 012 (`HistoryWindow`). Não cria tabela SQLite.

---

## Entities

### ContextSection

Uma parte do prompt do turno.

| Field | Type | Constraints |
|-------|------|-------------|
| `kind` | `"system" \| "memories" \| "summary" \| "window" \| "currentMessage"` | Enum fechado (`ContextSection.kind`) |
| `text` | `string` | Texto da seção já cortada, com rótulo quando a seção composta existir (`ContextSection.text`); ausente → `""` |
| `untouchable` | `boolean` | `true` só para `system` e `currentMessage` (`ContextSection.untouchable`) |

**Rótulos** (contam no tamanho da seção):

- memórias: `Memórias relevantes:`
- resumo: `Resumo da conversa:`
- janela: `Histórico da conversa:`
- pedido atual composto: `Pedido atual:`

Sistema não ganha rótulo novo obrigatório: o texto recebido entra como está.

---

### SectionBudget

Teto de tokens estimados de uma seção orçável.

| Field | Type | Constraints |
|-------|------|-------------|
| `section` | `"summary" \| "window" \| "memories"` | Só seções orçáveis (`SectionBudget.section`) |
| `limit` | `number` | Inteiro `>= 0` (`SectionBudget.limit`) |
| `source` | `"default" \| "env"` | `default` se a variável faltou ou era inválida (`SectionBudget.source`) |
| `envName` | `string` | `CONTEXT_BUDGET_SUMMARY` \| `CONTEXT_BUDGET_WINDOW` \| `CONTEXT_BUDGET_MEMORIES` (`SectionBudget.envName`) |

**Padrões** (`SectionBudget.limit` quando `source = default`):

| section | limit |
|---------|-------|
| `summary` | `200` |
| `window` | `1200` |
| `memories` | `300` |

Unidade: `estimateTokens` = `floor(chars/4)`.

---

### ContextBudgets

Conjunto dos três tetos do turno.

| Field | Type | Constraints |
|-------|------|-------------|
| `summary` | `SectionBudget` | `section = summary` (`ContextBudgets.summary`) |
| `window` | `SectionBudget` | `section = window` (`ContextBudgets.window`) |
| `memories` | `SectionBudget` | `section = memories` (`ContextBudgets.memories`) |

---

### UntouchableSection

| Field | Type | Constraints |
|-------|------|-------------|
| `kind` | `"system" \| "currentMessage"` | (`UntouchableSection.kind`) |
| `text` | `string` | Idêntico ao texto de entrada (`UntouchableSection.text`); nunca truncado |

---

### WindowCut

Recorte da janela depois do teto.

| Field | Type | Constraints |
|-------|------|-------------|
| `messages` | `ConversationMessage[]` | Sufixo cronológico das mensagens de entrada (`WindowCut.messages`); as mais antigas saem primeiro |
| `text` | `string` | Bloco `Histórico da conversa:` das mensagens restantes, ou `""` (`WindowCut.text`) |
| `historyMessages` | `number` | `WindowCut.messages.length` (`WindowCut.historyMessages`) |

**Regras**:

- Entrada = `HistoryWindow.verbatim` da 012 (overflow + janela recente).
- Enquanto `estimateTokens(text) > ContextBudgets.window.limit` e `messages.length > 1`, remove a mais antiga.
- Última mensagem permanece mesmo acima do teto. Teto `0` omite a seção só se a janela de entrada estava vazia; se havia mensagens, a mais recente permanece.
- Não parte o texto de uma mensagem.

---

### MemoryCut

Recorte das memórias depois do teto.

| Field | Type | Constraints |
|-------|------|-------------|
| `hits` | `RecallHit[]` | Fatos que permaneceram (`MemoryCut.hits`); menor `RecallHit.score` sai primeiro |
| `text` | `string` | Bloco `Memórias relevantes:` dos hits restantes, ou `""` (`MemoryCut.text`) |

**Regras de desempate ao remover**: menor `score`; depois `createdAt` mais antigo; depois `id` menor.

**Regras de teto**: análogas à janela — remove até caber ou restar um fato; o de maior pontuação restante permanece mesmo acima do teto.

---

### SummaryCut

| Field | Type | Constraints |
|-------|------|-------------|
| `text` | `string` | Bloco `Resumo da conversa:` já truncado, ou `""` (`SummaryCut.text`) |
| `body` | `string` | Corpo do resumo; prefixo do original (`SummaryCut.body`) |

Se `estimateTokens` do bloco passar de `ContextBudgets.summary.limit`, o corpo encolhe pelo fim. Teto `0` ou rótulo sozinho acima do teto → seção omitida.

---

### AssembledPrompt

Texto final entregue à estratégia.

| Field | Type | Constraints |
|-------|------|-------------|
| `input` | `string` | Prompt completo (`AssembledPrompt.input`) |
| `system` | `string` | `UntouchableSection.text` de sistema, ou `""` (`AssembledPrompt.system`) |
| `memories` | `string` | `MemoryCut.text` (`AssembledPrompt.memories`) |
| `summary` | `string` | `SummaryCut.text` (`AssembledPrompt.summary`) |
| `window` | `string` | `WindowCut.text` (`AssembledPrompt.window`) |
| `history` | `string` | `summary` e `window` concatenados com linha em branco, ou `""` (`AssembledPrompt.history`) — fonte 011/012 |
| `currentMessage` | `string` | Pedido cru no primeiro turno simples; senão `Pedido atual:` + mensagem (`AssembledPrompt.currentMessage`) |
| `historyMessages` | `number` | `WindowCut.historyMessages` (`AssembledPrompt.historyMessages`) |

**Ordem de `input` quando composto**: system, memories, summary, window, currentMessage. Seções vazias omitidas.

**Primeiro turno simples**: sem system, memories, summary e window → `input` = pedido cru.

---

### ContextBreakdown (extensão 011/012)

| Field | Type | Constraints |
|-------|------|-------------|
| `currentMessage` | `number` | `estimateTokens(AssembledPrompt.currentMessage)` (`ContextBreakdown.currentMessage`) |
| `history` | `number` | `estimateTokens(AssembledPrompt.history)` (`ContextBreakdown.history`) |
| `memories` | `number` | `estimateTokens(AssembledPrompt.memories)` (`ContextBreakdown.memories`) |

---

### ChatMetrics (extensão)

| Field | Type | Constraints |
|-------|------|-------------|
| `historyMessages` | `number` | `AssembledPrompt.historyMessages` (`ChatMetrics.historyMessages`); mensagens da janela **depois** do corte |

---

## Relationships

```text
HistoryWindow.verbatim (012) ──► WindowCut.messages
RecallHit[] (009) ─────────────► MemoryCut.hits
ConversationSummary.summary ───► SummaryCut.body
ContextBudgets ────────────────► WindowCut / MemoryCut / SummaryCut
UntouchableSection ────────────► AssembledPrompt.system / currentMessage
AssembledPrompt.input ─────────► ReasoningStrategy.run
AssembledPrompt ───────────────► ChatMetrics.historyMessages + ContextBreakdown
```

---

## State / turn transitions

```text
POST /chat
  ├─ body inválido ──────────────────────────► 400 (montador não roda)
  ├─ strategy desconhecida ──────────────────► 422
  ├─ conversationId inexistente ─────────────► 404
  ├─ janela 012 + resumo + recall
  ├─ readContextBudgets(process.env)
  ├─ buildContext(...)
  │     ├─ corta summary / window / memories cada um no próprio teto
  │     └─ system e currentMessage intactos
  ├─ strategy.run(AssembledPrompt.input)
  │     ├─ timeout / throw ─► 504/500 (turno não gravado)
  │     └─ ok ─► append; 200 com métricas pós-corte
```

---

## Validation rules (from spec)

- Tetos padrão 200 / 1200 / 300 (`SectionBudget.limit`).
- Variável inválida → padrão (`SectionBudget.source = default`).
- Sistema e pedido atual intocáveis (`UntouchableSection.text`).
- Janela remove as mais antigas (`WindowCut.messages`).
- Memórias removem o menor `score` (`MemoryCut.hits`).
- Cortes independentes por seção.
- `historyMessages` conta só a janela pós-corte (`ChatMetrics.historyMessages`).
- 400 / 404 / 422 não chamam o montador.

---

## Environment mapping

| Domain | Environment |
|--------|-------------|
| `ContextBudgets.summary.limit` | `CONTEXT_BUDGET_SUMMARY` |
| `ContextBudgets.window.limit` | `CONTEXT_BUDGET_WINDOW` |
| `ContextBudgets.memories.limit` | `CONTEXT_BUDGET_MEMORIES` |

Sem persistência nova. Sem DDL.
