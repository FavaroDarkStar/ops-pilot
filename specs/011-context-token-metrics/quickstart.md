# Quickstart: Medição de Contexto

**Phase 1 output for** `specs/011-context-token-metrics/plan.md`

Guia de validação. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Features 008–010 já no código (`conversationId`, `userId`, `metrics.historyMessages`)
- Integração `/chat`: estratégia fake; **sem** LLM remoto
- `npm run dev`: `.env` com `OPENROUTER_*` e `OPSPILOT_DB` (ver `.env.example`)
- Nunca ler `.env` no código
- Conversa longa: servidor `dev` no ar; `.sh` precisa de `jq` e `curl`

Referências: [data-model.md](./data-model.md), [contracts/tokens.md](./contracts/tokens.md), [contracts/chat-http.md](./contracts/chat-http.md), [contracts/conversa-longa.md](./contracts/conversa-longa.md).

---

## 1. Validação automatizada

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `estimateTokens("")` | `0` (`SC-003`) |
| 2 | texto com length 5 | `1` (piso) |
| 3 | texto com length 8 | `2` |
| 4 | dublê com `usage_metadata.input_tokens` | esse valor (`SC-001`) |
| 5 | dublê só com `promptTokens` / `prompt_tokens` | esse valor |
| 6 | usage ausente / inválido | `0` (`SC-002`) |
| 7 | soma de duas mensagens com usage | soma dos prompts |
| 8 | `POST /chat` com fake `promptTokens: 42` | `metrics.promptTokens === 42`, distinto de `chars/4` |
| 9 | `POST /chat` com fake sem usage | `metrics.promptTokens === 0` |
| 10 | primeiro turno sem `userId` | `history=0`, `memories=0`, `currentMessage=estimateTokens(message)` |
| 11 | segundo turno da conversa | `contextBreakdown.history > 0` (`SC-004`) |
| 12 | turno com `userId` e fato recuperado | `contextBreakdown.memories > 0` (`SC-004`) |
| 13 | turno sem `userId` | `memories === 0` |
| 14 | `llmCalls`, `latencyMs`, `historyMessages` | permanecem (`SC-006`) |
| 15 | timeout / 400 / 404 | sem `200`; sem métricas de contexto |
| 16 | suíte | sem LLM remoto (`SC-007`) |

---

## 2. Smoke HTTP (opcional, com LLM)

```bash
npm run dev
```

```bash
curl -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste alertas ativos\"}"
```

**Esperado**: `200` com `metrics.promptTokens` > 0 (modelo real) e `contextBreakdown.currentMessage` igual a `floor(message.length/4)`.

Segundo turno com o `conversationId` devolvido: `contextBreakdown.history` > 0 e `promptTokens` tende a subir.

---

## 3. Conversa longa

Com `npm run dev` no ar:

```bash
# Git Bash / WSL
bash scripts/conversa-longa.sh

# PowerShell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts/conversa-longa.ps1

# Prompt de Comando
scripts\conversa-longa.cmd
```

**Esperado**: 30 linhas `turno NN | ... | promptTokens=<número> | ...`. Com modelo real o número é o usage do turno, não `n/a` (`SC-005`).

---

## 4. Conferir escopo

- Arena, bench e `npm run mcp` seguem sem contrato novo de medição HTTP
- Sem tabela nova
- `data/` permanece no `.gitignore`

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-007 observáveis na suíte / roteiros
- [ ] `POST /chat` devolve `promptTokens` real e `contextBreakdown` estimado
- [ ] Os três roteiros imprimem `promptTokens` por turno
