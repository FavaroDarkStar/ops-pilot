# Data Model: Memória Semântica

**Phase 1 output for** `specs/009-semantic-memory/plan.md`

---

## Entities

### Memory

Fato de longo prazo de um plantonista.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | PK; gerado em `remember` (`mem-<epochMs>-<hex>`); opaco |
| `userId` | `string` | SQL `user_id`; NOT NULL; `min(1)` após trim; dono da memória |
| `fact` | `string` | NOT NULL; trim; `min(1)`; texto gravado |
| `embedding` | `Float32Array` | 384 dimensões; L2-normalizado; SQL BLOB 1536 bytes |
| `createdAt` | `Date` | SQL `created_at INTEGER` epoch ms; NOT NULL |

**SQL**: tabela `memories` (`id`, `user_id`, `fact`, `embedding`, `created_at`).

**Regras**:
- `remember` grava só se nenhum fato do mesmo `userId` tiver produto escalar `> 0.92` com o vetor novo (`Memory.embedding`).
- Dedup **não** atualiza `fact` nem `embedding` do registro antigo.
- `forget(userId, id)` apaga só se `id` e `userId` coincidirem.
- Fatos de outro `userId` nunca entram no `recall`.

---

### RecallHit

Fato recuperado para uma consulta.

| Field | Type | Constraints |
|-------|------|-------------|
| `id` | `string` | `Memory.id` |
| `userId` | `string` | `Memory.userId` da consulta |
| `fact` | `string` | `Memory.fact` |
| `score` | `number` | Produto escalar query·embedding; `>= 0.3` |
| `createdAt` | `Date` | `Memory.createdAt`; desempate |

**Regras**:
- No máximo 3 hits (`RecallHit` list length 0–3).
- Ordem: `score` desc, depois `createdAt` asc, depois `id` asc.
- `score < 0.3` excluído; `score === 0.3` entra.
- Lista vazia é sucesso, não erro.

---

### MemoryStore

Contrato de memória semântica.

| Operation | Input | Output | Errors |
|-----------|-------|--------|--------|
| `remember` | `userId`, `fact` | `Memory` (novo ou o duplicado conservado) | `InvalidMemoryFactError` se `fact` vazio |
| `recall` | `userId`, `query` | `RecallHit[]` (0–3) | — |
| `forget` | `userId`, `id` | `void` | `MemoryNotFoundError` se id ausente naquele `userId` |

`SqliteMemoryStore` e `FakeMemoryStore` implementam o mesmo contrato.

---

### ChatRequest

Entrada validada na fronteira HTTP. Estende o contrato 008.

| Field | Type | Default | Constraints |
|-------|------|---------|-------------|
| `message` | `string` | — | Obrigatório; `min(1)` |
| `strategy` | `string` | `"react"` | Existência validada no registry |
| `reflect` | `boolean` | `false` | |
| `conversationId` | `string \| undefined` | omitido | Se presente: `min(1)`; existência no store de conversa |
| `userId` | `string \| undefined` | omitido | Se presente: `min(1)` e trim não vazio (`ChatRequest.userId`) |

---

### MemoryTurn

Recorte montado pela composição **antes** da estratégia.

| Field | Type | Constraints |
|-------|------|-------------|
| `userId` | `string \| undefined` | `ChatRequest.userId` |
| `hits` | `RecallHit[]` | `recall(userId, message)` se `userId` presente; senão `[]`; length 0–3 |

A `message` do turno é a `query` do `recall`.

---

### ChatMetrics / ChatResponse

Inalterados em relação a 008: `{ conversationId, answer, trace, metrics: { llmCalls, latencyMs, historyMessages } }`. Sem campo novo de memória.

---

## Relationships

```text
userId 1 ─── * Memory
ChatTurn (opcional) usa 1 userId
MemoryTurn.hits ⊂ Memories daquele userId (máx. 3, score >= 0.3)
Conversation e Memory são independentes
```

---

## State / turn transitions

```text
POST /chat
  ├─ body inválido (inclui userId vazio/tipo errado) ► 400 (nada gravado)
  ├─ strategy desconhecida ─────────────────────────► 422
  ├─ conversationId inexistente ────────────────────► 404
  ├─ conversationId omitido ─► create()
  ├─ lastMessages(id, 12)
  ├─ se userId ─► recall(userId, message) ─► compose(history, message, hits)
  ├─ senão ─► compose(history, message, [])
  ├─ strategy.run (tools remember/forget só com userId no contexto)
  │     ├─ timeout ─► 504 (turno de conversa não gravado)
  │     ├─ throw   ─► 500 (turno de conversa não gravado)
  │     └─ ok      ─► append user + assistant ─► 200
```

`remember` / `forget` bem-sucedidos durante o `run` persistem mesmo se o turno HTTP falhar depois.

---

## Validation rules (from spec)

- `userId` vazio, só espaços ou tipo errado → `400` (`ChatRequest.userId`).
- `userId` omitido → sem `recall`, sem tools de memória efetivas.
- `fact` vazio em `remember` → `InvalidMemoryFactError`.
- Dedup: `score > 0.92` no mesmo `userId`.
- Recall: top 3, `score >= 0.3`, produto escalar.
- `forget` de id alheio ou inexistente → `MemoryNotFoundError`.

---

## SQLite mapping

| Domain | Column |
|--------|--------|
| `Memory.id` | `memories.id` |
| `Memory.userId` | `memories.user_id` |
| `Memory.fact` | `memories.fact` |
| `Memory.embedding` | `memories.embedding` |
| `Memory.createdAt` | `memories.created_at` |

DDL idempotente. Prepared statements only. Índice `idx_memories_user_id`.
