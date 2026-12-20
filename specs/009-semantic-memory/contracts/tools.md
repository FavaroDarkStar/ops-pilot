# Tool Contract: `remember` e `forget`

**Phase 1 output for** `specs/009-semantic-memory/plan.md`

Catálogo HTTP em `src/tools/`. As 6 tools atuais permanecem. Esta feature acrescenta duas tools de memória **somente** no bootstrap do chat (`src/index.ts`). Arena, bench e MCP não as recebem.

---

## Shared: 6 regras (checklist)

1. `name` estável snake_case
2. `description` = o que faz
3. Inclui **quando usar**
4. Inclui **quando não usar**
5. Todo campo zod com `.describe(...)`
6. Domínio fechado → `z.enum([...])` (não se aplica: campos livres `fact` e `id`)

---

## Contexto do turno

As factories recebem `MemoryStore`. O `userId` vem do `AsyncLocalStorage` preenchido por `runChat`. Sem `userId`, a tool devolve mensagem de recusa e não chama `remember` / `forget`.

---

## Tool: `remember` (NOVA)

**Quando usar**: o plantonista pede para guardar um fato estável (preferência, combinado, detalhe que deve sobreviver à conversa).  
**Quando não usar**: consultar alertas/incidentes; gravar o histórico inteiro do turno; turno sem `userId`.

### Input

```typescript
z.object({
  fact: z
    .string()
    .min(1)
    .describe("Fato curto a guardar na memória deste plantonista."),
})
```

Cita `data-model.md` `Memory.fact`.

### Output

Texto: id gravado ou aviso de duplicata (`score > 0.92`, `Memory.id` existente).

---

## Tool: `forget` (NOVA)

**Quando usar**: o plantonista pede para esquecer um fato; o prompt de recall trouxe o `Memory.id`.  
**Quando não usar**: resolver incidente; apagar conversa; id de outro plantonista.

### Input

```typescript
z.object({
  id: z
    .string()
    .min(1)
    .describe("Identificador da memória a apagar (Memory.id), como aparece no recall."),
})
```

Cita `data-model.md` `Memory.id`.

### Output

Texto de sucesso ou de `MemoryNotFoundError` (id inexistente neste `userId`).

---

## Fora deste contrato

- Tool `recall` — o chat já injeta o recall
- Tools no MCP / arena / bench
