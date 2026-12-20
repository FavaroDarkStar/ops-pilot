# Quickstart: Persistência Real de Operações

**Phase 1 output for** `specs/005-sqlite-ops-store/plan.md`

Guia de validação end-to-end. Sem código de implementação completo.

---

## Pré-requisitos

- Node.js 22.23.2 (com `node:sqlite`)
- `npm install` na raiz
- Para smoke HTTP com LLM: `OPENROUTER_API_KEY` e `OPENROUTER_MODEL` em `.env`
- Persistência: `OPSPILOT_DB` opcional (default `./data/opspilot.db`)

Referências: [data-model.md](./data-model.md), [contracts/ops-store.md](./contracts/ops-store.md), [contracts/tools.md](./contracts/tools.md).

---

## 1. Validação automatizada (sem rede)

```bash
npm test
npm run typecheck
```

**Esperado**: verdes, incluindo:

| # | Caso | Esperado |
|---|------|----------|
| 1 | `SqliteOpsStore(":memory:")` + seed ×2 | 5 services, 6 alerts (3/3), 3 runbooks; sem duplicar PKs |
| 2 | create → getIncidents(`open`) → resolve → getIncidents(`resolved`) | ciclo completo; `resolvedAt` preenchido |
| 3 | filtros `open` / `resolved` / all (via store ou tool) | contagens corretas |
| 4 | INSERT inválido em tier/severity/status | rejeitado por CHECK |
| 5 | tools (5) sobre `:memory:` | sem rede; `consultar_runbook` hit/miss; `list_incidents` default `open` |
| 6 | bench types ainda usam `MemoryStore` + `bench-seed.json` | checks C1–C3 reproduzíveis; bench não exige `data/opspilot.db` |

---

## 2. Persistência em arquivo (smoke manual)

PowerShell:

```powershell
Remove-Item -Recurse -Force -ErrorAction SilentlyContinue data
$env:OPSPILOT_DB = "./data/opspilot.db"
npm run seed
npm run dev
```

Abrir um incidente via `POST /chat` ou pela arena. Reiniciar o processo com o **mesmo** `OPSPILOT_DB` e listar incidentes: o incidente anterior MUST permanecer (SC-001).

**Esperado**: `data/` criado; `data/` ignorado pelo git.

---

## 3. Tools via agente (opcional — requer API key)

```bash
npm run dev
```

PowerShell:

```powershell
curl.exe -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste incidentes abertos e mostre o runbook de payments\"}"
```

**Esperado**: ações podem incluir `list_incidents` e/ou `consultar_runbook`; answer referencia conteúdo seedado.

---

## 4. Bench reproduzível (in-memory)

```bash
npm run bench
```

**Esperado**: usa `MemoryStore` + `src/store/bench-seed.json`; não cria/depende de `./data/opspilot.db`. C3 continua ancorado em `payment-api`.

---

## Done quando

- [ ] `npm test` + `npm run typecheck` verdes
- [ ] SC-001: reiniciar com o mesmo `OPSPILOT_DB`, abrir incidente, reiniciar, listar
- [ ] `data/` no `.gitignore`
- [ ] Descrições das 5 tools passam nas 6 regras (review em `src/tools/`)
