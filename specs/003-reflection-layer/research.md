# Research: Reflection Layer

**Phase 0** — `specs/003-reflection-layer`

Nenhum NEEDS CLARIFICATION. Padrões já no repo: `ReasoningStrategy`, `withStructuredOutput` + zod no planner/replanner, `parseArgs` da 002.

---

## Decision 1 — Injeção do crítico

**Decision**: `CriticFn` opcional em `ReflectionOpts`.

```typescript
type CriticFn = (answer: string, trace: TraceEvent[]) => Promise<CritiqueResult>;

interface ReflectionOpts {
  maxReflections?: number; // default 2
  critic?: CriticFn;
  modelFactory?: () => ChatOpenAI;
}
```

Em produção a arena passa `{ modelFactory: createModel }`. Em testes, `critic` mock; `modelFactory` ignorado.

Se `maxReflections > 0` e não há `critic` nem `modelFactory`, tratar como `maxReflections: 0` (sem crítico).

**Rationale**: `run(input: string)` não muda. Mesmo padrão de injeção das estratégias. Testes sem rede (FR-013).

**Alternatives considered**:

- LLM hardcoded no decorator — quebra testes
- Segunda `ReasoningStrategy` como crítico — overkill
- `modelFactory` posicional obrigatório — quebra `opts?`

---

## Decision 2 — Feedback no próximo `run`

**Decision**: prepend no `input` string (único canal da 001).

```text
[Critique - Round {N}]:
{feedback}

Original request:
{original_input}
```

Feedback vazio (após trim) → `(sem feedback adicional)` no corpo, para não injetar prompt inútil (edge da spec).

O `original_input` da primeira chamada permanece nas regenerações (não o input já enriquecido).

**Rationale**: a interface não tem contexto extra; o modelo vê o feedback.

**Alternatives considered**:

- Mudar `run()` — breaking na 001
- JSON no input — opaco para o LLM

---

## Decision 3 — Crítico vs observações

**Decision**: o prompt do LLM crítico inclui pedido original + **observações** (`trace` com `type === "observation"`) + resposta. Instrução: não inventar fatos fora das observações; julgar fidelidade e completude contra elas.

`CriticFn` recebe o trace completo; `createLLMCritic` filtra observações. O pedido original fica no closure de `withReflection` / da factory (não precisa ir na assinatura do mock, mas o LLM de produção o vê para saber o que o usuário pediu).

**Rationale**: FR-002. Sem observações: texto `(nenhuma)`.

**Alternatives considered**:

- Só a resposta vs o pedido — ignora tools
- Passar o trace inteiro sem filtro — ruído de thought/action

---

## Decision 4 — Saída estruturada e fail-safe

**Decision**: `critiqueSchema` zod `{ approved: boolean, feedback: string }`; `modelFactory().withStructuredOutput(critiqueSchema).invoke(...)`; `critiqueSchema.parse`; `try/catch` → `{ approved: true, feedback: "" }` (FR-012). Exceções da **base** não são capturadas (FR-011).

**Rationale**: igual ao planner da 001. Constitution: zod na fronteira LLM.

**Alternatives considered**:

- Regex/JSON manual
- Lançar no parse do crítico — viola FR-012

---

## Decision 5 — TraceEvent

**Decision**: campos opcionais em `TraceEvent`: `round?`, `approved?`, `timestampMs?`. `content` = feedback (ou `[Crítico aprovou sem feedback]` se vazio). `type: "critique"` já existe (P&E replanner continua só com `content`).

`formatTraceEvent` da arena já imprime `[critique] content`; não precisa mostrar `round`/`approved` no terminal.

**Rationale**: sem discriminated union (refatoraria builder/P&E).

**Alternatives considered**:

- Union por tipo — fora do escopo
- JSON em `content` — ruído no CLI

---

## Decision 6 — Ciclo e métricas

**Decision**:

1. `base.run(input)` sempre
2. Se `maxReflections === 0` (ou sem crítico): devolve a base
3. `for round = 1..maxReflections`: crítico; append `critique`; se `approved`, break; senão `base.run(enriched)`
4. No teto, última resposta da base (sem crítico extra depois da última regeneração)

```text
llmCalls  = Σ(base.metrics.llmCalls) + N críticas executadas
latencyMs = Date.now() - startedAt   // wall-clock do decorator
```

Mocks de teste: base `llmCalls: 1` por `run`; cada crítica conta 1.

| Cenário | base.run | críticas | llmCalls (mock 1+1) |
|---------|----------|----------|---------------------|
| approve imediato | 1 | 1 | 2 |
| 1 regeneração + approve | 2 | 2 | 4 |
| max 2, sempre reprova | 3 | 2 | 5 |
| max 0 | 1 | 0 | 1 |

**Rationale**: SC-002 / FR-007. P&E pode ter `llmCalls` > 1 por rodada; a soma é a da base real + 1 por crítica.

---

## Decision 7 — Arena (emenda 002)

**Decision**: estender `StrategyName` e o enum zod:

`react | plan-and-execute | reflect:react | reflect:plan-and-execute`

`createStrategy("reflect:react")` → `withReflection(new ReactStrategy(...), { modelFactory: createModel })`. Idem P&E.

`name` da decorada = `reflect:<base.name>` (FR-008).

Parse **não** filtra nomes inválidos em silêncio (isso era o professor; a 002 lança `CliParseError`). Ajuda humana passa a listar os quatro nomes. `"reflect"` sozinho continua inválido.

**Rationale**: FR-009 + contrato 002.

**Alternatives considered**:

- Registry de plugins — overkill
- Prefixo genérico `reflect:` + lookup — mais código; só dois nomes na spec

---

## Resumo

| # | Área | Escolha |
|---|------|---------|
| 1 | Crítico | `CriticFn` + `modelFactory` |
| 2 | Feedback | prepend no `input` |
| 3 | Julgamento | resposta vs observações |
| 4 | LLM | `withStructuredOutput` + fail-safe |
| 5 | Trace | `round`/`approved`/`timestampMs` opcionais |
| 6 | Métricas | wall-clock + soma |
| 7 | Arena | quatro nomes; `CliParseError` |
