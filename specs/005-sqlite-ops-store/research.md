# Research: Persistência Real de Operações

**Phase 0 output for** `specs/005-sqlite-ops-store/plan.md`

---

## Contexto

Hoje o bootstrap (`src/index.ts`) e a arena usam `JsonFileStore` com fallback `MemoryStore` + `data/seed.json`. O bench usa `MemoryStore`. Existe `PostgresStore` + Sequelize, mas a composição de produção não o injeta. O contrato é `IStore` assíncrono (alertas + criar/resolver incidente). A constitution v2.0.0 manda SQLite via `node:sqlite` (`DatabaseSync`), sem Sequelize/PostgreSQL. Esta fase fecha naming Mercadinho, forma do `OpsStore`, DDL/seed idempotentes, e onde o mock in-memory continua.

Não restou `NEEDS CLARIFICATION` no Technical Context.

---

## Decisão 1: Runtime `node:sqlite` / `DatabaseSync`

**Decisão**: Usar `DatabaseSync` de `node:sqlite` (Node 22.23.2). Path = `process.env.OPSPILOT_DB ?? "./data/opspilot.db"`. Se path ≠ `:memory:`, `mkdirSync(dirname(path), { recursive: true })` antes de abrir. Testes passam `":memory:"` no construtor.

**Rationale**: Atende FR-001/FR-002 e a constitution sem dependência npm extra.

**Alternatives considered**:
- `better-sqlite3` — bindings nativos; desnecessário com `node:sqlite`.
- Sequelize + dialect sqlite — contradiz “Sem ORM externo”.
- Manter PostgreSQL — rejeitado pela constitution v2.0.0.

---

## Decisão 2: Rename `IStore` → `OpsStore` e superfície assíncrona

**Decisão**: Renomear `IStore` para `OpsStore` e ampliar o contrato, **mantendo `Promise`** (contrato atual deste repo):

```typescript
type ServiceTier = "critical" | "high" | "standard";

interface OpsStore {
  upsertService(service: Service): Promise<void>;
  upsertAlert(alert: Alert): Promise<void>;
  upsertRunbook(runbook: Runbook): Promise<void>;
  getAlerts(status?: AlertStatus): Promise<Alert[]>;
  getIncidents(status?: IncidentStatus): Promise<Incident[]>; // omit = todos; tool "all" chama sem filtro
  createIncident(data: Pick<Incident, "title" | "service" | "severity">): Promise<Incident>;
  resolveIncident(id: string, summary?: string | null): Promise<Incident>;
  getRunbook(service: string): Promise<Runbook>; // throws RunbookNotFoundError
}
```

- `MemoryStore` e `SqliteOpsStore` implementam `OpsStore`.
- Sem alias `IStore` — poucos call sites; renomear de uma vez.
- Tool `list_incidents`: default `open` no zod; `"all"` → `getIncidents()` sem filtro.
- `SqliteOpsStore` envolve `DatabaseSync` em métodos `async` (a API Node é síncrona; o restante do código já espera Promise).

**Rationale**: Spec pede `OpsStore`; a interface existente neste repo é assíncrona. Trocar para sync quebraria tools, bench e testes sem ganho.

**Alternatives considered**:
- Métodos síncronos como no snapshot da disciplina — rejeitado: este código já é `async`.
- Repository + Unit of Work — over-engineering (princípio 9).

---

## Decisão 3: Nomes Mercadinho (serviços + runbooks)

**Decisão**: Canonicalizar o seed de produção para 5 serviços:

| name | tier | runbook |
|------|------|---------|
| `checkout` | `critical` | sim |
| `payments` | `critical` | sim |
| `auth` | `high` | sim |
| `catalog` | `standard` | não |
| `inventory` | `standard` | não |

Alertas: remapear os 6 do mock atual (mesmas severidades/status: 3 firing / 3 resolved) para esses serviços — firing em `payments`, `auth`, `checkout`; resolved em `inventory`, `catalog`, `payments`.

Runbooks: texto stub curto (checklist operacional) por serviço; PK = `service`. Payload versionado em `src/store/seed-data.json` (fora de `data/`, que passa a ser ignorado por inteiro).

**Rationale**: FR-006 exige 5 serviços e runbooks `checkout` / `payments` / `auth`. `data/seed.json` deixaria de ser versionável após FR-012.

**Alternatives considered**:
- Manter `payment-api` / `auth-service` e mapear runbooks por alias — ambíguo para `consultar_runbook`.
- Só 3 serviços — viola “5 serviços” do Mercadinho.

**Nota bench**: C1–C3 atuais dependem do mock `payment-api` (C3) e de literais `checkout` / `payment` / `catalog` (C2). O bench **não** usa o seed Mercadinho; ver Decisão 7.

**FK**: SQLite **não** exige FK serviço→incidente nesta fatia. C2 cria incidentes com nomes do prompt (`payment` singular). Lookup de runbook é exact match no nome.

---

## Decisão 4: DDL idempotente + CHECKs + timestamps

**Decisão**: No construtor de `SqliteOpsStore`, executar `CREATE TABLE IF NOT EXISTS` para as 4 tabelas. CHECKs:

- `services.tier` ∈ (`critical`,`high`,`standard`)
- `alerts.severity` / `incidents.severity` ∈ (`critical`,`high`,`medium`,`low`)
- `alerts.status` ∈ (`firing`,`resolved`)
- `incidents.status` ∈ (`open`,`resolved`)

Colunas `incidents.resolved_at` e `incidents.summary` NULL. Timestamps no SQLite como `INTEGER` (epoch ms); o domínio continua expondo `Date` (`createdAt` / `resolvedAt`), como hoje.

