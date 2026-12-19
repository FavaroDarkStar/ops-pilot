# Research: OpsPilot Reasoning Nucleus

**Phase 0 output for** `specs/001-reasoning-nucleus/plan.md`

Todos os itens de Technical Context estão resolvidos (nenhum NEEDS CLARIFICATION restante).

---

## Decision 1 — Coleta de trace no ReAct

**Decision**: Reconstruir `TraceEvent[]` a partir do array `messages` retornado por `createReactAgent().invoke()`, com funções puras em `src/trace/builder.ts`. Sem LangSmith e sem streaming obrigatório.

**Rationale**: Em `@langchain/langgraph` 1.x, `createReactAgent` ( `@langchain/langgraph/prebuilt` ) devolve `{ messages: BaseMessage[] }`:

- `AIMessage` com `tool_calls` → `thought` (content) + um `action` por tool call (`tool`, `toolArgs`)
- `ToolMessage` → `observation`
- `AIMessage` sem `tool_calls` → `answer`

Isso cobre FR-002: `thought → action → observation → … → answer`.

**Alternatives considered**:

- LangSmith — rede; viola SC-004
- Stream contínuo — desnecessário se `.invoke()` já devolve o histórico
- Callbacks por nó — frágeis entre versões do LangGraph

---

## Decision 2 — Grafo Plan-and-Execute

**Decision**: `StateGraph` com estado (`input`, `plan: string[]`, `pastSteps`, `response`, `trace`, `llmCalls`). Três nós:

1. **planner** — LLM com saída estruturada (lista de passos); emite `plan`
2. **executor** — um passo por vez, com as mesmas tools; emite `action`/`observation`
3. **replanner** — revisa o restante; `critique` se o plano muda; `answer` e encerramento se não resta nada

Máximo 8 passos no replanner (FR-013 da spec / FR-012 original). Arestas: planner → executor → replanner → (executor | END).

**Rationale**: Espelha o contrato da spec. Planner/replanner são cadeias LLM; só o executor usa tools.

**Alternatives considered**:

- Um único grafo sem nós nomeados — fronteira planner/executor/replanner opaca
- ReAct aninhado no executor — válido, mas um loop de tool-call por passo é mais simples

---

## Decision 3 — Limite de iterações e llmCalls

**Decision**: ReAct: `recursionLimit` no invoke ≈ `maxIterations * 3` (agente + tools + agente). Plan-and-Execute: cap de 8 passos no replanner + `recursionLimit` de segurança. `llmCalls` incrementado a cada invocação real do modelo. `GraphRecursionError` (ou equivalente 1.x) vira `answer` terminal “iteration limit reached” (SC-005).

**Rationale**: `recursionLimit` conta passos internos do grafo, não iterações lógicas.

**Alternatives considered**:

- Contador só manual — duplica o mecanismo do LangGraph no ReAct
- `interruptAfter` — corte no meio do nó, trace incompleto

---

## Decision 4 — Fábrica de modelo (`src/agents/models.ts`)

**Decision**: `createModel()` retorna `ChatOpenAI` (`@langchain/openai`):

- `baseURL`: `https://openrouter.ai/api/v1`
- `apiKey`: `process.env.OPENROUTER_API_KEY` (obrigatório; erro de domínio/config se ausente)
- `model`: `process.env.OPENROUTER_MODEL` (obrigatório; sem default silencioso no código de produção)
- `temperature`: `0`

**Rationale**: OpenRouter é OpenAI-compatible. Sem default de modelo no código evita “chave ok, modelo errado” escondido. Constitution: sem `dotenv`, `--env-file` nos scripts.

**Alternatives considered**:

- Default `openai/gpt-4o-mini` — conveniente, mas contradiz “sem valores fixos de modelo no código” da spec FR-004
- Outros adapters (Anthropic/Groq) — pacotes extras; gateway já é OpenRouter

---

## Decision 5 — Tools (`src/agents/tools.ts`)

**Decision**: Três tools no mesmo módulo, via `tool()` / structured tool do `@langchain/core/tools`, schema zod 4. Store injetado (`createTools(store: IStore)`). Erros de domínio viram string para o agente (não derrubam o grafo).

**Rationale**: LangGraph 1.x + `createReactAgent` consomem tools LangChain nativas. Um arquivo atende o pedido da spec.

**Alternatives considered**:

- Um arquivo por tool — mais arquivos sem ganho neste escopo
- Validar zod fora da tool — duplica o contrato JSON Schema enviado ao LLM

---

## Decision 6 — Store: Postgres + memória (mesmo contrato)

**Decision**: `IStore` **async**:

- `getAlerts(status?: "firing" | "resolved"): Promise<Alert[]>`
- `createIncident(...): Promise<Incident>`
- `resolveIncident(id: string): Promise<Incident>` — lança `IncidentNotFoundError`

`PostgresStore` usa models Sequelize. `MemoryStore` implementa o mesmo contrato para testes. `seedStore(store)` é idempotente (upsert por id/nome). `src/scripts/seed.ts` sincroniza o schema (`sync` em dev) e popula Postgres.

**Rationale**: FR-010 + constitution (PostgreSQL) e SC-004 (testes sem rede/banco). Camada service não vaza SQL para as strategies.

**Alternatives considered**:

- Só memória — viola constitution/stack
- Só Postgres nos testes — quebra determinismo/CI sem Docker
- Sequelize sqlite dialect — não está no `package.json`

---

## Decision 7 — Seed

**Decision**: Seed primário fixo (ver data-model): 5 serviços, 6 alertas (3 firing, 3 resolved). Script `npm run seed` → `tsx --env-file=.env src/scripts/seed.ts`. Arena assume banco já seedado (ou chama seed se o store estiver vazio — implementação escolhe uma; preferência: script explícito + seed no `MemoryStore` dos testes).

**Rationale**: Spec pede script dedicado e executável; reexecução não duplica (upsert).

**Alternatives considered**:

- Seed só no boot da arena — esconde falhas de Postgres e mistura CLI de comparação com migração
