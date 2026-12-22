# Feature Specification: Estatísticas de Pedidos

**Feature Branch**: `017-request-stats`

**Created**: 2026-12-22

**Status**: Draft

**Input**: User description: "Crie GET /stats?since=24h sobre requests: total, erros, tokens, custo(:free=0), p50/p95, por rota e modelo"

**Depends on**: `014-unified-production-graph` (evento `route` no trace), `015-model-resilience` (`metrics.modelUsed`), `016-persisted-trace-logs` (tabela `requests` com status, instante e métricas; `trace_events` com payload).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Operador Vê o Volume e os Erros da Janela (Priority: P1)

Quem opera o plantão consulta as estatísticas dos pedidos recentes e vê quantos turnos entraram e quantos falharam na janela pedida. Com `since=24h`, a conta cobre as últimas 24 horas. Sem essa visão, o plantão só consegue abrir pedido a pedido.

**Why this priority**: Total e erros são o pulso do plantão. Sem eles, tokens, custo e percentis não têm denominador.

**Independent Test**: Gravar pedidos conhecidos dentro e fora da janela, consultar as estatísticas com `since=24h` e assertar `total` e `errors` só com os pedidos da janela.

**Acceptance Scenarios**:

1. **Given** três pedidos nas últimas 24 horas, sendo um com status de erro, **When** o operador consulta as estatísticas com `since=24h`, **Then** `total` é 3 e `errors` é 1.
2. **Given** um pedido gravado há mais de 24 horas, **When** a consulta usa `since=24h`, **Then** esse pedido não entra em `total` nem em `errors`.
3. **Given** nenhum pedido na janela, **When** o operador consulta as estatísticas, **Then** `total` e `errors` valem 0.

---

### User Story 2 — Operador Vê Tokens, Custo e Latência Típica (Priority: P2)

Na mesma consulta, o operador vê a soma de tokens de prompt, o custo agregado e a latência p50 e p95 da janela. Modelos cujo identificador contém `:free` ou termina em `/free` (ex.: `openrouter/free`) custam 0. Os demais somam o `promptTokens` do turno como unidade de custo. Pedidos sem métricas não inventam tokens nem latência.

**Why this priority**: O pedido pede tokens, custo com `:free=0` e p50/p95. Sem isso o plantão vê volume, mas não vê preço nem cauda de latência.

**Independent Test**: Gravar turnos com `promptTokens`, `modelUsed` e `latencyMs` conhecidos, inclusive um modelo `:free`, e assertar tokens, custo, p50 e p95.

**Acceptance Scenarios**:

1. **Given** dois turnos pagos com 100 e 50 tokens de prompt, **When** o operador consulta as estatísticas, **Then** `tokens` é 150 e `cost` é 150.
2. **Given** um turno cujo `modelUsed` contém `:free` ou termina em `/free` e 80 tokens de prompt, **When** o operador consulta as estatísticas, **Then** esses 80 entram em `tokens` e o custo desse turno é 0.
3. **Given** latências 10, 20, 30, 40 e 100 na janela, **When** o operador consulta as estatísticas, **Then** `latencyMs.p50` e `latencyMs.p95` batem com o percentil nearest-rank dessa lista ordenada.

---

### User Story 3 — Operador Compara Rotas e Modelos (Priority: P3)

O operador vê o mesmo recorte quebrado por rota do grafo (`react`, `plan-and-execute`, `reflect`) e por modelo que atendeu o turno. Pedidos sem rota ou sem modelo entram no grupo `unknown`. Assim o plantão vê se o custo ou os erros estão concentrados numa rota ou num modelo.

**Why this priority**: O pedido fecha com “por rota e modelo”. Sem o recorte, o total esconde onde o plantão está gastando.

**Independent Test**: Gravar turnos com rotas e modelos distintos e assertar que cada grupo traz total, erros, tokens, custo e p50/p95 próprios.

**Acceptance Scenarios**:

