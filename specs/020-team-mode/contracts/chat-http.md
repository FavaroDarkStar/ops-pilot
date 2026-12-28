# Contract: POST /chat (rota `team`)

Estende `specs/014-unified-production-graph/contracts/chat-http.md`.

## Request

`strategy` opcional: `react | plan-and-execute | reflect | team`.

Override: `{"message":"...","strategy":"team"}`.

`reflect: true` com rota `team`: o decorator **não** envolve o modo equipe.

## 200

`trace` inclui `route` com `route: "team"` e zero ou mais `handoff`. `metrics.llmCalls` / `promptTokens` incluem supervisor e papéis.

## 202

Inalterado: executor dispara o gate → `ApprovalPendingError` → cartão no war room.

## 422

Nome fora das quatro rotas.

## 500 `invalid_supervisor`

Saída do supervisor fora do schema. Sem fallback.

## Roteador

Tabela:

| Tipo de pedido | Rota |
| Consulta ou ação única | react |
| Vários passos ou ordem explícita | plan-and-execute |
| Alto impacto, ação destrutiva ou conferência | reflect |
| Análise, plano e execução coordenados por papéis | team |
