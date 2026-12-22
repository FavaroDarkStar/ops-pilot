# Contract: GET /stats

**Phase 1 output for** `specs/017-request-stats/plan.md`

---

## Endpoint

| | |
|---|---|
| **Method** | `GET` |
| **Path** | `/stats` |
| **Query** | `since` opcional (`StatsSince.value`) |

Default: `since=24h`. Sem autenticação. Não grava request.

---

## 200 OK

```json
{
  "since": "24h",
  "total": 3,
  "errors": 1,
  "tokens": 230,
  "cost": 150,
  "latencyMs": { "p50": 30, "p95": 100 },
  "byRoute": {
    "react": {
      "total": 2,
      "errors": 0,
      "tokens": 150,
      "cost": 70,
      "latencyMs": { "p50": 20, "p95": 40 }
    },
    "unknown": {
      "total": 1,
      "errors": 1,
      "tokens": 0,
      "cost": 0,
      "latencyMs": { "p50": 0, "p95": 0 }
    }
  },
  "byModel": {
    "openai/gpt-4o-mini": {
      "total": 1,
      "errors": 0,
      "tokens": 100,
      "cost": 100,
      "latencyMs": { "p50": 10, "p95": 10 }
    },
    "meta/llama:free": {
      "total": 1,
      "errors": 0,
      "tokens": 80,
      "cost": 0,
      "latencyMs": { "p50": 20, "p95": 20 }
    },
    "unknown": {
      "total": 1,
      "errors": 1,
      "tokens": 0,
      "cost": 0,
      "latencyMs": { "p50": 0, "p95": 0 }
    }
  }
}
```

Campos: [data-model.md](../data-model.md) (`RequestStats`, `StatsGroup`, `LatencyPercentiles`).

Janela vazia: `total`, `errors`, `tokens`, `cost`, `p50`, `p95` = 0; `byRoute` e `byModel` = `{}`.

---

## 400

`since` inválido.

```json
{
  "error": "validation_error",
  "issues": []
}
```

---

## Fora deste contrato

- Auth, CSV, gráfico
- `POST /chat` e `GET /requests/:id` (inalterados)
- Arena, bench, MCP
