# Research: Conversa Persistente

**Phase 0 output for** `specs/008-persistent-conversation/plan.md`

---

## Contexto

O `POST /chat` atual resolve a estratégia e chama `run(message)` sem memória entre turnos. O store operacional já persiste em SQLite (`SqliteOpsStore`, `OPSPILOT_DB`). A spec pede `ConversationStore` (`create` / `append` / `lastMessages`), tabela `messages`, `conversationId` opcional na resposta, janela de 12 mensagens no prompt e métrica `historyMessages`.

O rascunho de composição enviado depois da spec (`runChat`: criar se faltar id, `lastMessages(..., 12)`, `append` user, `strategy.run({ message, history })`, `append` assistant, devolver `historyMessages`) foi usado como esqueleto. Onde o rascunho diverge da spec, prevalece a spec.

Não restou `NEEDS CLARIFICATION` no Technical Context.

---

## Decisão 1: `ConversationStore` separado do `OpsStore`

**Decisão**: Novo contrato em `src/store/conversation-store.ts`:

```typescript
export interface ConversationStore {
  create(): Promise<string>;
  append(conversationId: string, role: MessageRole, content: string): Promise<void>;
  lastMessages(conversationId: string, limit: number): Promise<ConversationMessage[]>;
}
```

Implementações: `SqliteConversationStore` (produção e testes `:memory:`) e `MemoryConversationStore` (fake dos testes de `/chat`).

**Rationale**: FR-001 / FR-006. Conversa não é alerta/incidente; misturar no `OpsStore` acoplaria tools operacionais ao histórico de chat. O fake in-memory cumpre o pedido “testes `:memory:` + fake”.

**Alternatives considered**:
- Estender `OpsStore` com métodos de conversa — tools e MCP passariam a depender de um contrato maior sem necessidade.
- Só SQLite, sem fake — a spec pede fake para composição e `/chat`.

---

## Decisão 2: Tabelas `conversations` + `messages` no mesmo arquivo `OPSPILOT_DB`

**Decisão**: `SqliteConversationStore` abre o mesmo caminho do store operacional (`OPSPILOT_DB`, default `./data/opspilot.db`; `:memory:` nos testes do store). DDL idempotente no construtor, no estilo de `SqliteOpsStore`:

- `conversations (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)`
- `messages (id INTEGER PRIMARY KEY AUTOINCREMENT, conversation_id TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('user','assistant')), content TEXT NOT NULL, created_at INTEGER NOT NULL)`

Prepared statements em toda query. `PRAGMA foreign_keys = ON`. Índice `(conversation_id, id)`.

Duas conexões `DatabaseSync` no mesmo arquivo (ops + conversa) são aceitáveis nesta fatia: processos HTTP já são single-thread e o aceite cobre turnos sequenciais.

**Rationale**: FR-005. A tabela `messages` sozinha não distingue conversa vazia de id inexistente; `conversations` permite `create` persistir identidade e `404` em id desconhecido (spec Assumptions).

**Alternatives considered**:
- Só `messages` — `lastMessages` vazio seria ambíguo.
- Um único `DatabaseSync` compartilhado com `SqliteOpsStore` — menos conexões, mas acopla os dois stores e o construtor atual do ops store.
- Arquivo SQLite separado para conversas — segundo artefato de dados; a spec pede o mesmo `OPSPILOT_DB`.

---

## Decisão 3: API assíncrona, ids opacos, erros de domínio

**Decisão**: Métodos do store devolvem `Promise`, como `OpsStore`. `create` gera `conv-<epochMs>-<hex>` (`randomBytes(2)`), no espírito de `inc-...`. `append` e `lastMessages` em id inexistente lançam `ConversationNotFoundError`. `lastMessages` em conversa existente sem mensagens devolve `[]`. `limit` ≤ 0 devolve `[]`. Ordenação: as N mais recentes, depois reordenadas da mais antiga para a mais recente.

**Rationale**: FR-002–FR-004; constitution princípio 4. HTTP traduz `ConversationNotFoundError` em `404`.

**Alternatives considered**:
- API síncrona como o rascunho `runChat` — quebraria o padrão async do store atual.
- Cliente escolhe o id — a spec diz que o sistema gera o id.

---

## Decisão 4: Composição `runChat` na borda HTTP; estratégias continuam `run(string)`

**Decisão**: `src/http/run-chat.ts` orquestra o turno. `POST /chat` valida o body, resolve a estratégia e chama `runChat`. Fluxo:

1. Se `conversationId` veio no body e não existe → `ConversationNotFoundError` (sem `create`, sem `run`).
2. Se ausente → `create()`.
3. `history = lastMessages(conversationId, 12)`.
4. `input = composeStrategyInput(history, message)` — string única.
5. `strategy.run(input)` dentro do timeout já existente.
6. Só após sucesso: `append` `user` + `append` `assistant`.
7. Resposta `{ conversationId, answer, trace, metrics: { ...metrics, historyMessages: history.length } }`.

`ReasoningStrategy.run` permanece `(input: string)`. Registry, arena, bench e MCP não mudam de assinatura.

**Rationale**: FR-012, FR-013, FR-015 e Assumptions da spec. O rascunho `strategy.run({ message, history })` exigiria mudar todas as estratégias e o fake dos testes. Serializar o histórico na string cumpre “12 últimas no prompt via composição” sem alterar o registry.

