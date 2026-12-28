---
applyTo: "web/**"
---

# Design — frontend (`web/`)

Regras de interface para o painel web do OpsPilot (plantão, alertas, incidentes, chat e métricas). Se existir `web/DESIGN.md` ou `DESIGN.md` na raiz com tokens ou componentes, ele tem precedência; não invente cores ou medidas fora do que estiver documentado.

## Hierarquia

- **Uma única âncora por tela:** um título de página (`h1`) descreve o contexto atual (ex.: “Alertas”, “Incidente #42”, “Conversa”).
- **Ordem de leitura:** contexto → estado operacional (crítico primeiro) → ação primária → detalhes e histórico.
- **Níveis de título:** não pule níveis (`h1` → `h2` → `h3`). Use estilos de cor/tamanho para metadados, não tags de heading falsas.
- **Densidade:** listas operacionais (alertas, eventos de trace) podem ser mais compactas que formulários ou empty states; priorize escaneabilidade (status, serviço, severidade, tempo) antes de texto longo.
- **Ênfase:** no máximo um elemento dominante por região (CTA primário, badge crítico ou banner de incidente). Secundários usam estilo `muted`, não outra cor saturada.

## Escala de espaçamento

Use apenas múltiplos da escala base **4px**. Prefira tokens semânticos (`--space-*`) em CSS; em utilitários, mapeie para os mesmos valores.

| Token | Valor | Uso típico |
|-------|-------|------------|
| `--space-0` | 0 | reset |
| `--space-1` | 4px | gap interno mínimo, ícone + label |
| `--space-2` | 8px | padding de chip, gap em toolbar |
| `--space-3` | 12px | padding de célula compacta |
| `--space-4` | 16px | padding padrão de card, gap de formulário |
| `--space-5` | 20px | — |
| `--space-6` | 24px | padding de seção |
| `--space-8` | 32px | separação entre blocos |
| `--space-10` | 40px | — |
| `--space-12` | 48px | respiro em empty state |
| `--space-16` | 64px | hero interno raro |

- **Proibido:** valores soltos (`13px`, `2.3rem` arbitrário). Arredonde para o token mais próximo da escala.
- **Layout:** gutters de página `--space-4` (mobile) e `--space-6` ou `--space-8` (≥768px); alinhe colunas ao mesmo grid.
- **Raio:** use escala alinhada ao espaçamento (`--radius-sm` 4px, `--radius-md` 8px, `--radius-lg` 12px); não misture cantos “pill” em tabelas densas.

## Estados vazios

Todo painel que depende de dados remotos precisa de **carregando**, **vazio** e **com conteúdo** — nunca tela em branco.

- **Estrutura:** ícone ou ilustração discreta (decorative: `aria-hidden="true"`) + título curto + uma linha de orientação + CTA quando houver ação óbvia (ex.: “Abrir incidente”, “Nova conversa”).
- **Tom:** explicar o que falta e o próximo passo; evite “Nenhum dado”.
- **Container:** `role="status"` quando não houver interação; se houver botão, o foco inicial pode ir ao CTA.
- **Exemplos OpsPilot:** sem alertas `firing`, sem incidentes abertos, conversa sem histórico, busca sem resultados, trace vazio para o `requestId`.

## Estados de erro

Separe **erro de validação** (campo), **erro recuperável** (rede, 503 do agente) e **erro fatal** (permissão, recurso inexistente).

- **Validação:** mensagem ligada ao campo (`aria-describedby`, `aria-invalid="true"`); resumo no topo do formulário com `role="alert"` se houver mais de um erro.
- **Recuperável:** banner ou inline com causa provável + ação **Tentar novamente** (preserva contexto). Para `503` / indisponibilidade do modelo, texto claro sem jargão de stack.
- **Fatal:** página ou painel dedicado com próximo passo (voltar, suporte, link à doc).
- **Carregamento:** skeleton ou spinner com `aria-busy="true"` na região; ao falhar, substituir pelo estado de erro, não empilhar spinner eterno.
- **Cor:** use token semântico `--color-danger` / `destructive`; ícone + texto, nunca só cor vermelha.

## Dark mode

- **Preferência:** respeitar `prefers-color-scheme`; permitir override explícito do usuário (tema claro / escuro / sistema) persistido localmente.
- **Implementação:** defina pares de tokens semânticos (`--color-bg`, `--color-surface`, `--color-text`, `--color-text-muted`, `--color-border`, `--color-primary`, `--color-danger`, `--color-focus-ring`). Componentes consomem tokens; **não** alterne hex por classe em cada arquivo.
- **Contraste:** revisar modo escuro com os mesmos critérios de acessibilidade (ver abaixo); superfícies elevadas no escuro são um degrau mais claras, não branco puro.
- **Mídia e gráficos:** charts e badges de severidade precisam de variantes legíveis nos dois temas.
- **Transição:** evite animar `background-color` em troca de tema; respeite `prefers-reduced-motion`.

## Acessibilidade (WCAG 2.2 AA)

- **Teclado:** todo controle interativo é focável e acionável com teclado; ordem de foco segue a ordem visual; sem armadilhas de foco.
- **Foco visível:** anel consistente (`outline` 2px + offset) com contraste ≥ 3:1 em relação ao fundo adjacente; não remova `outline` sem substituto.
- **Nome acessível:** botões só com ícone exigem `aria-label`; inputs têm `<label>` visível ou `aria-label`.
- **Semântica:** use elementos nativos (`button`, `a`, `input`, `table` para dados tabulares). Padrões complexos (dialog, combobox, tabs) seguem [WAI-ARIA APG](https://www.w3.org/WAI/ARIA/apg/).
- **Contraste:** texto normal ≥ 4.5:1; texto grande (≥18px regular ou ≥14px bold) ≥ 3:1; componentes de UI e gráficos informativos ≥ 3:1.
- **Não depender só de cor:** severidade de alerta usa ícone, rótulo ou padrão além da cor.
- **Dinâmico:** atualizações importantes (nova mensagem no chat, erro global) usam `aria-live="polite"` ou `assertive` conforme urgência; modais movem foco para dentro e restauram ao fechar.
- **Zoom:** layout útil até 200% sem perda de conteúdo; evite `pointer-events: none` em texto.
- **Alvo de toque:** área clicável mínima ~44×44px onde houver alvo primário em mobile.

## Verificação rápida antes de merge

- [ ] Hierarquia e um `h1` por rota
- [ ] Espaçamentos só da escala 4px
- [ ] Loading, empty e error para cada lista ou painel assíncrono
- [ ] Tema claro e escuro com tokens semânticos
- [ ] Tab até a ação principal; foco visível; erros anunciáveis