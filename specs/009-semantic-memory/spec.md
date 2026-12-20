# Feature Specification: Memória Semântica

**Feature Branch**: `009-semantic-memory`

**Created**: 2026-12-20

**Status**: Draft

**Input**: User description: "Memoria semantica: MemoryStore por userId - rembember (dedup > 0.92), recall top3 por produto escalar (min 0.3), forget; tabela memories, embedding all-MiniLM-L6-V2 local em BLOB; /chat ganha userId e injeta o recall no prompt; teste: recall acha fato sem palvra em comum. user: @huggingface/transformers com pooling: meam + normaliza: true e lazy singleton stc/momory/embeddings.ts e src/memory/memory-store.ts As colunas de memories(id, user_id, fact, embedding, created_at)"

**Depends on**: `004-chat-api` (`POST /chat`), `005-sqlite-ops-store` (`OPSPILOT_DB`, `:memory:` nos testes), `008-persistent-conversation` (`conversationId`, janela de 12 mensagens, `runChat`).

## User Scenarios & Testing *(mandatory)*

### User Story 1 — Plantonista Recebe Fatos Relevantes no Chat (Priority: P1)

Um plantonista conversa com o copiloto identificando-se com um `userId`. Antes de o agente responder, o sistema recupera até três fatos já conhecidos daquele plantonista que sejam semanticamente próximos do pedido atual e coloca esses fatos no prompt. O copiloto age com essa memória de longo prazo, inclusive quando o pedido e o fato gravado não compartilham as mesmas palavras.

**Why this priority**: Sem recall no chat, a memória semântica não chega ao plantão. É o valor central desta feature.

**Independent Test**: Gravar um fato para um `userId`, chamar `POST /chat` com esse `userId` e uma pergunta sem palavras em comum com o fato, e assertar que a estratégia fake recebeu o fato no input.

**Acceptance Scenarios**:

1. **Given** um `userId` com um fato gravado e o chat ativo, **When** o plantonista envia `POST /chat` com esse `userId` e uma `message` semanticamente próxima do fato, **Then** o sistema responde `200` e o prompt da estratégia inclui o fato recuperado.
2. **Given** um fato gravado cuja redação não compartilha palavras de conteúdo com a pergunta, **When** o plantonista pergunta com o mesmo `userId`, **Then** o recall ainda encontra o fato e ele entra no prompt.
3. **Given** o mesmo pedido, **When** o chat é chamado sem `userId`, **Then** o turno segue o contrato atual (`conversationId`, histórico de 12) e nenhum fato de memória entra no prompt.

---

### User Story 2 — Memória Fica Isolada por Plantonista e Sobrevive ao Reinício (Priority: P2)

Cada plantonista tem a própria memória. Fatos de um `userId` não aparecem no recall de outro. Depois de reiniciar o OpsPilot no mesmo arquivo de dados, os fatos continuam recuperáveis.

**Why this priority**: Memória de plantão só é útil se for pessoal e persistente, no mesmo espírito da conversa e do estado operacional.

**Independent Test**: Gravar fatos para dois `userId`, recuperar cada um, reabrir o store no mesmo arquivo e repetir o recall.

**Acceptance Scenarios**:

1. **Given** fatos gravados para o plantonista A e para o plantonista B, **When** o recall roda para A, **Then** só fatos de A podem voltar.
2. **Given** fatos gravados no arquivo de dados, **When** o processo reinicia apontando para o mesmo arquivo, **Then** o recall do mesmo `userId` ainda encontra esses fatos.
3. **Given** um `userId` sem fatos, **When** o chat é chamado com esse `userId`, **Then** o turno segue normalmente e o prompt não inclui bloco de memória.

---

### User Story 3 — Plantonista Grava, Deduplica e Esquece Fatos (Priority: P3)

Durante o plantão, o copiloto consegue gravar um fato novo para o `userId` do turno, recusar gravar de novo um fato quase igual (similaridade acima de 0,92) e apagar um fato que o plantonista pediu para esquecer. A memória deixa de crescer com duplicatas e o plantonista consegue corrigir o que ficou gravado.

**Why this priority**: Sem gravar e esquecer, o recall só funciona com fatos pré-carregados. Deduplicação evita repetir o mesmo conhecimento.

**Independent Test**: Chamar `remember` duas vezes com fatos quase iguais e assertar uma única linha; chamar `forget` e assertar que o recall deixa de devolver o fato.

**Acceptance Scenarios**:

1. **Given** um `userId` sem aquele conhecimento, **When** um fato novo é gravado com `remember`, **Then** o fato fica disponível para `recall` daquele `userId`.
2. **Given** um fato já gravado, **When** `remember` recebe um texto cuja similaridade com um fato existente do mesmo `userId` é maior que 0,92, **Then** o sistema não cria um segundo registro.
3. **Given** um fato gravado, **When** `forget` remove esse fato no escopo do mesmo `userId`, **Then** o `recall` seguinte não o devolve.
4. **Given** um turno de chat com `userId`, **When** o plantonista pede para lembrar ou esquecer um fato, **Then** o agente dispõe das operações de gravar e esquecer daquele `userId`.

