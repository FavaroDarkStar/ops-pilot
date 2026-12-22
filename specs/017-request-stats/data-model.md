# Data Model: Estatísticas de Pedidos

**Phase 1 output for** `specs/017-request-stats/plan.md`

Lê `RequestRecord` e o evento `route` da feature 016. Não cria tabela nova.

---

## Entities

### StatsSince

| Field | Type | Constraints |
|-------|------|-------------|
| `value` | `string` | Regex `^[1-9][0-9]*[hd]$`; omitido = `24h` (`StatsSince.value`) |

---

### StatsWindow

| Field | Type | Constraints |
|-------|------|-------------|
| `since` | `string` | `StatsSince.value` efetivo (`StatsWindow.since`) |
| `sinceMs` | `number` | `now - duration`; pedidos com `createdAt >= sinceMs` entram (`StatsWindow.sinceMs`) |
| `durationMs` | `number` | `n * 3_600_000` se `h`; `n * 86_400_000` se `d` (`StatsWindow.durationMs`) |

---

### StatsFact

Fato lido do store para um pedido da janela.

| Field | Type | Constraints |
|-------|------|-------------|
| `status` | `number` | `RequestRecord.status` (`StatsFact.status`) |
| `createdAt` | `Date` | `RequestRecord.createdAt` (`StatsFact.createdAt`) |
| `metrics` | `ChatMetrics \| null` | `RequestRecord.metrics` (`StatsFact.metrics`) |
| `route` | `ProductionRoute \| null` | `route` do evento `type: "route"`; `null` se ausente (`StatsFact.route`) |

---

### LatencyPercentiles

| Field | Type | Constraints |
|-------|------|-------------|
| `p50` | `number` | nearest-rank 50; `0` se não houver amostras (`LatencyPercentiles.p50`) |
| `p95` | `number` | nearest-rank 95; `0` se não houver amostras (`LatencyPercentiles.p95`) |

Índice: `ceil((p/100)*n) - 1`, preso a `[0, n-1]`, lista ordenada crescente. Só `metrics.latencyMs`.

---

### StatsGroup

| Field | Type | Constraints |
|-------|------|-------------|
| `total` | `number` | `>= 0` (`StatsGroup.total`) |
| `errors` | `number` | pedidos com `status >= 400`; `>= 0` (`StatsGroup.errors`) |
| `tokens` | `number` | soma de `promptTokens`; `>= 0` (`StatsGroup.tokens`) |
| `cost` | `number` | soma de `BillableTurn.cost`; `>= 0` (`StatsGroup.cost`) |
| `latencyMs` | `LatencyPercentiles` | p50/p95 do recorte (`StatsGroup.latencyMs`) |

---

### BillableTurn

| Field | Type | Constraints |
|-------|------|-------------|
| `modelUsed` | `string \| null` | `ChatMetrics.modelUsed` ou `null` (`BillableTurn.modelUsed`) |
| `promptTokens` | `number` | `>= 0`; `0` se sem métricas (`BillableTurn.promptTokens`) |
| `cost` | `number` | `0` se `modelUsed` contém `:free`, termina em `/free` ou é `null`; senão `promptTokens` (`BillableTurn.cost`) |

---

### RequestStats

| Field | Type | Constraints |
|-------|------|-------------|
| `since` | `string` | `StatsWindow.since` (`RequestStats.since`) |
| `total` | `number` | `StatsGroup.total` da janela (`RequestStats.total`) |
| `errors` | `number` | `StatsGroup.errors` da janela (`RequestStats.errors`) |
| `tokens` | `number` | `StatsGroup.tokens` da janela (`RequestStats.tokens`) |
| `cost` | `number` | `StatsGroup.cost` da janela (`RequestStats.cost`) |
| `latencyMs` | `LatencyPercentiles` | p50/p95 da janela (`RequestStats.latencyMs`) |
| `byRoute` | `Record<string, StatsGroup>` | chave = rota ou `unknown` (`RequestStats.byRoute`) |
| `byModel` | `Record<string, StatsGroup>` | chave = `modelUsed` ou `unknown` (`RequestStats.byModel`) |

Soma de `byRoute[*].total` = `RequestStats.total`. Soma de `byModel[*].total` = `RequestStats.total`.

---

## Relationships

```text
GET /stats?since ──► StatsSince.value ──► StatsWindow.sinceMs
RequestStore.listSince ──► StatsFact[]
StatsFact.metrics.modelUsed + promptTokens ──► BillableTurn.cost
StatsFact.route ?? "unknown" ──► RequestStats.byRoute
StatsFact.metrics.modelUsed ?? "unknown" ──► RequestStats.byModel
StatsFact.metrics.latencyMs ──► LatencyPercentiles
```

---

## Validation rules (from spec)

- `StatsSince.value` inválido → `400`.
- Janela inclusiva no limite `sinceMs`.
- Erro: `StatsFact.status >= 400`.
- `:free` em qualquer posição de `modelUsed`, ou `modelUsed` terminando em `/free` → custo 0.
- Sem amostras de latência → p50/p95 = 0.
- `GET /stats` não executa o grafo e não grava request.

---

## Persistence mapping

Sem DDL novo. `listSince` lê `requests.created_at`, `requests.status`, `requests.metrics_json` e o `payload.route` do evento `route` em `trace_events`.
