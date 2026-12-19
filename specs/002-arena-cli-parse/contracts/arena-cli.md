# Arena CLI Contract (emenda 002)

Substitui a forma de **entrada** em `specs/001-reasoning-nucleus/contracts/arena-cli.md`. Saída (trace/métricas) inalterada.

## Command (aula)

```text
npm run arena -- "<pedido em linguagem natural>" --strategies plan-and-execute
```

Equivalente explícito:

```text
npm run arena -- --strategies plan-and-execute --input "<pedido>"
```

## Argv que `parseArgs` recebe (após o `--` do npm)

| Forma | Exemplo argv | `input` | `strategies` |
|-------|----------------|---------|--------------|
| Aula | `["abra tres incidentes...", "--strategies", "plan-and-execute"]` | pedido | `[plan-and-execute]` |
| Flag | `["--input", "pedido A", "--strategies", "react"]` | `pedido A` | `[react]` |
| Conflito | `["pedido B", "--input", "pedido A", "--strategies", "react"]` | `pedido A` | `[react]` |
| Default | `["--strategies", "react"]` | `Quais serviços têm alertas ativos?` | `[react]` |

## Flags

| Flag | Required | Notes |
|------|----------|--------|
| `--strategies` | Sim | CSV: `react`, `plan-and-execute` |
| `--input` | Não | prevalece sobre positional |
| `--max-iterations` | Não | default 10 |

Positionals: qualquer token que **não** começa com `--`.

## Erros

| Situação | Exit | Mensagem (ideia) |
|----------|------|------------------|
| Sem `--strategies` / vazio / nome inválido | 1 | `Informe --strategies com um ou mais de: react, plan-and-execute` |
| `--max-iterations` inválido | 1 | frase humana, não JSON Zod |

Não imprimir `origin`, `too_small`, `path`.

## Source

`parseArgs` e `main` em `src/arena.ts`. Testes: `src/arena.test.ts`.
