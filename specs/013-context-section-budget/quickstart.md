# Quickstart: Orçamento de Contexto por Seção

**Phase 1 output for** `specs/013-context-section-budget/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Features 011 e 012 já no código (`estimateTokens`, `contextBreakdown`, janela 8, resumo)
- Integração `/chat`: estratégia fake; **sem** LLM remoto
- `npm run dev`: `.env` com `OPENROUTER_*` e `OPSPILOT_DB`; tetos opcionais `CONTEXT_BUDGET_*` (ver `.env.example`)
- Nunca ler `.env` no código

Referências: [data-model.md](./data-model.md), [contracts/context-builder.md](./contracts/context-builder.md), [contracts/context-budgets.md](./contracts/context-budgets.md), [contracts/chat-http.md](./contracts/chat-http.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | Seções abaixo dos tetos padrão | prompt com todas as seções presentes; pedido no final (`SC-001`) |
| 2 | `react` e outra estratégia fake no `/chat` | mesmo input montado (`SC-002`) |
| 3 | Sem memórias / resumo / janela | seção ausente omitida |
| 4 | Teto baixo de janela | mensagens antigas saem; recentes ficam (`SC-003`) |
| 5 | Teto baixo de memórias | menor `score` sai; maior fica (`SC-004`) |
| 6 | Sistema e pedido longos com tetos baixos | textos idênticos aos originais (`SC-005`) |
| 7 | Resumo acima do teto | cabe no teto; prefixo preservado (`SC-006`) |
| 8 | Sem `CONTEXT_BUDGET_*` | 200 / 1200 / 300 (`SC-007`) |
| 9 | Variável inválida | cai no padrão; turno não falha |
| 10 | Teto de janela baixo no `/chat` | `historyMessages` e `contextBreakdown.history` refletem o corte (`SC-008`) |
| 11 | Estouro só da janela | memórias e resumo intactos |
| 12 | Primeiro turno sem histórico | `input` cru; `currentMessage = estimateTokens(message)` |
| 13 | Suíte | sem LLM remoto (`SC-009`) |

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

Enviar um turno com histórico. **Esperado**: `200`; `historyMessages` e `contextBreakdown` presentes.

Subir de novo com `CONTEXT_BUDGET_WINDOW` bem baixo e repetir numa conversa longa. **Esperado**: o turno responde; o pedido atual continua no contexto interno; mensagens antigas podem sair.

---

## 3. Conferir escopo

- Arena, bench e `npm run mcp` seguem sem orçamento de conversa HTTP
- `run(string)` inalterado
- `.env.example` documenta `CONTEXT_BUDGET_SUMMARY`, `CONTEXT_BUDGET_WINDOW`, `CONTEXT_BUDGET_MEMORIES`

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-009 observáveis na suíte
- [ ] Tetos baixos cortam janela e memórias na ordem certa
- [ ] Sistema e pedido atual intactos
