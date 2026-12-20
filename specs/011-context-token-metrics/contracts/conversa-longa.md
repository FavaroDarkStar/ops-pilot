# Contract: roteiros conversa-longa

**Phase 1 output for** `specs/011-context-token-metrics/plan.md`

Roteiros de laboratório: 30 turnos no mesmo `conversationId` via `POST /chat`. Turno 3 planta a decisão do freeze.

---

## Arquivos

| Arquivo | Papel |
|---------|--------|
| `scripts/conversa-longa.sh` | bash + `curl` + `jq` |
| `scripts/conversa-longa.ps1` | PowerShell nativo, sem `jq` |
| `scripts/conversa-longa.cmd` | Encaminha para `conversa-longa.ps1` |

---

## Entrada

| Variável | Default | Uso |
|----------|---------|-----|
| `BASE_URL` | `http://localhost:3000` | Base do `POST /chat` |
| `USER_ID` | `u-plantao` | `userId` de cada turno |
| `CHARS_PER_TOKEN` | `4` | Estimativa local de req/res (`TokenEstimate`) |

---

## Saída por turno

Cada turno bem-sucedido imprime uma linha com, no mínimo:

- número do turno
- `conversationId`
- `promptTokens` lido de `metrics.promptTokens` (`ChatMetrics.promptTokens`)

Se `metrics.promptTokens` estiver ausente, imprimir `n/a` e seguir.

A estimativa local `req≈` / `res≈` (`floor(chars/4)`) pode continuar; ela **não** substitui `promptTokens`.

Falha HTTP ou JSON sem `conversationId` aborta o roteiro.

---

## Fora deste contrato

- Alterar a lista de 30 mensagens
- Exigir `recalledMemories` no HTTP
- Arena, bench, MCP
