# Quickstart: Sumarização de Histórico

**Phase 1 output for** `specs/012-history-summarization/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Features 008 e 011 já no código (`conversationId`, `historyMessages`, `contextBreakdown`)
- Integração `/chat`: estratégia fake + sumarizador fake; **sem** LLM remoto
- Store de resumo: `:memory:` ou `MemoryConversationSummaryStore`
- `npm run dev`: `.env` com `OPENROUTER_*` e `OPSPILOT_DB` (ver `.env.example`)
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/chat-http.md](./contracts/chat-http.md), [contracts/summary-store.md](./contracts/summary-store.md), [contracts/summarizer.md](./contracts/summarizer.md), [contracts/conversation-store.md](./contracts/conversation-store.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `selectHistoryWindow` com 0–8 mensagens | todas em `recent`; `batch = null`; sem overflow (`SC-001`) |
| 2 | 9–15 mensagens, `coveredCount = 0` | overflow 1–7 + 8 recentes; `batch = null` |
| 3 | 16 mensagens, `coveredCount = 0` | `batch` com as 8 mais antigas (`PruneBatch.size`) |
| 4 | `SqliteConversationSummaryStore(":memory:")` upsert + get | mesmo `ConversationSummary.summary` e `coveredCount` |
| 5 | get sem resumo | `null` |
| 6 | gravar resumo em arquivo, fechar, reabrir | resumo permanece (`SC-006`) |
| 7 | duas conversas | resumo isolado (`SC-006`) |
| 8 | `POST /chat` com ≤ 8 mensagens | fake vê as mensagens por extenso; sem `summarize`; sumarizador não chamado |
| 9 | 16 mensagens gravadas + decisão plantada | fake vê resumo + 8 recentes; decisão no resumo de teste; `summarize` no `trace` (`SC-002` / `SC-005`) |
| 10 | após o primeiro resumo, 1–7 mensagens novas fora da janela | sumarizador não chamado; texto persistido igual (`SC-003`) |
| 11 | segundo lote de 8 | uma invocação com `previousSummary`; upsert substitui (`SC-004`) |
| 12 | sumarizador fake falha ou devolve vazio | `200`; sem `summarize`; resumo anterior intacto |
| 13 | timeout da estratégia depois de um lote elegível | `504`; cursor não avança |
| 14 | lote resumido | `listMessages` ainda contém as mensagens originais |
| 15 | `historyMessages` | conta só mensagens por extenso |
| 16 | `contextBreakdown.history` | inclui o texto do resumo quando injetado |
| 17 | suíte | sem LLM remoto (`SC-007`) |

Testes 008/011 que ainda esperam janela 12 devem refletir a janela 8 + overflow desta feature.

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

Abrir uma conversa e enviar turnos até haver 16 mensagens gravadas (8 turnos). No turno seguinte:

**Esperado**: `200`; `trace` contém `summarize`; o input interno passa a levar o resumo. Turnos imediatamente seguintes **não** repetem `summarize` até o próximo lote.

Reiniciar `npm run dev` e continuar o mesmo `conversationId`. **Esperado**: o resumo segue no mesmo `OPSPILOT_DB`.

---

## 3. Conferir escopo

- Arena, bench e `npm run mcp` seguem sem poda de conversa HTTP
- Mensagens originais permanecem em `messages`
- `data/` permanece no `.gitignore`

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-007 observáveis na suíte
- [ ] Janela recente = 8; resumo só em lote de 8
- [ ] Store SQLite usa `:memory:` nos testes e o mesmo `OPSPILOT_DB` em produção
