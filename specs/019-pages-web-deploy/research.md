# Research: Deploy do war room no GitHub Pages

**Phase 0 output for** `specs/019-pages-web-deploy/plan.md`

---

## Contexto

A spec 018 entrega o war room em `web/` com Vite `base: "/opspilote/"`. Esta fatia publica esse estático no GitHub Pages via Actions oficiais. O remote é `https://github.com/FavaroDarkStar/ops-pilot.git` (site de **projeto**, não user site).

Não restou `NEEDS CLARIFICATION` no Technical Context.

---

## Decisão 1: Workflow oficial em dois jobs (build + deploy)

**Decisão**: Um arquivo `.github/workflows/pages.yml`:

- `on.push.branches: [master]` e `workflow_dispatch`
- Job **build**: checkout → setup-node 22 (cache npm em `web/package-lock.json`) → `npm ci` e `npm run build` em `web/` → `actions/configure-pages` → empacota pasta de staging → `actions/upload-pages-artifact` com `path` do staging
- Job **deploy**: `needs: build`, `environment: github-pages` com `url: ${{ steps.deployment.outputs.page_url }}`, único step `actions/deploy-pages` (`id: deployment`)

**Rationale**: FR-001–FR-004, FR-006, FR-011. O starter oficial do GitHub para Pages usa exatamente upload + deploy; build que falha não chega ao deploy.

**Alternatives considered**:

- Branch `gh-pages` + `peaceiris/actions-gh-pages` — a spec proíbe método ad hoc e exige as duas ações oficiais.
- Um job só — o ambiente `github-pages` e o `page_url` ficam mais limpos no job de deploy, como o starter.

---

## Decisão 2: Permissões no workflow + concurrency

**Decisão**: No topo do workflow:

```yaml
permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages
  cancel-in-progress: false
```

`cancel-in-progress: false` é o padrão oficial do Pages: um deploy em andamento não é abortado no meio. O ambiente `github-pages` serializa publicações. A spec pede que o mais novo prevaleça — o último `deploy-pages` bem-sucedido é a fonte de verdade do site; não cancelar evita artefato pela metade.

Nenhum `GITHUB_TOKEN` customizado nem secret de Pages.

**Rationale**: FR-005, FR-010, SC-005; docs `actions/deploy-pages` (OIDC).

**Alternatives considered**:

- `cancel-in-progress: true` — atende “mais recente vence” mais cedo, mas o starter Pages desencoraja abortar deploy.
- Permissões só no job de deploy — o upload também precisa de `pages: write` / `id-token` no fluxo oficial; declarar no workflow é o contrato visível ao avaliador.

---

## Decisão 3: `VITE_BASE` no CI + artefato aninhado em `opspilote/`

**Decisão**:

1. `web/vite.config.ts`: `base: process.env.VITE_BASE ?? "/opspilote/"` — local e 018 inalterados (`http://localhost:5173/opspilote/`).
2. No job de build, `VITE_BASE: /${{ github.event.repository.name }}/opspilote/` (ex.: `/ops-pilot/opspilote/`).
3. Depois do `vite build`, staging:

   ```text
   staging/index.html          # redirect meta/refresh para ./opspilote/
   staging/opspilote/**        # conteúdo de web/dist
   ```

   `upload-pages-artifact` aponta para `staging/`.

**Por quê**: Vite com `base: "/opspilote/"` emite `<script src="/opspilote/assets/...">`. No Pages de projeto isso resolve para `https://<user>.github.io/opspilote/...` (repo errado), não `https://<user>.github.io/ops-pilot/opspilote/...`. Com `base` = `/{repo}/opspilote/` e arquivos em `opspilote/` no artefato, a URL da spec (`https://<owner>.github.io/<repo>/opspilote/`) carrega HTML e assets.

Redirect na raiz do site de projeto evita 404 em `https://<owner>.github.io/<repo>/`.

**Rationale**: FR-007, SC-004, assumption da spec sobre URL completa.

**Alternatives considered**:

- Renomear o repositório para `opspilote` — fora do escopo; o remote já é `ops-pilot`.
- `base: "./"` relativo — foge do prefixo fixo da 018 em dev.
- Upload de `web/dist` na raiz do Pages — `index.html` ficaria em `/{repo}/` e os scripts em `/{repo}/opspilote/`, 404.

---

## Decisão 4: README, não workflow comment, como contrato de acesso

**Decisão**: Atualizar `README.md` com seção **War room no GitHub Pages**: habilitar Pages (Settings → Pages → Source = GitHub Actions), URL esperada, o que o pipeline constrói, o que **não** publica (API, SQLite, `.env`), CORS/`OPSPILOT_CORS_ORIGINS` se o chat for usado contra API local ou hospedada. Uma linha na tabela de specs: `019-pages-web-deploy`.

**Rationale**: FR-008, FR-009, SC-003.

**Alternatives considered**:

- Só `quickstart.md` da spec — o leitor da disciplina abre o README, não `specs/`.

---

## Decisão 5: Sem testes `node:test` nesta fatia

**Decisão**: Constituição “teste é parte da tarefa” aplica-se a lógica de domínio. Aqui a prova é: workflow presente, permissões visíveis, `npm run build` no CI, URL no Pages. `quickstart.md` lista os passos.

**Rationale**: Assumptions da spec; Complexity Tracking do plano.

**Alternatives considered**:

- Actionlint no CI — útil, fora do pedido mínimo.
- Snapshot do YAML no `node:test` — frágil e não prova deploy.
