# Arena CLI Contract

**Phase 1 output for** `specs/001-reasoning-nucleus/plan.md`

Interface: `src/arena.ts` via `npm run arena` (`tsx --env-file=.env src/arena.ts`).

---

## Command

```
npm run arena -- --strategies <lista> [--input <texto>] [--max-iterations <n>]
```

---

## Flags

| Flag | Type | Required | Default | Description |
|------|------|----------|---------|-------------|
| `--strategies` | string CSV | Sim | — | `react` e/ou `plan-and-execute` |
| `--input` | string | Não | `Quais serviços têm alertas ativos?` | Query enviada a todas as estratégias |
| `--max-iterations` | integer ≥ 1 | Não | `10` | Teto de iterações lógicas por estratégia |

Validação zod/CLI na borda: nomes desconhecidos, `--max-iterations` inválido → exit ≠ 0. Sem `OPENROUTER_API_KEY` ou `OPENROUTER_MODEL` → exit ≠ 0 antes de chamar LLM. Arena Postgres exige `DATABASE_URL`.

---

## Output (por estratégia, na ordem da flag)

```
════════════════════════════════════════
Strategy: react
════════════════════════════════════════

── Trace ──────────────────────────────
[thought]     ...
[action]      list_alerts({ "status": "firing" })
[observation] Found 3 firing alert(s): ...
[answer]      ...

── Metrics ────────────────────────────
LLM calls:   2
Latency:     4231 ms

── Answer ─────────────────────────────
...
```

Exit `0` se todas as estratégias pedidas terminarem sem erro não tratado. Falha não tratada: bloco `ERROR:` e exit `1` no fim (demais estratégias ainda rodam).

Limite de iterações:

```
[answer]      [Iteration limit reached after 10 steps. Partial result: ...]
```

Isso **não** é exit 1.

---

## ReasoningStrategy

Instanciação: `createModel()` (`src/agents/models.ts`) + `createTools(store)` + `maxIterations`. Nomes: `react`, `plan-and-execute`.
