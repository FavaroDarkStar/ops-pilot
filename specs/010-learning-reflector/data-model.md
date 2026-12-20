# Data Model: Refletor de Aprendizado

**Phase 1 output for** `specs/010-learning-reflector/plan.md`

Entidades de persistência (`Memory`, `RecallHit`, `MemoryStore`) permanecem as de `specs/009-semantic-memory/data-model.md`. Esta feature não altera a tabela `memories`.

---

## Entities

### LearningDecision

Resultado da destilação da última mensagem do plantonista.

| Field | Type | Constraints |
|-------|------|-------------|
| `hasLearning` | `boolean` | Obrigatório (`LearningDecision.hasLearning`). `true` só se houver fato durável seguro |
| `fact` | `string` | Obrigatório no schema (`LearningDecision.fact`). Pode ser `""` quando `hasLearning` é `false`. Para gravar: trim com length ≥ 1 |

**Regras**:

- Saída fora deste formato → decisão inválida; nenhuma gravação (`LearningDecision.hasLearning`, `LearningDecision.fact`).
- `hasLearning === false` → nenhuma gravação, mesmo se `fact` vier preenchido.
- `hasLearning === true` e `fact` vazio ou só espaços → nenhuma gravação.
- `fact` que `looksLikeSecret` classifica como segredo → nenhuma gravação.

---

### DurableFact

Texto que pode entrar em `Memory.fact`.

| Field | Type | Constraints |
|-------|------|-------------|
| `text` | `string` | Igual a `LearningDecision.fact` aceito: trim length ≥ 1; não é pedido pontual; `looksLikeSecret(text) === false` (`DurableFact.text`) |

Pedido pontual e segredo não são `DurableFact`. A classificação de pedido pontual é responsabilidade do destilador (`hasLearning=false`). A recusa de segredo é do destilador **e** do portão `looksLikeSecret`.

---

### LearningTurn

Turno de chat bem-sucedido que pode disparar o refletor.

| Field | Type | Constraints |
|-------|------|-------------|
| `userId` | `string \| undefined` | `ChatRequest.userId`. Refletor só agenda se presente (`LearningTurn.userId`) |
| `message` | `string` | `ChatRequest.message`; única entrada da destilação (`LearningTurn.message`) |
| `succeeded` | `boolean` | `true` só após `strategy.run` ok e append da conversa (`LearningTurn.succeeded`) |

**Regras**:

- `userId` omitido → refletor não roda.
- `succeeded === false` (timeout/erro) → refletor não roda.
- Destilação e `remember` não bloqueiam a resposta HTTP.

---

### PreferenceForget

Pedido da tool para esquecer uma preferência pela descrição.

| Field | Type | Constraints |
|-------|------|-------------|
| `userId` | `string` | Dono do turno; vem do contexto ALS (`PreferenceForget.userId`). Ausente → tool recusa |
| `preference` | `string` | Descrição em linguagem natural; `min(1)` após trim (`PreferenceForget.preference`). Não é `Memory.id` |

**Regras**:

- `recall(userId, preference)` usa o contrato 009 (`RecallHit.score >= 0.3`, ordem já definida).
- Zero hits → nada apagado.
- Um ou mais hits → `forget(userId, hits[0].id)` (maior similaridade).
- Nunca apaga `Memory` de outro `userId`.

---

### ChatRequest / ChatResponse

Inalterados em relação a 009: `userId` opcional; resposta `{ conversationId, answer, trace, metrics }`. O aprendizado **não** aparece no JSON da resposta.

---

## Relationships

```text
LearningTurn.message ──► DistillFn ──► LearningDecision
LearningDecision (aceita) ──► MemoryStore.remember(LearningTurn.userId, DurableFact.text)
PreferenceForget ──► recall(userId, preference) ──► forget(userId, hits[0].id)
Memory (009) 1 ─── * por userId
```

---

## State / turn transitions

```text
POST /chat
  ├─ body inválido (inclui userId vazio) ─► 400 (sem estratégia, sem refletor)
  ├─ strategy / conversation erros ──────► 422 / 404
  ├─ recall + compose + strategy.run
  │     ├─ timeout ─► 504 (conversa não gravada; refletor não agenda)
  │     ├─ throw   ─► 500 (conversa não gravada; refletor não agenda)
  │     └─ ok      ─► append user + assistant
  │                      ├─ sem userId ─► 200 (sem refletor)
  │                      └─ com userId ─► scheduleLearning (não await) ─► 200
  └─ em segundo plano:
        distill(message) ─► parse LearningDecision
          ├─ inválida / hasLearning false / fact vazio / segredo ─► nada
          └─ DurableFact ─► memories.remember(userId, fact)
        falha ─► engolida; 200 e conversa intactos
```

---

## Validation rules (from spec)

- Última mensagem = `LearningTurn.message` (`ChatRequest.message`).
- `{ hasLearning, fact }` validado com zod antes de `remember`.
- Pedido pontual → `LearningDecision.hasLearning === false`.
- Segredo não pode ser `DurableFact.text`.
- Sem `LearningTurn.userId` → sem aprendizado e `forget_preference` recusa.
- `PreferenceForget.preference` vazio ou só espaços → rejeitado.
- Correspondência: melhor `RecallHit` com `score >= 0.3` daquele `userId`.

---

## SQLite mapping

Nenhuma tabela nova. Gravação e exclusão usam `memories` (`Memory.id`, `Memory.userId`, `Memory.fact`, `Memory.embedding`, `Memory.createdAt`) como em 009.
