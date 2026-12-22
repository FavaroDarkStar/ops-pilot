# Data Model: Resiliência de Modelo

**Phase 1 output for** `specs/015-model-resilience/plan.md`

Estende o modelo 001 (`TraceEvent`, `ChatMetrics`) e o 014 (`GraphNode`, `TraceEvent.node`). Não cria tabela SQLite.

---

## Entities

### PrimaryModel

Modelo principal do plantão.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | Valor de `OPENROUTER_MODEL` após trim; comprimento `>= 1` (`PrimaryModel.id`) |
| `maxRetries` | `0` | Literal; retry interno do cliente desligado (`PrimaryModel.maxRetries`) |
| `retryAttempts` | `3` | `withRetry({ stopAfterAttempt: 3 })` (`PrimaryModel.retryAttempts`) |

---

### FallbackModel

Única reserva.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | Valor de `OPENROUTER_MODEL_FALLBACK` após trim; comprimento `>= 1` (`FallbackModel.id`) |
| `maxRetries` | `0` | Literal (`FallbackModel.maxRetries`) |

Pode ser igual a `PrimaryModel.id`. Sem `withRetry` próprio.

---

### ResilientChatModel

Objeto devolvido por `createModel()`.

| Field | Type | Constraints |
|-------|------|-------------|
| `invoke` | função | Principal com retry, depois reserva (`ResilientChatModel.invoke`) |
| `withStructuredOutput` | função | Mesma ordem sobre o runnable estruturado (`ResilientChatModel.withStructuredOutput`) |
| `bindTools` | função | Mesma ordem sobre o runnable com tools (`ResilientChatModel.bindTools`) |

Temperature 0. Mesma `OPENROUTER_API_KEY` e base URL OpenRouter nos dois `ChatOpenAI`.

---

### ModelTurnUsage

Estado ALS de um turno `/chat`.

| Field | Type | Constraints |
|-------|------|-------------|
| `fallbackUsed` | `boolean` | `true` se qualquer chamada do turno foi atendida pela reserva (`ModelTurnUsage.fallbackUsed`) |
| `fallbackNode` | `GraphNode.id \| null` | Nó da primeira chamada atendida pela reserva; `null` se `fallbackUsed` é `false` (`ModelTurnUsage.fallbackNode`) |
| `modelUsed` | `string` | Identificador da última chamada bem-sucedida do caminho da resposta; default `PrimaryModel.id` (`ModelTurnUsage.modelUsed`) |

Resumo e roteador atualizam `fallbackUsed` / `fallbackNode`, não `modelUsed`. Estratégia e reflexão atualizam `modelUsed`.

---

### FallbackEvent

Evento de trace quando a reserva atendeu.

| Field | Type | Constraints |
|-------|------|-------------|
| `type` | `"fallback"` | Literal (`FallbackEvent.type`) |
| `content` | `string` | `` `${PrimaryModel.id} → ${FallbackModel.id}` `` (`FallbackEvent.content`) |
| `node` | `GraphNode.id` | Igual a `ModelTurnUsage.fallbackNode` (`FallbackEvent.node`) |
| `from` | `string` | `PrimaryModel.id` (`FallbackEvent.from`) |
| `to` | `string` | `FallbackModel.id` (`FallbackEvent.to`) |

No máximo um por `200`. Ausente quando `fallbackUsed` é `false`.

---

### ModelUsed

Campo de métrica do `200`.

| Field | Type | Constraints |
|-------|------|-------------|
| `modelUsed` | `string` | Não vazio; `PrimaryModel.id` ou `FallbackModel.id` (`ChatMetrics.modelUsed`) |

---

### ModelUnavailableError

Falha total depois do retry no principal e da tentativa na reserva.

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `"ModelUnavailableError"` | Literal (`ModelUnavailableError.name`) |
| `message` | `string` | Texto não vazio (`ModelUnavailableError.message`) |

HTTP: `503` `{ "error": "model_unavailable" }`. Turno não gravado.

---

### TraceEvent (extensão 014)

| Field | Type | Constraints |
|-------|------|-------------|
| `type` | existente + `"fallback"` | `"fallback"` só no `/chat` (`TraceEvent.type`) |
| `from` | `string` opcional | Só no evento `fallback` (`TraceEvent.from`) |
| `to` | `string` opcional | Só no evento `fallback` (`TraceEvent.to`) |
| `node` | `GraphNode.id` | Obrigatório no evento `fallback` do `200` (`TraceEvent.node`) |

---

### ChatMetrics (extensão 014)

| Field | Type | Constraints |
|-------|------|-------------|
| `modelUsed` | `string` | Obrigatório em todo `200` (`ChatMetrics.modelUsed`) |

Demais campos 011/013/014 permanecem.

---

### LlmConfig

| Field | Type | Constraints |
|-------|------|-------------|
| `OPENROUTER_API_KEY` | `string` | Obrigatório, não vazio (já existente) |
| `OPENROUTER_MODEL` | `string` | `PrimaryModel.id` |
| `OPENROUTER_MODEL_FALLBACK` | `string` | `FallbackModel.id`; ausência ou vazio → `ConfigError` (`LlmConfig.OPENROUTER_MODEL_FALLBACK`) |

---

## Relationships

```text
OPENROUTER_MODEL ──────────────► PrimaryModel.id
OPENROUTER_MODEL_FALLBACK ─────► FallbackModel.id
createModel() ─────────────────► ResilientChatModel
ResilientChatModel ─ withRetry(principal) ─ withFallbacks([reserva])
chamada da reserva ────────────► ModelTurnUsage.fallbackUsed
caminho da resposta ───────────► ModelTurnUsage.modelUsed ─► ChatMetrics.modelUsed
ModelTurnUsage.fallbackUsed ───► FallbackEvent (no máximo um)
falha total ───────────────────► ModelUnavailableError ─► HTTP 503
```

---

## State / turn transitions

```text
POST /chat
  ├─ body inválido ──────────────────────────► 400 (modelo não chamado)
  ├─ strategy ∉ rotas ───────────────────────► 422
  ├─ conversationId inexistente ─────────────► 404
  ├─ runWithModelTurn
  │     ├─ resumo (fábrica resiliente)
  │     ├─ grafo (fábrica resiliente)
  │     │     ├─ principal ok ───────────────► segue; modelUsed = principal
  │     │     ├─ principal falha, retry ok ──► segue; sem evento fallback
  │     │     ├─ retry esgota, reserva ok ───► segue; fallbackUsed = true
  │     │     └─ reserva falha ──────────────► ModelUnavailableError
  │     └─ timeout 180s ─────────────────────► 504
  ├─ ModelUnavailableError ──────────────────► 503 (turno não gravado)
  └─ ok ─► append; 200 com modelUsed e fallback se houver
```

---

## Validation rules (from spec)

- Reserva obrigatória no bootstrap (`LlmConfig.OPENROUTER_MODEL_FALLBACK`).
- Ordem: principal → retry do principal → reserva (`PrimaryModel.retryAttempts`).
- `withRetry` só no principal.
- `ChatMetrics.modelUsed` em todo `200`.
- Evento `fallback` só quando a reserva atendeu.
- `503` só para falha total dos modelos.
- 400 / 404 / 422 / 504 / `invalid_route` inalterados.

---

## Persistence mapping

Sem persistência nova. Sem DDL. `modelUsed` e `fallback` não são gravados em SQLite nesta feature.
