# Data Model: War room web

## PendingApproval (backend, volátil)

| Field | Type | Rules |
|-------|------|-------|
| `id` | string (uuid) | PK |
| `conversationId` | string \| null | set após primeiro turno se existir |
| `message` | string | min 1 — mensagem do usuário a reexecutar |
| `userId` | string \| null | opcional |
| `tool` | string | `open_incident` \| `resolve_incident` |
| `toolArgs` | object | argumentos serializáveis |
| `summary` | string | descrição humana para o cartão UI |
| `status` | enum | `pending` \| `approved` \| `denied` \| `expired` |
| `requestId` | string | id do pedido HTTP que gerou a pendência |
| `createdAt` | Date | |

**Transitions**: `pending` → `approved` | `denied` | `expired` (approve/deny via API; expired reservado)

## ChatMessage (frontend local)

| Field | Type | Rules |
|-------|------|-------|
| `id` | string | client uuid |
| `role` | enum | `user` \| `assistant` \| `system` |
| `content` | string | |
| `createdAt` | number | ms epoch |
| `requestId` | string \| null | último pedido |
| `trace` | TraceEvent[] \| null | só assistant 200 |
| `pendingApprovalId` | string \| null | quando status 202 |

## UserSettings (frontend localStorage)

| Field | Type | Rules |
|-------|------|-------|
| `apiBaseUrl` | string | URL http(s), sem trailing slash obrigatório (normalizar) |
| `theme` | enum | `system` \| `light` \| `dark` |

## TraceEvent (shared com API)

Alinhado a `src/domain/types.ts`: `type`, `content`, opcionais `tool`, `toolArgs`, `node`, `route`, `reason`, `approved`, etc.

## API response shapes (logical)

- **Chat200**: `requestId`, `conversationId`, `answer`, `trace`, `metrics`
- **Chat202**: `requestId`, `conversationId?`, `pendingApprovalId`, `summary`, `tool`, `toolArgs`, `trace?`
- **Decide200 approve**: mesmo que Chat200 após reexecução
- **Decide200 deny**: `requestId`, `conversationId`, `answer`, `trace`, `metrics`