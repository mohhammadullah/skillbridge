# Phase 9.3 — Dispute Management

## Scope
Implemented: order-based dispute creation, participant/admin access, dispute messages (text evidence), admin status transitions, notifications, minimal dashboard/BFF UI.
Not implemented: provider verification, full audit log, disputes for projects/products/appointments, file/attachment uploads, automatic refunds/payouts.

## Supported transaction types
- **Order** only (`orders` table). Rationale: Order is the existing delivery/payment lifecycle with clear customer/freelancer participants and trusted status.
- Eligible order statuses for opening dispute: `IN_PROGRESS`, `SUBMITTED`, `REVISION_REQUESTED`, `COMPLETED`.
- Not eligible: `PENDING`, `CANCELLED` (and any non-order transaction type; bookings/contracts not directly disputable).

## Schema (additive migration)
`prisma/migrations/20261207060000_phase9_disputes/migration.sql`
- Enums: `DisputeStatus`, `DisputeReason`.
- `disputes`: order FK (real FK), openedBy/againstUser FKs to users, reason, description, status, resolutionNote, resolvedById/resolvedAt, timestamps.
- `dispute_messages`: dispute FK (cascade), author FK, message, isInternal, createdAt.
- Indexes: dispute order/createdAt, openedBy/createdAt, status/createdAt; message dispute/createdAt.
- Partial unique index: one active dispute per order (`OPEN`,`UNDER_REVIEW`,`AWAITING_CUSTOMER`,`AWAITING_PROVIDER`).
- `NotificationType` extended additively: `DISPUTE_OPENED`, `DISPUTE_STATUS_CHANGED`.
- No destructive changes.

## Dispute lifecycle
`OPEN -> UNDER_REVIEW | AWAITING_CUSTOMER | AWAITING_PROVIDER | RESOLVED | REJECTED`
`UNDER_REVIEW -> AWAITING_CUSTOMER | AWAITING_PROVIDER | RESOLVED | REJECTED`
`AWAITING_CUSTOMER/AWAITING_PROVIDER -> UNDER_REVIEW | other awaiting | RESOLVED | REJECTED`
`RESOLVED|REJECTED -> CLOSED`
`CLOSED` terminal. Resolution note required for RESOLVED/REJECTED. Transitions validated server-side in DB transaction.

## Evidence/messages
- Text messages/evidence supported via `POST /api/disputes/:id/messages`.
- No arbitrary external file URLs accepted; no file upload mechanism (gap). Existing secure upload not reused because no suitable dispute attachment flow exists.
- Participants and admins only.

## API endpoints
- `POST /api/disputes` (auth participant) — open dispute
- `GET /api/disputes/me` (auth) — list my disputes (admin sees all)
- `GET /api/disputes/:id` (auth participant/admin) — detail + messages
- `POST /api/disputes/:id/messages` (auth participant/admin) — add message
- `PATCH /api/disputes/:id/status` (admin) — transition status

## Authorization & security
- Identity from JWT; no client-provided participant IDs trusted.
- Participants derived from trusted Order record; only order customer/freelancer can open/read/message.
- Admin-only status transitions.
- Duplicate active disputes blocked by DB partial unique index + service check.
- Invalid order state / invalid transition / missing resolution note rejected.
- Dispute messages blocked for closed disputes for non-admins.

## Financial integration boundary
- Dispute decisions **do not** create refunds, mark payments refunded, change payment status, mutate ledger entries, or create payouts/deductions.
- If resolved in customer's favor, admin records decision/note; actual refund must be executed through separately verified Phase 8 refund workflow/provider confirmation.

## Notifications
- On open: counterparty notified (`DISPUTE_STATUS_CHANGED` type payload; `DISPUTE_OPENED` enum reserved).
- On status change: both participants notified.
- On message: other participant notified.
- Best-effort after persisted state change; failures do not break stored dispute state.

## Tests
- Unit: `apps/api/src/disputes/disputes.service.unit.spec.ts`
- Integration (real PostgreSQL isolated schema): `apps/api/tests/dispute.integration.test.mjs`
- Regressions: booking/contract-order/chat-notifications/payment/review/report integrations.

## Limitations
- Order-only disputes.
- No file attachments/evidence uploads.
- No admin assignee workflow beyond resolver fields; no SLA/escalation timers.
- No automatic refund execution or Stripe/SSLCommerz dispute sync.
- No rate limiting for dispute creation/messages.
- No browser E2E verification in this environment.