**Rationale**: FR-003–FR-005; `IF NOT EXISTS` não apaga dados no reinício. Mapear epoch ms ↔ `Date` preserva tools e testes atuais.

**Alternatives considered**:
- Migrações versionadas — fora de escopo.
- TEXT ISO-8601 — funciona, mas INTEGER é o padrão do snapshot da disciplina e ordena bem.
- ENUM nativo SQLite — não existe; CHECK é o padrão.

---

## Decisão 5: Seed idempotente

**Decisão**: `seedStore(store)` lê `src/store/seed-data.json`, valida com zod (services+tier, alerts, runbooks) e chama `upsertService` / `upsertAlert` / `upsertRunbook`. No SQLite, upsert = `INSERT … ON CONFLICT DO NOTHING` (ou `INSERT OR IGNORE`) nas PKs. Não apaga incidentes criados pelo plantonista. `npm run seed` passa a abrir `SqliteOpsStore` e aplicar o mesmo seed.

**Rationale**: FR-006 / SC-002 — re-seed seguro; reinício reaplica o baseline sem duplicar.

**Alternatives considered**:
- Delete-all + insert — destrutivo.
- Seed só se tabela vazia — falharia em DB parcial.

---

## Decisão 6: Prepared statements only

**Decisão**: Toda leitura/escrita via `db.prepare(sql)` cacheado; `all` / `get` / `run` com valores bound. Filtros de status: statements separados (`WHERE status = ?`) — nunca interpolar input no SQL. Para listar todos, statement sem cláusula de status.

**Rationale**: FR-007 / segurança por padrão.

---

## Decisão 7: Composição — quem usa SQLite vs in-memory

**Decisão**:

| Entrypoint | Store |
|------------|--------|
| `src/index.ts` (HTTP prod/dev) | `SqliteOpsStore` + seed Mercadinho |
| `src/arena.ts` | `SqliteOpsStore` + seed Mercadinho (porta operacional; spec Assumptions) |
| `src/scripts/seed.ts` | `SqliteOpsStore` + seed Mercadinho |
| `src/bench.ts` | `MemoryStore` + `src/store/bench-seed.json` (mock atual C1–C3) |
| Testes `sqlite-ops-store` / tools | `SqliteOpsStore(":memory:")` + seed Mercadinho |
| Testes de checks do bench | `MemoryStore` + `bench-seed.json` |

**Rationale**: FR-011 manda SQLite na composição de produção e in-memory no bench. A spec Assumptions diz que a arena segue produção. O bench C3 espera o serviço `payment-api` do mock atual; misturar Mercadinho no bench quebraria SC-006.

**Alternatives considered**:
- Arena em `MemoryStore` — mais isolada, mas contradiz a assumption da spec.
- Bench no seed Mercadinho — exigiria reescrever C3 (`payment-api` → `payments`) e o mock de reprodução; fora do pedido (“cenários possam ser reproduzidos”).

`bench-seed.json` replica o mock atual (5 serviços / 6 alertas) **com** `tier` em cada serviço, para o tipo `Service` continuar válido. Runbooks não são necessários no bench desta fatia.

---

## Decisão 8: Tools e 6 regras — catálogo em `src/tools/`

**Decisão**: Manter o catálogo em `src/tools/` (layout atual deste repo). Não mover para `src/agents/tools.ts` nesta fatia.

1. Revisar `list_alerts`, `open_incident`, `resolve_incident` (dívida: quando usar / não usar; `.describe()` em todo campo; enums).
2. Adicionar `list-incidents.ts` e `consultar-runbook.ts`; `createTools` passa a devolver 5 tools.
3. `consultar_runbook`: catch `RunbookNotFoundError` → string `Error: ...` (padrão de `resolve_incident`).
4. `resolve_incident`: schema aceita `summary` opcional alinhado a `resolveIncident(id, summary?)`.
5. `list_alerts` permanece `firing | resolved` (contrato 001); só a descrição/campos são revisados.

**Rationale**: FR-008–FR-010. A spec já mapeou `src/agents/tools.ts` ao catálogo `src/tools/`. Mover pastas não é aceite desta feature.

**Alternatives considered**:
- Consolidar em `src/agents/tools.ts` — alinharia ao snapshot da disciplina, mas mudaria o mapa de pastas da Unidade 2 sem requisito funcional.

---

## Decisão 9: Remoção de JSON/Postgres/Sequelize nesta feature

**Decisão**: Tirar do caminho de produção `JsonFileStore`, `PostgresStore`, pasta `src/models/` e deps `sequelize` / `pg` / `@types/sequelize`. Remover `DATABASE_URL` de `.env.example` e documentar `OPSPILOT_DB`. `MemoryStore` permanece para bench e testes de reprodução.

**Rationale**: Constitution v2.0.0; deixar ORM/JSON no bootstrap manteria dois caminhos de persistência.

**Alternatives considered**: Deixar JSON/Postgres órfãos para depois — a spec permite, mas o aceite de composição (FR-011) já exige SQLite; limpar agora evita bootstrap ambíguo.

---

## Decisão 10: Testes CHECK

**Decisão**: `SqliteOpsStore` expõe `/** @internal */ readonly database: DatabaseSync` usado só nos testes de CHECK (`INSERT` com `tier`/`severity`/`status` inválidos). Sem endpoint público de SQL nas tools.

**Rationale**: FR-013 / SC-004. Dois `DatabaseSync(":memory:")` são bancos distintos; o teste precisa do mesmo handle.

**Alternatives considered**: Enfraquecer o domínio para aceitar valores inválidos — rejeitado.

---

## Resolução de NEEDS CLARIFICATION

Nenhum item do Technical Context ficou em aberto após as decisões acima (`tier`, nomes Mercadinho, composição arena/bench, API async, catálogo de tools, forma do teste de CHECK).