**Alternatives considered**:
- Mudar `run` para receber `{ message, history }` — contradiz FR-015 e a interface atual.
- Cada estratégia lê o `ConversationStore` — salta a composição e espalha I/O no grafo.
- Injetar histórico como mensagens LangChain no `createReactAgent` — só cobriria `react`, não `plan-and-execute`.

---

## Decisão 5: Serialização do prompt

**Decisão**: Função pura `composeStrategyInput(history, message)` em `src/http/compose-input.ts`:

- `history.length === 0` → devolve `message` inalterada (primeiro turno e testes atuais de `/chat` continuam vendo o texto cru).
- Caso contrário:

```text
Histórico da conversa:
user: <conteúdo>
assistant: <conteúdo>
...

Pedido atual:
<message>
```

Papéis `user` | `assistant` ficam distinguíveis. A `message` atual não entra em `historyMessages`.

**Rationale**: Spec deixa o formato para o plano; exige papéis distinguíveis e `run(string)`.

**Alternatives considered**:
- JSON do histórico — pior para o modelo e para asserts do fake.
- Sem cabeçalhos, só concatenar — o modelo não distingue quem falou.

---

## Decisão 6: Gravar o turno só depois do sucesso

**Decisão**: Não seguir o rascunho que faz `append` user **antes** de `strategy.run`. Timeout (`504`) e erro (`500`) não gravam mensagem. `400` / `422` / `404` também não criam conversa nem acrescentam mensagens. Se o primeiro turno falhar depois de `create`, a conversa vazia pode permanecer; o cliente só recebe `conversationId` no `200`.

**Rationale**: FR-013 e edge cases da spec (“o turno MUST NOT ser gravado”).

**Alternatives considered**:
- `append` user antes do `run` (rascunho) — timeout deixaria pergunta sem resposta no histórico.
- Adiar `create` até o sucesso — possível, mas `lastMessages` precisaria de id; `create` cedo é mais simples e a spec permite conversa vazia residual.

---

## Decisão 7: `conversationId` opcional; desconhecido → 404

**Decisão**: Schema zod: `conversationId: z.string().min(1).optional()`. Ausente → nova conversa. Presente e inexistente → `404` `{ error: "conversation_not_found", conversationId }`. Presente vazio ou tipo errado → `400`. Não reutilizar “a última conversa do processo”.

**Rationale**: FR-007–FR-011. O rascunho `input.conversationId ?? create()` cobre só o caso ausente; id informado e inválido não pode virar conversa nova.

**Alternatives considered**:
- Id desconhecido cria conversa com aquele id — o cliente passaria a escolher ids; a spec proíbe.

---

## Decisão 8: `historyMessages` só na borda HTTP

**Decisão**: `ExecutionMetrics` das estratégias permanece `{ llmCalls, latencyMs }`. A resposta HTTP usa `ChatMetrics = ExecutionMetrics & { historyMessages: number }`. `historyMessages` = `history.length` após `lastMessages(..., 12)`, intervalo 0–12. Arena e bench não ganham o campo.

**Rationale**: FR-014 e Assumptions — a métrica reflete o histórico injetado, independente de `react` / `plan-and-execute` / reflexão.

**Alternatives considered**:
- Cada estratégia preenche `historyMessages` — duplicaria a regra e quebraria arena/bench.

---

## Decisão 9: Testes `:memory:` + fake; HTTP injeta o store

**Decisão**:

- `src/store/sqlite-conversation-store.test.ts`: `SqliteConversationStore(":memory:")` — create, append, lastMessages, ordem, teto N, isolamento, CHECK de `role`, persistência em arquivo temporário (fechar/reabrir).
- `src/http/server.test.ts`: `MemoryConversationStore` + estratégia fake; `createApp` passa a exigir `conversations`. Testes atuais de `/chat` ganham o fake e passam a assertar `conversationId` e `historyMessages`.
- Novos casos: continuação, isolamento entre conversas, janela de 12, `404`, `400` de `conversationId`, timeout sem gravar turno.
- Sem rede e sem LLM.

**Rationale**: FR-006, FR-016, US4. Fake no HTTP evita `:memory:` duplo (duas conexões `:memory:` são bancos distintos).

**Alternatives considered**:
- HTTP de teste com `SqliteConversationStore(":memory:")` — válido, mas o fake deixa a composição independente do SQL.

---

## Decisão 10: Bootstrap HTTP injeta os dois stores

**Decisão**: `src/index.ts` cria `SqliteOpsStore` e `SqliteConversationStore` com o mesmo `OPSPILOT_DB`, faz seed operacional e passa `conversations` a `createApp`. `src/mcp/server.ts`, `arena.ts` e `bench.ts` não abrem store de conversa.

**Rationale**: Spec — composição injeta `ConversationStore` no app HTTP; Arena/MCP fora de escopo.

**Alternatives considered**:
- MCP também persistir conversa — fora do pedido.

---

## Resolução de NEEDS CLARIFICATION

Nenhum item do Technical Context ficou em aberto. O rascunho `runChat` fixou a ordem create → last 12 → run → append → `historyMessages`. A spec fixou persistência após sucesso, `run(string)`, `404` para id desconhecido e testes `:memory:` + fake.
