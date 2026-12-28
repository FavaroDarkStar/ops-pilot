# OpsPilot

Copiloto de plantão para suporte e resposta a incidentes. O projeto acompanha a **Unidade 2 — Padrões de Raciocínio e Execução** da disciplina *Criação de Agentes Autônomos* (pós-graduação).

O objetivo desta etapa não é só chamar um modelo de linguagem. É transformar o modelo em um agente que raciocina, usa ferramentas, altera estado operacional e deixa um rastro auditável: resposta, trace e métricas.

A Unidade 1 ensinou o processo (contexto, constitution, Spec-Driven Development, guardrails). A Unidade 2 aplica esse processo ao próprio OpsPilot: ReAct, Plan-and-Execute, Reflection, arena, bench e API HTTP.

## O que o sistema faz

Um plantonista pergunta, em linguagem natural, o que está acontecendo na operação. O agente consulta alertas, abre incidentes e resolve incidentes. A mesma capacidade aparece em três portas:

| Porta | Comando / rota | Uso |
|-------|----------------|-----|
| Arena | `npm run arena` | Comparar estratégias no mesmo pedido, com trace e métricas |
| Bench | `npm run bench` | Bateria fixa C1/C2/C3; acerto conferido no **estado do store** |
| API | `POST /chat` | Cliente HTTP envia `message` (`conversationId` e `userId` opcionais) e recebe `{ requestId, conversationId, answer, trace, metrics }`; o mesmo `requestId` vem no cabeçalho `x-request-id` |
| API | `GET /requests/:id` | Recupera o registro persistido do pedido (status, métricas) e o `trace` ordenado |
| API | `GET /stats?since=24h` | Agrega pedidos da janela: total, erros, tokens, custo (`:free` ou `/free` = 0), p50/p95, por rota e modelo |
| MCP | `npm run mcp` | Cliente MCP stdio lista alertas, abre e resolve incidentes |

Seed de produção (Mercadinho): 5 serviços (`checkout`, `payments`, `auth`, `catalog`, `inventory`), 6 alertas (3 `firing`, 3 `resolved`) e runbooks de `checkout`, `payments` e `auth`. Persistência: SQLite em `OPSPILOT_DB` (default `./data/opspilot.db`; `data/` ignorado pelo Git). O contrato `OpsStore` também tem `MemoryStore` para testes e para o bench, que carrega `src/store/bench-seed.json` para C1–C3 reproduzíveis.

## Conceitos da Unidade 2 aplicados aqui

### Interface única de raciocínio

Toda estratégia implementa `ReasoningStrategy`:

```text
name + run(input) → { answer, trace, metrics }
```

O restante do sistema não precisa saber se por baixo está ReAct, Plan-and-Execute ou Reflection. Trocar o padrão não exige reescrever tools, store ou HTTP.

### Trace e métricas

O trace é a trilha tipada da decisão:

`route` → `fallback` → `thought` → `action` → `observation` → `plan` → `critique` → `answer`

No `POST /chat`, todo evento leva `node` (`context`, `router`, `react`, `plan-and-execute`, `reflect` ou `response`). Se a reserva atender, o trace inclui `fallback`.

Eventos `action` carregam a tool e os argumentos. Métricas: `llmCalls`, `latencyMs` e `modelUsed`. Sem isso, uma resposta “bonita” pode esconder que o agente alterou o estado errado. Falha total dos modelos devolve `503`.

Cada `POST /chat` ganha um `requestId` gerado pelo servidor. O pedido fica em SQLite (`requests` com métricas, `trace_events` com `node` e payload). `src/obs/logger.ts` emite uma linha JSON por evento, só com metadados. `GET /requests/:id` devolve o registro e o trace ordenado. `GET /stats?since=24h` agrega a janela (`since` omitido = `24h`): `total`, `errors`, `tokens`, `cost` (`:free` = 0, senão `promptTokens`), `latencyMs.p50`/`p95` e os recortes `byRoute` e `byModel`.

### ReAct (Reason + Act)

Ciclo pensamento → ação → observação, repetido até haver base para responder. Adequado quando o caminho não é conhecido de antemão: uma consulta revela um alerta, o alerta aponta o próximo passo.

Limite: trabalha um passo por vez; pode alongar ou repetir investigação. No código: `src/strategies/react.ts` (`createReactAgent` do LangGraph).

### Plan-and-Execute

Separa planejar e agir:

1. **Planner** gera uma lista estruturada de passos (teto de 8).
2. **Executor** executa um passo por vez com as tools.
3. **Replanner** decide `ajudar` / `seguir` / `encerrar` depois de cada passo.

