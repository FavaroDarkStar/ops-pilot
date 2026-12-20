# Contract: POST /chat (medição de contexto)

**Phase 1 output for** `specs/011-context-token-metrics/plan.md`

Estende `specs/010-learning-reflector/contracts/chat-http.md`. Request **não muda**. O `200` acrescenta campos em `metrics`.

---

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/chat` |
| **Content-Type** | `application/json` |

---

## Request body

Inalterado em relação a 010:

| Campo | Obrigatório | Default | Descrição |
|-------|-------------|---------|-----------|
| `message` | sim | — | `ChatRequest.message` |
| `strategy` | não | `"react"` | Nome no registry |
| `reflect` | não | `false` | `withReflection` (003) |
| `conversationId` | não | omitido | Contrato 008 |
| `userId` | não | omitido | Contrato 009 |

---

## Responses

### 200 OK

```json
{
  "conversationId": "conv-1730000000000-ab12",
  "answer": "...",
  "trace": [{ "type": "thought", "content": "..." }],
  "metrics": {
    "llmCalls": 2,
    "latencyMs": 1234,
    "historyMessages": 2,
    "promptTokens": 840,
    "contextBreakdown": {
      "currentMessage": 12,
      "history": 40,
      "memories": 18
    }
  }
}
```

| Campo | Origem |
|-------|--------|
| `metrics.promptTokens` | `ChatMetrics.promptTokens` = `TurnPromptTokens.promptTokens` (usage real somado). Sem usage → `0` |
| `metrics.contextBreakdown.currentMessage` | `ContextBreakdown.currentMessage` |
| `metrics.contextBreakdown.history` | `ContextBreakdown.history` (`0` sem histórico) |
| `metrics.contextBreakdown.memories` | `ContextBreakdown.memories` (`0` sem recall) |
| `llmCalls`, `latencyMs`, `historyMessages` | Inalterados |

`promptTokens` **não** é `estimateTokens` do input. `contextBreakdown` **não** é usage do provedor.

O `200` continua **sem** esperar a destilação 010. O usage do destilador **não** entra neste `promptTokens`.

### 400 / 404 / 422 / 504 / 500

Inalterados. Sem `metrics` de contexto. Turno de timeout/erro **não** é gravado.

---

## Composição do turno

1. Resolver ou criar `conversationId`
2. `lastMessages(conversationId, 12)`
3. Se `userId` presente: `recall(userId, message)`
4. `composeContextSources` → textos de `ContextSource` + input da estratégia
5. `strategy.run(input)` com timeout; a estratégia preenche `promptTokens` quando houver usage
6. Em sucesso, `append` `user` + `append` `assistant`
7. Se `userId` e `distill`: `scheduleLearning(...)` **sem await** (010)
8. Devolver `metrics` com `historyMessages`, `promptTokens` (`?? 0`) e `contextBreakdown` estimado

Detalhe: [data-model.md](../data-model.md), [tokens.md](./tokens.md).

---

## Exemplos

```bash
# primeiro turno — history=0, memories=0, promptTokens real ou 0
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"liste os incidentes\"}"

# turno seguinte — history > 0
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"e os alertas?\",\"conversationId\":\"conv-...\"}"

# com memória — memories > 0 se houver hit
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"qual processador a loja usa?\",\"userId\":\"plantonista-1\"}"
```

---

## Fora deste contrato

- `completionTokens`
- Auth, rate limit, SSE
- Arena, bench, MCP
- Orçamento ou corte de contexto
