# Feature Specification: Servidor MCP do OpsPilot

**Feature Branch**: `007-mcp-ops-server`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "MCP server do OpsPilot: src/mcp/server.ts com @modelcontextprotocol/sdk, transport stdio, expondo list_alerts, open_incident e resolve_incident - reutilizando o mesmo OpsStore e os mesmos schemas zod das tools existentes (uma unica fonte de verdade). Nome do server: opspilot. Script npm: mcp = \"tsx stc/mcp/server.ts\" (se precisar de env, alterar o script e carregar elas antes). REGRA CRITICA: nenhum console.log no server - no stdio o stdout é o canal do protocolo; diagnostico vai para o stderr. Test: sobre o server e valida o list de tools"

**Depends on**: `001-reasoning-nucleus` (catálogo de tools e schemas zod), `005-sqlite-ops-store` (contrato `OpsStore` e persistência SQLite), `004-chat-api` (composição do store na borda).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Cliente MCP Descobre as Ferramentas do Plantão (Priority: P1)

Um cliente MCP (IDE, assistente ou harness de teste) inicia o servidor OpsPilot e pede a lista de ferramentas. O cliente vê exatamente três operações do plantão — listar alertas, abrir incidente e resolver incidente — com os mesmos nomes, descrições e parâmetros já usados pelas tools do agente.

**Why this priority**: Sem descoberta correta, o cliente não consegue chamar nada. O pedido exige um teste sobre o servidor que valide a lista de tools.

**Independent Test**: Subir o servidor MCP em processo de teste, pedir a lista de tools e assertar os três nomes, sem LLM e sem rede.

**Acceptance Scenarios**:

1. **Given** o servidor MCP `opspilot` está em execução, **When** o cliente pede a lista de ferramentas, **Then** recebe exatamente `list_alerts`, `open_incident` e `resolve_incident`, nessa ordem de contrato.
2. **Given** a lista devolvida, **When** o cliente inspeciona cada ferramenta, **Then** o nome, a descrição e o schema de entrada coincidem com a tool correspondente já exposta ao agente (mesma fonte de verdade).
3. **Given** o catálogo completo do agente inclui também `list_incidents`, `consultar_runbook` e `check_provider_status`, **When** o cliente MCP lista as tools, **Then** essas três não aparecem.

---

### User Story 2 — Cliente MCP Opera o Mesmo Plantão do Agente (Priority: P2)

O plantonista (via cliente MCP) lista alertas, abre um incidente e resolve esse incidente. As leituras e escritas usam o mesmo store operacional do copiloto: o que o MCP grava é o que o agente e a API HTTP enxergam, e vice-versa.

**Why this priority**: Expor tools sem reutilizar o store e os schemas criaria um segundo plantão, com regras divergentes.

**Independent Test**: Com store em memória semeado, invocar as três tools pelo servidor MCP e conferir o estado no `OpsStore`.

**Acceptance Scenarios**:

1. **Given** o store contém alertas `firing`, **When** o cliente chama `list_alerts` com `status` `firing`, **Then** recebe o mesmo tipo de resultado textual que a tool do agente devolve para o mesmo store.
2. **Given** título, serviço e severidade válidos, **When** o cliente chama `open_incident`, **Then** o incidente é persistido no `OpsStore` e o resultado inclui o identificador criado.
3. **Given** um incidente aberto, **When** o cliente chama `resolve_incident` com o id, **Then** o incidente fica resolvido no mesmo store.
4. **Given** uma entrada que viola o schema da tool do agente (por exemplo `status` fora de `firing` | `resolved`), **When** o cliente chama a tool MCP, **Then** a chamada é rejeitada na validação de fronteira, sem alterar o store.

---

### User Story 3 — Desenvolvedor Sobe o Servidor Sem Corromper o Protocolo (Priority: P3)

