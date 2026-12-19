# Feature Specification: Reflection Layer

**Feature Branch**: `003-reflection-layer`

**Created**: 2026-12-19

**Status**: Draft

**Input**: User description: camada Reflection — `withReflection(strategy, opts)` decora qualquer `ReasoningStrategy`; crítico (mesmo modelo, saída `{approved, feedback}`) avalia a resposta contra observações do trace; se reprovar, regenera com feedback; para em `approved` ou `maxReflections` (default 2); evento `critique` no trace; métricas somam chamadas extras; arena `reflect:react` e `reflect:plan-and-execute`.

**Depends on**: `001-reasoning-nucleus` (`ReasoningStrategy`), `002-arena-cli-parse` (`--strategies`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Decorator de reflexão (Priority: P1)

Um operador usa uma estratégia já existente. A reflexão envolve essa estratégia: a base responde; um crítico compara a resposta com as **observações** do trace; se reprovar, a base roda de novo com o feedback no contexto. Para quando o crítico aprova ou quando atinge `maxReflections` (padrão 2).

**Why this priority**: Sem isso a camada não existe. Não exige mudar ReAct nem Plan-and-Execute por dentro.

**Independent Test**: Mock da base (resposta fixa) + mock do crítico (`approved: false` depois `true`). A base é chamada duas vezes; o trace tem `critique`; sem rede.

**Acceptance Scenarios**:

1. **Given** a base devolve uma resposta, **When** o crítico retorna `{ approved: false, feedback: "..." }`, **Then** a base é reinvocada com o feedback no contexto e o trace ganha um evento `critique` com esse feedback.
2. **Given** a base devolve uma resposta, **When** o crítico retorna `{ approved: true }`, **Then** a resposta sai na hora, sem nova chamada da base.
3. **Given** `maxReflections` atingido (default 2) e o crítico ainda reprova, **When** o ciclo para, **Then** devolve a última resposta da base e o trace mostra todas as críticas feitas.

---

### User Story 2 — Métricas incluem a reflexão (Priority: P2)

Quem compara estratégias na arena precisa ver o custo real: críticas e regenerações entram em `llmCalls` e `latencyMs`.

**Why this priority**: Sem isso a arena mente o custo de `reflect:*` vs a base.

**Independent Test**: Mocks; somar chamadas da base + crítico.

**Acceptance Scenarios**:

1. **Given** 1 regeneração (base + crítico + base de novo), **When** o resultado sai, **Then** `llmCalls` soma as três frentes (base inicial, crítico, regeneração).
2. **Given** aprovação na primeira crítica, **When** o resultado sai, **Then** `llmCalls` = base + 1 (crítico).
3. **Given** `maxReflections: 2` e crítico sempre reprova, **When** o resultado sai, **Then** 3 execuções da base + 2 críticas.

---

### User Story 3 — Arena reconhece `reflect:*` (Priority: P2)

Pesquisador passa `--strategies reflect:react` e/ou `reflect:plan-and-execute` (junto com as bases, se quiser). A arena instancia o decorator em volta da estratégia correspondente.

**Why this priority**: Ponto de entrada da aula; sem isso a reflexão só existe na API.

**Independent Test**: `parseArgs` + fábrica da arena reconhecem os nomes; `name` da estratégia é `reflect:react` / `reflect:plan-and-execute`. Sem LLM.

**Acceptance Scenarios**:

1. **Given** `--strategies reflect:react`, **When** a arena monta as estratégias, **Then** existe uma com `name === "reflect:react"`.
2. **Given** `--strategies reflect:plan-and-execute`, **When** a arena monta, **Then** existe uma com `name === "reflect:plan-and-execute"`.
3. **Given** `--strategies react,reflect:react`, **When** a arena corre, **Then** as duas rodam no mesmo input; a refletida pode ter eventos `critique` no trace.

---

### Edge Cases

- Erro lançado pela base: o decorator propaga, não reflete.
- JSON/schema inválido do crítico: fail-safe `approved: true` (não derruba o processo).
- `maxReflections: 0`: só a base, sem crítico.
- Feedback vazio: não injeta prompt inútil; ou mensagem padrão mínima.
- Mesmo feedback repetido: ainda respeita `maxReflections` (sem loop infinito).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema DEVE expor `withReflection(strategy, opts?)` que recebe qualquer `ReasoningStrategy` e devolve outra `ReasoningStrategy`.
- **FR-002**: Após `run` da base, o crítico DEVE avaliar a **resposta** contra as **observações** (`trace` tipo `observation`) — não contra o pedido original isolado.
- **FR-003**: O crítico DEVE usar o **mesmo modelo** da fábrica OpenRouter e saída estruturada `{ approved: boolean, feedback: string }` validada com zod.
- **FR-004**: Se `approved` for falso, DEVE reexecutar a base com o feedback no contexto (mesmo pedido + feedback visível ao modelo).
- **FR-005**: O ciclo DEVE parar em `approved: true` ou `maxReflections` (default **2**).
- **FR-006**: Cada avaliação do crítico DEVE acrescentar um evento `type: "critique"` ao trace (conteúdo = feedback / decisão).
- **FR-007**: `metrics.llmCalls` e `metrics.latencyMs` DEVEM somar base + crítico + regenerações.
- **FR-008**: `name` da decorada DEVE ser `reflect:<name da base>`.
- **FR-009**: A arena DEVE aceitar `reflect:react` e `reflect:plan-and-execute` em `--strategies` (CSV, como as demais).
- **FR-010**: `maxReflections: 0` DEVE pular o crítico.
- **FR-011**: Exceções da base DEVEM subir sem o decorator engolir.
- **FR-012**: Falha de parse/validação do crítico DEVE ser fail-safe (`approved: true`).
- **FR-013**: Testes do decorator DEVEM ser determinísticos (mocks), sem rede.

### Key Entities

- **ReflectionOpts**: `maxReflections?: number` (default 2); fábrica de modelo opcional só se a implementação precisar injetar o mesmo `createModel`.
- **CritiqueResult**: `{ approved: boolean, feedback: string }` (zod).
- **ReflectionStrategy**: `ReasoningStrategy` cujo `name` é `reflect:<base>`.
- **TraceEvent** `critique`: já existe no modelo da 001; aqui representa a avaliação do crítico (não o replanner do Plan-and-Execute, embora o tipo seja o mesmo).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Testes sem rede cobrem: aprovação imediata; 1 regeneração; teto `maxReflections`; `maxReflections: 0` — 100% verdes no `npm test`.
- **SC-002**: Em aprovação na primeira crítica, `llmCalls` da decorada = `llmCalls` da base + 1.
- **SC-003**: N rodadas de crítica geram N eventos `critique` no trace final.
- **SC-004**: `parseArgs` / fábrica da arena aceitam `reflect:react` e `reflect:plan-and-execute` sem erro de parse.
- **SC-005**: `npm run typecheck` permanece verde.

## Assumptions

- Crítico e base compartilham `createModel()` (OpenRouter, temperature 0).
- Como o feedback entra no `input` da regeneração (prefixo, sufixo, system) é detalhe de plan/implement, desde que o modelo **veja** o feedback.
- `ReasoningStrategy.run(input)` da 001 não muda de assinatura; o decorator pode concatenar feedback no `input` da reinvocação.
- Eventos `critique` do Plan-and-Execute (replanner) e do decorator convivem no mesmo union de tipos; o conteúdo distingue o papel.
- Sem persistência do histórico de reflexão entre execuções.
- Não alterar o grafo interno de ReAct/P&E nesta fatia — só decorar.
