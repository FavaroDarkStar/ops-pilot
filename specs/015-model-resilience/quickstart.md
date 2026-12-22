# Quickstart: Resiliência de Modelo

**Phase 1 output for** `specs/015-model-resilience/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Features 004 e 014 já no código (`POST /chat`, grafo de produção)
- Integração `/chat` e testes da fábrica: runnables fake; **sem** LLM remoto
- `npm run dev`: `.env` com `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_MODEL_FALLBACK` e `OPSPILOT_DB`
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/models.md](./contracts/models.md), [contracts/trace.md](./contracts/trace.md), [contracts/chat-http.md](./contracts/chat-http.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | Principal fake falha uma vez e responde | sucesso; reserva não chamada (`SC-001`) |
| 2 | Principal responde na primeira | reserva não chamada; sem evento `fallback` |
| 3 | Principal esgota 3 tentativas; reserva responde | sucesso (`SC-002`) |
| 4 | Só o principal atendeu | `modelUsed` = principal; sem `fallback` (`SC-003`) |
| 5 | Reserva atendeu a resposta | evento `fallback` + `modelUsed` = reserva (`SC-004`) |
| 6 | Principal e reserva falham | `503` `model_unavailable`; turno não gravado (`SC-005`) |
| 7 | `createModel` / bootstrap sem `OPENROUTER_MODEL_FALLBACK` | `ConfigError`; servidor não inicia (`SC-006`) |
| 8 | Timeout durante retry/fallback | `504`; não `503` |
| 9 | Body inválido / conversa inexistente | `400` / `404`; modelo não chamado |
| 10 | Suíte | sem LLM remoto (`SC-007`) |

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

```powershell
curl.exe -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste alertas ativos\"}"
```

**Esperado**: `200`; `metrics.modelUsed` preenchido; sem evento `fallback` se o principal atendeu.

---

## 3. Conferir escopo

- Arena e bench usam a mesma fábrica e exigem `OPENROUTER_MODEL_FALLBACK`
- `npm run mcp` segue sem modelo de linguagem
- `run(string)` das estratégias inalterado
- `.env.example` lista `OPENROUTER_MODEL_FALLBACK`

---

## Done quando

- [x] `npm test` + `npm run typecheck` verdes
- [x] SC-001–SC-007 observáveis na suíte
- [x] Retry no principal antes da reserva
- [x] `503` só na falha total dos modelos
