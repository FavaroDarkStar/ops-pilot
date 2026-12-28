# Implementation Plan: Deploy do war room no GitHub Pages

**Branch**: `019-pages-web-deploy` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Depends on**: `018-war-room-web` (`web/` estático, `base` local `/opspilote/`)

## Summary

Publicar o war room (`web/`) no GitHub Pages com um workflow em duas etapas: build + `actions/upload-pages-artifact` e `actions/deploy-pages`. Permissões mínimas (`contents: read`, `pages: write`, `id-token: write`), ambiente `github-pages`, Node 22 só para `npm ci` / `npm run build` em `web/`. README documenta URL, prefixo e o fato de a API **não** ir para o Pages.

O repositório GitHub é `FavaroDarkStar/ops-pilot` (site de projeto: `https://favarodarkstar.github.io/ops-pilot/`). O `base` absoluto `/opspilote/` da 018 **quebra** assets nesse host. No CI, `VITE_BASE` vira `/${{ github.event.repository.name }}/opspilote/` e o artefato é aninhado em `opspilote/` — ver [research.md](./research.md).

## Technical Context

**Language/Version**: Node.js 22.23.2 no runner (só `web/`); YAML GitHub Actions

**Primary Dependencies**: `actions/checkout`, `actions/setup-node`, `actions/configure-pages` (oficial), `actions/upload-pages-artifact`, `actions/deploy-pages`; Vite já em `web/`

**Storage**: N/A (artefato efêmero do Actions → Pages; sem SQLite, sem secrets)

**Testing**: Sem `node:test` de domínio (spec). Verificação: YAML do contrato + `quickstart.md` (run no Actions + GET da URL). `web/vite.config.ts` lê `VITE_BASE` com default `/opspilote/`

**Target Platform**: GitHub Pages (projeto) + GitHub Actions (`ubuntu-latest`)

**Project Type**: Infraestrutura de publicação (CI) + docs

**Performance Goals**: Site no ar em até 10 minutos após push na `master` (SC-001)

**Constraints**: Sem token PAT; sem publicar API/SQLite/`.env`; branch `master`; `base` local inalterado (`/opspilote/`); CI usa `VITE_BASE=/${repo}/opspilote/`

**Scale/Scope**: 1 workflow, 1 ajuste em `vite.config.ts`, 1 seção README. Fora: custom domain, preview de PR, deploy da API

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | Notes |
|-----------|--------|-------|
| 1. Agente no centro | ✅ PASS | Nenhum nó/tool; só entrega do frontend já especificado |
| 2. Camadas explícitas (MVC) | ✅ PASS | Actions não acessa store/domínio; build só `web/` |
| 3. Validação na fronteira | ✅ PASS | N/A HTTP; `VITE_BASE` só no CI |
| 4. Erros de domínio | ✅ PASS | Falha de build aborta o job; sem classes novas |
| 5. Teste é parte da tarefa | ⚠️ JUSTIFIED | Spec: sem lógica de domínio; prova = workflow + README + deploy. Ver Complexity |
| 6. Funções puras | ✅ PASS | Sem domínio novo |
| 7. Segurança por padrão | ✅ PASS | Permissões mínimas; OIDC; nenhum secret no Git |
| 8. Spec antes de código | ✅ PASS | Esta feature |
| 9. Pequeno e reversível | ✅ PASS | Um YAML + default de `base` + README |

**Stack**: Backend inalterado. Node 22 no runner alinhado à constitution.

**Gate result: PASS** (princípio 5 justificado)

**Post-design**: contratos `github-pages-workflow.md` e `readme-pages.md`; data-model de artefato/publicação. Gate permanece PASS.

## Project Structure

### Documentation (this feature)

```text
specs/019-pages-web-deploy/
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/
│   ├── github-pages-workflow.md
│   └── readme-pages.md
└── tasks.md
```

### Source Code (repository root)

```text
.github/workflows/pages.yml     # NOVO: build web/ → upload-pages-artifact → deploy-pages
web/vite.config.ts              # ← base: process.env.VITE_BASE ?? "/opspilote/"
README.md                       # ← seção Pages + linha na tabela de specs
.cursor/rules/opspilot.mdc      # ← ponteiro Speckit para este plano (polish)
```

**Structure Decision**: Workflow oficial Pages (dois jobs) na raiz `.github/workflows/`; nenhum código em `src/`. O único toque em `web/` é o `base` parametrizado para o site de projeto GitHub.

## Complexity Tracking

| Violation | Why Needed | Simpler Alternative Rejected Because |
|-----------|------------|-------------------------------------|
| Sem `node:test` de regra | Publicação é YAML + hospedagem GitHub; não há função de domínio | Mockar o Actions no `node:test` não prova Pages e infla a fatia |
