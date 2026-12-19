# Feature Specification: Arena CLI Parse (emenda 001)

**Feature Branch**: `002-arena-cli-parse`

**Created**: 2026-12-19

**Status**: Draft

**Input**: User description: emenda da arena para o comando da aula `npm run arena -- "<pedido>" --strategies plan-and-execute`; positionals viram input; `--input` prevalece; `--strategies` obrigatório; erro humano sem dump Zod; testes só de parse, sem rede.

**Amends**: `specs/001-reasoning-nucleus` (contrato da arena / FR-014–FR-015). Esta fatia **não** altera o grafo LangGraph nem as tools.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Rodar a arena como na aula (Priority: P1)

Um aluno copia o comando do professor: pedido em linguagem natural entre aspas, depois a estratégia. A arena deve enviar **esse pedido** para o Plan-and-Execute (ou ReAct), não o texto default de “quais alertas estão ativos”.

**Why this priority**: Sem isso, qualquer demo da aula abre a estratégia certa e responde a pergunta errada. É o bug que já ocorreu em produção local.

**Independent Test**: Invocar o parser com argv equivalente a `["abra tres incidentes sev2 ...", "--strategies", "plan-and-execute"]` e verificar que `input` é o pedido completo e `strategies` é `["plan-and-execute"]`. Sem LLM.

**Acceptance Scenarios**:

1. **Given** argv com um positional longo e `--strategies plan-and-execute`, **When** o parse roda, **Then** o input é exatamente o positional e a estratégia é `plan-and-execute`.
2. **Given** vários positionals antes das flags, **When** o parse roda, **Then** o input é a junção desses positionals (espaços) e as flags continuam válidas.
3. **Given** o mesmo comando da aula via `npm run arena -- "<pedido>" --strategies plan-and-execute`, **When** o processo parte o argv após o `--` do npm, **Then** o pedido entre aspas chega inteiro ao parser como positional.

---

### User Story 2 - `--input` explícito continua válido (Priority: P1)

Quem já usa `--input` não quebra. Se as duas formas existirem, a flag ganha.

**Why this priority**: Contrato da 001 não pode regressar.

**Independent Test**: argv `--input "pedido A" --strategies react` e argv misturando positional `"pedido B"` com `--input "pedido A"`.

**Acceptance Scenarios**:

1. **Given** `--input "pedido A"` e `--strategies react` sem positional, **When** parse, **Then** input é `pedido A` e strategies é `react`.
2. **Given** positional `"pedido B"` **e** `--input "pedido A"` e `--strategies react`, **When** parse, **Then** input é `pedido A`.
3. **Given** nem positional nem `--input`, **When** parse com `--strategies react`, **Then** input é o default da 001: `Quais serviços têm alertas ativos?`.

---

### User Story 3 - Erro claro se faltar estratégia (Priority: P2)

Se o aluno esquecer `--strategies`, a arena explica em uma frase o que falta e como corrigir, em vez de um JSON Zod.

**Why this priority**: O erro atual (`too_small` / path strategies) não ensina o comando da aula.

**Independent Test**: parse sem `--strategies`; assert da mensagem e de que não é o dump Zod (`origin`, `too_small`).

**Acceptance Scenarios**:

1. **Given** só um positional (pedido) e nenhuma flag de estratégia, **When** parse, **Then** falha com mensagem humana citando `--strategies` e os nomes `react` e `plan-and-execute`.
2. **Given** `--strategies` com nome desconhecido, **When** parse, **Then** falha com mensagem humana (não dump Zod).
3. **Given** `--strategies` vazio ou só espaços, **When** parse, **Then** o mesmo tipo de erro humano da ausência de estratégias.

---

### Edge Cases

- `--` sozinho no argv (separador npm já removido pelo npm; se aparecer no argv da arena, não deve virar nome de estratégia).
- `-- strategies` (espaço depois de `--`) **não** faz parte desta fatia (escopo: comando do professor com `--strategies` colado).
- Pedido com aspas internas ou vírgulas no positional: o shell entrega um único token; o parse não deve fatiar por vírgula o input.
- `--max-iterations` permanece como na 001 (fora do foco, não regressar).

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O parser da arena DEVE tratar argumentos que não começam com `--` como partes do pedido (positional), concatenadas com espaço.
- **FR-002**: Se `--input` estiver presente e não vazio, o parser DEVE usá-lo como pedido e IGNORAR os positionals para esse fim.
- **FR-003**: Se `--input` estiver ausente ou vazio e houver positional, o parser DEVE usar o positional como pedido.
- **FR-004**: Se não houver `--input` nem positional, o parser DEVE usar o default `Quais serviços têm alertas ativos?`.
- **FR-005**: `--strategies` continua obrigatório; valores válidos: `react`, `plan-and-execute` (CSV como na 001).
- **FR-006**: Ausência de estratégias, lista vazia ou nome inválido DEVEM produzir erro de domínio/borda com mensagem em português (ou frase única clara), sem serializar o objeto Zod.
- **FR-007**: Testes determinísticos DEVEM cobrir: (1) positional + `--strategies`; (2) `--input` + `--strategies`; (3) falta de strategies — sem rede e sem chamar o modelo.
- **FR-008**: Esta fatia NÃO altera planner, executor, replanner, tools nem o store.

### Key Entities

- **ArenaArgs**: resultado do parse: `strategies` (lista não vazia), `input` (string do pedido), `maxIterations` (inalterado em relação à 001).
- **CliParseError**: falha previsível de argv (estratégia ausente/inválida); mensagem humana na borda.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% dos casos de teste FR-007 passam sem rede.
- **SC-002**: Com o argv da aula (positional + `--strategies plan-and-execute`), o `input` parseado é idêntico ao pedido entre aspas (não o default de alertas ativos).
- **SC-003**: Quem usa só `--input` + `--strategies` obtém o mesmo `input` de antes desta emenda (sem regressão).
- **SC-004**: Sem `--strategies`, o usuário lê uma mensagem com a flag e os nomes válidos em menos de 5 segundos (sem JSON de validação).

## Assumptions

- O `--` entre `npm run arena` e o resto é do npm e **não** chega em `process.argv` da arena.
- O grafo continuar listando só `firing` **depois** desta emenda, com o pedido certo no `input`, seria outro bug (seguir o plano literal) e **fica fora de escopo**.
- `--max-iterations` e a impressão de trace/métricas não mudam.
- Validação de fronteira continua; o que muda é **como** o argv vira `ArenaArgs` e **como** o erro é mostrado.
