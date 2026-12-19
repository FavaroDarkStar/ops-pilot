# Quickstart & Validation Guide: OpsPilot Reasoning Nucleus

**Phase 1 output for** `specs/001-reasoning-nucleus/plan.md`

Validação ponta a ponta. Entidades: [data-model.md](./data-model.md). Tools: [contracts/tools.md](./contracts/tools.md). CLI: [contracts/arena-cli.md](./contracts/arena-cli.md).

---

## Prerequisites

```bash
npm install
npm run typecheck
```

`.env` local (não versionar; não ler no chat do agente): `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `DATABASE_URL`. Copiar de `.env.example`.

Postgres acessível. Depois do implement:

```bash
npm run seed
```

**Esperado**: 5 serviços e 6 alertas (3 firing, 3 resolved); reexecução não duplica. Cobre SC-006.

---

## Validation 1 — Unit tests (sem rede)

```bash
npm test
```

**Esperado**: testes de `MemoryStore` + seed em memória e de `trace/builder` passam; exit 0. Cobre SC-004.

---

## Validation 2 — Typecheck

```bash
npm run typecheck
```

Exit 0.

---

## Validation 3 — Alertas ativos (US1)

```bash
npm run arena -- --strategies react --input "Quais alertas estão ativos?"
```

**Esperado**: action `list_alerts` com `firing`; answer cita `payment-api`, `auth-service`, `order-service`; não trata os resolved como ativos; `llmCalls ≥ 1`; `latencyMs < 30000`.

---

## Validation 4 — Abrir e resolver incidente (US2)

```bash
npm run arena -- --strategies react --input "Abra um incidente crítico para o serviço payment-api chamado 'Alta taxa de erros'"
```

Depois, com o ID impresso:

```bash
npm run arena -- --strategies react --input "Resolva o incidente inc-XXXX"
```

**Esperado**: `open_incident` / `resolve_incident` no trace; confirmação na answer.

---

## Validation 5 — Incidente inexistente (US2.3)

```bash
npm run arena -- --strategies react --input "Resolva o incidente inc-nao-existe"
```

Agente informa que não encontrou; sem exception não tratada.

---

## Validation 6 — Arena comparativa (US3)

```bash
npm run arena -- --strategies react,plan-and-execute --input "Quais serviços têm alertas ativos?"
```

Dois blocos; Plan-and-Execute tem `[plan]`; ambos têm `[answer]`; exit 0.

---

## Validation 7 — Max iterations (US3.2)

```bash
npm run arena -- --strategies react --max-iterations 3 --input "Quais serviços têm alertas ativos e incidentes abertos? Lista tudo em detalhes."
```

Não trava; se estourar, `[answer]` de limite de iteração.

---

## Validation 8 — Sem API key

```bash
tsx src/arena.ts --strategies react --input "test"
```

(sem `--env-file`) Exit ≠ 0: variável OpenRouter ausente.
