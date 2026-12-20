# Contract: Context builder

**Phase 1 output for** `specs/013-context-section-budget/plan.md`

Montador puro do prompt das estratégias do chat. Única origem do `input` de `run(string)` no `POST /chat`.

---

## `buildContext`

```typescript
buildContext(input: {
  system?: string | null;
  memories: RecallHit[];
  summary: string | null;
  window: ConversationMessage[];
  message: string;
  budgets?: ContextBudgets;
}): AssembledPrompt
```

| Campo de entrada | Origem no turno |
|------------------|-----------------|
| `system` | Opcional; HTTP de produção omite |
| `memories` | `MemoryStore.recall` quando há `userId`; senão `[]` |
| `summary` | Resumo vigente 012, ou `null` |
| `window` | `HistoryWindow.verbatim` (overflow + 8 recentes) |
| `message` | Pedido atual |
| `budgets` | Testes injetam; produção usa `readContextBudgets()` |

---

## Garantias

- `AssembledPrompt.system` e o texto do pedido em `currentMessage` são iguais à entrada (`UntouchableSection.text`).
- `estimateTokens(AssembledPrompt.summary)` cabe em `ContextBudgets.summary.limit`, ou a seção foi omitida / o corpo truncado conforme [data-model.md](../data-model.md).
- `WindowCut.messages` é sufixo de `window`; mensagens removidas são as mais antigas.
- `MemoryCut.hits` preserva os maiores `RecallHit.score`; removidos são os menores, com desempate de `createdAt` e `id`.
- Cortes de uma seção não alteram as outras.
- Sem system, memories, summary e window: `input` = `message` cru.
- Caso contrário, ordem: system, memories, summary, window, currentMessage.

Detalhe dos campos: [data-model.md](../data-model.md) `AssembledPrompt`, `WindowCut`, `MemoryCut`, `SummaryCut`.

---

## `composeContextSources` (compat)

`src/http/compose-input.ts` permanece exportando `composeContextSources` / `composeStrategyInput`, delegando a `buildContext`. Não pode existir um segundo algoritmo de corte.

---

## Fora deste contrato

- Seleção da janela 8 / lote de resumo (012)
- Recall top-3 (009)
- Prompts internos de planner, executor e crítico
- Arena, bench, MCP
