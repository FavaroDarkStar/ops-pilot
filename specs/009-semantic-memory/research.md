# Research: Memória Semântica

**Phase 0 output for** `specs/009-semantic-memory/plan.md`

---

## Contexto

O `POST /chat` já persiste conversa (`ConversationStore`, janela de 12) e chama `strategy.run(string)`. A spec pede memória de longo prazo por `userId`: `MemoryStore` (`remember` / `recall` / `forget`), tabela `memories`, embedding local `all-MiniLM-L6-V2` em BLOB, `userId` opcional no chat e recall injetado no prompt. Dedup `> 0.92`, recall top 3 por produto escalar com mínimo `0.3`. Teste: recall acha fato sem palavra em comum.

As estratégias recebem tools no construtor; o registry é montado uma vez no bootstrap. `userId` muda a cada turno. O `MemoryStore` operacional (`src/store/in-memory-store.ts`) permanece para o bench.

Não restou `NEEDS CLARIFICATION` no Technical Context.

---

## Decisão 1: Contrato `MemoryStore` em `src/memory/`, separado do `OpsStore`

**Decisão**: Interface e implementação SQLite em `src/memory/memory-store.ts`:

```typescript
export interface MemoryStore {
  remember(userId: string, fact: string): Promise<Memory>;
  recall(userId: string, query: string): Promise<RecallHit[]>;
  forget(userId: string, id: string): Promise<void>;
}
```

Classe de produção: `SqliteMemoryStore`. Fake dos testes HTTP: `FakeMemoryStore` no mesmo módulo ou em `src/memory/fake-memory-store.ts`. O `MemoryStore` de `src/store/in-memory-store.ts` (OpsStore em RAM) **não** é alterado.

**Rationale**: FR-001, FR-008 e a assumption da spec sobre o nome já usado no bench. Memória semântica não é alerta/incidente.

**Alternatives considered**:
- Estender `OpsStore` — tools operacionais e MCP passariam a depender de embedding.
- Reusar o nome de arquivo `src/store/` — a spec fixa `src/memory/memory-store.ts`.

---

## Decisão 2: Embedding local lazy singleton

**Decisão**: `src/memory/embeddings.ts` exporta `embed(text: string): Promise<Float32Array>` e `dot(a, b): number` (pura).

- Pacote: `@huggingface/transformers`
- Pipeline: `feature-extraction`
- Modelo Transformers.js: `Xenova/all-MiniLM-L6-v2` (pesos ONNX de `all-MiniLM-L6-V2`)
- Inferência: `{ pooling: "mean", normalize: true }`
- Dimensão: 384 `float32`
- Carga: lazy singleton — o `pipeline(...)` só roda na primeira chamada de `embed`; as seguintes reutilizam a mesma instância
- Sem `dotenv`; cache padrão da biblioteca no filesystem do usuário

`SqliteMemoryStore` recebe `embed` por injeção, com default o singleton. Testes de limiar usam embedder fake determinístico. O teste “sem palavra em comum” usa o embedder real.

**Rationale**: FR-007, FR-008. Transformers.js documenta exatamente esse pipeline e essas opções. O id `Xenova/all-MiniLM-L6-v2` é o artefato ONNX do modelo pedido.

**Alternatives considered**:
- `@xenova/transformers` (pacote antigo) — o pedido cita `@huggingface/transformers`.
- OpenRouter embeddings — a spec exige modelo local.
- Carregar o pipeline no import — atrasaria `npm test` e o boot mesmo sem memória.

---

## Decisão 3: Tabela `memories` e BLOB `float32`

**Decisão**: DDL idempotente no construtor de `SqliteMemoryStore`, mesmo `OPSPILOT_DB`:

```sql
CREATE TABLE IF NOT EXISTS memories (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  fact TEXT NOT NULL,
  embedding BLOB NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_memories_user_id ON memories (user_id);
```

Serialização: `Float32Array` → `Buffer` little-endian (384 × 4 = 1536 bytes). Leitura reconstitui `Float32Array`. Prepared statements em toda query. `id` = `mem-<epochMs>-<hex>` (`randomBytes(2)`).

Recall e dedup carregam as linhas daquele `user_id` e pontuam em processo (produto escalar). Sem extensão vetorial SQLite.

**Rationale**: FR-006, FR-009. Volume de laboratório; produto escalar em JS é suficiente e testável.

**Alternatives considered**:
- sqlite-vec / extensão nativa — dependência extra fora do pedido.
- JSON do vetor em TEXT — a spec pede BLOB.

---

## Decisão 4: Semântica de `remember`, `recall` e `forget`

**Decisão**:

- `remember`: `fact` trim; vazio → `InvalidMemoryFactError`. Embed. Para cada memória do mesmo `userId`, se `dot > 0.92`, devolve o registro existente e **não** insere. Empate/`=` 0.92 ainda insere. Dedup não reescreve o texto antigo.
- `recall`: embed da query; mantém `dot >= 0.3`; ordena por score desc, depois `created_at` asc, depois `id` asc; corta em 3. Sem hits → `[]`.
- `forget`: `DELETE` com `id` **e** `user_id`. Zero linhas → `MemoryNotFoundError`. Não apaga memória de outro `userId`.

Funções puras `isDuplicate(score)` (`score > 0.92`) e `rankRecall(hits)` ficam testáveis sem SQLite.

**Rationale**: FR-002–FR-005 e edge cases da spec (limiares estrito/inclusivo, isolamento, fato vazio).

