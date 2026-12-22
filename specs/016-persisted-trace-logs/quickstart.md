# Quickstart: Trace Persistido e Logs JSON

**Phase 1 output for** `specs/016-persisted-trace-logs/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Features 004, 005, 014 e 015 já no código (`POST /chat`, SQLite, grafo, `modelUsed`)
- Integração `/chat` e `GET /requests/:id`: estratégia fake + `MemoryRequestStore` ou SQLite `:memory:`; **sem** LLM remoto
- `npm run dev`: `.env` com `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_MODEL_FALLBACK` e `OPSPILOT_DB`
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/chat-http.md](./contracts/chat-http.md), [contracts/requests-http.md](./contracts/requests-http.md), [contracts/request-store.md](./contracts/request-store.md), [contracts/logger.md](./contracts/logger.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `POST /chat` válido | `200`; `requestId` no corpo = cabeçalho `x-request-id` (`SC-001`) |
| 2 | Dois `POST /chat` | `requestId` distintos |
| 3 | `400` / `404` / `422` / `503` / `504` | erro com `requestId` no corpo e no cabeçalho |
| 4 | Cliente envia `x-request-id` | resposta usa o id gerado pelo servidor |
| 5 | Depois do `200` | `requests` tem métricas; `trace_events` tem `node` e payload na ordem do chat (`SC-002`, `SC-003`) |
| 6 | `GET /requests/:id` do turno | `200` com registro + `trace` ordenado |
| 7 | `GET /requests/:id` inexistente | `404` `request_not_found` (`SC-004`) |
| 8 | `GET /requests/:id` com id só espaços | `400` |
| 9 | Turno com N eventos | ≥ N linhas JSON `chat.trace`; nenhuma linha contém mensagem, `answer` ou payload (`SC-005`) |
| 10 | Store SQLite em arquivo temp, fechar e reabrir | `get` ainda encontra o pedido (`SC-006`) |
| 11 | Suíte | sem LLM remoto (`SC-007`) |

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

```powershell
curl.exe -s -D - -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste alertas ativos\"}"
```

**Esperado**: `200`; cabeçalho `x-request-id`; corpo com o mesmo `requestId`. Uma linha JSON por evento no terminal do servidor, sem o texto do pedido.

```powershell
curl.exe -s http://localhost:3000/requests/<requestId>
```

**Esperado**: `200` com `metrics` e `trace` ordenado.

---

## 3. Conferir escopo

- Arena, bench e MCP inalterados
- `503` / `504` continuam sem gravar a conversa
- Tabelas novas no mesmo `OPSPILOT_DB`
- Log sem payload; SQLite e HTTP conservam o payload

---

## Done quando

- [x] `npm test` + `npm run typecheck` verdes
- [x] SC-001–SC-007 observáveis na suíte
- [x] `requestId` no corpo e no cabeçalho de todo `/chat`
- [x] `GET /requests/:id` devolve registro + trace ordenado
- [x] Logger emite uma linha JSON por evento, só metadados
