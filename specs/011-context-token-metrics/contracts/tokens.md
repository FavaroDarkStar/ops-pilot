# Contract: medição de tokens

**Phase 1 output for** `specs/011-context-token-metrics/plan.md`

Módulo puro `src/context/tokens.ts`. Sem I/O.

---

## Constantes

| Nome | Valor |
|------|--------|
| `CHARS_PER_TOKEN` | `4` |

---

## `estimateTokens(text)` / `estimate_tokens(text)`

| | |
|---|---|
| **Entrada** | `TokenEstimate.text` (`string`) |
| **Saída** | `TokenEstimate.tokens` (`number`) |

- `Math.floor(text.length / 4)`
- `""` → `0`
- `estimate_tokens` é o mesmo binding de `estimateTokens`

---

## `promptTokensFromUsage(source)`

| | |
|---|---|
| **Entrada** | `unknown` — `AIMessage`, `{ raw, parsed }`, ou objeto de usage |
| **Saída** | `PromptUsage.promptTokens` |

Ordem:

1. `usage_metadata.input_tokens`
2. `response_metadata.tokenUsage.promptTokens`
3. `response_metadata.usage.prompt_tokens` ou `usage.input_tokens`
4. `input_tokens` / `promptTokens` / `prompt_tokens` no próprio objeto
5. se existir `raw`, repetir em `raw`

Qualquer valor ausente, não numérico, `NaN` ou `< 0` → `0`.

Não lê `output_tokens` nem `completionTokens`.

---

## `sumPromptTokens(sources)`

Soma `promptTokensFromUsage` de cada item. Lista vazia → `0`. É a base de `TurnPromptTokens.promptTokens`.

---

## Fora deste contrato

- Tokenizer do modelo
- Persistência
- HTTP