**Alternatives considered**:
- Dedup atualiza o texto — a spec manda conservar o registro existente.
- `forget` só por id — permitiria apagar fato de outro plantonista se o id vazasse.

---

## Decisão 5: `userId` opcional no `/chat`; recall na composição

**Decisão**: Schema zod: `userId: z.string().min(1).refine(trim).optional()`, no mesmo molde de `conversationId`.

`runChat`:

1. Resolver/criar `conversationId` (inalterado).
2. `lastMessages(..., 12)`.
3. Se `userId` presente → `recall(userId, message)`; senão `[]` e **não** chama o store de memória.
4. `composeStrategyInput(history, message, memories)`.
5. `strategy.run(input)` no timeout atual.
6. Append user+assistant só após sucesso.

`userId` inválido → `400`. Sem métrica nova: a spec não pede `recalledMemories`.

**Rationale**: FR-010–FR-013. Consulta do recall = `message` do turno (assumption). Clientes atuais sem `userId` continuam válidos (SC-007).

**Alternatives considered**:
- `userId` obrigatório — quebraria o contrato 008.
- Recall concatenando histórico — a spec fixa a `message` atual.

---

## Decisão 6: Serialização do prompt com memórias

**Decisão**: Estender `composeStrategyInput` (pura):

- Sem histórico e sem memórias → `message` crua (testes 008 intactos).
- Com memórias:

```text
Memórias relevantes:
- [<Memory.id>] <Memory.fact>
...
```

- Com histórico: bloco já existente `Histórico da conversa:` / `Pedido atual:`.
- Memórias vêm **antes** do histórico, para o fato de longo prazo ficar visível junto com o id usável no `forget`.

**Rationale**: FR-011 e assumption “id e texto no prompt”.

**Alternatives considered**:
- JSON — pior para o modelo e para o fake.
- Só o texto, sem id — o agente não consegue `forget` pelo identificador.

---

## Decisão 7: Tools `remember` e `forget` com contexto do turno; registry intacto

**Decisão**: Duas tools novas em `src/tools/`:

- `remember` — `{ fact: string }`
- `forget` — `{ id: string }`

Factories recebem `MemoryStore`. O `userId` do turno vem de `AsyncLocalStorage` preenchido por `runChat` em volta de `strategy.run`. Sem `userId` no contexto, a tool devolve texto de recusa e **não** grava/apaga.

Bootstrap HTTP (`src/index.ts`) acrescenta essas tools à lista passada às estratégias. `createTools(opsStore)` de arena/bench/MCP **não** ganha tools de memória. Registry continua `react` / `plan-and-execute`; `run(string)` inalterado.

Descrições seguem as 6 regras (quando usar / quando não usar; `.describe()` em todo campo).

**Rationale**: FR-014, FR-015, constitution princípio 1. Recriar o registry a cada request mudaria a composição atual. ALS evita tools globais sem dono.

**Alternatives considered**:
- Recriar estratégias por request — altera o ciclo de vida do registry.
- Mudar `run` para receber `{ message, userId }` — contradiz FR-015.
- Endpoints HTTP de memória — a spec (assumption) escolheu tools.

---

## Decisão 8: Testes — fake de limiar + MiniLM real no caso semântico

**Decisão**:

- `src/memory/memory-store.test.ts`: `SqliteMemoryStore(":memory:")` com embedder fake para dedup `> 0.92`, teto 3, mínimo 0.3, isolamento, `forget`, fato vazio, reabertura de arquivo.
- Um caso no mesmo arquivo (ou `embeddings` + store) com embedder **real**: gravar fato e consultar com frase sem palavras de conteúdo em comum; o fato volta no top 3. Par sugerido (inglês, língua forte do MiniLM): fato `"The checkout service charges cards through Stripe."` / query `"Which payment processor does the shop use?"`.
- `src/http/server.test.ts`: `FakeMemoryStore` + estratégia fake; `userId` presente injeta o fato; ausente não injeta; `userId` inválido `400`; histórico 008 continua.
- Tools: invoke direto com contexto ALS; sem rede de LLM.
- Primeira execução do caso real pode baixar pesos (~25 MB); depois o cache local basta. Sem OpenRouter nesse teste.

**Rationale**: FR-016, FR-017, US4. Fake nos limiares evita flutuação do modelo; o aceite semântico exige o embedding real.

**Alternatives considered**:
- Toda a suíte no MiniLM real — limiares 0.92/0.3 ficariam frágeis.
- HTTP com SQLite `:memory:` — duas conexões `:memory:` são bancos distintos; o fake isola a composição.

---

## Decisão 9: Erros de domínio e bootstrap

**Decisão**: `InvalidMemoryFactError` e `MemoryNotFoundError` em `src/domain/errors.ts`. HTTP traduz falha de tool **não**; a tool devolve string (padrão das tools atuais). `userId` inválido continua `400` de validação. `src/index.ts` abre `SqliteMemoryStore` no mesmo `OPSPILOT_DB` e injeta em `createApp`. Arena, bench e MCP inalterados.

**Rationale**: Constitution princípios 2 e 4. Spec deixa Arena/MCP fora de escopo.

**Alternatives considered**:
- MCP também com memória — fora do pedido.

---

## Resolução de NEEDS CLARIFICATION

Nenhum item do Technical Context ficou em aberto. A spec fixou store, limiares, modelo, arquivos, `userId` no chat e o teste sem palavra em comum. O plano fixou id ONNX do MiniLM, BLOB float32, ALS para tools do turno e fake + embedder real nos testes.
