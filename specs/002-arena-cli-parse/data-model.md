# Data Model: Arena CLI Parse

**Phase 1** — emenda de parse; sem entidades de persistência novas.

## ArenaArgs

| Field | Type | Constraints |
|-------|------|-------------|
| `strategies` | `("react" \| "plan-and-execute")[]` | min 1 |
| `input` | `string` | min 1 após resolução (positional / `--input` / default) |
| `maxIterations` | `number` | integer ≥ 1; default `10` (001) |

**Resolução de `input` (ordem):**

1. `--input` presente e não vazio → esse valor  
2. senão positionals concatenados com espaço, se houver  
3. senão `"Quais serviços têm alertas ativos?"`

## CliParseError

| Field | Notes |
|-------|--------|
| `name` | `"CliParseError"` |
| `message` | frase humana; cita `--strategies` e `react`, `plan-and-execute` quando a falha for de estratégia |

Estende `Error`. Usado quando falta estratégia, lista vazia ou nome inválido; também se `--max-iterations` for inválido (comportamento 001, mensagem humana).
