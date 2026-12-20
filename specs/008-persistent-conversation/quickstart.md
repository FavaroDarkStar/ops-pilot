# Quickstart: Conversa Persistente

**Phase 1 output for** `specs/008-persistent-conversation/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Testes: **sem** LLM e **sem** rede; store de conversa `:memory:` ou `MemoryConversationStore`
- `npm run dev`: `.env` com `OPENROUTER_*` e `OPSPILOT_DB` (ver `.env.example`)
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/chat-http.md](./contracts/chat-http.md), [contracts/conversation-store.md](./contracts/conversation-store.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `SqliteConversationStore(":memory:")` `create` + `append` + `lastMessages` | ordem cronológica; no máximo N (`ConversationMessage`) |
| 2 | `lastMessages` em conversa vazia | `[]` |
| 3 | `append` / `lastMessages` em id inexistente | `ConversationNotFoundError` |
| 4 | `role` fora de `user` \| `assistant` | rejeitado (`MessageRole`) |
| 5 | gravar em arquivo, fechar, reabrir | mesmo histórico (`SC-004`) |
| 6 | `POST /chat` sem `conversationId` | `200` com `conversationId` novo e `historyMessages: 0` |
| 7 | segundo `POST /chat` com o id | fake vê o histórico do 1º turno; `historyMessages: 2` |
| 8 | duas conversas | histórico isolado |
| 9 | mais de 12 mensagens gravadas | prompt só com as 12 últimas; `historyMessages: 12` |
| 10 | `conversationId` inexistente | `404` `conversation_not_found`; fake não chamado |
| 11 | `conversationId` inválido | `400`; fake não chamado |
| 12 | timeout da estratégia | `504`; `lastMessages` sem o turno falho |
| 13 | suíte | sem LLM e sem rede |

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

```bash
curl -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste os incidentes\"}"
```

**Esperado**: JSON com `answer`, `trace`, `metrics.historyMessages` (`0` no primeiro turno) e `conversationId`.

Repetir com o mesmo `conversationId` e uma pergunta de continuação (`"e os críticos?"`). **Esperado**: mesmo `conversationId`; `historyMessages` ≥ 2.

Reiniciar `npm run dev` e repetir com o id. **Esperado**: o histórico continua disponível no mesmo `OPSPILOT_DB`.

---

## 3. Conferir escopo

- Arena, bench e `npm run mcp` seguem sem `conversationId`
- `data/` permanece no `.gitignore`

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-006 observáveis na suíte
- [ ] `POST /chat` devolve `conversationId` e `metrics.historyMessages`
- [ ] Store SQLite usa `:memory:` nos testes e o mesmo `OPSPILOT_DB` em produção
