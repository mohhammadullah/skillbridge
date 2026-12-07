# Phase 7 — Chat & Notifications (Implemented)

This document describes the **actual implemented** Phase 7 behavior (not planned features).

## Scope
- Order/booking conversation messaging (REST + Socket.IO realtime).
- Persisted in-app notifications for chat and key booking/contract/order lifecycle events.
- Secure auth: no JWT access/refresh tokens exposed to browser JavaScript; no client-supplied identity trusted.

## Database (additive migration)
Migration: `prisma/migrations/20261207020000_phase7_chat_notifications/migration.sql` (applied).

Tables/enums:
- `conversations` (`ORDER` or `BOOKING`, exactly one context enforced by DB CHECK; unique per `order_id` / `booking_id`)
- `conversation_participants` (unique per conversation+user; `lastReadAt`, `mutedAt`)
- `messages` (text/system, soft-delete fields `deletedAt/deletedById`; indexed by conversation+createdAt)
- `notifications` (recipient/actor/type/resource/readAt; indexed for inbox/unread)
- `socket_tickets` (short-lived single-use ticket hash; expiry/used indexes)

## REST API endpoints (JWT-authenticated)
Chat:
- `GET /api/conversations` — list my conversations (includes last message + unread count)
- `POST /api/conversations/order/:orderId` — get-or-create order conversation (participant only; idempotent)
- `POST /api/conversations/booking/:bookingId` — get-or-create booking conversation (participant only; idempotent)
- `GET /api/conversations/:id` — conversation detail (participant only)
- `GET /api/conversations/:id/messages?cursor=&limit=` — cursor pagination (oldest->newest in response; stable order `createdAt desc, id desc` internally)
- `POST /api/conversations/:id/messages` — send message (participant only; sender from JWT)
- `PATCH /api/conversations/:id/read` — mark read (participant only)
- `PATCH /api/conversations/:id/mute` / `unmute`

Notifications:
- `GET /api/notifications?cursor=&limit=`
- `GET /api/notifications/unread-count`
- `PATCH /api/notifications/:id/read`
- `PATCH /api/notifications/read-all`
- `DELETE /api/notifications/:id`

Realtime auth bridge:
- `POST /api/realtime/socket-ticket` — issues short-lived single-use socket ticket (authenticated)

## Socket.IO
Namespace/path: default Socket.IO server on API host.

### Authentication (socket ticket lifecycle)
1. Browser calls web BFF `POST /api/realtime/socket-ticket` (HttpOnly cookie auth).
2. BFF calls API `POST /api/realtime/socket-ticket` with server-side JWT auth.
3. API creates DB-backed ticket: random token returned once; only SHA-256 hash stored; expires in 60s.
4. Browser connects Socket.IO with `auth: { ticket }` (ticket only; no JWT in browser).
5. Gateway consumes ticket atomically in a DB transaction (single-use). Reuse/expired/missing/invalid => unauthorized disconnect.

### Client -> Server events
- `conversation:join` `{ conversationId }` (membership checked)
- `conversation:leave` `{ conversationId }`
- `message:send` `{ conversationId, content, clientMessageId? }` (membership checked; sender from authenticated socket user)
- `conversation:read` `{ conversationId }`
- `typing` `{ conversationId, isTyping }` (membership checked; throttled)

### Server -> Client events
- `connection:ready` `{ userId }`
- `connection:error` `{ message }`
- `message:created` `{ conversationId, message }` (broadcast after DB persistence)
- `conversation:read` `{ conversationId, userId, lastReadAt }`
- `typing` `{ conversationId, userId, isTyping, at }`
- `notification:created` (lightweight hint; clients refetch via REST)
- `notification:count` `{ count }`

## Message persistence / ordering
- Messages are persisted in PostgreSQL via `ChatService` before websocket broadcast.
- Cursor pagination uses `(createdAt, id)` for deterministic ordering.
- Soft-deleted messages (`deletedAt != null`) are excluded from message listing.
- Sender identity is derived from authenticated JWT/socket user; client-supplied sender is ignored.

## Conversation authorization
- User must be a conversation participant (order/booking customer or freelancer) for REST and WS access.
- Get-or-create endpoints verify order/booking ownership before returning/creating conversation.

## Notification event mapping (persisted)
Booking:
- `BOOKING_ACCEPTED`, `BOOKING_REJECTED`, `BOOKING_CANCELLED`, `BOOKING_COMPLETED`

Contract:
- `CONTRACT_SENT`, `CONTRACT_ACCEPTED` (partial acceptance), `CONTRACT_REJECTED`, `CONTRACT_CANCELLED`, `CONTRACT_ACTIVATED` (final activation)

Order:
- `ORDER_STARTED`, `WORK_SUBMITTED`, `REVISION_REQUESTED`, `ORDER_COMPLETED`, `ORDER_CANCELLED`

Rules:
- Notify the other participant; do not notify the actor for their own action.
- Notification is created inside the same DB transaction as the successful business state change.
- Existing state-transition guards prevent duplicate transition retries from creating duplicate notifications.

## Frontend behavior
- BFF routes under `apps/web/src/app/api/*` proxy chat/notifications/ticket using HttpOnly cookie auth.
- Messages page: loads history, load-older pagination, sends via REST, receives realtime `message:created`, marks read, typing indicator, reconnect via Socket.IO defaults.
- Notifications page: list/read/read-all/delete and navigation to resource.
- Socket URL: `NEXT_PUBLIC_SOCKET_URL` required in production; local dev defaults to API host (`localhost:3001`, or `:4001` when web runs on `:4000`).

## Limitations / future work
- Single-node Socket.IO only (no Redis adapter yet).
- Notification domain events are persisted but not pushed as full realtime payload fanout (hint/refetch model).
- No message edit/delete UI/endpoints.
- No presence, attachments, or delivery receipts.
- Browser E2E automation not included in CI here; see verification report for manual status.
