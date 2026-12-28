# Quickstart: Modo equipe

Validação local sem LLM remoto (fakes) e um smoke opcional com o servidor.

## Pré-requisitos

- Node.js 22.23.2
- `npm install` já feito
- Spec/plan em `specs/020-team-mode/`

## Suíte (obrigatória)

```bash
npm test
npm run typecheck
```

Esperado: verde. Casos novos cobrem:

| Cenário | Onde |
|---------|------|
| Supervisor `{ next, brief }` + aresta `(s) => s.next` | `src/team/graph.test.ts` |
| Analista só leitura / planejador sem tools / executor com gate | `src/team/roles.test.ts` |
| Teto 8 e `done` | `src/team/graph.test.ts` |
| Rota `team` e override | `src/agents/production-graph.test.ts`, `src/http/server.test.ts` |
| Evento `handoff` no drawer | schema/componente web |

## HTTP (fakes no teste de servidor)

```json
POST /chat { "message": "coordene análise e plano do checkout", "strategy": "team" }
```

- `200` com `trace` contendo `route.route === "team"` e `type: "handoff"`
- Executor mutável sem aprovação → `202` (mesmo contrato 018)

## War room

1. `npm run dev` (API) e war room
2. Override `team` ou pedido de coordenação
3. **Ver raciocínio**: eventos `handoff` com `from`/`to` e briefing

## Smoke com modelo (opcional)

Exige `.env` via `--env-file` (nunca ler o arquivo no agente):

```bash
npm run dev
curl.exe -s -X POST http://localhost:3000/chat -H "Content-Type: application/json" -d "{\"message\":\"analise o plantão e proponha um plano coordenado\",\"strategy\":\"team\"}"
```

Esperado: `200` ou `202`; `trace` com `handoff`. Não substitui `npm test`.
