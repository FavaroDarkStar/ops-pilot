# Contract: README — War room no GitHub Pages

**Feature**: `019-pages-web-deploy`  
**File**: `README.md` (raiz)

## Seção obrigatória

Título sugerido: `## War room no GitHub Pages` (ou equivalente visível no sumário implícito do README).

Deve incluir, em prosa curta:

1. **Habilitar uma vez**: Settings → Pages → Source = GitHub Actions.
2. **URL do war room**: `https://<owner>.github.io/<repo>/opspilote/`  
   Exemplo com o remote atual: `https://favarodarkstar.github.io/ops-pilot/opspilote/`.
3. **Pipeline**: push em `master` (ou *Run workflow*) constrói `web/` e publica com `upload-pages-artifact` + `deploy-pages`.
4. **O que não sobe**: API (`npm run dev`), SQLite, `.env`, chaves OpenRouter.
5. **Chat de ponta a ponta**: o Pages só serve o frontend; o plantonista configura a URL da API na engrenagem; CORS (`OPSPILOT_CORS_ORIGINS`) precisa incluir a origem do Pages se a API aceitar o browser remoto.

## Tabela de specs

Nova linha, mesmo estilo das anteriores:

| Spec | O que entrou |
|------|----------------|
| `019-pages-web-deploy` | Deploy do `web/` no GitHub Pages (Actions oficiais + README) |

Também atualizar “Fora desta unidade” se ainda disser que War Room não entra — o war room (018) e o Pages (019) passam a existir.

## Não fazer

- Colar o YAML inteiro no README.
- Prometer que o agente roda só no Pages (sem API).
