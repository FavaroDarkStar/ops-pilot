# Contract: POST /chat (orçamento de contexto por seção)

**Phase 1 output for** `specs/013-context-section-budget/plan.md`

Estende `specs/012-history-summarization/contracts/chat-http.md`. Request **não muda**. O `200` continua com `historyMessages` e `contextBreakdown`; os números passam a refletir o prompt **depois** do corte.

---

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/chat` |
| **Content-Type** | `application/json` |

---

## Request body

Inalterado em relação a 012.

---

## Responses

### 200 OK

```json
{
  "conversationId": "conv-1730000000000-ab12",
  "answer": "...",
  "trace": [{ "type": "answer", "content": "..." }],
  "metrics": {
    "llmCalls": 2,
    "latencyMs": 1234,
    "historyMessages": 6,
    "promptTokens": 840,
    "contextBreakdown": {
      "currentMessage": 12,
      "history": 90,
      "memories": 18
    }
  }
}
```

| Campo | Origem |
|-------|--------|
| `metrics.historyMessages` | `AssembledPrompt.historyMessages` — mensagens da janela que permaneceram após `CONTEXT_BUDGET_WINDOW` |
| `metrics.contextBreakdown.history` | `estimateTokens(AssembledPrompt.history)` — resumo cortado + janela cortada |
| `metrics.contextBreakdown.memories` | `estimateTokens(AssembledPrompt.memories)` — fatos que permaneceram |
| `metrics.contextBreakdown.currentMessage` | Pedido atual intocado |
| Demais campos | Inalterados em relação a 012 |

Com tetos padrão e seções pequenas, os valores coincidem com 012. Com teto baixo, `historyMessages` e o breakdown diminuem; o pedido atual não.

### 400 / 404 / 422 / 504 / 500

Inalterados. Montador não roda em 400/404/422. Timeout/erro da estratégia: turno não gravado.

---

## Composição do turno

1. Resolver ou criar `conversationId`
2. `listMessages` + `summaries.get` + janela 012 + sumarização em lote, como 012
3. Se `userId` presente: `recall(userId, message)`
4. `readContextBudgets()` e `buildContext({ memories, summary, window, message })`
5. `strategy.run(AssembledPrompt.input)` com timeout — vale para `react`, `plan-and-execute` e `reflect`
6. Em sucesso: `append` do turno; persistir resumo se a 012 resumiu neste turno
7. Destilação 010 continua depois do `200`, sem await
8. Devolver `metrics` com `historyMessages` e `contextBreakdown` pós-corte

Detalhe: [data-model.md](../data-model.md), [context-builder.md](./context-builder.md), [context-budgets.md](./context-budgets.md).

---

## Exemplos

```bash
# tetos padrão — prompt montado; breakdown como 012 se nada estourou
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"liste os incidentes\"}"

# laboratório com teto baixo de janela (PowerShell)
# $env:CONTEXT_BUDGET_WINDOW=40
# o input da estratégia perde as mensagens mais antigas; o pedido atual permanece
```

---

## Fora deste contrato

- Auth, rate limit, SSE
- Arena, bench, MCP
- Campo HTTP novo para o prompt montado
- Recusar o turno porque uma seção estourou o teto
