# Arena CLI Contract — Reflection (emenda da 002)

Complementa `specs/002-arena-cli-parse/contracts/arena-cli.md`. Positionals, `--input` e `--max-iterations` **não** mudam.

## `--strategies` (CSV)

Valores válidos:

| Nome | Instância |
|------|-----------|
| `react` | `ReactStrategy` |
| `plan-and-execute` | `PlanExecuteStrategy` |
| `reflect:react` | `withReflection(ReactStrategy, { modelFactory: createModel })` |
| `reflect:plan-and-execute` | `withReflection(PlanExecuteStrategy, { modelFactory: createModel })` |

Default de `maxReflections` (2) na factory da arena; sem flag nova.

## Exemplos

```text
npm run arena -- --strategies reflect:react --input "Quais serviços têm alertas ativos?"
npm run arena -- --strategies react,reflect:react --input "Quais serviços têm alertas ativos?"
npm run arena -- "pedido..." --strategies reflect:plan-and-execute
```

## Erros (002)

Nome inválido (inclui `reflect` sem base) → `CliParseError`, mensagem humana que **lista os quatro nomes**, sem dump Zod. Sem filtro silencioso.

## Saída

`printResult` já usa o nome passado (`reflect:react`). Eventos `[critique]` com `content`. Métricas somadas pelo decorator.

## Testes

`src/arena.test.ts`: `parseArgs` aceita `reflect:react` e `reflect:plan-and-execute`; `react,reflect:react` no CSV; `reflect` sozinho ainda falha. Sem LLM.

Opcional no `reflect.test.ts`: `withReflection(base).name === "reflect:react"` quando `base.name === "react"`.
