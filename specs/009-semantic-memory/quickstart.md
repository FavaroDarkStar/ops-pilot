# Quickstart: Memória Semântica

**Phase 1 output for** `specs/009-semantic-memory/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz (inclui `@huggingface/transformers`)
- Testes de limiar: embedder fake; store `:memory:`
- Teste semântico: embedding local real; a primeira execução pode baixar os pesos do MiniLM
- Integração `/chat`: estratégia fake + `FakeMemoryStore`; **sem** LLM remoto
- `npm run dev`: `.env` com `OPENROUTER_*` e `OPSPILOT_DB` (ver `.env.example`)
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/memory-store.md](./contracts/memory-store.md), [contracts/chat-http.md](./contracts/chat-http.md), [contracts/tools.md](./contracts/tools.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `remember` + `recall` no mesmo `userId` | fato volta (`Memory`, `RecallHit`) |
| 2 | `remember` com score `> 0.92` | uma linha só (`SC-004`) |
| 3 | quatro fatos elegíveis | `recall` devolve 3, maiores scores (`SC-003`) |
| 4 | score `< 0.3` | fora do recall |
| 5 | dois `userId` | isolamento (`SC-005`) |
| 6 | `forget` + `recall` | fato some (`SC-006`) |
| 7 | `forget` de outro `userId` | `MemoryNotFoundError`; memória alheia intacta |
| 8 | fato / query sem palavras de conteúdo em comum, embedder real | fato no recall (`SC-002`) |
| 9 | gravar em arquivo, fechar, reabrir | recall ainda acha (`SC-005`) |
| 10 | `POST /chat` com `userId` e fato gravado | fake vê o fato no input (`SC-001`) |
| 11 | `POST /chat` sem `userId` | input sem bloco de memória (`SC-007`) |
| 12 | `userId` inválido | `400`; fake não chamado |
| 13 | tools `remember` / `forget` com contexto | grava / apaga; sem `userId` recusa |
| 14 | suíte HTTP | sem LLM remoto |

Par sugerido do caso 8: fato `The checkout service charges cards through Stripe.` / query `Which payment processor does the shop use?`

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

Gravar um fato (via tool no chat com `userId`, ou chamada direta ao store em script de apoio). Depois:

```bash
curl -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"qual processador a loja usa?\",\"userId\":\"plantonista-1\"}"
```

**Esperado**: `200` com `conversationId`; a resposta pode usar o fato recuperado.

Repetir sem `userId`. **Esperado**: `200` no contrato 008; sem uso da memória daquele plantonista.

---

## 3. Conferir escopo

- Arena, bench e `npm run mcp` seguem sem `userId` e sem tools de memória
- `src/store/in-memory-store.ts` (`MemoryStore` do bench) inalterado
- `data/` permanece no `.gitignore`

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-007 observáveis na suíte
- [ ] `POST /chat` aceita `userId` opcional e injeta recall
- [ ] Store SQLite usa `:memory:` nos testes e o mesmo `OPSPILOT_DB` em produção
