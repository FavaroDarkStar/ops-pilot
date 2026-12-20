# Quickstart: Status de Provedores Externos

**Phase 1 output for** `specs/006-check-provider-status/plan.md`

Guia de validação end-to-end. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2
- `npm install` na raiz
- Testes da tool: **sem** rede e **sem** `OPENROUTER_API_KEY`
- Smoke opcional com agente: `OPENROUTER_API_KEY` e `OPENROUTER_MODEL` em `.env` (nunca ler `.env` no código)

Referências: [data-model.md](./data-model.md), [contracts/tools.md](./contracts/tools.md).

---

## 1. Validação automatizada (sem rede)

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | Fake 200 + JSON válido, `provider` omitido | uma linha com `github`, `indicator` e `description`; URL GitHub (`data-model.md` `Provider.statusUrl`) |
| 2 | Fake 200 + JSON válido, `provider=cloudflare` | uma linha Cloudflare; URL Cloudflare |
| 3 | Fake timeout/abort nas duas tentativas | `Error: ...`; grafo não aplicável (invoke direto); 2 chamadas |
| 4 | Fake 200 + corpo `{}` | `Error: ... invalid response`; 1 chamada |
| 5 | Fake 503 depois 200 válido | linha de sucesso; exatamente 2 chamadas |
| 6 | `createTools(store)` | 6 nomes, último `check_provider_status` |
| 7 | Suíte da tool | nenhum acesso à rede |

---

## 2. Smoke da statuspage real (opcional, fora da suíte)

Só para conferir o payload público, **não** faz parte de `npm test`:

```powershell
curl.exe -s https://www.githubstatus.com/api/v2/status.json
curl.exe -s https://www.cloudflarestatus.com/api/v2/status.json
```

**Esperado**: JSON com `status.indicator` e `status.description` (`data-model.md` `ProviderStatus`).

---

## 3. Tool via agente (opcional — requer API key e rede)

```bash
npm run dev
```

PowerShell:

```powershell
curl.exe -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"o GitHub esta fora do ar ou o problema e nosso?\"}"
```

**Esperado**: o trace pode incluir `check_provider_status`; a answer distingue status do provedor vs. falha interna.

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001–SC-005 observáveis nos testes com fake fetch
- [ ] Descrição de `check_provider_status` passa nas 6 regras (review em `src/tools/check-provider-status.ts`)
