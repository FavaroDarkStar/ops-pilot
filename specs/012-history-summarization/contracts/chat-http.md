# Contract: POST /chat (sumarização de histórico)

**Phase 1 output for** `specs/012-history-summarization/plan.md`

Estende `specs/011-context-token-metrics/contracts/chat-http.md`. Request **não muda**. O `200` pode trazer o evento `summarize` no `trace`. `metrics.historyMessages` e `contextBreakdown.history` mudam de significado conforme a poda.

---

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/chat` |
| **Content-Type** | `application/json` |

---

## Request body

Inalterado em relação a 011.

---

## Responses

### 200 OK

```json
{
  "conversationId": "conv-1730000000000-ab12",
  "answer": "...",
  "trace": [
    { "type": "summarize", "content": "Decisao: freeze ate dia 15. ..." },
    { "type": "answer", "content": "..." }
  ],
  "metrics": {
    "llmCalls": 2,
    "latencyMs": 1234,
    "historyMessages": 8,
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
| `trace` com `summarize` | Só se o resumo foi refeito e persistido neste turno (`SummarizeEvent`) |
| `metrics.historyMessages` | `HistoryWindow.historyMessages` — mensagens por extenso; o resumo não conta |
| `metrics.contextBreakdown.history` | Estimativa do bloco de conversa injetado, incluindo resumo e mensagens por extenso |
| Demais campos | Inalterados em relação a 011 |

Turno sem novo resumo: `trace` **sem** `summarize`.

### 400 / 404 / 422 / 504 / 500

Inalterados. Sumarizador não roda em 400/404/422. Timeout/erro da estratégia: turno não gravado; `coveredCount` não avança.

Falha do sumarizador **não** muda o status: o turno segue e, em sucesso da estratégia, devolve `200` sem evento `summarize`.

---

## Composição do turno

1. Resolver ou criar `conversationId`
2. `listMessages(conversationId)` e `summaries.get(conversationId)`
3. `selectHistoryWindow(messages, coveredCount)`
4. Se houver `PruneBatch`: `summarize({ previousSummary, batch })` **antes** da estratégia
5. Se `userId` presente: `recall(userId, message)`
6. `composeContextSources` com resumo (se houver) + mensagens por extenso + pedido
7. `strategy.run(input)` com timeout
8. Em sucesso: `append` do turno; se resumiu neste passo 4, `upsert` do resumo e evento `summarize`
9. Destilação 010 continua depois do `200`, sem await
10. Devolver `metrics` com `historyMessages` da janela por extenso e `contextBreakdown` já incluindo o resumo em `history`

Detalhe: [data-model.md](../data-model.md), [summarizer.md](./summarizer.md), [summary-store.md](./summary-store.md).

---

## Exemplos

```bash
# conversa curta — sem summarize; historyMessages = mensagens anteriores (0–8)
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"liste os incidentes\"}"

# depois de 16 mensagens gravadas — primeiro lote; 200 com summarize
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"reabra o contexto do freeze\",\"conversationId\":\"conv-...\"}"
```

---

## Fora deste contrato

- Auth, rate limit, SSE
- Arena, bench, MCP
- Apagar mensagens originais
- Campo HTTP novo para o texto do resumo (o resumo entra no prompt, não na resposta)
