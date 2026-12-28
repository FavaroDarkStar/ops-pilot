# Feature Specification: War room web

**Feature Branch**: `018-war-room-web`

**Created**: 2026-12-28

**Status**: Draft

**Input**: User description: "War room web/ (Vite+react+TS) com as instructions de design: chat-> /chat, com \"ver raciocinio\" abrindo o trace tipado. 202 vira cartao aprovar/negar; engrenagem com URL da API; base /opspilote/; CORS"

**Depends on**: `004-chat-api`, `016-persisted-trace-logs` (formato de `trace` e `requestId`), instruções de design em `.github/instructions/design.instructions.md` / `.cursor/rules/web-design.mdc` para arquivos sob `web/**`.

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista conversa no war room (Priority: P1)

Um plantonista abre o war room no navegador, envia mensagens em linguagem natural e recebe as respostas do agente na mesma conversa, com indicação clara de carregamento, erro e conversa vazia, para agir em plantão sem usar CLI ou curl.

**Why this priority**: É o valor central do produto no browser; sem chat funcional não há war room.

**Independent Test**: Com a API de chat disponível e URL configurada, enviar uma mensagem e validar que a resposta do agente aparece no histórico da conversa com estados de loading e sucesso conforme as regras de design.

**Acceptance Scenarios**:

1. **Given** o war room aberto e URL da API válida, **When** o plantonista envia uma mensagem, **Then** o sistema chama o endpoint de chat do OpsPilot e exibe a resposta do assistente no thread.
2. **Given** uma conversa em andamento, **When** o plantonista envia outra mensagem, **Then** o sistema reutiliza o identificador de conversa retornado pela API para manter o contexto.
3. **Given** a API indisponível ou erro recuperável, **When** o envio falha, **Then** o war room mostra estado de erro com opção de tentar novamente, sem apagar o que o plantonista digitou.

---

### User Story 2 — Ver raciocínio (trace tipado) (Priority: P2)

Depois de uma resposta, o plantonista precisa auditar **como** o agente decidiu — rota, pensamentos, ações em ferramentas e observações — em um painel dedicado, sem poluir o fluxo principal do chat.

**Why this priority**: Confiança operacional e alinhamento ao trace auditável já exposto pela API.

**Independent Test**: Após uma resposta com trace não vazio, acionar "Ver raciocínio" e validar que cada evento aparece com tipo, conteúdo e metadados relevantes (ex.: ferramenta, nó do grafo, rota).

**Acceptance Scenarios**:

1. **Given** uma mensagem do assistente cuja resposta inclui trace, **When** o plantonista clica em "Ver raciocínio", **Then** abre um painel (drawer, modal ou página lateral) listando os eventos na ordem recebida.
2. **Given** o painel de raciocínio aberto, **When** o plantonista percorre os eventos, **Then** tipos distintos (`route`, `thought`, `action`, `observation`, `plan`, `critique`, `answer`, `fallback`, `summarize`, etc.) são distinguíveis por rótulo e hierarquia visual.
3. **Given** um evento do tipo ação com ferramenta, **When** exibido no painel, **Then** o plantonista vê qual ferramenta foi invocada e um resumo legível dos argumentos, sem expor segredos ou dumps ilegíveis.
4. **Given** resposta sem trace ou trace vazio, **When** o plantonista tenta abrir raciocínio, **Then** o sistema informa que não há raciocínio para exibir (estado vazio acessível).

---

### User Story 3 — Aprovação humana em ação pendente (HTTP 202) (Priority: P2)

Quando o agente propõe uma ação sensível e a API responde com **aprovação pendente** (HTTP `202`), o plantonista deve ver um cartão claro com o que será feito e botões **Aprovar** e **Negar**, em vez de tratar como resposta final.

**Why this priority**: Evita execução não autorizada de mudanças operacionais; é o human-in-the-loop explícito do war room.

**Independent Test**: Simular resposta `202` com payload de ação pendente; validar cartão, desfecho ao aprovar e ao negar, e mensagem no thread explicando o resultado.

**Acceptance Scenarios**:

