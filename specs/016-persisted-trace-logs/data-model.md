# Data Model: Trace Persistido e Logs JSON

**Phase 1 output for** `specs/016-persisted-trace-logs/plan.md`

Estende o HTTP 004/015 (`POST /chat`) e o trace 014/015 (`TraceEvent.node`). Cria persistência nova em SQLite.

---

## Entities

### RequestId

Identificador do pedido HTTP de chat.

| Field | Type | Constraints |
|-------|------|-------------|
| `value` | `string` | UUID gerado por `crypto.randomUUID()`; comprimento `>= 1` (`RequestId.value`) |

Gerado pelo servidor. O cabeçalho `x-request-id` de entrada não altera este valor.

---

### RequestRecord

Linha da tabela `requests`.

| Field | Type | Constraints |
|-------|------|-------------|
| `requestId` | `string` | Igual a `RequestId.value`; PK (`RequestRecord.requestId`) |
| `conversationId` | `string \| null` | Preenchido quando o turno resolveu ou recebeu conversa; senão `null` (`RequestRecord.conversationId`) |
| `status` | `number` | Status HTTP do desfecho: `200`, `400`, `404`, `422`, `500`, `503` ou `504` (`RequestRecord.status`) |
| `createdAt` | `Date` | Instante da gravação (`RequestRecord.createdAt`) |
| `metrics` | `ChatMetrics \| null` | Objeto completo no `200`; `null` quando o turno não produziu métricas (`RequestRecord.metrics`) |

---

### ChatMetrics (leitura persistida)

Mesmo objeto do `200` atual. Não muda de forma.

| Field | Type | Constraints |
|-------|------|-------------|
| `llmCalls` | `number` | `>= 0` (`ChatMetrics.llmCalls`) |
| `latencyMs` | `number` | `>= 0` (`ChatMetrics.latencyMs`) |
| `historyMessages` | `number` | `>= 0` (`ChatMetrics.historyMessages`) |
| `promptTokens` | `number` | `>= 0` (`ChatMetrics.promptTokens`) |
| `modelUsed` | `string` | Não vazio no `200` (`ChatMetrics.modelUsed`) |
| `contextBreakdown` | `object` | `currentMessage`, `history`, `memories` numéricos (`ChatMetrics.contextBreakdown`) |

---

### TraceEventRecord

Linha da tabela `trace_events`.

| Field | Type | Constraints |
|-------|------|-------------|
| `requestId` | `string` | FK para `RequestRecord.requestId` (`TraceEventRecord.requestId`) |
| `seq` | `number` | Inteiro `>= 0`; único por pedido; ordem de produção (`TraceEventRecord.seq`) |
| `node` | `GraphNode` | `context` \| `router` \| `react` \| `plan-and-execute` \| `reflect` \| `response` (`TraceEventRecord.node`) |
| `payload` | `TraceEvent` | Evento completo, inclusive `type` e `content` (`TraceEventRecord.payload`) |

---

### TraceEvent (payload)

Contrato já vigente. O payload persistido é este objeto.

| Field | Type | Constraints |
|-------|------|-------------|
| `type` | `TraceEventType` | Tipos 014/015, inclusive `route`, `summarize`, `fallback` (`TraceEvent.type`) |
| `content` | `string` | Texto do evento (`TraceEvent.content`) |
| `node` | `GraphNode` | Obrigatório na persistência (`TraceEvent.node`) |
| `tool` | `string` opcional | Presente em `action` quando houver (`TraceEvent.tool`) |
| `toolArgs` | `object` opcional | Argumentos da tool (`TraceEvent.toolArgs`) |
| `route` | `ProductionRoute` opcional | Evento `route` (`TraceEvent.route`) |
| `reason` | `string` opcional | Evento `route` (`TraceEvent.reason`) |
| `override` | `boolean` opcional | Evento `route` (`TraceEvent.override`) |
| `from` | `string` opcional | Evento `fallback` (`TraceEvent.from`) |
| `to` | `string` opcional | Evento `fallback` (`TraceEvent.to`) |

Demais campos opcionais já existentes (`round`, `approved`, `timestampMs`) entram no payload quando o evento os tiver.

---

### GraphNode

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | `context` \| `router` \| `react` \| `plan-and-execute` \| `reflect` \| `response` (`GraphNode.id`) |

---

### RequestLookup

Resultado de `GET /requests/:id`.

| Field | Type | Constraints |
|-------|------|-------------|
| `requestId` | `string` | `RequestRecord.requestId` (`RequestLookup.requestId`) |
| `conversationId` | `string \| null` | `RequestRecord.conversationId` (`RequestLookup.conversationId`) |
| `status` | `number` | `RequestRecord.status` (`RequestLookup.status`) |
| `createdAt` | `string` | ISO-8601 de `RequestRecord.createdAt` (`RequestLookup.createdAt`) |
| `metrics` | `ChatMetrics \| null` | `RequestRecord.metrics` (`RequestLookup.metrics`) |
| `trace` | `TraceEvent[]` | Payloads ordenados por `TraceEventRecord.seq` crescente (`RequestLookup.trace`) |

---

### ObsLogEvent

Uma linha JSON em stdout.

