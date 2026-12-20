# Research: Refletor de Aprendizado

**Phase 0 output for** `specs/010-learning-reflector/plan.md`

---

## Contexto

O `POST /chat` já aceita `userId` opcional, injeta `recall` no prompt e oferece tools `remember` / `forget` no turno (009). A spec 010 pede um refletor depois da resposta: destilar a última mensagem do plantonista com saída estruturada `{ hasLearning, fact }`, gravar fato durável via `memories.remember` sem bloquear o HTTP, nunca gravar pedido pontual nem segredo, e acrescentar a tool `forget_preference`.

Não restou `NEEDS CLARIFICATION` no Technical Context. A stack, o store e o contrato HTTP já existem.

---

## Decisão 1: Refletor em `src/memory/`, fora das estratégias

**Decisão**: Novo módulo `src/memory/learning-reflector.ts` com:

- schema zod `learningDecisionSchema` = `{ hasLearning: boolean, fact: string }`
- `DistillFn = (message: string) => Promise<unknown>`
- `createLlmDistiller(modelFactory)` usando `model.withStructuredOutput(learningDecisionSchema)`
- funções puras `looksLikeSecret(text)` e `acceptLearning(decision)`
- `learnFromTurn({ userId, message, memories, distill })`
- `scheduleLearning(work)` e `waitForPendingLearning()` (este último só para testes)

O registry e `run(string)` permanecem intactos. O refletor **não** é `withReflection` (003): aquele crítico avalia a resposta; este destila a mensagem do plantonista.

**Rationale**: FR-001, FR-002, FR-016. Constitution: capacidade nova na borda do chat / memória, sem mudar o grafo das estratégias.

**Alternatives considered**:

- Encaixar no `withReflection` — mistura crítica de qualidade com aprendizado; a spec pede refletor após a resposta, lendo só a última mensagem do usuário.
- Tool `remember` automática no grafo — depende do modelo decidir chamar a tool; a spec pede destilação depois de cada resposta.

---

## Decisão 2: Destilação só da `message` do turno; prompt de fato durável

**Decisão**: `learnFromTurn` recebe apenas `ChatRequest.message` (última mensagem do plantonista). Não concatena histórico e não lê `answer`.

Prompt de sistema (produção):

- `hasLearning=true` só para preferência, combinado ou detalhe estável que deve sobreviver à conversa
- pedido pontual (listar alertas, abrir incidente, status agora) → `hasLearning=false`
- nunca colocar senha, token, chave, credencial ou equivalente em `fact`
- sem fato durável seguro → `hasLearning=false` e `fact=""`

A saída bruta passa por `learningDecisionSchema.safeParse`. Inválida → nenhuma gravação.

**Rationale**: FR-002–FR-004, FR-010 e assumptions da spec.

**Alternatives considered**:

- Destilar histórico + resposta — a spec fixa a última mensagem do usuário.
- Confiar só no prompt, sem validação zod — contradiz constitution princípio 3.

---

## Decisão 3: Portão puro contra segredo e fato vazio

**Decisão**: Mesmo com `hasLearning=true`, `acceptLearning` só autoriza `remember` se:

1. `fact` após trim tem length ≥ 1 (`LearningDecision.fact`)
2. `looksLikeSecret(fact)` é falso

`looksLikeSecret` é heurística pura (sem I/O): recusa texto com marcadores óbvios (`senha`, `password`, `token`, `api_key`, `api-key`, `secret`, `credential`, `credencial`, `bearer `) ou prefixos de chave (`sk-`, `ghp_`). Não tenta ser um DLP completo; é defesa em profundidade além do prompt.

Testes usam destilador fake: pedido pontual → `hasLearning: false`; segredo → fato com marcador, e o portão impede `remember`.

**Rationale**: FR-004, FR-010, constitution princípio 7. Só o LLM não basta para o aceite “segredo não entra na memória”.

**Alternatives considered**:

- Só o prompt — um destilador fake ou um modelo falho gravaria o segredo.
- Recusar a mensagem inteira se contiver segredo, mesmo com fato durável separado — a spec permite gravar o fato durável desde que o segredo não entre no texto gravado.

---

## Decisão 4: Aprendizado assíncrono depois do append da conversa

**Decisão**: `runChat`, após estratégia ok e `append` user+assistant:

1. Se `userId` presente **e** `distill` injetado → `scheduleLearning(learnFromTurn(...))` **sem** `await`
2. Devolve o `ChatTurnResult` atual

`scheduleLearning` registra a promise, engole rejeição (não derruba o processo) e não altera resposta nem conversa. Sem `userId`, ou se a estratégia falhou/timeout, o refletor **não** agenda.