---

### User Story 4 — Desenvolvedor Valida Recall Semântico Sem Rede de Modelo de Linguagem (Priority: P4)

Quem desenvolve a feature precisa de um teste em que o recall encontra um fato mesmo quando pergunta e fato não compartilham palavras. O embedding é local. A suíte de chat continua com estratégia fake. Persistência de teste do store usa `:memory:`.

**Why this priority**: O pedido exige o teste “recall acha fato sem palavra em comum”; o princípio do projeto é teste junto da lógica.

**Independent Test**: Rodar o teste de recall semântico no `MemoryStore` e a integração de `/chat` com estratégia fake; nenhuma chamada ao provedor de linguagem.

**Acceptance Scenarios**:

1. **Given** o store de memória em `:memory:` e o embedding local, **When** um fato é gravado e o recall usa uma consulta sem palavras em comum com o fato, **Then** o fato aparece entre os recuperados.
2. **Given** o servidor de chat com estratégia fake, **When** os testes cobrem `userId` presente, ausente, isolamento e injeção do recall, **Then** passam sem chamar o modelo de linguagem remoto.
3. **Given** a suíte completa, **When** `npm test` e `npm run typecheck` rodam, **Then** permanecem verdes.

---

### Edge Cases

- `userId` presente mas vazio, só espaços ou de tipo errado: falha de validação (`400`), sem executar estratégia e sem recall.
- `userId` omitido: o chat permanece compatível com o contrato atual; não há recall nem gravação/esquecimento de memória naquele turno.
- Recall sem fato acima do mínimo 0,3: lista vazia; o prompt não inventa memória.
- Mais de três fatos acima do mínimo: só os três de maior produto escalar entram no recall, do mais similar para o menos similar.
- Similaridade exatamente 0,92 no `remember`: o limiar de duplicata é estrito (`>` 0,92); o fato novo ainda pode ser gravado.
- Similaridade exatamente 0,3 no `recall`: o fato entra, porque o mínimo é inclusivo (`>=` 0,3).
- `forget` com id inexistente ou de outro `userId`: falha de domínio; a memória do outro plantonista permanece intacta.
- Fato vazio ou só espaços no `remember`: rejeitado; nada é gravado.
- Deduplicação compara só fatos do mesmo `userId`; o mesmo texto em outro plantonista é outro registro.
- Histórico de conversa e memória semântica convivem: o prompt pode trazer as 12 últimas mensagens e até 3 fatos recuperados.
- Timeout (`504`) ou erro da estratégia: o turno de conversa continua sem ser gravado, como em 008; fatos já persistidos por `remember` naquele turno permanecem, porque a memória é independente da conversa.
- Arena, bench e MCP: fora do contrato de `userId` e de memória semântica desta feature.
- Primeira carga do modelo de embedding local pode obter os pesos uma vez; os testes de recall semântico não chamam o provedor de linguagem do agente.
- O `MemoryStore` operacional em memória já existente (bench/testes de `OpsStore`) permanece; esta feature introduz o store de memória semântica em `src/memory/`.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: O sistema MUST oferecer um contrato `MemoryStore` por `userId` com as operações `remember`, `recall` e `forget`.
- **FR-002**: `remember(userId, fact)` MUST gravar o fato daquele plantonista com identificador, texto, representação vetorial e instante de criação.
- **FR-003**: `remember` MUST NOT criar um novo registro quando o fato novo tiver similaridade estritamente maior que 0,92 com algum fato já gravado do mesmo `userId`.
- **FR-004**: `recall(userId, query)` MUST devolver no máximo 3 fatos daquele `userId`, ordenados pelo produto escalar entre o vetor da consulta e o vetor gravado, do maior para o menor, e MUST excluir fatos com produto escalar menor que 0,3.
- **FR-005**: `forget(userId, id)` MUST apagar o fato daquele `userId`. Id inexistente ou pertencente a outro `userId` MUST falhar sem apagar memória alheia.
- **FR-006**: A implementação persistente MUST gravar memórias na tabela `memories` com as colunas `id`, `user_id`, `fact`, `embedding` e `created_at`. O vetor MUST ser persistido como BLOB.
- **FR-007**: O embedding MUST ser gerado localmente com o modelo `all-MiniLM-L6-V2`, pooling `mean` e `normalize: true`, via `@huggingface/transformers`.
- **FR-008**: A carga do modelo de embedding MUST ser lazy singleton em `src/memory/embeddings.ts`. O store MUST residir em `src/memory/memory-store.ts`.
- **FR-009**: A persistência MUST usar o mesmo `OPSPILOT_DB` (default `./data/opspilot.db`) do restante do processo. Testes do store MUST poder usar `:memory:`.
- **FR-010**: `POST /chat` MUST aceitar `userId` opcional no body, validado na fronteira junto com `message`, `strategy`, `reflect` e `conversationId`.
- **FR-011**: Quando `userId` estiver presente, a composição do chat MUST chamar `recall(userId, message)` e injetar os fatos recuperados no prompt/input da estratégia, junto com o histórico de conversa já existente.
- **FR-012**: Quando `userId` estiver ausente, o chat MUST NOT consultar memória semântica e MUST preservar o comportamento atual de conversa.
- **FR-013**: `userId` inválido MUST responder `400` sem executar estratégia.
- **FR-014**: Com `userId` presente, o agente MUST dispor de ferramentas para `remember` e `forget` no escopo daquele `userId`. Sem `userId`, essas ferramentas MUST NOT gravar nem apagar memória.
- **FR-015**: A composição MUST NOT alterar o registry de estratégias; memória entra pelo input montado na borda do chat e pelas ferramentas do turno.
- **FR-016**: MUST existir teste em que `recall` encontra um fato gravado mesmo quando consulta e fato não compartilham palavras de conteúdo.
- **FR-017**: Testes MUST cobrir deduplicação `> 0.92`, teto de 3, mínimo 0,3, isolamento por `userId`, `forget`, injeção no `/chat` e o caso sem `userId`. A integração HTTP MUST usar estratégia fake, sem rede do provedor de linguagem.
- **FR-018**: `npm test` e `npm run typecheck` MUST permanecer verdes.