Útil em pedidos com ordem explícita (“abra três incidentes e resolva o primeiro”). Custa mais chamadas ao modelo. Se o plano não preservar literais do pedido (nomes, `sev2`, ordem), o texto final pode parecer certo e o store ficar errado.

Código: `src/strategies/plan-execute.ts` (`name = "plan-and-execute"`).

### Reflection

Não é uma terceira estratégia isolada. É um decorator: `withReflection(strategy)` envolve qualquer `ReasoningStrategy`.

Depois da resposta da base, um crítico (mesmo modelo, saída `{ approved, feedback }`) avalia a resposta **contra as observações do trace**. Se reprovar, a base roda de novo com o feedback no contexto. Para em `approved` ou `maxReflections` (padrão 2). Cada crítica vira evento `critique`; as métricas somam as chamadas extras.

Na arena os nomes são `reflect:react` e `reflect:plan-and-execute`. Na API HTTP a reflexão entra pelo flag `reflect: true`, não por esses nomes.

Código: `src/strategies/reflect.ts`.

### Arena

A arena submete o **mesmo input** a uma ou mais estratégias e imprime trace + métricas lado a lado. Serve para ver diferença de caminho e de custo, não só a frase final.

Comando da aula:

```bash
npm run arena -- "abra tres incidentes sev2 para os alertas do checkout, payment e catalog, nessa ordem, e resolva o primeiro" --strategies plan-and-execute
```

O parse aceita o pedido como argumento posicional. `--input` continua válido e prevalece. `--strategies` é obrigatório.

### Bench

Três cenários × duas estratégias (`react`, `plan-and-execute`):

| ID | Tipo | Pedido | Acerto |
|----|------|--------|--------|
| C1 | direto | quantos alertas críticos estão disparando? | 2 críticos firing, nenhum incidente novo, resposta cita `2` |
| C2 | estruturado | abrir 3 incidentes sev2 em ordem e resolver o primeiro | store com 3 incidentes `high`, ordem checkout → payment → catalog, só o primeiro `resolved` |
| C3 | dinâmico | incidente no alerta firing mais antigo e quantos sobraram | um incidente em `payment-api` e a resposta cita os restantes |

O gabarito olha o **estado do store**, não só o texto. `miss` = rodou e errou o estado. `ERROR` = a estratégia nem devolveu resultado (por exemplo HTTP 400 do provedor). Resultados de LLM podem oscilar entre corridas (*flake*): às vezes a API falha, às vezes o replanner alonga o plano. `temperature: 0` reduz variação, mas não elimina flake em tool calling via OpenRouter.

### API HTTP

`POST /chat` é a porta pública do agente:

```json
{ "message": "liste alertas ativos", "strategy": "react", "reflect": false }
```

- `strategy` omitido → o grafo de produção roteia (`react`, `plan-and-execute`, `reflect` ou `team`)
- `strategy` presente → override; o evento `route` registra `override do cliente`
- `reflect` omitido → `false`
- `conversationId` e `userId` opcionais
- com `userId`, depois da resposta o refletor destila fato durável da última mensagem e grava em segundo plano (pedido pontual e segredo não entram)
- `200` `{ requestId, conversationId, answer, trace, metrics }` — a resposta não espera o aprendizado; `requestId` também vai no cabeçalho `x-request-id`
- `GET /requests/:id` devolve o registro persistido e o `trace` ordenado; id inexistente → `404`
- `GET /stats?since=24h` devolve o agregado da janela; `since` inválido → `400`; a consulta só lê, sem gravar request
- `metrics` inclui `promptTokens` (usage real somado do turno) e `contextBreakdown` estimado por pedido, histórico e memórias
- o prompt leva as 8 mensagens recentes por extenso; o que sai dessa janela vira resumo em lote de 8, persistido em `conversation_summaries` e reaparece no contexto com o evento `summarize`
- `buildContext` monta o prompt de todas as estratégias com teto por seção (`CONTEXT_BUDGET_SUMMARY=200`, `CONTEXT_BUDGET_WINDOW=1200`, `CONTEXT_BUDGET_MEMORIES=300`); system e o pedido atual não são cortados
- `400` body inválido (issues do Zod)
- `422` estratégia fora de `react` | `plan-and-execute` | `reflect` | `team`
- rota `team`: supervisor coordena analista (só leitura), planejador (sem tools) e executor (incidentes com aprovação humana); teto de 8 handoffs; o trace ganha eventos `handoff` visíveis em **Ver raciocínio**
- o `trace` começa com o evento `route` (`node: "router"`) e cada evento traz `node`
- `504` se a execução passar de 180s

