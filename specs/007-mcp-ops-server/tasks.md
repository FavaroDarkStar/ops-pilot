# Tasks: Servidor MCP do OpsPilot

**Input**: Design documents from `/specs/007-mcp-ops-server/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included — FR-010 e US1 exigem teste sobre o servidor que valide a lista de tools; constitution princípio 5. US2 entra na mesma suíte (spec Assumptions).

**Organization**: Tasks grouped by user story for independent implementation and testing.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (e.g., US1, US2, US3)
- Include exact file paths in descriptions

## Path Conventions

- Single project: `src/`, tests colocated as `*.test.ts`

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Dependência MCP e esqueleto da borda, sem registrar tools ainda

- [X] T001 Install `@modelcontextprotocol/sdk` (^1.32.3) in `package.json` per research Decisão 1; run `npm install`
- [X] T002 Create `src/mcp/server.ts` exporting placeholder `createMcpServer(store: OpsStore)` per `contracts/mcp-server.md` and research Decisão 2; no `console.log`
- [X] T003 [P] Create `src/mcp/server.test.ts` importing `node:test` / `node:assert/strict`, ready for `Client` + `InMemoryTransport` (no stdio spawn)

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Fonte única de name/description/schema das três tools; harness in-memory

**⚠️ CRITICAL**: No user story work can begin until this phase is complete

- [X] T004 Export `LIST_ALERTS_TOOL_NAME`, `LIST_ALERTS_TOOL_DESCRIPTION`, and `listAlertsSchema` from `src/tools/list-alerts.ts`; LangChain `tool()` MUST consume these exports citing `data-model.md` `McpTool.name`, `McpTool.description`, `McpTool.inputSchema`, and `ListAlertsInput.status`
- [X] T005 [P] Export `OPEN_INCIDENT_TOOL_NAME`, `OPEN_INCIDENT_TOOL_DESCRIPTION`, and `openIncidentSchema` from `src/tools/open-incident.ts`; LangChain `tool()` MUST consume these exports citing `data-model.md` `McpTool.name`, `McpTool.description`, `McpTool.inputSchema`, `OpenIncidentInput.title`, `OpenIncidentInput.service`, and `OpenIncidentInput.severity`
- [X] T006 [P] Export `RESOLVE_INCIDENT_TOOL_NAME`, `RESOLVE_INCIDENT_TOOL_DESCRIPTION`, and `resolveIncidentSchema` from `src/tools/resolve-incident.ts`; LangChain `tool()` MUST consume these exports citing `data-model.md` `McpTool.name`, `McpTool.description`, `McpTool.inputSchema`, `ResolveIncidentInput.id`, and `ResolveIncidentInput.summary`
- [X] T007 Keep `createTools` order and the six agent tool names unchanged in `src/tools/index.ts` and `src/tools/tools.test.ts`
- [X] T008 Add in-memory harness helper in `src/mcp/server.test.ts`: `SqliteOpsStore(":memory:")` + `seedStore` + `createMcpServer(store)` + `Client` via `InMemoryTransport.createLinkedPair()`; close client/server/store in `finally` per research Decisão 8
- [X] T009 Run `npm run typecheck` and `npm test` to confirm extracted tool contracts in `src/tools/list-alerts.ts`, `src/tools/open-incident.ts`, and `src/tools/resolve-incident.ts` keep the agent catalog green

**Checkpoint**: Foundation ready — schemas exportados; harness MCP ainda sem lista válida

---

## Phase 3: User Story 1 — Cliente MCP Descobre as Ferramentas do Plantão (Priority: P1) 🎯 MVP

**Goal**: Cliente lista exatamente `list_alerts`, `open_incident` e `resolve_incident` com os mesmos nomes, descriptions e schemas das tools do agente.

**Independent Test**: Subir `createMcpServer` no harness in-memory, chamar `listTools()` e assertar os três nomes, sem LLM e sem rede.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST, ensure they FAIL before implementation**

- [X] T010 [P] [US1] Test `listTools()` returns exactly `list_alerts`, `open_incident`, `resolve_incident` in that order in `src/mcp/server.test.ts` (SC-001 / FR-002 / FR-004 / FR-010) citing `data-model.md` `McpTool.name`
- [X] T011 [P] [US1] Test each listed tool `description` equals the exported LangChain constant in `src/mcp/server.test.ts` (SC-002) citing `data-model.md` `McpTool.description`
- [X] T012 [P] [US1] Test listed `inputSchema` required/enum fields match the shared zod contracts in `src/mcp/server.test.ts` (SC-002) citing `data-model.md` `McpTool.inputSchema`, `ListAlertsInput.status`, `OpenIncidentInput.title`, `OpenIncidentInput.service`, `OpenIncidentInput.severity`, `ResolveIncidentInput.id`, and `ResolveIncidentInput.summary`
- [X] T013 [P] [US1] Test `list_incidents`, `consultar_runbook`, and `check_provider_status` are absent from `listTools()` in `src/mcp/server.test.ts` (FR-004) citing `data-model.md` `McpTool.name`

### Implementation for User Story 1

- [X] T014 [US1] Implement `createMcpServer(store)` in `src/mcp/server.ts` with `McpServer` name/version from `data-model.md` `McpServerInfo.name` and `McpServerInfo.version`; register the three tools with exported name/description and `schema.shape` per `contracts/mcp-server.md` / FR-001 / FR-003 citing `data-model.md` `McpTool.name`, `McpTool.description`, and `McpTool.inputSchema`
- [X] T015 [US1] Wire placeholder handlers in `src/mcp/server.ts` that return MCP text content (full `invoke` delegation lands in US2) citing `data-model.md` `ToolResult.text`
- [X] T016 [US1] Run US1 cases in `src/mcp/server.test.ts` via `npm test` until green

**Checkpoint**: MVP — cliente MCP descobre as três tools do plantão

---

## Phase 4: User Story 2 — Cliente MCP Opera o Mesmo Plantão do Agente (Priority: P2)

**Goal**: Invocar as três tools pelo MCP lê/grava o mesmo `OpsStore` e devolve o mesmo texto das tools do agente; input inválido não escreve.

**Independent Test**: Com store `:memory:` semeado, `callTool` das três operações e conferir estado no `OpsStore`.

### Tests for User Story 2 ⚠️

- [X] T017 [P] [US2] Test `callTool` `list_alerts` with `status=firing` returns seeded alert text in `src/mcp/server.test.ts` (SC-003) citing `data-model.md` `ListAlertsInput.status` and `ToolResult.text`
- [X] T018 [P] [US2] Test `callTool` `open_incident` persists the incident and returns the new id in `src/mcp/server.test.ts` (SC-003) citing `data-model.md` `OpenIncidentInput.title`, `OpenIncidentInput.service`, `OpenIncidentInput.severity`, and `ToolResult.text`
- [X] T019 [P] [US2] Test `callTool` `resolve_incident` marks the incident resolved in the same store in `src/mcp/server.test.ts` (SC-003) citing `data-model.md` `ResolveIncidentInput.id`, `ResolveIncidentInput.summary`, and `ToolResult.text`
- [X] T020 [P] [US2] Test invalid `list_alerts` status is rejected before store read in `src/mcp/server.test.ts` (SC-004 / FR-006) citing `data-model.md` `ListAlertsInput.status`
- [X] T021 [P] [US2] Test invalid `open_incident` payload creates no incident in `src/mcp/server.test.ts` (SC-004) citing `data-model.md` `OpenIncidentInput.title`, `OpenIncidentInput.service`, and `OpenIncidentInput.severity`
- [X] T022 [P] [US2] Test `resolve_incident` unknown id returns `Error: ...` text and leaves the server usable in `src/mcp/server.test.ts` (SC-004) citing `data-model.md` `ResolveIncidentInput.id` and `ToolResult.text`

### Implementation for User Story 2

- [X] T023 [US2] Replace MCP handlers in `src/mcp/server.ts` with `String(await tool.invoke(args))` on `createListAlertsTool` / `createOpenIncidentTool` / `createResolveIncidentTool` per research Decisão 4 / FR-005; MCP MUST NOT call `OpsStore` directly citing `data-model.md` `ToolResult.text`
- [X] T024 [US2] Return `{ content: [{ type: "text", text }] }` from handlers in `src/mcp/server.ts` per research Decisão 9 citing `data-model.md` `ToolResult.text`
- [X] T025 [US2] Run US2 cases in `src/mcp/server.test.ts` via `npm test` until green

**Checkpoint**: MCP opera o mesmo plantão; validação e `Error: ...` observáveis

---

## Phase 5: User Story 3 — Desenvolvedor Sobe o Servidor Sem Corromper o Protocolo (Priority: P3)

**Goal**: `npm run mcp` sobe stdio com env; stdout só protocolo; zero `console.log` no servidor.

**Independent Test**: Inspecionar `src/mcp/server.ts` e o script npm; suíte de listagem continua verde.

### Tests for User Story 3 ⚠️

- [X] T026 [P] [US3] Assert `src/mcp/server.ts` source contains no `console.log` in `src/mcp/server.test.ts` (SC-005 / FR-007)
- [X] T027 [P] [US3] Assert `package.json` script `mcp` runs `tsx --env-file=.env src/mcp/server.ts` (FR-008 / SC-006)

### Implementation for User Story 3

- [X] T028 [US3] Add npm script `"mcp": "tsx --env-file=.env src/mcp/server.ts"` in `package.json` per FR-008 / research Decisão 6
- [X] T029 [US3] Implement production bootstrap in `src/mcp/server.ts`: `SqliteOpsStore(process.env.OPSPILOT_DB ?? "./data/opspilot.db")`, `seedStore`, `StdioServerTransport`; run only when the file is the process entrypoint; no `assertLlmConfig` citing `data-model.md` `McpServerInfo.transport`
- [X] T030 [US3] Send bootstrap/shutdown failures with `console.error` (never stdout) and `process.exit(1)` in `src/mcp/server.ts` per FR-007 / research Decisão 7
- [X] T031 [US3] Run full `npm test` and `npm run typecheck` until green (SC-006 / FR-011)

**Checkpoint**: Processo stdio sobe sem corromper o protocolo

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: Docs, memória do projeto e higiene final

- [X] T032 [P] Walk automated section of `specs/007-mcp-ops-server/quickstart.md` and fix gaps in `src/mcp/server.ts` / `src/mcp/server.test.ts`
- [X] T033 [P] Document `src/mcp/` and `npm run mcp` in `.cursor/rules/opspilot.mdc` folder/command lists
- [X] T034 [P] Update `README.md` with `npm run mcp` if the README lists npm scripts
- [X] T035 Final review: `createMcpServer` in `src/mcp/server.ts` registers only the trio; schemas imported from `src/tools/list-alerts.ts`, `src/tools/open-incident.ts`, and `src/tools/resolve-incident.ts`; no secrets; no `console.log` citing `data-model.md` `McpServerInfo.name` and `McpTool.name`

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: No dependencies — start immediately
- **Foundational (Phase 2)**: Depends on Setup — **BLOCKS** all user stories
- **User Story 1 (Phase 3)**: Depends on Foundational — MVP da descoberta
- **User Story 2 (Phase 4)**: Depends on US1 (precisa do servidor e do `listTools`)
- **User Story 3 (Phase 5)**: Depends on US1 (`createMcpServer` existe); script/stdio podem fechar depois de US2
- **Polish (Phase 6)**: Depends on stories intended for release

### User Story Dependencies

- **US1 (P1)**: After Foundational — no dependency on US2/US3
- **US2 (P2)**: Needs US1 server factory; independently testable via `callTool` once handlers invoke tools
- **US3 (P3)**: Needs `src/mcp/server.ts`; independently testable via source scan + script assertion

### Within Each User Story

- Tests FIRST (fail) → implementation → `npm test` green
- Extract tool contracts before `registerTool`
- Discovery (US1) before invoke (US2)
- In-memory factory before stdio bootstrap (US3)

### Parallel Opportunities

- T002–T003 in Setup (T003 is [P])
- T005–T006 parallel with T004 (different tool files)
- T010–T013 US1 tests in parallel
- T017–T022 US2 tests in parallel
- T026–T027 US3 checks in parallel
- T032–T034 polish in parallel

---

## Parallel Example: User Story 1

```bash
# Launch US1 tests together (expect FAIL before T014–T015):
Task: "Test listTools exact trio in src/mcp/server.test.ts"
Task: "Test descriptions match exported constants in src/mcp/server.test.ts"
Task: "Test inputSchema fields in src/mcp/server.test.ts"
Task: "Test excluded agent tools absent in src/mcp/server.test.ts"
```

## Parallel Example: User Story 2

```bash
# Launch US2 tests together (expect FAIL before T023–T024):
Task: "Test callTool list_alerts firing in src/mcp/server.test.ts"
Task: "Test callTool open_incident persists in src/mcp/server.test.ts"
Task: "Test callTool resolve_incident in src/mcp/server.test.ts"
Task: "Test invalid list_alerts status in src/mcp/server.test.ts"
Task: "Test invalid open_incident payload in src/mcp/server.test.ts"
Task: "Test unknown resolve_incident id in src/mcp/server.test.ts"
```

## Parallel Example: User Story 3

```bash
Task: "Assert no console.log in src/mcp/server.ts via src/mcp/server.test.ts"
Task: "Assert npm script mcp in package.json"
```

---

## Implementation Strategy

### MVP First (User Story 1 Only)

1. Complete Phase 1: Setup
2. Complete Phase 2: Foundational (CRITICAL)
3. Complete Phase 3: User Story 1
4. **STOP and VALIDATE**: `listTools()` devolve o trio com descriptions/schemas compartilhados
5. Demo via harness in-memory; `npm run mcp` só depois de US3

### Incremental Delivery

1. Setup + Foundational → SDK + contratos exportados + harness
2. US1 → descoberta das 3 tools (MVP)
3. US2 → invoke no mesmo store
4. US3 → script npm, stdio, stderr, zero `console.log`
5. Polish → quickstart + docs

### Parallel Team Strategy

1. Team completes Setup + Foundational together
2. After Foundational:
   - Dev A: US1 (`createMcpServer` + listTools)
   - Dev B: can draft US2 tests against the harness (integrate after US1)
3. US3 after US1 factory exists

---

## Notes

- [P] = different files, no incomplete-task dependencies
- [USn] maps to spec user stories
- Commit after each task or logical group (constitution princípio 9)
- Exact paths required in every task line
- Suggested MVP = Phase 1–3 only (US1)
- Constrained fields are cited to `data-model.md` `Entity.field`; do not restate enum/min-length prose in task descriptions
- Total: 35 tasks (T001–T035)
