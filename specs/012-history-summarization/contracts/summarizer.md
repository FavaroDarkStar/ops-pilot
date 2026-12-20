# Contract: SummarizeFn

**Phase 1 output for** `specs/012-history-summarization/plan.md`

Função injetável que produz o texto do resumo. Sem persistência.

---

## Interface

```typescript
type SummarizeFn = (input: {
  previousSummary: string | null;
  batch: ConversationMessage[];
}) => Promise<string>;
```

Campos: [data-model.md](../data-model.md) (`SummarizeInput.previousSummary`, `SummarizeInput.batch`, `ConversationSummary.summary`, `SummaryTarget.tokens`, `PruneBatch.messages`).

---

## Semântica

| Caso | Resultado |
|------|-----------|
| Primeiro lote | `previousSummary = null`; resume só o `batch` |
| Lotes seguintes | Mescla `previousSummary` com o `batch`; um único texto novo |
| Sucesso | String com trim `min(1)`; alvo ~150 tokens (`SummaryTarget.tokens`) |
| Texto vazio / throw | Falha; `runChat` aplica FR-013 (não persiste, não emite `summarize`) |

O prompt de produção pede preservação de decisões, fatos e pendências. Cumprimentos e rodeios podem sair.

---

## Implementações

| Função | Uso |
|--------|-----|
| `createLlmSummarizer(modelFactory)` | Produção; `createModel()`; saída validada com zod |
| Fake de teste | Conta invocações; registra `previousSummary` e `batch`; devolve texto determinístico |

---

## Constantes de poda (puro)

Módulo `src/context/prune.ts`:

| Nome | Valor |
|------|--------|
| `RECENT_WINDOW` | `8` (`RecentWindow.limit`) |
| `PRUNE_BATCH` | `8` (`PruneBatch.size`) |
| `SUMMARY_TOKEN_TARGET` | `150` (`SummaryTarget.tokens`) |

`selectHistoryWindow(messages, coveredCount)` devolve `recent`, `overflow` e `batch | null` conforme [data-model.md](../data-model.md).

---

## Fora deste contrato

- Persistência (`ConversationSummaryStore`)
- Evento `summarize` (borda HTTP)
- Registry de estratégias
