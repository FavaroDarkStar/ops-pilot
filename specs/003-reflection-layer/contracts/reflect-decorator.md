# Contract: `withReflection`

Arquivo: `src/agents/reflect.ts`

## Assinatura

```typescript
function withReflection(
  strategy: ReasoningStrategy,
  opts?: ReflectionOpts,
): ReasoningStrategy
```

Retorno: `name === "reflect:" + strategy.name`; `run(input: string): Promise<StrategyResult>`.

## ReflectionOpts / CritiqueResult

Ver [data-model.md](../data-model.md). Exportar `withReflection`, `enrichInputWithFeedback` (útil nos testes), tipos `CriticFn`, `CritiqueResult`, `ReflectionOpts`.

## Comportamento

| Caso | Efeito |
|------|--------|
| Aprovação imediata | 1× base, 1× crítico, 1 evento `critique`, `llmCalls` = base + 1 |
| Reprova → regenera → aprova | 2× base, 2× crítico, 2 `critique` |
| `maxReflections: 2`, sempre reprova | 3× base, 2× crítico, 2 `critique`, última resposta da base |
| `maxReflections: 0` | 1× base, 0 crítico, trace = da base |
| Base lança | propaga; sem crítica |
| Crítico inválido | `approved: true`; não derruba o processo |
| Feedback `""` | enrich com `(sem feedback adicional)` |
| Mesmo feedback repetido | ainda respeita o teto |

## Enrich

```text
[Critique - Round {N}]:
{feedback | (sem feedback adicional)}

Original request:
{original_input}
```

`N` é o `round` da crítica que reprovou.

## Crítico LLM (`createLLMCritic`)

Mesmo modelo (`modelFactory()`). Mensagem de usuário: pedido + observações concatenadas + resposta. Schema zod `{ approved, feedback }`.

Cada invocação bem-sucedida (ou fail-safe) conta **1** em `llmCalls` se chegou a chamar o modelo; fail-safe após tentativa falha ainda conta 1 se houve chamada. Mock `critic` sempre conta 1 por invocação do decorator (não há modelo).

## Testes

`src/agents/reflect.test.ts`: mock de `ReasoningStrategy` + `critic`. Sem `createModel`, sem rede.