| Field | Type | Constraints |
|-------|------|-------------|
| `ts` | `string` | ISO-8601 (`ObsLogEvent.ts`) |
| `level` | `string` | `info` \| `error` (`ObsLogEvent.level`) |
| `event` | `string` | `chat.start` \| `chat.trace` \| `chat.finish` \| `chat.persist_error` (`ObsLogEvent.event`) |
| `requestId` | `string` | `RequestId.value` (`ObsLogEvent.requestId`) |
| `type` | `TraceEventType` opcional | Obrigatório em `chat.trace` (`ObsLogEvent.type`) |
| `node` | `GraphNode` opcional | Obrigatório em `chat.trace` (`ObsLogEvent.node`) |
| `status` | `number` opcional | Presente em `chat.finish` e `chat.persist_error` (`ObsLogEvent.status`) |
| `conversationId` | `string` opcional | Quando conhecido (`ObsLogEvent.conversationId`) |
| `llmCalls` | `number` opcional | Métrica numérica em `chat.finish` (`ObsLogEvent.llmCalls`) |
| `latencyMs` | `number` opcional | Métrica numérica em `chat.finish` (`ObsLogEvent.latencyMs`) |
| `promptTokens` | `number` opcional | Métrica numérica em `chat.finish` (`ObsLogEvent.promptTokens`) |

Proibido em `ObsLogEvent`: mensagem do plantonista, `answer`, `content`, `payload`, `tool`, `toolArgs`, corpo HTTP, segredos.

---

### RequestNotFoundError

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `"RequestNotFoundError"` | Literal (`RequestNotFoundError.name`) |
| `requestId` | `string` | Id consultado (`RequestNotFoundError.requestId`) |

HTTP: `404` `{ "error": "request_not_found", "requestId": "…" }`.

---

### IncompleteTraceEventError

| Field | Type | Constraints |
|-------|------|-------------|
| `name` | `"IncompleteTraceEventError"` | Literal (`IncompleteTraceEventError.name`) |
| `message` | `string` | Texto não vazio (`IncompleteTraceEventError.message`) |

Disparado quando um evento a persistir não tem `node` válido. Impede o `200`.

---

### RequestIdParam

Entrada de `GET /requests/:id`.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | Após trim, comprimento `>= 1` (`RequestIdParam.id`) |

Inválido → `400` `validation_error`.

---

## Relationships

```text
POST /chat ─────────────────────► RequestId.value
RequestId.value ────────────────► RequestRecord.requestId
RequestRecord.requestId ────────► TraceEventRecord.requestId (0..N)
TraceEventRecord.seq ───────────► ordem de RequestLookup.trace
TraceEventRecord.payload ───────► TraceEvent
TraceEvent.node ────────────────► TraceEventRecord.node
RequestRecord.metrics ──────────► ChatMetrics | null
chat.trace ─────────────────────► ObsLogEvent (type + node, sem payload)
GET /requests/:id ──────────────► RequestLookup | RequestNotFoundError
```

---

## State / turn transitions

```text
POST /chat
  ├─ middleware gera RequestId e define x-request-id
  ├─ log chat.start
  ├─ JSON inválido ──────────────► 400; save status 400; log chat.finish
  ├─ body inválido ──────────────► 400; save status 400
  ├─ strategy inválida ──────────► 422; save status 422
  ├─ conversa inexistente ───────► 404; save status 404
  ├─ grafo / timeout / 503 ──────► 504 / 503 / 500; save status; conversa intacta se 503/504
  └─ grafo ok
        ├─ append conversa (já existente)
        ├─ save request + trace_events; log chat.trace por evento
        ├─ save ok ──────────────► 200 com requestId; log chat.finish
        └─ save falha ───────────► 500 com requestId; log chat.persist_error

GET /requests/:id
  ├─ id inválido ────────────────► 400
  ├─ store null ─────────────────► 404 request_not_found
  └─ achou ──────────────────────► 200 RequestLookup com trace ordenado
```

---

## Validation rules (from spec)

- Servidor gera `RequestId.value`; ignora `x-request-id` de entrada.
- Todo desfecho de `/chat` ecoa `requestId` no corpo e no cabeçalho.
- Todo pedido com `requestId` gera `RequestRecord`.
- `TraceEventRecord.node` obrigatório (`GraphNode.id`).
- `RequestLookup.trace` ordenado por `seq`.
- Log só com campos de `ObsLogEvent`.
- Falha de `save` no turno concluído impede o `200`.
- `503`/`504` não gravam o turno na conversa.

---

## Persistence mapping

Arquivo: `OPSPILOT_DB` (default `./data/opspilot.db`). Testes de store: `:memory:`. Testes HTTP: `MemoryRequestStore`.

| Entity field | SQLite |
|--------------|--------|
| `RequestRecord.requestId` | `requests.id` TEXT PK |
| `RequestRecord.conversationId` | `requests.conversation_id` TEXT NULL |
| `RequestRecord.status` | `requests.status` INTEGER NOT NULL |
| `RequestRecord.createdAt` | `requests.created_at` INTEGER NOT NULL (epoch ms) |
| `RequestRecord.metrics` | `requests.metrics_json` TEXT NULL (JSON de `ChatMetrics`) |
| `TraceEventRecord.requestId` | `trace_events.request_id` TEXT NOT NULL |
| `TraceEventRecord.seq` | `trace_events.seq` INTEGER NOT NULL |
| `TraceEventRecord.node` | `trace_events.node` TEXT NOT NULL |
| `TraceEventRecord.payload` | `trace_events.payload` TEXT NOT NULL (JSON de `TraceEvent`) |

PK composta `(request_id, seq)`. FK `request_id` → `requests.id`. DDL idempotente no construtor do store, no mesmo padrão dos outros stores SQLite.
