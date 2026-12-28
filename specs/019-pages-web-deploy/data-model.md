# Data Model: Deploy do war room no GitHub Pages

**Phase 1 output for** `specs/019-pages-web-deploy/plan.md`

Não há persistência de aplicação. Entidades descrevem o **pacote publicado** e o **fluxo**.

---

## ArtefatoPages

Pacote estático enviado por `upload-pages-artifact`.

| Campo | Tipo | Regras |
|-------|------|--------|
| `stagingRoot` | path | Diretório enviado à ação; contém `index.html` de redirect e pasta `opspilote/` |
| `opspiloteTree` | tree | Cópia de `web/dist` após `npm run build` com `VITE_BASE` do CI |
| `viteBase` | string | CI: `/{repository.name}/opspilote/` (sempre barras inicial e final). Local default: `/opspilote/` |
| `includesNodeModules` | boolean | Sempre `false` |
| `includesApi` | boolean | Sempre `false` |

**Validação**: job de build só faz upload se `npm run build` em `web/` sair 0.

**Relacionamento**: um ArtefatoPages alimenta no máximo uma PublicacaoPages da mesma execução.

---

## PublicacaoPages

Resultado de `deploy-pages` no ambiente `github-pages`.

| Campo | Tipo | Regras |
|-------|------|--------|
| `environment` | enum | Sempre `github-pages` |
| `pageUrl` | URL | `steps.deployment.outputs.page_url` (tipicamente `https://<owner>.github.io/<repo>/`) |
| `warRoomUrl` | URL | `{pageUrl}opspilote/` (ou `https://<owner>.github.io/<repo>/opspilote/`) |
| `branch` | string | Disparo: `master` (push) ou a ref do `workflow_dispatch` |
| `status` | enum | `success` \| `failure` — failure no build **não** cria publicação nova |

**Transições**: `queued` → `building` → (`uploading` → `deploying` → `success`) \| `failure`.

**Concurrency**: grupo `pages`; `cancel-in-progress: false`. A publicação **success** mais recente é a servida.

---

## PermissaoWorkflow

Declaração visível no YAML (não é dado de runtime persistido).

| Campo | Valor |
|-------|--------|
| `contents` | `read` |
| `pages` | `write` |
| `id-token` | `write` |

Nenhum outro escopo. Nenhum secret de deploy no repositório.

---

## DocumentacaoAcesso

Conteúdo esperado no README (espelho do contrato `readme-pages.md`).

| Campo | Obrigatório |
|-------|-------------|
| `pagesSource` | Sim — origem GitHub Actions |
| `warRoomUrlPattern` | Sim — `https://<owner>.github.io/<repo>/opspilote/` |
| `publishes` | Sim — só frontend estático |
| `doesNotPublish` | Sim — API, SQLite, `.env`, chaves |
| `specRow` | Sim — linha `019-pages-web-deploy` na tabela de fatias |
