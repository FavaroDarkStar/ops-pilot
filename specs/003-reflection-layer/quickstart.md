# Quickstart: Reflection Layer

Validação **sem LLM** (obrigatória). Smoke com OpenRouter é opcional.

## Pré-requisitos

`npm install` na raiz. Typecheck/test já verdes na 002.

## 1. Testes (SC-001, SC-002, SC-003, SC-005)

```bash
npm test
npm run typecheck
```

**Esperado**: `src/agents/reflect.test.ts` cobre:

| Cenário | Assert |
|---------|--------|
| Aprovação imediata | 1× base; 1 `critique`; `llmCalls` = base + 1 |
| 1 regeneração | 2× base; feedback no segundo `input`; 2 `critique` |
| Teto `maxReflections: 2` sempre reprova | 3× base; 2 críticas; `llmCalls` = 5 com mocks 1+1 |
| `maxReflections: 0` | 1× base; crítico não chamado |
| Base lança | propaga |
| Crítico inválido | fail-safe approve |

`src/arena.test.ts`: `reflect:react` / `reflect:plan-and-execute` parseiam; `reflect` continua `CliParseError`.

## 2. Arena sem rede

Só `parseArgs` + `name` da decorada. Não chamar `main()` nos testes.

## 3. Smoke opcional (OpenRouter)

```bash
npm run arena -- --strategies react,reflect:react --input "Quais serviços têm alertas ativos?"
```

**Esperado desta fatia**: header `Strategy: reflect:react`; `LLM calls` ≥ base + 1; possível `[critique]` no trace. Qualidade da resposta do LLM **não** é critério de aceite.

## Fora de escopo

Grafo ReAct/P&E, Postgres, `-- strategies` com espaço, persistir reflexão.