1. **Given** o agente retorna HTTP `202` com descrição da ação pendente, **When** a resposta chega ao war room, **Then** aparece um cartão de aprovação com resumo da ação e botões **Aprovar** e **Negar** (um CTA primário, um secundário/destrutivo).
2. **Given** o cartão de aprovação visível, **When** o plantonista aprova, **Then** o sistema confirma a aprovação à API, retoma o fluxo e mostra no chat o desfecho (sucesso ou erro recuperável).
3. **Given** o cartão de aprovação visível, **When** o plantonista nega, **Then** o sistema registra a negação à API, o agente não executa a ação pendente e o chat exibe confirmação compreensível.
4. **Given** mais de uma ação pendente na mesma conversa, **When** exibidas, **Then** cada pendência tem cartão próprio ou fila clara, sem ambiguidade sobre qual ação está sendo decidida.

---

### User Story 4 — Configurar URL da API (Priority: P3)

O plantonista ou operador configura, via ícone de engrenagem, a URL base do backend OpsPilot (ex.: `http://localhost:3000`), persistida no navegador, para apontar o war room a ambientes dev, staging ou produção.

**Why this priority**: Sem configuração, o war room só funcionaria em um ambiente fixo; essencial para demonstração e plantão real.

**Independent Test**: Alterar URL nas configurações, recarregar a página e validar que novas mensagens usam a URL salva; URL inválida bloqueia salvar com mensagem clara.

**Acceptance Scenarios**:

1. **Given** o war room aberto, **When** o usuário abre configurações (engrenagem), **Then** vê campo para URL base da API com valor atual e ações salvar/cancelar.
2. **Given** uma URL válida informada, **When** o usuário salva, **Then** a preferência persiste entre sessões no mesmo navegador e o chat passa a usar essa base para chamadas.
3. **Given** URL malformada ou vazia, **When** o usuário tenta salvar, **Then** o sistema não persiste e mostra erro de validação acessível (campo + mensagem).
4. **Given** URL salva apontando para host inacessível, **When** o usuário envia mensagem, **Then** o erro de conexão/CORS é comunicado com orientação (verificar URL, servidor e CORS), não erro genérico silencioso.

---

### User Story 5 — Publicação sob caminho base (Priority: P3)

O war room deve ser servido sob o caminho base **`/opspilote/`** (incluindo assets e rotas internas do cliente), para conviver com outros conteúdos no mesmo host sem links quebrados.

**Why this priority**: Requisito explícito de deploy; evita 404 em refresh e assets incorretos.

**Independent Test**: Build de produção com base configurada; abrir `/opspilote/` e uma rota interna após refresh; validar que scripts e estilos carregam e a aplicação inicia.

**Acceptance Scenarios**:

1. **Given** deploy estático com base `/opspilote/`, **When** o usuário acessa `/opspilote/`, **Then** o war room carrega completamente.
2. **Given** o usuário em uma rota interna do war room, **When** recarrega a página, **Then** a aplicação continua funcional (sem depender só de redirecionamento manual do servidor que não conhece o SPA).
3. **Given** links ou recursos internos gerados pelo app, **When** renderizados, **Then** respeitam o prefixo `/opspilote/` (não assumem raiz `/`).

---

### Edge Cases