`ChatAppDeps` ganha `distill?: DistillFn`. Produção (`src/index.ts`) injeta `createLlmDistiller(createModel)`. Testes HTTP que não cobrem aprendizado podem omitir `distill` (suíte 008/009 intacta). Testes 010 injetam fake.

`waitForPendingLearning()` espera as promises agendadas — só a suíte usa, para assertar gravação posterior.

**Rationale**: FR-006–FR-009. “Assíncrono” = HTTP não espera destilação nem `remember`.

**Alternatives considered**:

- `await learnFromTurn` dentro de `runChat` — a resposta esperaria o segundo LLM.
- Disparar o refletor no handler HTTP depois de `res.json` — `runChat` deixaria de ser o dono do turno; testes de composição ficariam no Express.
- Fila persistente — fora de escopo; laboratório local basta com fire-and-forget no processo.

---

## Decisão 5: `forget_preference` por descrição, reusando `recall` + `forget`

**Decisão**: Tool `forget_preference` em `src/tools/forget-preference.ts`:

- input: `{ preference: string }` (`PreferenceForget.preference`, `min(1)` após trim via schema + recusa de só espaços)
- `userId` do `AsyncLocalStorage` já existente
- sem `userId` → texto de recusa, nada apagado
- `hits = recall(userId, preference)`; `recall` já filtra `score >= 0.3`, ordena e isola `userId`
- `hits.length === 0` → `"Preferência não encontrada"`
- senão `forget(userId, hits[0].id)` — o primeiro hit é o de maior similaridade
- tools `remember` e `forget` de 009 permanecem

`createTools` operacional inalterado. Bootstrap HTTP concatena `forget_preference` com as tools de memória.

**Rationale**: FR-012–FR-015. Spec: apagar no máximo um fato, o de maior similaridade `>= 0.3`, sem exigir id.

**Alternatives considered**:

- Novo método no `MemoryStore` — `recall` + `forget` já cobrem o contrato.
- Apagar todos os hits acima de 0.3 — a spec manda só o melhor.
- Substituir `forget` por id — FR-015 manda manter.

---

## Decisão 6: Sem tabela nova; `Memory` de 009 permanece

**Decisão**: Aprendizado grava `Memory` via `remember` (dedup `> 0.92`, isolamento, embedding). `forget_preference` apaga `Memory` via `forget`. Nenhuma coluna nova. Entidades novas são de turno/decisão, não de persistência.

**Rationale**: FR-011. Spec: esta feature não redefine embedding, tabela nem recall do prompt.

**Alternatives considered**:

- Tabela `preferences` separada — duplicaria o store sem pedido.

---

## Decisão 7: Testes com destilador fake; sem LLM remoto

**Decisão**:

- `src/memory/learning-reflector.test.ts`: fake distill; fato durável chama `remember`; `hasLearning: false` não grava; `fact` vazio não grava; saída inválida não grava; `looksLikeSecret` bloqueia; falha do distill/`remember` não lança para o chamador de `scheduleLearning`
- `src/http/server.test.ts`: distill atrasado; `POST /chat` `200` antes do `remember`; depois `waitForPendingLearning` o fato existe; falha posterior mantém `200` e histórico; sem `userId` não destila; timeout/erro da estratégia não agenda
- `src/tools/forget-preference.test.ts` (ou `memory-tools.test.ts`): descrição apaga o melhor hit; isolamento; sem `userId` recusa; sem hit informa não encontrada; `forget` por id continua
- Sem OpenRouter na suíte. `npm test` e `npm run typecheck` verdes.

**Rationale**: FR-017, FR-018, US4.

**Alternatives considered**:

- Destilador real na suíte — flaky e depende de chave.

---

## Decisão 8: Bootstrap e escopo

**Decisão**: `src/index.ts` cria o distiller LLM, passa `distill` a `createApp` e registra `forget_preference`. Arena, bench e MCP inalterados. Sem dependência npm nova. Sem `dotenv`.

**Rationale**: FR-016 e assumptions de escopo.

**Alternatives considered**:

- MCP com `forget_preference` — fora do pedido.

---

## Resolução de NEEDS CLARIFICATION

Nenhum item do Technical Context ficou em aberto. A spec fixou `{ hasLearning, fact }`, `withStructuredOutput`, `remember` assíncrono, recusa de pedido pontual/segredo e a tool `forget_preference`. O plano fixou módulo, portão de segredo, fire-and-forget após o append, `recall`+`forget` na tool e destilador fake nos testes.
