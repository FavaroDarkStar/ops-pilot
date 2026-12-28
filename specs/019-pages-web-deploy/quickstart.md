# Quickstart: Deploy do war room no GitHub Pages

Validação da spec `019-pages-web-deploy`. Não substitui `/speckit-implement`.

## Pré-requisitos

- `web/` constrói localmente: `cd web && npm ci && npm run build`
- Repositório no GitHub com Pages **Source = GitHub Actions** (Settings → Pages)
- Branch padrão `master` com o workflow versionado

## 1. Conferir o contrato no Git

- `.github/workflows/pages.yml` existe
- `permissions`: `contents: read`, `pages: write`, `id-token: write`
- Jobs usam `upload-pages-artifact` e `deploy-pages`
- `web/vite.config.ts` usa `process.env.VITE_BASE ?? "/opspilote/"`
- README tem seção Pages + linha `019-pages-web-deploy`

## 2. Build local com o mesmo `base` do CI

No PowerShell (repo `ops-pilot`):

```powershell
cd web
$env:VITE_BASE = "/ops-pilot/opspilote/"
npm run build
```

Esperado: `web/dist/index.html` referencia `/ops-pilot/opspilote/` nos assets (não `/opspilote/` solto). Sem `VITE_BASE`, o default continua `/opspilote/` (dev 018).

## 3. Publicar

Push em `master` ou **Actions → workflow Pages → Run workflow**.

Esperado em até ~10 min:

- Job `build` verde; artefato Pages presente
- Job `deploy` verde; ambiente `github-pages` com URL
- GET `https://favarodarkstar.github.io/ops-pilot/opspilote/` devolve o HTML do war room (status 200)
- GET da raiz `https://favarodarkstar.github.io/ops-pilot/` redireciona ou aponta para `opspilote/`

## 4. Falha de build

Introduzir erro de TypeScript em `web/` numa branch de teste (não precisa ir para `master`): o job `build` falha e `deploy` **não** roda.

## 5. Fora desta prova

Chat contra a API no Pages só funciona se a API estiver publicada em outro host **e** CORS permitir a origem `https://favarodarkstar.github.io`. Isso não é entrega desta fatia.
