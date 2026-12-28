# Contract: War room UI (`web/`)

## Shell

- `h1`: "War room"
- Header: engrenagem (settings), toggle tema (system/light/dark)
- Main: thread + composer; empty state quando sem mensagens

## Chat

- Composer: textarea + enviar; disabled while loading
- Mensagens user/assistant; assistant com link **Ver raciocínio** se `trace?.length`
- Loading: `aria-busy` na região do thread
- Erros: banner recuperável (retry)

## Trace drawer

- Abre via "Ver raciocínio"; foco trap leve; fecha com Esc
- Lista ordenada; badge por `type`; `action` mostra `tool` + args formatados
- Empty: "Nenhum raciocínio disponível"

## Approval card (202)

- Título: ação pendente
- Corpo: `summary`
- Botões: **Aprovar** (primary), **Negar** (destructive secondary)
- Chama `POST /approvals/:id/decide`

## Settings modal

- Campo URL base API; Salvar / Cancelar
- Validação inline

## Tokens

CSS vars `--space-*`, `--color-*` conforme design.instructions.md