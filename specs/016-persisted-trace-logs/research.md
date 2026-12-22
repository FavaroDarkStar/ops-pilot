# Research: Trace Persistido e Logs JSON

**Phase 0 output for** `specs/016-persisted-trace-logs/plan.md`

---

## Contexto

Hoje `POST /chat` devolve `{ conversationId, answer, trace, metrics }` e não atribui identificador de pedido. O trace vive só na resposta HTTP. Não há `GET /requests/:id`, tabelas `requests` / `trace_events` nem logger JSON. O processo escreve texto livre (`OpsPilot chat listening on …`).

A spec 016 exige `requestId` no corpo e no cabeçalho `x-request-id`, persistência SQLite das métricas e do trace, logger em `src/obs/logger.ts` com uma linha JSON por evento e só metadados, e consulta do registro com trace ordenado.

Não restou `NEEDS CLARIFICATION` no Technical Context. Stack, Express, zod, `node:sqlite` e `OPSPILOT_DB` já existem.

---

## Decisão 1: `requestId` UUID gerado no middleware, antes do parse JSON

**Decisão**: O primeiro middleware de `createApp` gera `crypto.randomUUID()`, grava em `res.locals.requestId` e já define o cabeçalho `x-request-id`. Isso ocorre **antes** de `express.json()`. O valor de `x-request-id` enviado pelo cliente é ignorado.

**Rationale**: FR-001, FR-002, FR-004. JSON inválido falha no parser; se o id nascer depois, o `400` sairia sem identificador.

**Alternatives considered**:

- Reusar `x-request-id` do cliente — a spec manda ignorar, para o id persistido ficar único e sob controle do servidor.
- Gerar o id só no handler de `/chat` — perde o `400` de JSON inválido e qualquer erro anterior ao handler.
- Usar o mesmo formato `conv-${Date.now()}-…` das conversas — UUID evita colisão entre processos e já existe em `node:crypto`.

---

## Decisão 2: Ecoar `requestId` em todo desfecho de `/chat`

**Decisão**: O `200` acrescenta `requestId` a `{ conversationId, answer, trace, metrics }`. Todo corpo de erro de `/chat` (`400`, `404`, `422`, `500`, `503`, `504`) também inclui `requestId`. O cabeçalho `x-request-id` já foi definido no middleware. `GET /requests/:id` não precisa ecoar um `requestId` de chat; o `:id` da URL já é o identificador consultado.

**Rationale**: FR-002, FR-003. O plantão correlaciona sucesso e falha pelo mesmo campo.

**Alternatives considered**:

- `requestId` só no `200` — a spec pede o identificador também nos erros.
- Só o cabeçalho, sem o corpo — o pedido exige os dois.

---

## Decisão 3: `RequestStore` com SQLite em produção e memória nos testes HTTP

**Decisão**: Contrato `RequestStore` em `src/store/request-store.ts`:

- `save(record, events)`
- `get(requestId)` → `{ record, trace }` ou `null`

`SqliteRequestStore` abre o mesmo `OPSPILOT_DB` (default `./data/opspilot.db`), cria as tabelas com `CREATE TABLE IF NOT EXISTS` e usa prepared statements. `MemoryRequestStore` atende os testes HTTP, no mesmo padrão de `MemoryConversationStore`. Testes do store SQLite usam `:memory:`; o caso de reinício usa arquivo temporário, fecha e reabre.

Cada store do processo já abre o próprio `DatabaseSync` no mesmo arquivo. O store de requests segue esse padrão. Sem ORM.

**Rationale**: FR-005, FR-019, constitution (store SQLite, `:memory:` nos testes, MVC). `:memory:` do SQLite é por conexão; o fake em memória deixa `POST` e `GET` no mesmo processo de teste sem compartilhar handle.

**Alternatives considered**:

- Gravar requests no `SqliteOpsStore` — mistura operação de plantão com observabilidade.
- HTTP falar direto com `DatabaseSync` — salta a camada store.
- Um único `DatabaseSync` compartilhado entre todos os stores — refatoração fora do escopo; o padrão atual já é um handle por store.

---

## Decisão 4: DDL `requests` + `trace_events`

**Decisão**:

```sql
CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  conversation_id TEXT,
  status INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  metrics_json TEXT
);

CREATE TABLE IF NOT EXISTS trace_events (
  request_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  node TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (request_id, seq),
  FOREIGN KEY (request_id) REFERENCES requests(id)
);
```

`metrics_json` guarda o objeto `ChatMetrics` serializado, ou `NULL` quando o turno não produziu métricas. `payload` guarda o `TraceEvent` inteiro em JSON (`type`, `content` e campos opcionais). `seq` começa em `0` e segue a ordem de produção. `save` corre numa transação: um `INSERT` em `requests` e um `INSERT` por evento.

**Rationale**: FR-006–FR-010. A spec pediu `requests` (métricas) e `trace_events` (`node`, payloads). JSON nas colunas evita remodelar a tabela a cada campo novo de métrica ou de evento.

**Alternatives considered**:

- Uma coluna por métrica e por campo de evento — schema rígido; `toolArgs` e `contextBreakdown` já são objetos.
- Guardar o trace inteiro numa coluna de `requests` — o pedido pede tabela `trace_events` com `node` e payload.

---

## Decisão 5: Persistir todo `/chat` que recebeu `requestId`; falha de persistência impede o `200`