Quem desenvolve ou integra o OpsPilot sobe o servidor com um script npm. O processo fala MCP pelo canal padrão de entrada/saída. Qualquer diagnóstico vai para o canal de erro, nunca para a saída padrão — um `console.log` quebraria o protocolo.

**Why this priority**: Sem essa regra, o servidor pode até “funcionar” em log humano e falhar em qualquer cliente MCP real.

**Independent Test**: Inspecionar o código do servidor e o script npm; o teste de lista de tools completa sem mensagens de protocolo inválidas.

**Acceptance Scenarios**:

1. **Given** o repositório, **When** o desenvolvedor executa `npm run mcp`, **Then** o servidor MCP `opspilot` inicia no transporte stdio, carregando variáveis de ambiente quando o processo precisar delas.
2. **Given** o servidor em execução, **When** ocorre diagnóstico, falha de configuração ou encerramento, **Then** a mensagem vai para stderr; stdout permanece exclusivo do protocolo MCP.
3. **Given** o código do servidor MCP, **When** se busca `console.log`, **Then** não há nenhuma ocorrência nesse servidor.

---

### Edge Cases

- O que acontece se o cliente pedir uma tool que o MCP não expõe (`list_incidents`, `consultar_runbook`, `check_provider_status`)? MUST responder como tool desconhecida, sem executar a operação.
- O que acontece se `list_alerts` for chamado sem `status` ou com valor fora do enum? MUST falhar na validação do schema compartilhado, antes de ler o store.
- O que acontece se `open_incident` receber título ou serviço vazio, ou severidade fora de `critical` | `high` | `medium` | `low`? MUST falhar na validação, sem criar incidente.
- O que acontece se `resolve_incident` receber um id inexistente? MUST devolver o mesmo resultado de erro legível da tool do agente (`Error: ...`), sem derrubar o servidor.
- O que acontece se `OPSPILOT_DB` estiver ausente? MUST usar o mesmo default do restante do produto (`./data/opspilot.db`).
- O que acontece se o processo escrever qualquer texto em stdout fora do protocolo? Fora do contrato: o servidor MUST NOT emitir `console.log` nem outro diagnóstico em stdout.
- O que acontece se o script npm apontar para `stc/mcp/server.ts`? O caminho correto é `src/mcp/server.ts` (ver Assumptions).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST expor um servidor MCP chamado `opspilot` em `src/mcp/server.ts`, usando `@modelcontextprotocol/sdk` e transporte stdio.
- **FR-002**: O servidor MUST registrar exatamente três tools: `list_alerts`, `open_incident` e `resolve_incident`.
- **FR-003**: Cada tool MCP MUST reutilizar o mesmo `OpsStore` e os mesmos schemas zod das tools existentes do agente. MUST haver uma única fonte de verdade para nome, descrição e schema — o MCP MUST NOT duplicar esses contratos.
- **FR-004**: A listagem de tools do servidor MUST devolver os três nomes do FR-002 e MUST NOT incluir `list_incidents`, `consultar_runbook` nem `check_provider_status`.
- **FR-005**: Invocar uma tool MCP MUST produzir o mesmo efeito no store e o mesmo tipo de resultado textual que a tool correspondente do agente.
- **FR-006**: Toda entrada de tool MCP MUST ser validada com o schema zod compartilhado antes de ler ou escrever no store.
- **FR-007**: O servidor MUST NOT chamar `console.log`. Diagnóstico, erros de inicialização e encerramento MUST ir para stderr. Stdout MUST permanecer exclusivo do protocolo MCP.
- **FR-008**: MUST existir o script npm `mcp` que inicia o servidor. O comando MUST apontar para `src/mcp/server.ts`. Se o processo precisar de variáveis de ambiente, o script MUST carregá-las antes de subir o servidor (mesmo mecanismo `--env-file` já usado em `dev` / `arena` / `bench`, sem `dotenv`).
- **FR-009**: O servidor MUST persistir no mesmo arquivo configurável por `OPSPILOT_DB` (default `./data/opspilot.db`) e MUST semear o store como o processo HTTP, para o cliente MCP ver o plantão já conhecido.
- **FR-010**: Testes MUST cobrir o servidor e validar a lista de tools. A suíte MUST usar store `:memory:` (ou equivalente isolado) e MUST NOT depender de LLM nem de rede.
- **FR-011**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **Servidor MCP `opspilot`**: Processo local que um cliente MCP inicia e com o qual troca mensagens pelo transporte stdio. Atributos: nome `opspilot`, catálogo de três tools.
- **Tool MCP**: Operação descoberta pelo cliente. Atributos: nome estável, descrição, schema de entrada. Instâncias desta feature: `list_alerts`, `open_incident`, `resolve_incident`.
- **OpsStore**: Store operacional já existente (alertas, incidentes). O MCP lê e escreve nele; não cria um store paralelo.
- **Schema de tool**: Contrato zod já definido nas tools do agente. Fonte única para validar a entrada no agente e no MCP.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% das execuções do teste de listagem, o cliente obtém exatamente as três tools `list_alerts`, `open_incident` e `resolve_incident`.
- **SC-002**: Nome, descrição e parâmetros de cada tool MCP coincidem com a tool correspondente do agente em 100% das tools expostas.
- **SC-003**: Listar alertas, abrir incidente e resolver incidente pelo MCP alteram ou leem o mesmo store operacional; um incidente aberto pelo MCP fica visível numa leitura posterior desse store.
- **SC-004**: Entrada inválida é rejeitada antes de qualquer escrita; incidente inexistente devolve erro legível sem encerrar o servidor.
- **SC-005**: O código do servidor MCP contém zero chamadas a `console.log`; o teste de listagem completa com stdout reservado ao protocolo.
- **SC-006**: `npm run mcp` inicia o servidor; `npm test` e `npm run typecheck` permanecem verdes.

