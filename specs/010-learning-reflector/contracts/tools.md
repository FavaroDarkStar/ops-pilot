# Tool Contract: `forget_preference` (e tools 009)

**Phase 1 output for** `specs/010-learning-reflector/plan.md`

Catálogo HTTP em `src/tools/`. As 6 tools operacionais e `remember` / `forget` de 009 permanecem. Esta feature acrescenta `forget_preference` **somente** no bootstrap do chat (`src/index.ts`). Arena, bench e MCP não a recebem.

---

## Shared: 6 regras (checklist)

1. `name` estável snake_case
2. `description` = o que faz
3. Inclui **quando usar**
4. Inclui **quando não usar**
5. Todo campo zod com `.describe(...)`
6. Domínio fechado → `z.enum([...])` (não se aplica: campo livre `preference`)

---

## Contexto do turno

A factory recebe `MemoryStore`. O `userId` vem do `AsyncLocalStorage` de 009. Sem `userId`, a tool devolve recusa e não chama `recall` nem `forget`.

---

## Tool: `forget_preference` (NOVA)

**Quando usar**: o plantonista pede para esquecer uma preferência ou fato aprendido e não informou o `Memory.id`.  
**Quando não usar**: resolver incidente; apagar conversa; turno sem `userId`; quando o recall já mostrou o id e `forget` basta.

### Input

```typescript
z.object({
  preference: z
    .string()
    .min(1)
    .describe(
      "Descricao da preferencia ou fato a esquecer, em linguagem natural. Nao e o Memory.id.",
    ),
})
```

Cita `data-model.md` `PreferenceForget.preference`.

### Comportamento

1. Sem `PreferenceForget.userId` no contexto → recusa; nada apagado
2. `preference` só espaços → rejeitada; nada apagado
3. `hits = recall(userId, preference)` — `RecallHit.score >= 0.3`, isolado por `Memory.userId`
4. Sem hits → `"Preferência não encontrada"`
5. Com hits → `forget(userId, hits[0].id)` (`Memory.id` do melhor hit)

### Output

Texto de sucesso (`Memória esquecida: <id>`), recusa sem `userId`, ou preferência não encontrada.

---

## Tools 009 (inalteradas)

- `remember` — `{ fact }`
- `forget` — `{ id }` (`Memory.id`)

Ver `specs/009-semantic-memory/contracts/tools.md`.

---

## Fora deste contrato

- Tool `recall` — o chat já injeta o recall
- Tools no MCP / arena / bench