1. **Given** dois turnos `react` e um `plan-and-execute` na janela, **When** o operador consulta as estatísticas, **Then** o grupo da rota `react` tem total 2 e o de `plan-and-execute` tem total 1.
2. **Given** turnos atendidos por dois `modelUsed` distintos, **When** o operador consulta as estatísticas, **Then** cada modelo aparece no recorte por modelo com o seu total, tokens e custo.
3. **Given** um pedido de erro sem métricas e sem evento `route`, **When** o operador consulta as estatísticas, **Then** esse pedido entra em `total` e `errors` e, nos recortes, no grupo `unknown`.

---

### User Story 4 — Operador Recebe Erro Claro Quando a Janela é Inválida (Priority: P4)

Se `since` vier malformado, a consulta não devolve estatística inventada. O operador recebe erro de validação e corrige o parâmetro.

**Why this priority**: A janela é a fronteira da consulta. Valor inválido não pode virar 24h em silêncio nem 500.

**Independent Test**: Consultar com `since=ontem` e com `since` vazio; assertar `400`.

**Acceptance Scenarios**:

1. **Given** o serviço ativo, **When** o operador consulta com `since=ontem`, **Then** a resposta é `400` de validação.
2. **Given** o serviço ativo, **When** o operador omite `since`, **Then** a consulta usa a janela padrão de 24 horas.

---

### User Story 5 — Desenvolvedor Valida as Estatísticas Sem Rede de Modelo (Priority: P5)

Quem desenvolve a feature grava pedidos fake no store de requests e consulta as estatísticas. A suíte não chama o provedor de linguagem.

**Why this priority**: O princípio do projeto é teste junto da lógica.

**Independent Test**: Rodar os testes HTTP e de agregação com store em memória ou SQLite `:memory:`.

**Acceptance Scenarios**:

