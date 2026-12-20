# Feature Specification: Status de Provedores Externos

**Feature Branch**: `006-check-provider-status`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Tool de status de provedores externos: Tool check_provider_status em src/agents/tools.ts: consulta a statuspage publica do provedor via API statuspage.io (sem chave): github -> https://www.githubstatus.com/api/v2/status.json cloudflare -> https://www.cloudflarestatus.com/api/v2/status.json Parametro provider (enum: github | cloudflare, default \"github\", .describe explicando) Descricao orientada a quando usar: suspeita de problema externo, \"é o nosso ou do provedor?\", dependencia fora do ar Resiliencia: timeout de 5s via AbortSignal.timeout; falha de rede ou 5xx, UMA nova tentativa;resposta validada com zod ({status: {indicador, description}}); qualquer falha final retorna string de erro legivel como resultado da tool( indicador +descricao, uma linha, para nao inflar o contexto. -Teste: a função de fetch é injetável; testes cobrem sucesso, timeout e resposta inválida sem uso de rede (fake fetch)"

**Depends on**: `001-reasoning-nucleus` (catálogo de tools e fronteira zod), `004-chat-api` (composição do grafo), `005-sqlite-ops-store` (catálogo atual em `src/tools/` e 6 regras de descrição).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Distingue Falha Nossa de Falha do Provedor (Priority: P1)

Durante o plantão, um serviço interno parece quebrado e o plantonista (via agente) precisa saber se a causa é nossa ou de um provedor externo do qual dependemos. O agente consulta o status público do GitHub ou da Cloudflare e devolve um resumo curto: indicador e descrição, em uma linha.

**Why this priority**: É o valor central da feature — responder “é o nosso ou do provedor?” sem inflar o contexto do agente.

**Independent Test**: Invocar `check_provider_status` com um fetch falso que devolve status válido; assertar a linha de sucesso, sem rede.

**Acceptance Scenarios**:

1. **Given** a página de status do GitHub responde com indicador e descrição válidos, **When** o agente chama `check_provider_status` sem `provider` (ou com `github`), **Then** recebe uma única linha contendo o indicador e a descrição daquele provedor.
2. **Given** a página de status da Cloudflare responde com indicador e descrição válidos, **When** o agente chama `check_provider_status` com `provider` `cloudflare`, **Then** recebe uma única linha contendo o indicador e a descrição da Cloudflare.
3. **Given** o plantonista descreve dependência fora do ar, suspeita de problema externo, ou pergunta se a falha é nossa ou do provedor, **When** o agente escolhe ferramentas, **Then** a descrição de `check_provider_status` deixa claro que esse é o momento de usá-la.

---

### User Story 2 — Agente Continua o Plantão Quando a Statuspage Falha (Priority: P2)

A consulta à página pública pode estourar o tempo, falhar na rede, devolver erro de servidor ou um corpo que não é o status esperado. O agente não deve travar o grafo: recebe uma string de erro legível e segue o raciocínio.

**Why this priority**: Sem resiliência e erro como resultado da tool, uma statuspage instável derruba o copiloto de plantão.

**Independent Test**: Invocar a tool com fetch falso que simula timeout, falha de rede, 5xx e corpo inválido; assertar string de erro e ausência de exceção não tratada, sem rede.

**Acceptance Scenarios**:

1. **Given** a primeira tentativa falha por rede ou resposta 5xx e a segunda tentativa devolve status válido, **When** o agente consulta o provedor, **Then** recebe a linha de sucesso (a tool fez exatamente uma nova tentativa).
2. **Given** as duas tentativas falham (rede, 5xx ou timeout de 5 segundos), **When** o agente consulta o provedor, **Then** recebe uma string de erro legível como resultado da tool, sem falha não tratada no grafo.
3. **Given** a resposta HTTP chega mas o corpo não contém `status.indicator` e `status.description` válidos, **When** o agente consulta o provedor, **Then** recebe string de erro legível, sem retry extra por corpo inválido.

---

### User Story 3 — Desenvolvedor Valida a Tool Sem Rede (Priority: P3)

Quem desenvolve a feature precisa de testes determinísticos: sucesso, timeout e resposta inválida, com a função de fetch injetável e um fetch falso — sem chamar as statuspages reais.

**Why this priority**: Princípio “teste é parte da tarefa”; a suíte não pode depender de rede nem de LLM.

**Independent Test**: Executar os testes da tool com fetch falso; a suíte passa offline.

**Acceptance Scenarios**:

1. **Given** um fetch falso que devolve JSON válido de status, **When** o teste de sucesso roda, **Then** a tool devolve a linha com indicador e descrição.
2. **Given** um fetch falso que simula timeout, **When** o teste de timeout roda, **Then** a tool devolve string de erro legível.
3. **Given** um fetch falso que devolve corpo inválido, **When** o teste de resposta inválida roda, **Then** a tool devolve string de erro legível.
4. **Given** a suíte da feature, **When** os testes rodam, **Then** nenhum deles usa a rede.

---

### Edge Cases

