# Contract: POST /chat (refletor de aprendizado)

**Phase 1 output for** `specs/010-learning-reflector/plan.md`

Estende `specs/009-semantic-memory/contracts/chat-http.md`. Request e response HTTP **não mudam**.

---

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/chat` |
| **Content-Type** | `application/json` |

---

## Request body

Inalterado em relação a 009:

| Campo | Obrigatório | Default | Descrição |
|-------|-------------|---------|-----------|
| `message` | sim | — | `ChatRequest.message`; também `LearningTurn.message` |
| `strategy` | não | `"react"` | Nome no registry |
| `reflect` | não | `false` | `withReflection` (003); distinto deste refletor |
| `conversationId` | não | omitido | Contrato 008 |
| `userId` | não | omitido | `ChatRequest.userId` / `LearningTurn.userId` |

---

## Responses

### 200 OK

Inalterado:

```json
{
  "conversationId": "conv-1730000000000-ab12",
  "answer": "...",
  "trace": [{ "type": "thought", "content": "..." }],
  "metrics": {
    "llmCalls": 2,
    "latencyMs": 1234,
    "historyMessages": 2
  }
}
```

O `200` **não** espera destilação nem `remember`. O fato aprendido **não** entra no JSON.

### 400 / 404 / 422 / 504 / 500

Inalterados. Em 400/504/500 de estratégia o refletor não agenda (`LearningTurn.succeeded`).

---

## Composição do turno

1. Resolver ou criar `conversationId`
2. `lastMessages(conversationId, 12)`
3. Se `userId` presente: `recall(userId, message)`
4. Montar input textual
5. `strategy.run(input)` com timeout; tools `remember` / `forget` / `forget_preference` no `userId` do contexto
6. Em sucesso, `append` `user` + `append` `assistant`
7. Se `userId` presente e `distill` injetado: `scheduleLearning(learnFromTurn(...))` **sem await**
8. Devolver `conversationId` + `historyMessages`

Detalhe: [data-model.md](../data-model.md), [learning-reflector.md](./learning-reflector.md), [tools.md](./tools.md).

---

## Exemplos

```bash
# turno com userId — 200 imediato; aprendizado em segundo plano
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"prefiro respostas curtas no plantao\",\"userId\":\"plantonista-1\"}"

# sem userId — contrato 009, sem refletor
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"liste os incidentes\"}"
```

---

## Fora deste contrato

- Campo HTTP novo de aprendizado
- Auth, rate limit, SSE
- Arena, bench, MCP