- Resposta `503` (modelo indisponível): mensagem clara no chat; plantonista pode reenviar após recuperação.
- Timeout longo do chat: indicador de progresso; ao estourar, erro recuperável sem travar a UI.
- `400` / `422` da API: exibir mensagem derivada do erro de validação sem executar ação local.
- Navegador bloqueia chamada por CORS: mensagem explícita mencionando CORS e URL configurada.
- Troca de URL da API com conversa aberta: definir se reinicia conversa ou mantém thread apenas visual — **padrão**: nova URL inicia novo `conversationId` na próxima mensagem (evita misturar backends).
- Aprovação pendente expira no servidor: cartão passa a estado de erro com retry ou nova mensagem ao plantonista.
- Tema escuro/claro e acessibilidade: seguir instruções de design (foco visível, contraste, empty/error states).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O produto DEVE incluir uma aplicação web war room localizada sob o diretório `web/`, consumível por plantonistas no navegador.
- **FR-002**: A interface do war room DEVE seguir as regras de design documentadas para `web/**` (hierarquia, escala de espaçamento, estados vazios e de erro, dark mode, acessibilidade WCAG 2.2 AA).
- **FR-003**: O war room DEVE permitir enviar mensagens de texto e exibir o histórico user/assistant da conversa atual.
- **FR-004**: O envio de mensagens DEVE usar o endpoint HTTP de chat do OpsPilot (`POST` relativamente à URL base configurada, rota `/chat`), enviando `message` e, quando aplicável, `conversationId` devolvido em turnos anteriores.
- **FR-005**: Durante o envio, o war room DEVE mostrar estado de carregamento; em falha recuperável, DEVE oferecer tentar novamente.
- **FR-006**: Cada resposta bem-sucedida do assistente (HTTP `200`) DEVE permitir abrir **Ver raciocínio**, exibindo o array `trace` com tipos e campos semanticamente relevantes ao tipo de evento.
- **FR-007**: Quando a API responder HTTP `202` representando ação pendente de aprovação humana, o war room DEVE renderizar um cartão com resumo da ação e ações **Aprovar** e **Negar**, e DEVE chamar os endpoints de confirmação definidos pelo contrato da API (detalhados no plano) até concluir ou falhar de forma visível.
- **FR-008**: O war room DEVE oferecer configurações acessíveis por ícone de engrenagem, com campo editável para URL base da API OpsPilot, validação de formato e persistência local no navegador.
- **FR-009**: O war room DEVE ser construído e publicado com caminho base `/opspilote/` para assets e roteamento do cliente.
- **FR-010**: O backend OpsPilot DEVE aceitar requisições browser do war room via **CORS**, permitindo pelo menos métodos e cabeçalhos necessários ao chat e à aprovação pendente, configurável por origem permitida (variável de ambiente ou lista documentada no plano).
- **FR-011**: Respostas de erro da API (`400`, `422`, `503`, `504`, etc.) DEVEM ser traduzidas em feedback compreensível no war room, alinhado às regras de estado de erro do design.
- **FR-012**: O painel de raciocínio DEVE ser navegável por teclado e anunciar abertura/fechamento de forma acessível (foco gerenciado, rótulos).

### Key Entities *(include if feature involves data)*

- **Mensagem de conversa**: Papel (usuário ou assistente), texto, carimbo temporal local, referência opcional ao `requestId` da API.
- **Evento de trace**: Tipo (`route`, `thought`, `action`, …), conteúdo textual, metadados opcionais (ferramenta, nó, rota, aprovação em crítica).
- **Ação pendente (202)**: Identificador da pendência, descrição humana, detalhes da operação proposta, estado (`aguardando`, `aprovada`, `negada`, `expirada`).
- **Preferência local**: URL base da API; opcionalmente tema claro/escuro/sistema, se exposto na engrenagem.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em teste guiado, um plantonista envia a primeira mensagem e recebe resposta utilizável em menos de 3 minutos após abrir o war room (incluindo configurar URL da API se necessário).
- **SC-002**: Em 100% dos cenários de teste com trace não vazio, "Ver raciocínio" exibe todos os tipos de evento presentes na resposta sem perda de ordem.
- **SC-003**: Em cenários simulados de HTTP `202`, 100% das aprovações e negações resultam em feedback explícito no chat em até uma interação do usuário após o clique.
- **SC-004**: Com deploy em `/opspilote/`, 100% dos acessos diretos e refresh em rotas internas do war room carregam a aplicação sem erro de asset (validação manual em pelo menos duas rotas internas).
- **SC-005**: Com CORS corretamente configurado, chamadas do war room ao backend concluem sem erro de política do navegador em ambiente de teste documentado.
- **SC-006**: Auditoria rápida de acessibilidade (teclado + contraste + estados vazios/erro) no fluxo principal de chat atende aos critérios descritos nas instruções de design sem bloqueadores críticos.

## Assumptions

- Stack de entrega acordada: Vite, React e TypeScript no diretório `web/` (detalhes de build ficam para o plano, não alteram critérios de sucesso).
- O caminho base de deploy é **`/opspilote/`** conforme solicitado (grafia exata do prefixo).
- Autenticação do plantonista fica fora do escopo desta fatia: war room assume rede/confiança do ambiente de demonstração; segredos não são armazenados no frontend além da URL pública da API.
- O contrato HTTP `202` e os endpoints de aprovação/negação podem exigir extensão da API além do `200` atual; a spec define o comportamento do war room e a necessidade de CORS; o plano detalha o contrato compartilhado.
- URL padrão sugerida na primeira visita pode ser `http://localhost:3000` (ou porta documentada do `npm run dev`), editável pelo usuário.
- O war room não substitui Arena, Bench ou MCP; é a porta visual para o mesmo backend de chat.
- Instruções de design em `.github/instructions/design.instructions.md` permanecem fonte de verdade visual até existir `web/DESIGN.md`.