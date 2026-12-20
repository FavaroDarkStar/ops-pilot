# Quickstart: Refletor de Aprendizado

**Phase 1 output for** `specs/010-learning-reflector/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Feature 009 já no código (`MemoryStore`, `userId` no `/chat`, tools `remember` / `forget`)
- Integração `/chat`: estratégia fake + `FakeMemoryStore` + destilador fake; **sem** LLM remoto
- `npm run dev`: `.env` com `OPENROUTER_*` e `OPSPILOT_DB` (ver `.env.example`)
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/learning-reflector.md](./contracts/learning-reflector.md), [contracts/chat-http.md](./contracts/chat-http.md), [contracts/tools.md](./contracts/tools.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | destilador fake `{ hasLearning: true, fact }` + `userId` | `remember` grava o fato (`SC-001`) |
| 2 | destilador fake `{ hasLearning: false }` (pedido pontual) | memória inalterada (`SC-002`) |
| 3 | fato destilado com marcador de segredo | nada gravado (`SC-003`) |
| 4 | `hasLearning: true` e `fact` vazio / saída inválida | nada gravado |
| 5 | destilador atrasado + `POST /chat` | `200` antes da gravação; depois do wait o fato existe (`SC-004`) |
| 6 | distill ou `remember` falha após `200` | resposta e histórico intactos (`SC-005`) |
| 7 | `POST /chat` sem `userId` | refletor não destila (`SC-007`) |
| 8 | timeout / erro da estratégia | refletor não agenda |
| 9 | `forget_preference` com descrição | fato some do recall (`SC-006`) |
| 10 | `forget_preference` de outro `userId` | memória alheia intacta |
| 11 | `forget_preference` sem `userId` | recusa; nada apagado |
| 12 | `forget_preference` sem hit `>= 0.3` | não encontrada; nada apagado |
| 13 | tools `remember` / `forget` de 009 | continuam funcionando |
| 14 | suíte HTTP | sem LLM remoto |

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

```bash
curl -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"prefiro respostas curtas no plantao\",\"userId\":\"plantonista-1\"}"
```

**Esperado**: `200` imediato no contrato atual. Segundos depois, um novo turno com o mesmo `userId` pode recuperar a preferência.

Pedido pontual:

```bash
curl -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste os alertas agora\",\"userId\":\"plantonista-1\"}"
```

**Esperado**: `200`; esse pedido não vira memória.

Sem `userId`:

```bash
curl -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"prefiro respostas curtas\"}"
```

**Esperado**: `200`; sem aprendizado automático.

---

## 3. Conferir escopo

- Arena, bench e `npm run mcp` seguem sem refletor e sem `forget_preference`
- Tabela `memories` inalterada
- `data/` permanece no `.gitignore`

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-007 observáveis na suíte
- [ ] `POST /chat` responde sem esperar o aprendizado
- [ ] `forget_preference` esquece pela descrição no `userId` do turno