### Key Entities

- **Memory**: Fato de longo prazo de um plantonista. Atributos: identificador, `userId`, texto do fato, vetor de embedding, instante de criação.
- **MemoryStore**: Contrato de memória semântica. Operações: `remember`, `recall`, `forget`, sempre no escopo de um `userId`.
- **RecallHit**: Fato recuperado para um pedido. No máximo 3 por turno, com similaridade mínima 0,3.
- **ChatTurn**: Um `POST /chat`. Além dos campos atuais, pode trazer `userId`. Com `userId`, o prompt recebe o recall daquele plantonista.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Em 100% dos turnos de teste com `userId` e fato relevante gravado, o copiloto recebe esse fato no contexto do turno.
- **SC-002**: No teste de aceite semântico, o recall encontra o fato gravado mesmo quando pergunta e fato não compartilham palavras de conteúdo.
- **SC-003**: Com mais de três fatos elegíveis, o recall devolve exatamente os três mais similares; fatos abaixo de 0,3 ficam de fora.
- **SC-004**: Depois de gravar um fato quase igual (similaridade > 0,92) para o mesmo plantonista, a memória daquele `userId` continua com um único registro daquele conhecimento.
- **SC-005**: 100% dos recalls de um `userId` devolvem apenas fatos desse plantonista; depois de reiniciar o processo no mesmo arquivo de dados, os fatos gravados continuam recuperáveis.
- **SC-006**: Um plantonista consegue, no mesmo `userId`, ter um fato lembrado num turno posterior e deixar de vê-lo depois de esquecê-lo.
- **SC-007**: Turnos sem `userId` continuam respondendo no contrato atual de conversa, sem fatos de memória no prompt.

## Assumptions

- `userId` é opcional no `/chat`, no mesmo espírito de `conversationId`: clientes atuais continuam funcionando; memória só entra quando o plantonista se identifica.
- `userId` é informado pelo cliente e não há autenticação nesta feature. O isolamento é por igualdade de `userId`, adequado ao laboratório do copiloto.
- `conversationId` e `userId` são independentes: a conversa é o diálogo atual; a memória semântica atravessa conversas do mesmo plantonista.
- A consulta do `recall` no chat é a `message` do turno atual, não o histórico concatenado.
- Fatos recuperados entram no prompt com identificador e texto, para o agente poder citar e, se pedido, esquecer pelo id.
- Gravar e esquecer no produto passam por ferramentas do agente no turno com `userId`, alinhado à constitution (“capacidade operacional vira ferramenta do grafo”). O `recall` do chat é automático e não depende de o modelo decidir consultar a memória.
- Sem `userId`, as ferramentas de memória não são oferecidas naquele turno; o registry e as estratégias continuam recebendo um único input textual (`run(input: string)`).
- Deduplicação não atualiza o texto antigo: se a similaridade for `> 0.92`, o `remember` conserva o registro existente e não insere outro.
- Empate de produto escalar no `recall` desempata pelo fato mais antigo (`created_at`, depois `id`), para o resultado ser estável nos testes.
- Embeddings normalizados fazem o produto escalar coincidir com a similaridade de cosseno; o critério de aceite permanece o produto escalar pedido.
- O modelo `all-MiniLM-L6-V2` roda no processo local. A primeira execução pode baixar os pesos; depois o embedding não depende do OpenRouter.
- Testes HTTP de injeção de recall podem usar um `MemoryStore` de teste; o teste “sem palavra em comum” usa o embedding local real.
- Persistência de memória usa o mesmo arquivo `OPSPILOT_DB`. DDL de `memories` é idempotente, no mesmo estilo dos stores SQLite já existentes.
- Arena, bench e servidor MCP ficam fora de escopo: não ganham `userId` nem memória semântica.
- Listagem HTTP de memórias, autenticação, retenção/TTL, edição de fato e busca por palavra-chave ficam fora de escopo.
- O store operacional em memória já chamado `MemoryStore` (`src/store/in-memory-store.ts`) não é substituído; o store desta feature é o de `src/memory/memory-store.ts`.