- O que acontece se `provider` for omitido? A tool MUST usar `github`.
- O que acontece se `provider` estiver fora de `github` | `cloudflare`? MUST falhar na validação de fronteira (schema da tool) antes de qualquer consulta.
- O que acontece se a primeira tentativa estourar 5 segundos? Timeout conta como falha de rede: MUST haver uma nova tentativa; se a segunda também falhar, MUST devolver string de erro.
- O que acontece se a resposta for 4xx? MUST não retentar; MUST devolver string de erro legível.
- O que acontece se o JSON for válido mas faltar `status`, `indicator` ou `description`? MUST rejeitar na validação e devolver string de erro, sem retry.
- O que acontece se a segunda tentativa suceder após falha de rede ou 5xx? MUST devolver a linha de sucesso, não o erro da primeira tentativa.
- O que acontece se a tool lançar exceção em vez de devolver string? Fora do contrato: falha final MUST ser resultado da tool, não queda do grafo.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST expor a tool `check_provider_status` no catálogo de ferramentas do agente.
- **FR-002**: A tool MUST aceitar o parâmetro `provider` como enum `github` | `cloudflare`, com default `github`, e o campo MUST ter `.describe()` explicando o significado e os valores.
- **FR-003**: A descrição da tool MUST ser orientada a quando usar: suspeita de problema externo, dúvida “é o nosso ou do provedor?”, ou dependência fora do ar. MUST também seguir as 6 regras de descrição já adotadas no catálogo (ver Assumptions).
- **FR-004**: Para `github`, a tool MUST consultar a statuspage pública `https://www.githubstatus.com/api/v2/status.json`. Para `cloudflare`, MUST consultar `https://www.cloudflarestatus.com/api/v2/status.json`. A consulta MUST ser sem chave de API.
- **FR-005**: Cada tentativa MUST ter timeout de 5 segundos via `AbortSignal.timeout`.
- **FR-006**: Em falha de rede ou resposta 5xx, a tool MUST fazer exatamente uma nova tentativa. Timeout MUST ser tratado como falha de rede.
- **FR-007**: O corpo de sucesso MUST ser validado com zod no formato `{ status: { indicator, description } }` antes de ser devolvido ao agente.
- **FR-008**: Em sucesso, o resultado da tool MUST ser uma única linha contendo o indicador e a descrição, para não inflar o contexto.
- **FR-009**: Qualquer falha final (timeout, rede, 5xx após retry, 4xx, corpo inválido) MUST retornar string de erro legível como resultado da tool, sem derrubar o grafo.
- **FR-010**: A função de fetch MUST ser injetável.
- **FR-011**: Testes MUST cobrir sucesso, timeout e resposta inválida, usando fetch falso e sem uso de rede.

### Key Entities

- **Provider**: Provedor externo consultável. Valores: `github`, `cloudflare`. Cada um mapeia para uma URL pública de status.
- **ProviderStatus**: Recorte mínimo da statuspage. Atributos: `indicator` (estado agregado publicado pelo provedor) e `description` (texto curto do estado).
- **ToolResult**: Texto devolvido ao agente. Sucesso: uma linha com indicador e descrição. Falha: uma string de erro legível.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% das consultas de sucesso cobertas pelos testes, o agente recebe exatamente uma linha com o indicador e a descrição do provedor pedido.
- **SC-002**: Omitir `provider` consulta o GitHub; informar `cloudflare` consulta a Cloudflare — ambos observáveis nos testes sem rede.
- **SC-003**: Após uma falha de rede ou 5xx seguida de sucesso na nova tentativa, a tool devolve a linha de sucesso em 100% dos casos cobertos.
- **SC-004**: Timeout, falha persistente e resposta inválida produzem string de erro legível em 100% dos testes correspondentes, sem exceção não tratada.
- **SC-005**: A suíte da feature cobre sucesso, timeout e resposta inválida e completa sem acesso à rede.
- **SC-006**: `npm test` e `npm run typecheck` permanecem verdes.

## Assumptions

- O pedido cita `src/agents/tools.ts`; neste repositório o catálogo atual vive em `src/tools/` (`createTools`). A tool nova entra nesse catálogo, no mesmo padrão das tools existentes (arquivo próprio + registro em `createTools`). Consolidar em `src/agents/tools.ts` fica fora de escopo desta spec.
- O pedido escreve `indicador`; o campo publicado pela API statuspage.io é `indicator`. A validação usa `indicator`.
- Timeout de 5 segundos aplica-se a cada tentativa, não ao par de tentativas somado.
- Retry ocorre só em falha de rede (incluindo timeout/abort) e HTTP 5xx. Corpo inválido, JSON malformado e 4xx não disparam retry.
- A segunda tentativa usa o mesmo timeout de 5 segundos e a mesma URL do provedor pedido.
- Formato da linha de sucesso: uma linha contendo o nome do provedor, o `indicator` e a `description` (exemplo aceitável: `github: none — All Systems Operational`). A redação exata pode variar desde que caiba em uma linha e traga indicador + descrição.
- Formato da string de erro: prefixo legível no estilo das tools atuais (`Error: ...`), mencionando o provedor e a causa (timeout, rede, status HTTP ou resposta inválida).
- A API pública statuspage.io não exige autenticação; nenhum segredo novo entra no repositório.
- A tool não persiste o status consultado e não altera o store operacional.
- Provedores além de GitHub e Cloudflare, histórico de incidentes da statuspage, componentes individuais e cache ficam fora de escopo.
- **6 regras de descrição de tools** (norma já adotada em `005-sqlite-ops-store`):
  1. Nome estável e específico da ferramenta.
  2. Descrição diz o que a tool faz em uma frase clara.
  3. Descrição inclui **quando usar**.
  4. Descrição inclui **quando não usar** (ou o equivalente que evita uso indevido).
  5. Todo campo do schema Zod tem `.describe()` acionável para o modelo.
  6. Domínios fechados usam `z.enum(...)` (nunca string livre quando o conjunto é finito).
- “Quando não usar”: status interno de serviços nossos (alertas, incidentes, runbooks) e provedores fora do enum.
- Fetch injetável significa que testes substituem a função de rede por um fake; a composição de produção usa o fetch nativo.
