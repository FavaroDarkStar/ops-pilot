# Contract: POST /chat (conversa persistente)

**Phase 1 output for** `specs/008-persistent-conversation/plan.md`

Estende o contrato de `specs/004-chat-api/contracts/chat-http.md`. Campos novos em **negrito** na descrição.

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
  "message": "e o payments?",
  "strategy": "react",
  "reflect": false,
  "conversationId": "conv-1730000000000-ab12"
}
```

| Campo | Obrigatório | Default | Descrição |
|-------|-------------|---------|-----------|
| `message` | sim | — | Pedido em linguagem natural; string com length ≥ 1 |
| `strategy` | não | `"react"` | Nome no registry |
| `reflect` | não | `false` | Se `true`, executa sob `withReflection` |
| `conversationId` | não | omitido | Se omitido, o sistema cria conversa. Se presente, `min(1)` e deve existir (`Conversation.id`) |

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
    "historyMessages": 2
  }
}
```

`historyMessages` = quantidade de mensagens anteriores injetadas (`ChatMetrics.historyMessages`, 0–12).

### 400 Bad Request — validação

Inalterado (`error: "validation_error"`, `issues`). Inclui `conversationId` vazio, só espaços ou tipo errado. Estratégia não executa; nada é gravado.

### 404 Not Found — conversa inexistente

```json
{
  "error": "conversation_not_found",
  "conversationId": "conv-missing"
}
```

`conversationId` bem formado mas ausente no store. Estratégia não executa; conversa **não** é criada com esse id.

### 422 Unprocessable Entity — estratégia desconhecida

Inalterado. Nada é gravado.

### 504 Gateway Timeout

Inalterado. Turno **não** é gravado.

### 500 Internal Server Error

Inalterado. Turno **não** é gravado.

---

## Composição do turno

1. Resolver ou criar `conversationId`
2. `lastMessages(conversationId, 12)`
3. Montar input textual (`composeStrategyInput`); histórico vazio → `message` crua
4. `strategy.run(input)` com o timeout já existente (180s produção)
5. Em sucesso, `append` `user` + `append` `assistant`
6. Devolver `conversationId` + `historyMessages`

Detalhe de entidades: [data-model.md](../data-model.md). Store: [conversation-store.md](./conversation-store.md).

---

## Exemplos

```bash
# abre conversa
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"liste os incidentes\"}"

# continua (usar o conversationId devolvido)
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"e os alertas firing?\",\"conversationId\":\"conv-...\"}"
```

---

## Fora deste contrato

- Auth, rate limit, SSE
- Listar/apagar conversas
- Arena, bench, MCP
