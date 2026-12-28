# Contract: Evento `handoff` e **Ver raciocínio**

## Trace HTTP

```json
{
  "type": "handoff",
  "content": "liste alertas firing e o runbook de checkout",
  "from": "supervisor",
  "to": "analista",
  "brief": "liste alertas firing e o runbook de checkout",
  "node": "team"
}
```

Todo despacho de papel gera um `handoff`. Encerramento `done` também gera `handoff` com `to: "done"` (não conta no teto).

Ordem típica no `200`:

1. `summarize` (se houver), `node: "context"`
2. `route` (`route: "team"`), `node: "router"`
3. `handoff` e eventos dos papéis (`thought`/`action`/…), `node: "team"`

## Persistência

`assertPersistableTrace` aceita `node: "team"`. Logger: `type` + `node` + `requestId`; nunca `brief`.

## War room

`TraceDrawer` lista `handoff` como os demais tipos. Meta visível: `from` · `to`. `content`/`brief` no corpo. Eventos sem `from`/`to` ainda aparecem (tipo + briefing). Rotas sem `handoff` inalteradas.

Estender `web/src/api/schemas.ts` com `from`, `to`, `brief` opcionais.
