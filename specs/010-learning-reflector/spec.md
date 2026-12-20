# Feature Specification: Refletor de Aprendizado

**Feature Branch**: `010-learning-reflector`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Refletor de aprendizado: após cada resposta, um withStrucutredOutput({ hasLearning, fact}) le a ultima mensagme do usuario e destila fatos duraveis(nunca pedido pontual, nunca segredo) -> memories.remember assincrono; tool forget_preference"

**Depends on**: `004-chat-api` (`POST /chat`), `008-persistent-conversation` (`runChat`, conversa persistente), `009-semantic-memory` (`MemoryStore` por `userId`, `remember` / `recall` / `forget`, tools `remember` e `forget`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Ensina o Copiloto Sem Pedir para Lembrar (Priority: P1)

Um plantonista conversa com o copiloto identificado por `userId`. Depois que o copiloto responde, o sistema lê a última mensagem do plantonista e decide se ali há um fato durável — uma preferência, um combinado ou um detalhe estável que deve sobreviver à conversa. Se houver, esse fato entra na memória de longo prazo daquele plantonista. O plantonista não precisa dizer “lembre disso”. Pedidos pontuais do plantão e segredos não viram memória.

**Why this priority**: Sem destilar fatos depois da resposta, a memória semântica só cresce quando o modelo decide chamar `remember`. O valor desta feature é aprender o que o plantonista revelou de forma durável.

**Independent Test**: Com um destilador de teste que devolve `{ hasLearning: true, fact }`, enviar um turno com `userId` e assertar que o fato destilado foi gravado para aquele plantonista depois da resposta, sem o plantonista ter pedido para lembrar.

**Acceptance Scenarios**:

1. **Given** um turno de chat com `userId` cuja última mensagem do plantonista contém um fato durável, **When** o copiloto responde com sucesso, **Then** o sistema destila esse fato e o grava na memória daquele `userId`.
2. **Given** a última mensagem é só um pedido pontual (por exemplo, listar alertas ou abrir um incidente agora), **When** o copiloto responde, **Then** nenhum fato novo é gravado.
3. **Given** a última mensagem contém um segredo (senha, token, chave ou credencial), **When** o copiloto responde, **Then** esse segredo não entra na memória, mesmo que a mensagem também peça para guardar algo.

---

### User Story 2 — A Resposta do Chat Não Espera o Aprendizado (Priority: P2)

O plantonista recebe a resposta do turno no contrato atual (`answer`, `trace`, `metrics`, `conversationId`). A destilação e a gravação do fato acontecem depois, em segundo plano. Falha no aprendizado não desfaz a resposta já entregue nem apaga o turno da conversa.

**Why this priority**: O plantão precisa da resposta na hora. Aprender é efeito colateral do turno, não parte do caminho crítico da resposta.

**Independent Test**: Com um destilador de teste que só conclui depois de um atraso controlado, assertar que `POST /chat` devolve `200` antes da gravação; em seguida esperar o aprendizado e assertar que o fato apareceu na memória.

**Acceptance Scenarios**:

1. **Given** um turno com `userId` e um fato durável na última mensagem, **When** o plantonista envia `POST /chat`, **Then** a resposta `200` sai sem esperar a gravação do fato destilado.
2. **Given** a resposta já foi entregue, **When** o aprendizado em segundo plano termina com um fato durável, **Then** esse fato fica disponível para o `recall` daquele `userId` num turno posterior.
3. **Given** a destilação ou a gravação falha depois da resposta, **When** o plantonista consulta o resultado do turno, **Then** a resposta e o histórico da conversa permanecem intactos e o chat continua utilizável.

---

### User Story 3 — Plantonista Pede para Esquecer uma Preferência (Priority: P3)

O plantonista pede para o copiloto esquecer uma preferência que aprendeu, sem precisar conhecer o identificador interno da memória. O agente dispõe da ferramenta `forget_preference` no turno com `userId`. A preferência deixa de voltar no recall daquele plantonista. A memória de outro plantonista permanece intacta.

**Why this priority**: Aprendizado automático só é aceitável se o plantonista conseguir corrigir o que ficou gravado, inclusive quando o recall daquele turno não mostrou o identificador.

**Independent Test**: Gravar uma preferência para um `userId`, invocar `forget_preference` com a descrição dessa preferência e assertar que o recall seguinte não a devolve; repetir sem `userId` e assertar que nada é apagado.

**Acceptance Scenarios**:

1. **Given** um `userId` com uma preferência gravada, **When** o plantonista pede para esquecê-la e o agente usa `forget_preference` com a descrição dessa preferência, **Then** o fato correspondente daquele `userId` é apagado e o recall seguinte não o devolve.
2. **Given** a mesma preferência gravada para outro plantonista, **When** `forget_preference` roda no `userId` atual, **Then** só a memória do plantonista do turno pode ser apagada.
3. **Given** um turno sem `userId`, **When** o agente tenta `forget_preference`, **Then** a ferramenta recusa e nenhuma memória é apagada.

---

### User Story 4 — Desenvolvedor Valida o Refletor Sem Rede de Modelo de Linguagem (Priority: P4)

Quem desenvolve a feature precisa exercitar destilação, recusa de pedido pontual, recusa de segredo, gravação assíncrona e `forget_preference` com dublês. A suíte de chat continua com estratégia fake. Persistência de teste usa `:memory:`.

**Why this priority**: O princípio do projeto é teste junto da lógica; o refletor não pode depender do provedor remoto para a suíte ficar verde.

**Independent Test**: Rodar os testes do refletor e de `forget_preference` com destilador fake e store de memória em `:memory:` ou fake; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** o destilador de teste e o store de memória de teste, **When** os casos de fato durável, pedido pontual, segredo, ausência de `userId` e falha após a resposta rodam, **Then** passam sem chamar o modelo de linguagem remoto.
2. **Given** o servidor de chat com estratégia fake, **When** os testes cobrem resposta imediata e aprendizado posterior, **Then** passam sem rede do provedor de linguagem.
3. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- Turno sem `userId`: a resposta segue o contrato atual; o refletor não destila e não grava memória.
- `userId` inválido: falha de validação (`400`) como em 009; não há resposta de estratégia nem aprendizado.
- Timeout (`504`) ou erro da estratégia: o turno não é gravado na conversa, como em 008; o refletor não roda, porque não houve resposta bem-sucedida.
- Destilador devolve `hasLearning: false`: nada é gravado, mesmo que `fact` venha preenchido.
- Destilador devolve `hasLearning: true` com `fact` vazio ou só espaços: nada é gravado.
- Saída do destilador fora do formato `{ hasLearning, fact }`: o aprendizado daquele turno é descartado; a resposta já entregue permanece.
- Fato destilado quase igual a um já gravado do mesmo `userId` (similaridade `> 0.92`): vale a deduplicação de 009; não nasce um segundo registro.
- Mensagem com fato durável e pedido pontual juntos: só o fato durável pode ser gravado; o pedido pontual não vira memória.
- Mensagem com fato durável e segredo juntos: o segredo não entra no fato gravado; se o único conteúdo aproveitável for o segredo, nada é gravado.
- `forget_preference` sem fato correspondente naquele `userId`: a ferramenta informa que não encontrou a preferência; nenhuma memória alheia é apagada.
- `forget_preference` com descrição vazia ou só espaços: rejeitada; nada é apagado.
- Várias memórias do mesmo `userId` próximas da descrição: só a de maior similaridade acima do mínimo de recall (`>= 0.3`) é apagada; as demais permanecem.
- Tools `remember` e `forget` de 009 continuam disponíveis no turno com `userId`; `forget` segue apagando por identificador.
- Arena, bench e MCP: fora do contrato de aprendizado e de `forget_preference`.
- Aprendizado em segundo plano que termina depois de o processo encerrar: o fato daquele turno pode não ser gravado; o chat já respondeu.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Após cada resposta bem-sucedida de `POST /chat` com `userId`, o sistema MUST executar um refletor de aprendizado sobre a última mensagem do plantonista daquele turno.
- **FR-002**: O refletor MUST obter uma decisão estruturada `{ hasLearning, fact }` a partir dessa última mensagem, validada na fronteira antes de qualquer gravação. A implementação MUST usar `withStructuredOutput` com esse formato.
- **FR-003**: O refletor MUST destilar somente fatos duráveis (preferência, combinado ou detalhe estável que deve sobreviver à conversa). MUST NOT tratar pedido pontual do plantão como aprendizado.
- **FR-004**: O refletor MUST NOT gravar segredo: senha, token, chave, credencial ou equivalente. Se a mensagem misturar fato durável e segredo, o fato gravado MUST NOT conter o segredo.
- **FR-005**: Quando `hasLearning` for verdadeiro e `fact` for um texto não vazio, o sistema MUST chamar `memories.remember` com o `userId` do turno e o fato destilado.
- **FR-006**: A destilação e o `remember` MUST ocorrer de forma assíncrona em relação à resposta HTTP: o `POST /chat` MUST devolver o contrato atual sem esperar a gravação do aprendizado.
- **FR-007**: Falha na destilação, na validação da saída estruturada ou no `remember` MUST NOT alterar a resposta já entregue nem o histórico da conversa daquele turno.
- **FR-008**: Sem `userId`, o sistema MUST NOT executar o refletor e MUST NOT gravar memória naquele turno.
- **FR-009**: Sem resposta bem-sucedida da estratégia (timeout ou erro), o sistema MUST NOT executar o refletor.
- **FR-010**: `hasLearning: false`, `fact` vazio ou só espaços, ou saída estruturada inválida MUST resultar em nenhuma gravação.
- **FR-011**: O `remember` do refletor MUST reutilizar o `MemoryStore` de 009, inclusive isolamento por `userId` e deduplicação com similaridade estritamente maior que 0,92.
- **FR-012**: Com `userId` presente, o agente MUST dispor da ferramenta `forget_preference` no turno. Sem `userId`, essa ferramenta MUST NOT apagar memória.
- **FR-013**: `forget_preference` MUST receber a descrição da preferência (não o identificador), localizar no máximo um fato daquele `userId` — o de maior similaridade com a descrição, desde que `>= 0.3` — e apagá-lo via `forget` do mesmo `userId`.
- **FR-014**: `forget_preference` MUST NOT apagar memória de outro `userId`. Descrição vazia ou só espaços MUST ser rejeitada. Ausência de fato elegível MUST informar que a preferência não foi encontrada, sem apagar nada.
- **FR-015**: As ferramentas `remember` e `forget` de 009 MUST permanecer disponíveis no turno com `userId`. `forget` continua apagando por identificador.
- **FR-016**: A composição MUST NOT alterar o registry de estratégias nem o contrato `run(input: string)`. O refletor entra na borda do chat depois da resposta; `forget_preference` entra como ferramenta do turno.
- **FR-017**: Testes MUST cobrir fato durável gravado, pedido pontual ignorado, segredo não gravado, resposta HTTP sem esperar o aprendizado, falha posterior sem desfazer o turno, ausência de `userId`, `forget_preference` com isolamento e o caso sem correspondência. A integração MUST usar destilador fake e estratégia fake, sem rede do provedor de linguagem.
- **FR-018**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **LearningDecision**: Resultado da destilação da última mensagem do plantonista. Atributos: `hasLearning` (há fato durável a guardar) e `fact` (texto destilado).
- **DurableFact**: Conhecimento estável do plantonista que deve sobreviver à conversa. Não é pedido pontual e não contém segredo.
- **LearningTurn**: Turno de chat bem-sucedido com `userId`. A resposta sai primeiro; o aprendizado da última mensagem ocorre depois.
- **PreferenceForget**: Pedido para esquecer uma preferência pela descrição, no escopo de um `userId`, sem exigir o identificador da memória.
- **Memory**: Fato de longo prazo já definido em 009. O refletor grava via `remember`; `forget_preference` apaga via `forget`.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste com `userId` e fato durável na última mensagem, o fato destilado fica gravado na memória daquele plantonista depois da resposta, sem o plantonista ter pedido para lembrar.
- **SC-002**: Em 100% dos turnos de teste cuja última mensagem é só pedido pontual, a memória daquele plantonista não ganha fato novo.
- **SC-003**: Em 100% dos turnos de teste cuja última mensagem contém segredo, esse segredo não aparece em nenhum fato gravado.
- **SC-004**: Em 100% dos turnos de teste, o plantonista recebe a resposta do chat sem esperar a gravação do aprendizado; um turno posterior do mesmo `userId` consegue recuperar o fato aprendido.
- **SC-005**: Falha no aprendizado depois da resposta não altera a resposta entregue nem o histórico da conversa em 100% dos casos de teste.
- **SC-006**: Um plantonista consegue, no mesmo `userId`, pedir para esquecer uma preferência pela descrição e deixar de vê-la no recall seguinte, sem informar o identificador interno.
- **SC-007**: Turnos sem `userId` continuam respondendo no contrato atual, sem aprendizado automático e sem apagar memória.

## Assumptions

- O refletor só aprende quando o plantonista se identifica com `userId`, porque a memória semântica de 009 é por plantonista.
- A “última mensagem do usuário” é a `message` do turno atual de `POST /chat`, não o histórico concatenado e não a resposta do agente.
- O refletor lê só essa última mensagem. A resposta do copiloto não entra na destilação.
- Fato durável é preferência, combinado ou detalhe estável do plantonista ou do seu contexto de plantão. Pedido pontual é ação ou consulta daquele momento (listar alertas, abrir incidente, status agora).
- Segredo inclui senha, token, chave de API, credencial e equivalente. O destilador é instruído a nunca devolver segredo em `fact`; a gravação ainda recusa `fact` vazio.
- `withStructuredOutput({ hasLearning, fact })` é o contrato técnico pedido; o nome no input veio com o typo `withStrucutredOutput`.
- O aprendizado usa o mesmo modelo de linguagem do processo, com saída estruturada validada. Testes injetam um destilador fake.
- “Assíncrono” significa que a resposta HTTP não espera destilação nem `remember`. Os testes podem esperar a conclusão do trabalho em segundo plano.
- Deduplicação, embedding, tabela `memories` e recall no prompt permanecem os de 009; esta feature não os redefine.
- `forget_preference` existe porque o plantonista pode não conhecer o identificador de um fato aprendido automaticamente. A tool `forget` por id continua.
- A correspondência de `forget_preference` reutiliza o mesmo critério de similaridade do recall de 009 (mínimo inclusivo `>= 0.3`) e apaga só o melhor candidato daquele `userId`.
- Sem `userId`, `forget_preference` recusa no mesmo espírito das tools `remember` e `forget`.
- Arena, bench e servidor MCP ficam fora de escopo: não ganham refletor nem `forget_preference`.
- Listagem HTTP de memórias, autenticação, edição de fato, aprendizado a partir do histórico inteiro e confirmação explícita antes de gravar ficam fora de escopo.
- Não há autenticação nova: o isolamento continua por igualdade de `userId`, adequado ao laboratório do copiloto.
