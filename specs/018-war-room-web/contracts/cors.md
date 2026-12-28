# Contract: CORS

**Feature** `018-war-room-web`

## Configuration

| Env | Default | Description |
|-----|---------|-------------|
| `OPSPILOT_CORS_ORIGINS` | `http://localhost:5173` | Lista separada por vírgula de origens permitidas |

## Behavior

- Se `Origin` request header coincide com entrada da lista → `Access-Control-Allow-Origin: <origin>`, `Vary: Origin`
- `Access-Control-Allow-Methods: GET, POST, OPTIONS`
- `Access-Control-Allow-Headers: Content-Type`
- `OPTIONS` em qualquer path → `204` sem body
- Origem não listada: sem header ACAO (browser bloqueia)

## Paths affected

`POST /chat`, `POST /approvals/:id/decide`, `GET /requests/:id`, `GET /stats` (preflight se necessário)