O registry (`src/agents/index.ts`) mapeia nome → estratégia para arena e bench. O `POST /chat` percorre `src/agents/production-graph.ts`: contexto → roteador → uma estratégia → resposta. Testes de integração usam estratégia fake e router fake, sem rede.

## Como o projeto foi construído

O fluxo obrigatório é Spec-Driven Development com Spec Kit:

```text
/speckit.specify → /speckit.plan → /speckit.tasks → /speckit.implement
```

Cada fatia deixa artefatos em `specs/`:

| Spec | O que entrou |
|------|----------------|
| `001-reasoning-nucleus` | `ReasoningStrategy`, tools, ReAct, Plan-and-Execute, arena, seed |
| `002-arena-cli-parse` | Pedido posicional na CLI; o comando da aula deixa de cair no input default |
| `003-reflection-layer` | `withReflection`, crítico, `reflect:*` na arena |
| `004-chat-api` | `POST /chat`, registry, timeout, testes HTTP sem rede |
| `005-sqlite-ops-store` | `SqliteOpsStore`, seed Mercadinho, tools `list_incidents` e `consultar_runbook` |
| `006-check-provider-status` | Tool `check_provider_status` (statuspage GitHub/Cloudflare) |
| `007-mcp-ops-server` | Servidor MCP stdio com `list_alerts`, `open_incident`, `resolve_incident` |
| `008-persistent-conversation` | `conversationId` e janela das 12 últimas mensagens |
| `009-semantic-memory` | `MemoryStore` por `userId`, recall no `/chat`, tools `remember` / `forget` |
| `010-learning-reflector` | Refletor após a resposta; tool `forget_preference` |
| `011-context-token-metrics` | `promptTokens` real e `contextBreakdown` estimado no `/chat` |
| `012-history-summarization` | Janela recente de 8, resumo em lote e evento `summarize` |
| `013-context-section-budget` | Montador de prompt com teto por seção (`CONTEXT_BUDGET_*`) |
| `014-unified-production-graph` | Grafo de produção, roteador e `node` no trace |
| `015-model-resilience` | Retry no principal, modelo de reserva, `fallback` e `503` |
| `016-persisted-trace-logs` | `requestId`, SQLite `requests` / `trace_events`, logs JSON e `GET /requests/:id` |
| `017-request-stats` | `GET /stats?since=24h` com total, erros, tokens, custo `:free=0`, p50/p95, por rota e modelo |
| `018-war-room-web` | War room em `web/` (chat, raciocínio, aprovação 202, CORS) |
| `019-pages-web-deploy` | Deploy do `web/` no GitHub Pages (Actions oficiais + README) |

A constitution (`specs/constitution.md` e `.specify/memory/constitution.md`) fixa: agente no centro, MVC, Zod na fronteira, erros de domínio, teste junto da lógica, sem segredo no Git, spec antes de código.

No Cursor, a memória permanente do projeto está em `.cursor/rules/opspilot.mdc` (equivalente ao `copilot-instructions.md` da aula) e as permissões de terminal em `.cursor/permissions.json`.

Durante o desenvolvimento, um desvio importante apareceu na arena: o parse só lia `--input`, então o comando da aula (texto solto + `--strategies`) rodava o default “Quais serviços têm alertas ativos?”. A spec 002 corrigiu o contrato da CLI. Outro ajuste foi alinhar pastas ao mapa da aula (`llm/`, `strategies/`, `tools/`, `store/`) para estudo, sem mudar o comportamento.

## Arquitetura

```text
HTTP (src/http) ─┐
Arena / Bench  ──┼→ registry / estratégia → tools → store
                 │         ↑
                 │    llm/models (OpenRouter, retry + fallback)
                 └→ trace + metrics → requests / trace_events + logs JSON
```

```text
src/
├── llm/models.ts           createModel() — OpenRouter, retry no principal e na reserva, fallback
├── llm/factory.ts          reexporta createModel()
├── context/tokens.ts       estimateTokens (chars/4) + usage real de prompt
├── context/prune.ts        janela recente de 8 + lote de resumo
├── context/summarizer.ts   resumo ~150 tokens mesclado ao anterior
├── context/context-builder.ts  prompt único com teto por seção
├── strategies/             react, plan-execute, reflect
├── agents/index.ts         registry nome → estratégia
├── team/                   modo equipe (supervisor + blackboard + papéis)
├── tools/                  list_alerts, open_incident, resolve_incident, list_incidents, consultar_runbook, check_provider_status, remember, forget, forget_preference
├── memory/                 MemoryStore semântico + learning-reflector (fato durável após o turno)
├── store/                  OpsStore, conversas, resumos, RequestStore (`requests` / `trace_events`)
├── domain/                 tipos e erros
├── trace/                  montagem do trace a partir das mensagens
├── obs/logger.ts           uma linha JSON por evento, só metadados
├── obs/stats.ts            agregação pura de GET /stats
├── http/                   Express, schema Zod, POST /chat, GET /requests/:id, GET /stats
├── mcp/server.ts           servidor MCP stdio (`npm run mcp`)
├── arena.ts                CLI de comparação
├── bench.ts                C1/C2/C3
└── index.ts                sobe o servidor HTTP (npm run dev)
```

