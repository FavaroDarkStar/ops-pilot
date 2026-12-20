# Contract: Learning reflector

**Phase 1 output for** `specs/010-learning-reflector/plan.md`

Módulo: `src/memory/learning-reflector.ts`. Não é endpoint HTTP.

---

## `learningDecisionSchema`

```typescript
z.object({
  hasLearning: z.boolean(),
  fact: z.string(),
})
```

Cita `data-model.md` `LearningDecision.hasLearning` e `LearningDecision.fact`.

Produção: `createModel().withStructuredOutput(learningDecisionSchema)`.

---

## `DistillFn`

```typescript
type DistillFn = (message: string) => Promise<unknown>;
```

Entrada: `LearningTurn.message` (`ChatRequest.message`). Sem histórico e sem `answer`.

Testes injetam fake. Produção usa o destilador LLM.

---

## `acceptLearning(raw): { fact: string } | null`

1. `learningDecisionSchema.safeParse(raw)` — falha → `null`
2. `hasLearning === false` → `null`
3. `fact.trim()` vazio → `null`
4. `looksLikeSecret(fact)` → `null`
5. senão `{ fact: trimmed }` (`DurableFact.text`)

---

## `learnFromTurn`

```typescript
learnFromTurn({
  userId: string,
  message: string,
  memories: MemoryStore,
  distill: DistillFn,
}): Promise<void>
```

- Chama `distill(message)`
- Se `acceptLearning` devolver fato → `memories.remember(userId, fact)` (`Memory.userId`, `Memory.fact`)
- Dedup e isolamento: contrato 009

---

## `scheduleLearning` / `waitForPendingLearning`

- `scheduleLearning(work: Promise<void>): void` — não await; rejeição engolida
- `waitForPendingLearning(): Promise<void>` — só testes; espera o trabalho agendado

---

## Quando agenda

Somente se `LearningTurn.succeeded === true` **e** `LearningTurn.userId` presente **e** `distill` injetado.

Sem `userId`, timeout ou erro da estratégia: não agenda.

---

## Fora deste contrato

- Alterar `withReflection`
- Persistir a `LearningDecision`
- Arena, bench, MCP
