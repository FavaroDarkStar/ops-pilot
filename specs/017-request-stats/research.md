# Research: Estatísticas de Pedidos

**Phase 0 output for** `specs/017-request-stats/plan.md`

---

## Contexto

A feature 016 persiste cada `POST /chat` em `requests` (`status`, `created_at`, `metrics_json`) e o trace em `trace_events`. `RequestStore` só tem `save` e `get`. Não há `GET /stats`.

A spec 017 exige `GET /stats?since=24h` com total, erros, tokens, custo (`:free=0`), p50/p95, recorte por rota e por modelo.

Não restou `NEEDS CLARIFICATION` no Technical Context.

---

## Decisão 1: `RequestStore.listSince(sinceMs)` devolve fatos para agregar

**Decisão**: Estender `RequestStore` com:

```typescript
listSince(sinceMs: number): Promise<StatsFact[]>
```

`StatsFact` traz `status`, `createdAt`, `metrics` e `route` (`ProductionRoute | null`). A rota sai do primeiro evento `type: "route"` do trace persistido. SQLite faz `SELECT` em `requests` com `created_at >= sinceMs` e lê o payload `route` em `trace_events`. O fake em memória filtra o mapa.

A agregação **não** mora no SQL. O store só lista; `aggregateStats` é função pura.

**Rationale**: FR-016, constitution (store faz I/O; domínio é puro). Percentil nearest-rank e custo `:free` ficam testáveis sem banco.

**Alternatives considered**:

- Agregar no SQLite com `AVG` — percentil e `:free` ficam opacos e o fake HTTP teria de reimplementar SQL.
- HTTP ler `DatabaseSync` direto — salta a camada store.

---

## Decisão 2: Query `since` com zod; default `24h`

**Decisão**: Schema `statsQuerySchema`: `since` opcional, regex `^[1-9][0-9]*[hd]$`. Omitido → `24h`. Inválido (`ontem`, `24`, `0h`, vazio) → `400` `{ error: "validation_error", issues }`. `h` = horas, `d` = dias. `sinceMs = now - duration`.

**Rationale**: FR-002–FR-004, FR-015.

**Alternatives considered**:

- Aceitar ISO-8601 — a spec fixa `<inteiro><h|d>`.
- Default silencioso para valor inválido — contradiz FR-004.

---

## Decisão 3: Custo `:free=0`; senão `promptTokens`

**Decisão**: `turnCost(modelUsed, promptTokens)` devolve `0` se `modelUsed` contém `:free` ou termina em `/free` (inclui `openrouter/free`); senão devolve `promptTokens`. Sem métricas ou sem modelo: custo `0`. Tokens da estatística são sempre a soma de `promptTokens` (inclusive turnos free).

**Rationale**: FR-008, FR-009 e a assumption da spec. Não há tabela de preço no projeto.

**Alternatives considered**:

- Preço em dólar por modelo — a spec não pede e não há tabela.
- Custo `llmCalls` — o pedido fala em tokens e `:free`.

---

## Decisão 4: Percentil nearest-rank

**Decisão**: Ordenar `latencyMs` crescente. Índice `Math.ceil((p / 100) * n) - 1`, preso a `[0, n-1]`. Lista vazia → `p50 = 0`, `p95 = 0`. Um único valor → ambos iguais a ele. Pedido sem métricas não entra na lista.

Para `[10, 20, 30, 40, 100]`: p50 índice `ceil(2.5)-1 = 2` → `30`; p95 índice `ceil(4.75)-1 = 4` → `100`.

**Rationale**: FR-010 e assumption da spec.

**Alternatives considered**:

- Percentil interpolado — a spec fixa nearest-rank.
- Incluir latência 0 para pedidos sem métricas — distorce p50/p95.

---

## Decisão 5: Envelope JSON de `GET /stats`

**Decisão**:

```json
{
  "since": "24h",
  "total": 3,
  "errors": 1,
  "tokens": 150,
  "cost": 70,
  "latencyMs": { "p50": 30, "p95": 100 },
  "byRoute": {
    "react": { "total": 2, "errors": 0, "tokens": 100, "cost": 20, "latencyMs": { "p50": 20, "p95": 40 } }
  },
  "byModel": {
    "openai/gpt-4o-mini": { "total": 1, "errors": 0, "tokens": 50, "cost": 50, "latencyMs": { "p50": 10, "p95": 10 } }
  }
}
```

`byRoute` e `byModel` são objetos chave → `StatsGroup`. Janela vazia: totais 0, `byRoute` e `byModel` `{}`. Grupo sem latências: `p50`/`p95` 0. Chave ausente de rota ou modelo: `unknown`.

`GET /stats` não grava request de observabilidade.

**Rationale**: A spec deixou o envelope para o plano.

**Alternatives considered**:

- Arrays `{ key, ... }` — objeto é mais simples de assertar por chave.
- Incluir `requestId` no `/stats` — a spec não pede.

---

## Decisão 6: Relógio injetável nos testes

**Decisão**: `createApp` aceita `now?: () => number` (default `Date.now`). A janela usa esse relógio. Testes gravam `createdAt` fixo e congelam `now`.

**Rationale**: SC-001 exige excluir pedido antigo sem esperar 24h reais.

**Alternatives considered**:

- `since=1h` e `createdAt` relativo a `Date.now()` no teste — funciona, mas `now` injetável deixa o limite da janela determinístico.

---

## Decisão 7: Erro = status `>= 400`

**Decisão**: `errors` conta `status >= 400`. `200` não é erro.

**Rationale**: Assumption da spec.

**Alternatives considered**:

- Só `5xx` — a spec diz `>= 400`.
