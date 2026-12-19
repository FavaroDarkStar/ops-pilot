# Research: Arena CLI Parse

**Phase 0** — `specs/002-arena-cli-parse`

Nenhum NEEDS CLARIFICATION.

---

## Decision 1 — Positionals = input (aula)

**Decision**: Tokens que não começam com `--` entram num array `positional`. `input` = `--input` trimado se não vazio; senão `positional.join(" ").trim()`; senão default da 001.

**Rationale**: `npm` entrega `process.argv` **depois** do `--` do npm. Comando da aula:

```text
["abra tres incidentes ...", "--strategies", "plan-and-execute"]
```

O parser atual dá `continue` em não-flags e perde o pedido.

**Alternatives considered**:

- Só documentar `--input` — quebra o demo do professor
- Aceitar `-- strategies` com espaço — fora do escopo da spec

---

## Decision 2 — Zod por baixo, erro humano na borda

**Decision**: Continuar validando nomes/estratégias internamente. Capturar falha (incluindo `ZodError`) e lançar `CliParseError` com mensagem fixa, por exemplo: `Informe --strategies com um ou mais de: react, plan-and-execute`. `main` imprime `Error: <message>` e exit 1. `JSON.stringify` do Zod **não** vai para stdout/stderr.

**Rationale**: FR-006 / SC-004. Validação na fronteira permanece (constitution).

**Alternatives considered**:

- Remover zod — perde enum
- `safeParse` + map de issues — mais código; mensagem única basta

---

## Decision 3 — Testes só de `parseArgs`

**Decision**: `src/arena.test.ts` importa `parseArgs` (e `CliParseError` se exportado). Sem `main()`, sem modelo.

**Rationale**: FR-007, SC-001. Isola a fatia do grafo (FR-008).