Camadas: controller (HTTP/CLI) → estratégia/domínio → store. Entrada externa passa por Zod. Erros previsíveis são classes (`UnknownStrategyError`, `ChatTimeoutError`, `ConfigError`, `IncidentNotFoundError`, `RunbookNotFoundError`, …) traduzidas na borda.

## Stack

- Node.js 22, TypeScript ESM, `strict: true`
- LangChain / LangGraph → OpenRouter (`ChatOpenAI`)
- Zod na fronteira
- Express 5
- SQLite via `node:sqlite` (`DatabaseSync`); `OPSPILOT_DB` (default `./data/opspilot.db`); `:memory:` nos testes; `MemoryStore` no bench
- Testes: `node:test` via `tsx`
- Sem `dotenv`: variáveis via `--env-file=.env`

## Como rodar

```bash
npm install
copy .env.example .env
```

Preencha `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` e `OPENROUTER_MODEL_FALLBACK` no `.env`. Não commite esse arquivo.

```bash
npm run seed
npm test
npm run typecheck
```

Arena:

```bash
npm run arena -- "Quais serviços têm alertas ativos?" --strategies react,plan-and-execute
npm run arena -- --strategies reflect:react --input "liste alertas firing"
```

Bench (chama o LLM de verdade):

```bash
npm run bench
npm run bench -- --scenario C2
npm run bench -- --no-replanner
```

API:

```bash
npm run dev
```

MCP (stdio; diagnóstico só em stderr):

```bash
npm run mcp
```

Em outro terminal (PowerShell):

```powershell
curl.exe -s -D - -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste alertas ativos\"}"
curl.exe -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"liste alertas ativos\",\"strategy\":\"plan-and-execute\",\"reflect\":true}"
curl.exe -s http://localhost:3000/requests/<requestId>
curl.exe -s "http://localhost:3000/stats?since=24h"
```

Porta padrão: `3000` (ou `PORT`). Timeout da API: 180 segundos.

## War room (local)

```bash
npm run web:dev
```

O Vite sobe em `http://localhost:5173/opspilot/`. A API continua em `npm run dev` (porta `3000`). Na engrenagem, a URL base da API padrão é `http://localhost:3000`.

## War room no GitHub Pages

O frontend estático é publicado pelo workflow `.github/workflows/deploy.yml` (`upload-pages-artifact` + `deploy-pages`) a cada push em `main`/`master` (ou *Run workflow*).

1. No GitHub: **Settings → Pages → Source = GitHub Actions** (uma vez).
2. URL do war room: `https://<owner>.github.io/<repo>/`  
   Neste repositório: [https://favarodarkstar.github.io/ops-pilot/](https://favarodarkstar.github.io/ops-pilot/).

O Pages **não** sobe a API Express, o SQLite nem o `.env`. Para usar o chat no site publicado:

1.  **Backend Local**: O servidor Node deve estar rodando na sua máquina (`npm run dev`).
2.  **CORS**: O arquivo `.env` deve permitir a origem do Pages: `OPSPILOT_CORS_ORIGINS=https://favarodarkstar.github.io`.
3.  **Conexão**: No War Room (Pages), clique no ícone de engrenagem (Configurações) e insira a URL da sua API. Se estiver rodando localmente e acessando via browser na mesma máquina, use `http://localhost:3000`.

**Por que isso?** O GitHub Pages é um serviço de hospedagem estática. Ele serve os arquivos visuais (HTML/JS), mas não executa código de servidor nem acessa bancos de dados. O "cérebro" do OpsPilot (LangChain, ferramentas, chaves de API) permanece seguro na sua infraestrutura.

## Testes

`npm test` cobre store SQLite (`:memory:`), tools, trace, parse da arena, decorator de reflexão, checks do bench, integração HTTP com estratégia fake e o servidor MCP (lista de tools + invocação in-memory). Esses testes não dependem de OpenRouter.

Arena, bench e `POST /chat` em `npm run dev` usam o modelo real e precisam do `.env`.

## Fora desta unidade

Ainda não entra, e fica para as unidades seguintes do material: multiagentes.

## Licença e uso

Repositório privado de estudo. Não inclui chave de API.
