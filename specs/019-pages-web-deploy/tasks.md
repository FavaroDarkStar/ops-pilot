# Tasks: Deploy do war room no GitHub Pages

**Input**: Design documents from `/specs/019-pages-web-deploy/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/

**Tests**: Spec não pede `node:test`; verificação = contrato YAML + `quickstart.md`.

## Phase 1: Setup

**Purpose**: Pasta do workflow

- [x] T001 Ensure `.github/workflows/` exists for `pages.yml` (criar o diretório se ainda não houver)

---

## Phase 2: Foundational

**Purpose**: `base` do Vite parametrizado — bloqueia o job de build do Pages

**⚠️ CRITICAL**: US1 assume este default

- [x] T002 Set `base` to `process.env.VITE_BASE ?? "/opspilote/"` in `web/vite.config.ts` (`data-model.md` `ArtefatoPages.viteBase`)

**Checkpoint**: `cd web && npm run build` ainda usa `/opspilote/`; com `VITE_BASE=/ops-pilot/opspilote/` os assets mudam

---

## Phase 3: User Story 1 — Publicar no Pages (P1) 🎯 MVP (junto com US2)

**Goal**: Push em `master` constrói `web/` e publica via `upload-pages-artifact` + `deploy-pages`

**Independent Test**: `quickstart.md` passos 1–3; GET `.../opspilote/` 200 após run verde

- [x] T003 [US1] Create workflow skeleton in `.github/workflows/pages.yml` per `contracts/github-pages-workflow.md` (`on.push.branches: [master]`, `workflow_dispatch`, jobs `build` e `deploy`)
- [x] T004 [US1] Implement job `build` in `.github/workflows/pages.yml`: Node 22, `npm ci`/`npm run build` em `web/` with `VITE_BASE: /${{ github.event.repository.name }}/opspilote/`, staging copy (`data-model.md` `ArtefatoPages.stagingRoot`, `ArtefatoPages.opspiloteTree`, `ArtefatoPages.viteBase`, `ArtefatoPages.includesNodeModules`, `ArtefatoPages.includesApi`) + `actions/configure-pages` + `actions/upload-pages-artifact`
- [x] T005 [US1] Implement job `deploy` in `.github/workflows/pages.yml`: `needs: build`, `environment` `github-pages` with `page_url`, `actions/deploy-pages` (`data-model.md` `PublicacaoPages.environment`, `PublicacaoPages.pageUrl`, `PublicacaoPages.warRoomUrl`, `PublicacaoPages.branch`, `PublicacaoPages.status`)

**Checkpoint**: YAML completo de jobs; deploy ainda exige permissões da US2

---

## Phase 4: User Story 2 — Permissões mínimas (P1)

**Goal**: Permissões e concurrency explícitas; sem secrets de Pages no Git

**Independent Test**: Inspecionar o topo de `.github/workflows/pages.yml`

- [x] T006 [US2] Add workflow `permissions` and `concurrency` in `.github/workflows/pages.yml` (`data-model.md` `PermissaoWorkflow.contents`, `PermissaoWorkflow.pages`, `PermissaoWorkflow.id-token`; `PublicacaoPages` concurrency `group: pages`, `cancel-in-progress: false`)

**Checkpoint**: US1+US2 = pipeline publicável (Pages Source = Actions)

---

## Phase 5: User Story 3 — README (P2)

**Goal**: Leitor acha URL, prefixo e limite (só frontend)

**Independent Test**: Abrir `README.md` e localizar seção + linha da spec em menos de 2 min

- [x] T007 [P] [US3] Add GitHub Pages section to `README.md` per `contracts/readme-pages.md` (`data-model.md` `DocumentacaoAcesso.pagesSource`, `DocumentacaoAcesso.warRoomUrlPattern`, `DocumentacaoAcesso.publishes`, `DocumentacaoAcesso.doesNotPublish`)
- [x] T008 [US3] Add `019-pages-web-deploy` row to the specs table in `README.md` and drop stale “War Room ainda não entra” in `README.md` (`data-model.md` `DocumentacaoAcesso.specRow`)

**Checkpoint**: Docs alinhadas ao site publicado

---

## Phase 6: Polish

- [x] T009 [P] Point SPECKIT block to `specs/019-pages-web-deploy/plan.md` in `.cursor/rules/opspilot.mdc`
- [x] T010 Run local `web` build with and without `VITE_BASE` per `specs/019-pages-web-deploy/quickstart.md` (passo 2)

---

## Dependencies & Execution Order

### Phase Dependencies

- **Setup (Phase 1)**: imediato
- **Foundational (Phase 2)**: depois de T001 — bloqueia US1
- **US1 (Phase 3)**: depois de T002
- **US2 (Phase 4)**: depois de T003 (mesmo `pages.yml`; permissões no topo)
- **US3 (Phase 5)**: `README.md` — pode em paralelo com US1/US2
- **Polish**: depois das stories desejadas

### User Story Dependencies

- **US1 (P1)**: só Foundational
- **US2 (P1)**: mesmo arquivo que US1 — sequencial após T003
- **US3 (P2)**: independente (outro arquivo)

### Parallel Opportunities

- T007 em paralelo com T003–T006
- T009 em paralelo com T010 depois das stories

### Parallel Example: US3 + US1

```text
T007 README seção Pages
T003 skeleton pages.yml
```

---

## Implementation Strategy

### MVP

T001–T006 (Setup + Vite base + workflow + permissões). Sem README o site sobe, mas a fatia pede docs: incluir T007–T008 antes de chamar feito.

### Incremental Delivery

1. T001–T002 → build local com `VITE_BASE`
2. T003–T006 → Actions publica
3. T007–T008 → README
4. T009–T010 → ponteiro Speckit + conferência local

---

## Notes

- Formato: checkbox, ID, `[P]` só se arquivos distintos, `[USn]` nas phases de story, path em toda descrição
- Citações de campo: `data-model.md` `Entity.field` nas tarefas que gravam o contrato
- Sem commit nesta fase (`/speckit-implement` executa)