**Decisão**: Depois do desfecho, o controller chama `requests.save`. No `200`, grava status `200`, `conversationId`, métricas e o trace completo **antes** de enviar a resposta. Em erro, o middleware de erro grava status, `conversationId` se já existir, métricas/`trace` só se tiverem sido produzidos (hoje o grafo não devolve trace parcial ao lançar; o registro de falha fica com `metrics_json` nulo e `trace` vazio). `503` e `504` continuam sem `append` na conversa.

Se `save` falhar depois de um turno concluído, o cliente recebe `500` `{ error: "internal_error", requestId }` e não recebe `200`. A conversa pode já ter sido gravada por `runChat`; esta feature não desfaz o `append`. Evento de trace sem `node` faz `save` lançar `IncompleteTraceEventError` (erro de domínio) e o `200` não sai.

Falha ao persistir o próprio registro de erro não troca o status original; o `requestId` ainda sai no corpo e no cabeçalho.

**Rationale**: FR-005, FR-020 e os edge cases da spec. GET imediato depois do `200` precisa achar o turno.

**Alternatives considered**:

- Persistência best-effort no `200` — contradiz FR-020.
- Recolher trace parcial em `503`/`504` — exigiria mudar o grafo; a spec aceita “se houver”.
- Não persistir `400`/`422` — a spec manda gravar todo pedido que recebeu `requestId`.

---

## Decisão 6: `GET /requests/:id` com zod, `404` de domínio e trace ordenado

**Decisão**: `GET /requests/:id` valida `:id` com zod (`string` após trim, comprimento `>= 1`). Id inválido → `400` `{ error: "validation_error", issues }`. Store devolve `null` → `RequestNotFoundError` → `404` `{ error: "request_not_found", requestId }`. Sucesso → `200`:

```json
{
  "requestId": "…",
  "conversationId": "…" ,
  "status": 200,
  "createdAt": "2026-12-22T21:00:00.000Z",
  "metrics": { },
  "trace": [ ]
}
```

`conversationId` e `metrics` podem ser `null`. `trace` vem ordenado por `seq` crescente; lista vazia quando o grafo não produziu eventos. Sem autenticação nova. Sem listagem.

**Rationale**: FR-011–FR-014. A spec deixou o envelope JSON para o plano.

**Alternatives considered**:

- Devolver o registro cru das colunas SQLite — o auditor precisa do mesmo `trace` do chat, não do JSON interno.
- `404` sem `requestId` — o `:id` consultado ajuda o plantão a ver o que buscou.

---

## Decisão 7: Logger em `src/obs/logger.ts`; uma linha JSON; só metadados

**Decisão**: `logEvent(event)` serializa um objeto e escreve `JSON.stringify(event) + "\n"` em `stdout`. Campos permitidos: `ts` (ISO-8601), `level` (`info` \| `error`), `event` (nome), `requestId`, `type`, `node`, `status`, `conversationId`, e métricas numéricas (`llmCalls`, `latencyMs`, `promptTokens`). Proibido: `message` do plantonista, `answer`, `content`, `payload`, `toolArgs`, `tool`, corpo HTTP, segredos.

Eventos desta feature:

| `event` | Quando | Metadados extras |
|---------|--------|------------------|
| `chat.start` | `POST /chat` recebeu `requestId` | — |
| `chat.trace` | cada evento do trace persistido ou prestes a persistir | `type`, `node` |
| `chat.finish` | desfecho HTTP de `/chat` | `status`, `conversationId` se houver, métricas numéricas se houver |
| `chat.persist_error` | `save` falhou | `status` pretendido |

Falha de `stdout` é engolida: o turno e a persistência seguem. Testes injetam um `write` fake ou capturam as linhas; não dependem de TTY.

**Rationale**: FR-015–FR-018. “Só metadados” corta o conteúdo do incidente no log; o payload continua no SQLite e no HTTP.

**Alternatives considered**:

- `console.log` com texto livre — não é uma linha JSON por evento.
- Incluir `content` truncado — a spec proíbe payload no log.
- Biblioteca de log (pino, winston) — pacote novo sem necessidade; `stdout` basta.

---

## Decisão 8: Superfície HTTP e injeção no bootstrap

**Decisão**: `ChatAppDeps` ganha `requests: RequestStore`. `src/index.ts` instancia `SqliteRequestStore(opspilotDbPath())`. Testes HTTP injetam `MemoryRequestStore` no helper `withServer`. O helper `postChat` passa a devolver também o cabeçalho `x-request-id`. Testes antigos que comparam o `200` ganham `requestId` no corpo. Arena, bench e MCP não mudam.

**Rationale**: Constitution MVC; FR-021. Sem injeção, o teste HTTP abriria o arquivo de produção.

**Alternatives considered**:

- `createApp` abrir SQLite sozinho — o controller saltaria o bootstrap e os testes.
- Default silencioso para `MemoryRequestStore` em produção — o processo real precisa do arquivo `OPSPILOT_DB`.

---

## Decisão 9: Validação de `node` na persistência

**Decisão**: Antes de gravar, cada evento precisa de `node` pertencente a `context` \| `router` \| `react` \| `plan-and-execute` \| `reflect` \| `response`. Ausência ou valor fora da lista → `IncompleteTraceEventError`. O grafo 014 já carimba `node`; a checagem é rede de segurança da persistência.

**Rationale**: FR-009 e o edge case de evento sem `node`.

**Alternatives considered**:

- Gravar `node` nulo — contradiz a spec.
- Completar `node` com `"response"` — esconde evento incompleto.
