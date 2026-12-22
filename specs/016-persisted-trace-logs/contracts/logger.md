# Contract: Logger JSON (`src/obs/logger.ts`)

**Phase 1 output for** `specs/016-persisted-trace-logs/plan.md`

---

## Função

```typescript
function logEvent(event: ObsLogEvent): void;
```

Campos: [data-model.md](../data-model.md) (`ObsLogEvent`).

---

## Saída

- Destino: `stdout` do processo HTTP
- Formato: exatamente uma linha, `JSON.stringify(event)` + `\n`
- Sem texto livre na mesma linha
- Falha de escrita não lança para o caller do turno

Exemplo de `chat.trace` (metadados apenas):

```json
{"ts":"2026-12-22T21:00:00.000Z","level":"info","event":"chat.trace","requestId":"3fa85f64-5717-4562-b3fc-2c963f66afa6","type":"action","node":"react"}
```

---

## Eventos

| `event` | Quando |
|---------|--------|
| `chat.start` | `POST /chat` ganhou `requestId` |
| `chat.trace` | Um evento de trace do turno; um log por evento |
| `chat.finish` | Desfecho HTTP de `/chat` |
| `chat.persist_error` | `RequestStore.save` falhou |

---

## Proibido na linha

Mensagem do plantonista, `answer`, `content`, `payload`, `tool`, `toolArgs`, corpo HTTP, `OPENROUTER_API_KEY` e qualquer segredo.

O payload completo permanece no `trace` HTTP e em `trace_events.payload`.

---

## Fora deste contrato

- Log em arquivo
- Arena, bench e MCP
- Nível configurável por ambiente
