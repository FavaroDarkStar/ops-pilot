# Feature Specification: Deploy do war room no GitHub Pages

**Feature Branch**: `019-pages-web-deploy`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "Deply do web/ no Pages via Actions: upload-pages-artifact + deploy-pages, permissions, README(atualizar)"

**Depends on**: `018-war-room-web` (aplicação estática em `web/` com caminho base `/opspilote/`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Publicar o war room automaticamente no Pages (Priority: P1)

Um colaborador (ou avaliador) faz um push na branch padrão do repositório. Sem passos manuais de hospedagem, o conteúdo estático do war room (`web/`) é construído e publicado no GitHub Pages, de forma que o app abre no navegador no caminho base já definido (`/opspilote/`).

**Why this priority**: Sem publicação contínua, o war room só existe na máquina local; o valor desta fatia é o site acessível via Pages.

**Independent Test**: Disparar o fluxo de publicação (push ou execução manual do pipeline) e abrir a URL do Pages no prefixo `/opspilote/`; o war room carrega (HTML, estilos e scripts).

**Acceptance Scenarios**:

1. **Given** a branch padrão atualizada com `web/` válido, **When** o pipeline de publicação conclui com sucesso, **Then** o GitHub Pages serve o war room no caminho `/opspilote/`.
2. **Given** um build de produção do `web/`, **When** o pipeline empacota o artefato, **Then** o pacote enviado ao Pages é o resultado desse build (não o código-fonte nem `node_modules`).
3. **Given** o pipeline de publicação, **When** o artefato está pronto, **Then** a publicação no Pages usa as ações oficiais de **upload de artefato Pages** (`upload-pages-artifact`) e **deploy Pages** (`deploy-pages`).

---

### User Story 2 — Pipeline com permissões mínimas para Pages (Priority: P1)

Quem revisa o repositório (incluindo o avaliador da disciplina) precisa ver, no próprio fluxo, as permissões explícitas necessárias ao Pages — sem tokens pessoais no Git, sem permissões amplas demais.

**Why this priority**: Publicar no Pages exige identidade e escrita no ambiente Pages; permissões erradas falham o deploy ou aumentam risco. Requisito explícito do pedido.

**Independent Test**: Inspecionar a definição do fluxo: permissões declaradas, ausência de segredos de hospedagem no repositório, e um run que chega ao passo de deploy sem erro de autorização quando Pages está habilitado.

**Acceptance Scenarios**:

1. **Given** o fluxo de deploy, **When** inspecionado, **Then** declara permissões suficientes e mínimas para Pages: leitura do conteúdo do repositório, escrita em Pages e emissão de identidade (OIDC / `id-token`) exigida pelas ações oficiais.
2. **Given** o repositório, **When** alguém clona ou lê o Git, **Then** não há chave, token de deploy ou segredo de Pages versionado para esta publicação.
3. **Given** Pages habilitado no repositório com origem “GitHub Actions”, **When** o fluxo roda com essas permissões, **Then** o passo de deploy não falha por falta de autorização.

---

### User Story 3 — README explica como acessar o war room publicado (Priority: P2)

Um leitor do README (colega, professor, plantonista em demonstração) encontra instruções atualizadas: o que é publicado, a URL esperada, como habilitar Pages no repositório se ainda não estiver, e que a API do agente **não** sobe no Pages (continua local/`npm run dev`, com URL configurável na engrenagem).

**Why this priority**: Sem documentação, o site publicado não é descoberta; o pedido pede README atualizado.

**Independent Test**: Ler o README sem conhecimento prévio do pipeline e seguir as seções novas até localizar a URL, o prefixo `/opspilote/` e a distinção war room vs API.

**Acceptance Scenarios**:

1. **Given** o README na raiz, **When** um leitor busca como ver o war room na web, **Then** encontra uma seção de publicação no GitHub Pages com URL (ou padrão `https://<org-ou-user>.github.io/<repo>/opspilote/`) e o prefixo `/opspilote/`.
2. **Given** essa seção, **When** o leitor a conclui, **Then** entende que só o frontend estático é publicado e que o backend precisa estar acessível (e CORS configurado) para o chat funcionar de ponta a ponta.
3. **Given** a tabela de specs do README, **When** atualizada, **Then** inclui esta fatia (`019-pages-web-deploy`) em uma linha, no mesmo estilo das anteriores.

---

### Edge Cases

- Falha no build do `web/` (erro de TypeScript ou empacotamento): o pipeline **não** publica um artefato parcial; o Pages permanece na última versão boa (ou vazio se nunca houve sucesso).
- GitHub Pages ainda não habilitado ou origem diferente de Actions: o fluxo pode construir o artefato e falhar no deploy; o README descreve a configuração esperada (origem = GitHub Actions).
- Push que não altera `web/`: o fluxo ainda pode rodar na branch padrão (simplicidade); não é obrigatório filtrar por paths nesta fatia.
- Dois deploys concorrentes: o mais recente deve prevalecer; execuções antigas não sobrescrevem uma publicação mais nova.
- Caminho base `/opspilote/` vs URL raiz do Pages: assets e rotas do cliente devem continuar alinhados à spec 018; abrir só a raiz do site sem o prefixo não é o contrato do war room.
- A API não é empacotada neste fluxo; abrir o war room no Pages sem backend configurado mostra a UI, mas o chat depende da URL na engrenagem.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O repositório DEVE ter um fluxo automatizado (GitHub Actions) que constrói a aplicação em `web/` e a publica no GitHub Pages.
- **FR-002**: O fluxo DEVE disparar pelo menos no push (e, se útil, no `workflow_dispatch`) da branch padrão do repositório.
- **FR-003**: O empacotamento para Pages DEVE usar a ação oficial `upload-pages-artifact` apontando para o diretório de saída do build estático do `web/`.
- **FR-004**: A publicação no ambiente Pages DEVE usar a ação oficial `deploy-pages`.
- **FR-005**: O fluxo DEVE declarar permissões explícitas: `contents: read`, `pages: write`, `id-token: write` (mínimo exigido pelas ações oficiais de Pages).
- **FR-006**: O fluxo DEVE usar o ambiente GitHub Pages padrão (`github-pages`) no job de deploy, expondo a URL publicada no resumo da execução quando o GitHub a fornecer.
- **FR-007**: O site publicado DEVE honrar o caminho base `/opspilote/` definido em `018-war-room-web`.
- **FR-008**: O README da raiz DEVE documentar: habilitação do Pages com origem GitHub Actions, URL do war room (incluindo `/opspilote/`), o que o pipeline faz e o que **não** publica (API, SQLite, chaves).
- **FR-009**: O README DEVE listar esta spec na tabela de fatias já entregues.
- **FR-010**: O fluxo NÃO DEVE publicar o servidor HTTP do OpsPilot, o banco, nem arquivos de ambiente; NÃO DEVE introduzir segredos no Git para este deploy.
- **FR-011**: Falha de build DEVE impedir o deploy (sem artefato inválido no Pages).

### Key Entities *(include if feature involves data)*

- **Artefato Pages**: Pacote estático gerado pelo build de `web/` (HTML, CSS, JS e assets), único conteúdo enviado ao Pages.
- **Publicação Pages**: Resultado do deploy associado ao ambiente `github-pages`, com URL pública e histórico de execuções do fluxo.
- **Documentação de acesso**: Seção do README que descreve URL, prefixo, pré-requisito de Pages e limite (frontend apenas).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Após um push bem-sucedido na branch padrão (com Pages habilitado), o war room fica acessível na URL pública em até 10 minutos, sem passos manuais além da configuração única de Pages no repositório.
- **SC-002**: Em 100% das publicações bem-sucedidas, o site no Pages corresponde ao último build estático aprovado do war room, obtido pelo processo oficial de artefato + publicação Pages (não cópia manual de pasta nem commit gerado em branch de hospedagem).
- **SC-003**: Um leitor novo localiza no README, em menos de 2 minutos, a URL (ou o padrão de URL) e a distinção “frontend no Pages / API fora do Pages”.
- **SC-004**: 100% dos deploys bem-sucedidos servem o app sob `/opspilote/` (página inicial carrega sem 404 de documento principal).
- **SC-005**: Nenhuma chave de API ou token de deploy é adicionada ao repositório como parte desta fatia.

## Assumptions

- A branch padrão do repositório é `master` (estado atual do Git); o fluxo aponta para essa branch.
- O GitHub Pages do repositório será configurado uma vez pelo dono: Source = GitHub Actions. Essa configuração de UI não é versionável; o README a descreve.
- O nome público do site segue o padrão GitHub (`https://<owner>.github.io/<repo>/`); o war room vive em `/opspilote/` relativo a esse host. Se o nome do repositório não for `opspilote`, a URL completa é `https://<owner>.github.io/<repo>/opspilote/` — o prefixo da aplicação permanece `/opspilote/` (já fixado na 018), não o nome do repositório.
- Não entra domínio customizado, CDN extra, preview de PR no Pages, nem deploy da API.
- Node no runner: versão alinhada ao projeto (22), só para instalar e construir `web/`.
- Testes de produto do war room continuam na spec 018; esta fatia valida publicação e documentação, não o chat em si.
- Constituição: este fluxo é infraestrutura de entrega (borda), sem lógica de domínio nova no agente; não exige testes `node:test` de regra de negócio. A verificação é o próprio workflow + README + um deploy de conferência.