1. **Given** pedidos fake persistidos, **When** os testes cobrem total, erros, tokens, custo `:free=0`, p50/p95, recorte por rota e modelo, janela `since` e `400` de `since` inválido, **Then** passam sem rede do provedor.
2. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- `since` omitido: janela padrão de 24 horas.
- `since=24h`, `since=1h`, `since=7d`: a unidade é `h` (horas) ou `d` (dias), com inteiro `>= 1`.
- `since=0h`, `since=24`, `since=abc`: `400`.
- Pedido exatamente no limite da janela (`createdAt` igual a agora menos a janela): entra na conta.
- Pedido sem `metrics`: conta em `total`; se status `>= 400`, conta em `errors`; tokens e custo somam 0; não entra no cálculo de p50/p95.
- Lista de latências vazia: `p50` e `p95` valem 0.
- Um único valor de latência: `p50` e `p95` são esse valor.
- `modelUsed` com `:free` em qualquer posição do identificador (ex.: `meta/llama:free`) ou terminando em `/free` (ex.: `openrouter/free`): custo 0.
- `modelUsed` ausente: tokens 0, custo 0, grupo de modelo `unknown`.
- Trace sem evento `route`: grupo de rota `unknown`.
- Recorte por rota e por modelo usa os mesmos pedidos da janela; a soma dos totais de cada recorte é igual ao `total` geral.
- `GET /stats` não exige autenticação nova.
- Arena, bench e MCP ficam fora deste contrato.
- A consulta lê os pedidos já persistidos; não dispara o grafo nem grava request novo, salvo o comportamento já existente de outras rotas.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST expor `GET /stats` com query `since` opcional.
- **FR-002**: `since` MUST aceitar o formato `<inteiro><unidade>` com unidade `h` ou `d` e inteiro `>= 1`. `since=24h` MUST significar as últimas 24 horas.
- **FR-003**: `since` omitido MUST equivaler a `24h`.
- **FR-004**: `since` inválido MUST resultar em `400` de validação.
- **FR-005**: A janela MUST incluir pedidos com `createdAt` maior ou igual a agora menos a duração de `since`.
- **FR-006**: A resposta `200` MUST incluir `total` com a quantidade de pedidos da janela.
- **FR-007**: A resposta `200` MUST incluir `errors` com a quantidade de pedidos da janela cujo status HTTP é `>= 400`.
- **FR-008**: A resposta `200` MUST incluir `tokens` com a soma de `promptTokens` dos pedidos da janela que tiverem métricas; pedido sem métricas soma 0.
- **FR-009**: A resposta `200` MUST incluir `cost`. Turno cujo `modelUsed` contém `:free` ou termina em `/free` MUST contribuir 0. Turno pago MUST contribuir o `promptTokens` daquele turno. Pedido sem modelo ou sem métricas MUST contribuir 0.
- **FR-010**: A resposta `200` MUST incluir `latencyMs.p50` e `latencyMs.p95` calculados sobre `latencyMs` dos pedidos da janela que tiverem métricas, pelo método nearest-rank. Sem amostras, ambos MUST ser 0.
- **FR-011**: A resposta `200` MUST incluir `byRoute`, um grupo por rota do evento `route` do trace; pedido sem rota MUST ir para `unknown`.
- **FR-012**: A resposta `200` MUST incluir `byModel`, um grupo por `metrics.modelUsed`; pedido sem modelo MUST ir para `unknown`.
- **FR-013**: Cada grupo de `byRoute` e `byModel` MUST trazer `total`, `errors`, `tokens`, `cost`, `latencyMs.p50` e `latencyMs.p95` daquele recorte.
- **FR-014**: A soma de `total` em `byRoute` MUST igualar o `total` geral. A soma de `total` em `byModel` MUST igualar o `total` geral.
- **FR-015**: `GET /stats` MUST validar a query na fronteira antes de agregar.
- **FR-016**: A agregação MUST ler os pedidos persistidos da feature 016; MUST NOT executar o grafo.
- **FR-017**: Testes MUST cobrir janela `24h`, exclusão de pedido antigo, total, erros, tokens, custo `:free=0`, p50/p95, `byRoute`, `byModel`, `since` omitido, `since` inválido e janela vazia. A integração MUST usar store fake ou `:memory:`, sem rede do provedor de linguagem.
- **FR-018**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **StatsWindow**: Janela temporal da consulta. Atributos: duração e instante inicial.
- **RequestStats**: Agregado da janela. Atributos: `total`, `errors`, `tokens`, `cost`, `latencyMs.p50`, `latencyMs.p95`, `byRoute`, `byModel`.
- **StatsGroup**: Recorte por rota ou por modelo, com os mesmos indicadores do agregado.
- **BillableTurn**: Turno com `modelUsed` e `promptTokens`. Custo 0 se o modelo contém `:free` ou termina em `/free`; senão o próprio `promptTokens`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% das consultas de teste com `since=24h`, `total` e `errors` batem com os pedidos gravados dentro da janela e ignoram os de fora.
- **SC-002**: Em 100% das consultas de teste, `tokens` é a soma dos tokens de prompt da janela e o custo de turno `:free` é 0.
- **SC-003**: Em 100% das consultas de teste com latências conhecidas, p50 e p95 batem com o nearest-rank da lista ordenada.
- **SC-004**: Em 100% das consultas de teste, os totais de `byRoute` e de `byModel` somam o `total` geral.
- **SC-005**: Em 100% das consultas de teste com `since` inválido, o operador recebe indicação clara de validação e nenhuma estatística.
- **SC-006**: Em 100% das consultas de teste sem pedidos na janela, os indicadores gerais valem 0 e os recortes vêm vazios.
- **SC-007**: A suíte de estatísticas passa sem rede do provedor de linguagem.

## Assumptions

- A fonte é a tabela de pedidos da feature 016 (`status`, `createdAt`, `metrics`) e o evento `route` do trace persistido.
- Erro é status HTTP `>= 400`.
- Custo não usa tabela de preço em dólar. `:free=0` significa custo 0 quando `modelUsed` contém `:free` ou termina em `/free` (o roteador gratuito do OpenRouter usa `openrouter/free`); caso contrário o custo do turno é `promptTokens` (1 unidade por token de prompt).
- Tokens da estatística são `promptTokens`, o uso real já exposto no `/chat`.
- p50/p95 usam nearest-rank: índice `ceil(p/100 * n) - 1` na lista ordenada crescente.
- `GET /stats` não autentica, no mesmo espírito de `GET /requests/:id`.
- O formato JSON exato (nomes de campos, envelope) fica para o plano; esta spec fixa o comportamento observável.
- Não há retenção nova nem listagem de pedidos nesta feature.
- `GET /stats` não persiste um request de observabilidade; só lê.
