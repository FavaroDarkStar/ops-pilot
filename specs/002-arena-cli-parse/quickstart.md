# Quickstart: Arena CLI Parse

Validação **sem LLM** (obrigatória) e um smoke opcional com o comando da aula.

## Validation 1 — Testes de parse (SC-001, FR-007)

```bash
npm test
```

**Esperado**: `src/arena.test.ts` cobre:

1. positional + `--strategies plan-and-execute` → `input` = pedido, não o default  
2. `--input` + `--strategies react` → `input` da flag  
3. falta de `--strategies` → lança `CliParseError`, mensagem **sem** `too_small`

`npm run typecheck` exit 0.

## Validation 2 — Precedência `--input` (SC-003)

No mesmo arquivo de teste: positional `"pedido B"` + `--input "pedido A"` → `input === "pedido A"`.

## Validation 3 — Comando da aula (opcional, precisa OpenRouter)

```bash
npm run arena -- "abra tres incidentes sev2 para os alertas do checkout, payment e catalog, nessa ordem, e resolva o primeiro" --strategies plan-and-execute
```

**Esperado desta fatia**: o pedido acima é o que o grafo recebe (não “Quais serviços têm alertas ativos?”). Abrir/resolver incidentes **não** é critério desta 002.

## Fora de escopo

Planner/replanner, tools, JSON store.
