# Quickstart: Grafo Unificado de Produção

**Phase 1 output for** `specs/014-unified-production-graph/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Features 004, 003 e 013 já no código (`POST /chat`, `withReflection`, `buildContext`)
- Integração `/chat`: estratégias fake + router fake; **sem** LLM remoto
- `npm run dev`: `.env` com `OPENROUTER_*` e `OPSPILOT_DB`
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/production-graph.md](./contracts/production-graph.md), [contracts/router.md](./contracts/router.md), [contracts/trace.md](./contracts/trace.md), [contracts/chat-http.md](./contracts/chat-http.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `POST /chat` só com `message` | `200`; grafo escolhe rota; `answer` + `trace` + `metrics` (`SC-001`) |
| 2 | Router fake escolhe `plan-and-execute` | só essa fake roda (`SC-002`) |
| 3 | Sucesso | exatamente um evento `route` com rota e motivo (`SC-003`) |
| 4 | Qualquer `200` | todo evento tem `node` (`SC-004`) |
| 5 | `strategy: "plan-and-execute"` com router que escolheria `react` | `plan-and-execute` roda; `route.override === true` (`SC-005`) |
| 6 | `strategy: "nope"` | `422`; nenhuma fake roda (`SC-006`) |
| 7 | Router de produção / prompt | tabela das três rotas; decisão `{ route, reason }` (`SC-007`) |
| 8 | Override | router fake **não** é chamado |
| 9 | Router fake `llmCalls` | `metrics.llmCalls` = estratégia + 1 |
| 10 | Saída inválida do router fake | `500` `invalid_route`; sem fallback |
| 11 | `strategy: "reflect"` | nó `reflect`; sem dupla reflexão se `reflect: true` |
| 12 | Turno com resumo 012 | `summarize` tem `node: "context"` |
| 13 | Suíte | sem LLM remoto (`SC-008`) |

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

```powershell
curl.exe -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste alertas ativos\"}"
```

**Esperado**: `200`; `trace` começa com `route` (`node: "router"`); demais eventos têm `node`.

Repetir com `"strategy":"react"`. **Esperado**: `route.override === true`; `reason` = `override do cliente`.

---

## 3. Conferir escopo

- Arena, bench e `npm run mcp` seguem sem o grafo de produção
- Registry da arena continua só `react` e `plan-and-execute` (mais `reflect:*` na arena)
- `run(string)` das estratégias inalterado

---

## Done quando

- [x] `npm test` + `npm run typecheck` verdes
- [x] SC-001–SC-008 observáveis na suíte
- [x] Omitir `strategy` aciona o roteador
- [x] Override aparece no evento `route`
