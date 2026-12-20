# Contract: POST /chat (memória semântica)

**Phase 1 output for** `specs/009-semantic-memory/plan.md`

Estende `specs/008-persistent-conversation/contracts/chat-http.md`. Campo novo em **negrito** na descrição.

---

## Endpoint

| | |
|---|---|
| **Method** | `POST` |
| **Path** | `/chat` |
| **Content-Type** | `application/json` |

---

## Request body

```json
{
  "message": "qual processador de pagamento a loja usa?",
  "strategy": "react",
  "reflect": false,
  "conversationId": "conv-1730000000000-ab12",
  "userId": "plantonista-1"
}
```

| Campo | Obrigatório | Default | Descrição |
|-------|-------------|---------|-----------|
| `message` | sim | — | Pedido em linguagem natural; string com length ≥ 1 |
| `strategy` | não | `"react"` | Nome no registry |
| `reflect` | não | `false` | Se `true`, executa sob `withReflection` |
| `conversationId` | não | omitido | Contrato 008 |
| `userId` | não | omitido | Se presente, `min(1)` após trim (`ChatRequest.userId`). Dono da memória do turno |

---

## Responses

### 200 OK

Inalterado em relação a 008:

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

O recall **não** aparece como campo da resposta; entra só no prompt da estratégia.

### 400 Bad Request — validação

Inalterado (`error: "validation_error"`, `issues`). Inclui `userId` vazio, só espaços ou tipo errado. Estratégia não executa; recall não roda.

### 404 / 422 / 504 / 500

Inalterados em relação a 008.

---

## Composição do turno

1. Resolver ou criar `conversationId`
2. `lastMessages(conversationId, 12)`
3. Se `userId` presente: `recall(userId, message)` (`MemoryTurn.hits`)
4. Montar input textual (`composeStrategyInput`); sem histórico e sem hits → `message` crua
5. `strategy.run(input)` com timeout 180s; se `userId` presente, tools `remember` / `forget` operam nesse `userId`
6. Em sucesso, `append` `user` + `append` `assistant`
7. Devolver `conversationId` + `historyMessages`

Detalhe de entidades: [data-model.md](../data-model.md). Store: [memory-store.md](./memory-store.md). Tools: [tools.md](./tools.md).

---

## Exemplos

```bash
# turno com memória
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"qual processador a loja usa?\",\"userId\":\"plantonista-1\"}"

# sem userId — contrato 008, sem recall
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"liste os incidentes\"}"
```

---

## Fora deste contrato

- Auth, rate limit, SSE
- CRUD HTTP de memórias
- Arena, bench, MCP
