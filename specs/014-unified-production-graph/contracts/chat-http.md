# Contract: POST /chat (grafo unificado)

**Phase 1 output for** `specs/014-unified-production-graph/plan.md`

Estende `specs/013-context-section-budget/contracts/chat-http.md`. O `200` continua `{ conversationId, answer, trace, metrics }`. Muda a escolha da estratégia e o formato do `trace`.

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
  "message": "liste alertas ativos",
  "strategy": "plan-and-execute",
  "reflect": false,
  "conversationId": "opcional",
  "userId": "opcional"
}
```

| Campo | Regra |
|-------|--------|
| `message` | obrigatório, string não vazia |
| `strategy` | **opcional, sem default**. Ausente → roteador. `react` \| `plan-and-execute` \| `reflect` → override. Outro nome → `422`. `""` → `400` |
| `reflect` | opcional, boolean, default `false` |
| `conversationId` / `userId` | inalterados |

`strategy` omitido **não** cai mais em `react`.

---

## Responses

### 200 OK

```json
{
  "conversationId": "conv-1730000000000-ab12",
  "answer": "...",
  "trace": [
    {
      "type": "route",
      "content": "react — consulta pontual de alertas",
      "node": "router",
      "route": "react",
      "reason": "consulta pontual de alertas",
      "override": false
    },
    { "type": "answer", "content": "...", "node": "react" }
  ],
  "metrics": {
    "llmCalls": 3,
    "latencyMs": 1234,
    "historyMessages": 0,
    "promptTokens": 840,
    "contextBreakdown": {
      "currentMessage": 12,
      "history": 0,
      "memories": 0
    }
  }
}
```

| Campo | Origem |
|-------|--------|
| `trace` | evento `route` + trace da estratégia, todos com `node`; `summarize` com `node: "context"` quando houver |
| `metrics.llmCalls` | estratégia + 1 se o roteador chamou o modelo |
| `metrics.promptTokens` | estratégia + usage do roteador quando ele rodou |
| Demais campos | 013 |

### 400

Body inválido (inalterado). Grafo não roda.

### 404

`conversationId` inexistente (inalterado). Grafo não roda.

### 422

`strategy` fora de `react` \| `plan-and-execute` \| `reflect`:

```json
{ "error": "unknown_strategy", "strategy": "nope" }
```

Grafo não roda. `reflect:react` continua `422`.

### 500 `invalid_route`

Saída do roteador fora do schema. Sem fallback.

```json
{ "error": "invalid_route" }
```

### 504 / 500

Timeout e erro da estratégia inalterados. Turno não gravado.

---

## Composição do turno

1. Validar body
2. Se `strategy` presente e inválido → `422`
3. Resolver ou criar `conversationId`; 012 + recall como 013
4. `graph.run({ memories, summary, window, message, strategy, reflect })`
5. Em sucesso: `append`; persistir resumo se a 012 resumiu; prefixar `summarize` com `node: "context"`
6. Destilação 010 depois do `200`, sem await

Detalhe: [production-graph.md](./production-graph.md), [router.md](./router.md), [trace.md](./trace.md).

---

## Exemplos

```bash
# rota automática
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"liste alertas ativos\"}"

# override
curl -s localhost:3000/chat -X POST \
  -H "content-type: application/json" \
  -d "{\"message\":\"abra incidente\",\"strategy\":\"plan-and-execute\"}"
```

---

## Fora deste contrato

- Auth, rate limit, SSE
- Arena, bench, MCP
- Persistir a rota em SQLite