## Assumptions

- O pedido escreve `tsx stc/mcp/server.ts`; o caminho correto no repositório é `src/mcp/server.ts`. O script npm `mcp` usa esse caminho.
- O servidor MCP precisa de `OPSPILOT_DB` (e do arquivo SQLite), não de `OPENROUTER_API_KEY` nem de `OPENROUTER_MODEL`. O script `mcp` carrega `.env` com `--env-file=.env`, no mesmo padrão de `npm run dev`.
- O MCP é uma nova borda de controlador (como HTTP e CLI), não uma tool nova do grafo. As três operações já existem no catálogo do agente; esta feature só as reexpõe.
- Reutilizar “os mesmos schemas zod” significa extrair ou exportar o schema (e a descrição) hoje embutidos nas factories das tools, para o agente e o MCP importarem a mesma definição. Duplicar `z.object({...})` no servidor MCP viola a fonte única.
- O comportamento textual das tools (mensagens de sucesso e `Error: ...`) permanece o das tools atuais; o MCP não inventa um segundo formato de resposta.
- `list_alerts` continua exigindo `status` (`firing` | `resolved`), como no schema atual.
- Tools fora do trio (`list_incidents`, `consultar_runbook`, `check_provider_status`), resources, prompts, transporte HTTP/SSE, autenticação MCP e UI de configuração de cliente ficam fora de escopo.
- O teste mínimo pedido valida a lista de tools sobre o servidor. Os cenários de invocação da User Story 2 são o contrato operacional; o plano pode incluí-los na mesma suíte se couber sem ampliar o escopo.
- Testes usam store isolado (`:memory:`), conforme a constitution; o processo `npm run mcp` usa o arquivo `OPSPILOT_DB`.
- Nenhum segredo novo entra no repositório. O servidor MCP não lê `.env` por conta própria além do que o script npm já carrega.
- A constitution exige validação zod em toda entrada externa; o MCP é essa fronteira para o cliente.
