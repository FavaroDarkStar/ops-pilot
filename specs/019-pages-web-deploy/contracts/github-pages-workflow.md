# Contract: GitHub Pages workflow

**Feature**: `019-pages-web-deploy`  
**File**: `.github/workflows/pages.yml`

## Disparo

```yaml
on:
  push:
    branches: [master]
  workflow_dispatch:
```

Sem filtro de `paths` nesta fatia.

## Permissões (FR-005)

```yaml
permissions:
  contents: read
  pages: write
  id-token: write
```

## Concurrency

```yaml
concurrency:
  group: pages
  cancel-in-progress: false
```

## Job `build`

1. `actions/checkout` (versão major estável atual).
2. `actions/setup-node` com `node-version: "22"` e cache npm `web/package-lock.json`.
3. `npm ci` e `npm run build` com `working-directory: web` e env:

   `VITE_BASE: /${{ github.event.repository.name }}/opspilote/`

4. Preparar staging (shell):
   - criar diretório de staging
   - copiar `web/dist/*` para `staging/opspilote/`
   - gravar `staging/index.html` com redirect para `opspilote/` (meta refresh e/ou `location`)
5. `actions/configure-pages` (oficial).
6. `actions/upload-pages-artifact` com `path` = staging (não `web/` fonte, não `node_modules`).

Falha em qualquer passo anterior **não** executa o job `deploy`.

## Job `deploy`

```yaml
needs: build
runs-on: ubuntu-latest
environment:
  name: github-pages
  url: ${{ steps.deployment.outputs.page_url }}
```

Único step de publicação:

```yaml
- id: deployment
  uses: actions/deploy-pages@v4   # major atual da ação oficial
```

Sem checkout neste job. Sem secrets customizados.

## Fora do contrato

- Deploy da API Express, seed SQLite, OpenRouter.
- Custom domain.
- Preview de pull request.
- Token PAT ou `peaceiris/actions-gh-pages`.

## Pré-requisito de repositório (não versionado)

Settings → Pages → **Source: GitHub Actions**. Sem isso o job `deploy` falha; o README descreve o passo.
