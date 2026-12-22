# Quickstart: Estatísticas de Pedidos

**Phase 1 output for** `specs/017-request-stats/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- Feature 016 já no código (`requests` / `trace_events`)
- Testes: store fake ou `:memory:`; **sem** LLM remoto
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/stats-http.md](./contracts/stats-http.md), [contracts/request-store.md](./contracts/request-store.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | 3 pedidos na janela, 1 erro | `total=3`, `errors=1` (`SC-001`) |
| 2 | Pedido fora de `24h` | não entra |
| 3 | Tokens 100+50 pagos | `tokens=150`, `cost=150` (`SC-002`) |
| 4 | Modelo `:free` com 80 tokens | `tokens` inclui 80; custo do turno 0 |
| 5 | Latências 10,20,30,40,100 | p50=30, p95=100 (`SC-003`) |
| 6 | `byRoute` / `byModel` | somas de `total` = `total` geral (`SC-004`) |
| 7 | `since=ontem` | `400` (`SC-005`) |
| 8 | `since` omitido | equivale a `24h` |
| 9 | Janela vazia | zeros e recortes `{}` (`SC-006`) |
| 10 | Suíte | sem LLM remoto (`SC-007`) |

---

## 2. Smoke HTTP (opcional)

```bash
npm run dev
```

```powershell
curl.exe -s "http://localhost:3000/stats?since=24h"
```

**Esperado**: `200` com `total`, `errors`, `tokens`, `cost`, `latencyMs`, `byRoute`, `byModel`.

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-007 observáveis na suíte
- [ ] `:free` zera custo e p50/p95 nearest-rank
