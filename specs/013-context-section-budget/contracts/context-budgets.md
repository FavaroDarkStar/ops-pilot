# Contract: Context budgets

**Phase 1 output for** `specs/013-context-section-budget/plan.md`

Leitura dos tetos por seção. Sem `dotenv`. Sem ler o arquivo `.env`.

---

## Variáveis

| Variável | Seção (`SectionBudget.section`) | Padrão (`SectionBudget.limit`) |
|----------|----------------------------------|--------------------------------|
| `CONTEXT_BUDGET_SUMMARY` | `summary` | `200` |
| `CONTEXT_BUDGET_WINDOW` | `window` | `1200` |
| `CONTEXT_BUDGET_MEMORIES` | `memories` | `300` |

Sistema e pedido atual não têm variável: são `UntouchableSection`.

---

## `readContextBudgets`

```typescript
readContextBudgets(env?: NodeJS.ProcessEnv): ContextBudgets
```

| Valor da variável | Resultado |
|-------------------|-----------|
| ausente | padrão; `SectionBudget.source = default` |
| inteiro `>= 0` em decimal | esse teto; `source = env` |
| vazio, não numérico, negativo, não inteiro | padrão; `source = default` |

Nunca lança. Nunca falha o turno.

Unidade do teto: `estimateTokens` (`floor(chars/4)`).

`.env.example` lista as três variáveis com os padrões, para o laboratório copiar.

---

## Fora deste contrato

- Orçamento global
- Recusar o `POST /chat` por estouro
- Tetos para arena, bench ou MCP
