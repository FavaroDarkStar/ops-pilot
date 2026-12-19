# Data Model: Reflection Layer

**Phase 1** — `specs/003-reflection-layer`

Sem persistência. Estado só no `run()` da decorada.

## CritiqueResult

| Campo | Tipo | Regras |
|-------|------|--------|
| `approved` | `boolean` | `true` encerra; `false` regenera se ainda houver rodadas |
| `feedback` | `string` | pode ser vazio; vazio → `(sem feedback adicional)` no enrich |

Schema zod: `{ approved: z.boolean(), feedback: z.string() }`.

Fail-safe (FR-012): parse/invoke inválido → `{ approved: true, feedback: "" }`.

## ReflectionOpts

| Campo | Tipo | Default | Notas |
|-------|------|---------|-------|
| `maxReflections` | `number` | `2` | `0` = só a base, sem crítico |
| `critic` | `CriticFn` | — | testes; se presente, ignora `modelFactory` |
| `modelFactory` | `() => ChatOpenAI` | — | produção; mesmo `createModel` |

Invariante: `maxReflections > 0` sem `critic` e sem `modelFactory` ≡ `maxReflections: 0`.

## CriticFn

```typescript
type CriticFn = (answer: string, trace: TraceEvent[]) => Promise<CritiqueResult>;
```

Não lança: erros internos viram fail-safe no `createLLMCritic`.

## TraceEvent (extensão)

Arquivo: `src/domain/types.ts`

| Campo | Novo? | Uso no decorator |
|-------|-------|------------------|
| `type` | não | `"critique"` |
| `content` | não | feedback ou `[Crítico aprovou sem feedback]` |
| `tool` / `toolArgs` | não | ausentes |
| `round` | sim | 1-based |
| `approved` | sim | decisão do crítico |
| `timestampMs` | sim | `Date.now()` |

Eventos `critique` do Plan-and-Execute (replanner) **não** preenchem os novos campos.

## ReflectionStrategy (conceitual)

Objeto retornado por `withReflection`. Não é classe obrigatória.

| | |
|--|--|
| `name` | `reflect:<strategy.name>` |
| `run(input)` | ciclo abaixo |

```text
startedAt = now
current = base.run(input)
acumular trace + llmCalls da base
se max efetivo == 0: return (latency wall-clock)

para round = 1 .. max:
  critique = critic(answer, trace da rodada atual)
  append evento critique
  se approved: break
  current = base.run(enrich(originalInput, round, feedback))
  acumular trace + llmCalls

return answer da última base; trace acumulado; llmCalls + N críticas; latencyMs
```

Trace da rodada atual passado ao crítico = `current.trace` daquela invocação da base (observações daquela tentativa), não o acumulado de rodadas anteriores — o crítico julga a tentativa corrente.

## ArenaArgs (emenda 002)

`strategies`: array min 1 de

`react | plan-and-execute | reflect:react | reflect:plan-and-execute`

`CliParseError.message` para estratégia inválida cita os **quatro** nomes.
