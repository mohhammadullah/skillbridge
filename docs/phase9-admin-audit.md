# Phase 9.5 — Admin Control Center & Audit Log System

## Audit (existing)
- No dedicated `admin` API module existed; admin actions were implemented inside domain modules (`reviews`, `reports`, `disputes`, `provider-verification`, `payments`).
- Existing admin-guarded actions found: review moderation, report moderation, dispute status update, provider verification review, admin payments summary, refund request endpoint (CUSTOMER/ADMIN). No user status toggle or payout admin action endpoints found.
- Existing admin web pages: `/dashboard/admin`, `/dashboard/admin/services`, `/dashboard/admin/reviews`, `/dashboard/admin/reports`, `/dashboard/admin/disputes`, `/dashboard/admin/verifications`, `/dashboard/admin/payments`.
- Reused existing JWT/RBAC, Prisma, BFF HttpOnly cookie auth, notification service, dashboard shell.

## Audit schema and migration (additive)
- Migration: `prisma/migrations/20261207080000_phase9_admin_audit_logs/migration.sql`
- Model: `admin_audit_logs` (id, actorId FK->users, action, entityType, entityId, summary, metadata Json?, ipAddress?, userAgent?, createdAt).
- Indexes: `(actorId, createdAt)`, `(entityType, entityId, createdAt)`, `(action, createdAt)`.
- Append-only by API design: no update/delete endpoints. Actor is server-authenticated identity.

## Audited actions (successful only)
Audited (same DB transaction as state change):
- `PROVIDER_VERIFICATION_REVIEWED` (provider verification admin review)
- `REVIEW_MODERATED` (review hide/publish)
- `REPORT_MODERATED` (report status transition)
- `DISPUTE_STATUS_UPDATED` (dispute admin status transition)

Not audited (explicit):
- Refund request (mixed customer/admin endpoint; no admin-only transaction hook added in this phase)
- Payments admin summary reads (read-only)
- User account status changes (no existing endpoint)
- Payout admin actions (no existing endpoint)
- Service moderation actions (existing endpoint not modified in this phase)
- Failed/attempted actions

## API endpoints (admin-only)
- `GET /api/admin/audit-logs` (filters: actorId, action, entityType, entityId, from, to, page, limit)
- `GET /api/admin/audit-logs/:id`
- `GET /api/admin/audit-logs/entity/:entityType/:entityId`
- `GET /api/admin/audit-logs/overview/summary` (real DB overview; used by BFF)

## Admin dashboard / frontend
- BFF: `/api/admin/audit-logs`, `/api/admin/audit-logs/[id]`, `/api/admin/overview` (HttpOnly cookie auth via `authorizedBackendFetch`).
- Pages: `/dashboard/admin/audit-logs` (list/filter/pagination), `/dashboard/admin` improved with real overview counts (users/role breakdown, pending verifications, open reports, active disputes, published reviews, order/payment status summaries).
- No sensitive metadata editing; no audit deletion UI.

## Security and privacy
- All audit/admin endpoints guarded by JWT + admin role.
- Actor ID taken from authenticated server user (`getAuthenticatedUser`), never from client.
- Audit metadata sanitized server-side (sensitive keys redacted: password/token/secret/authorization/cookie/apiKey/credential/nid/passport; strings truncated; depth limited).
- No tokens/passwords/secrets/raw sensitive docs logged.
- Audit records written in same transaction as audited admin state change (rollback prevents success audit record).
- No update/delete API for audit logs.

## Test counts/results
- New PG integration: `apps/api/tests/admin-audit.integration.test.mjs` — **2/2 pass**.
- Full API unit specs: **87 tests, 87 pass, 0 fail**.
- Full PG integrations (booking, contract-order, chat-notifications, payment, review, report, dispute, provider-verification, admin-audit): **41 tests, 41 pass, 0 fail**.

## Build/typecheck/lint
- `pnpm --filter @skillbridge/prisma exec prisma validate` — PASS
- `pnpm --filter @skillbridge/prisma exec prisma generate` — PASS
- `pnpm --filter @skillbridge/prisma exec prisma migrate status` — PASS
- `pnpm --filter @skillbridge/api typecheck` — PASS
- `pnpm --filter @skillbridge/api build` — PASS
- `pnpm --filter @skillbridge/web typecheck` — PASS
- `pnpm --filter @skillbridge/web build` — PASS
- `pnpm lint` — PASS

## Remaining limitations
- Not full audit coverage (see unaudited actions above).
- No immutable DB-level trigger preventing UPDATE/DELETE on audit table (append-only enforced by application/API).
- No IP/user-agent capture wired into controller context yet (fields exist, nullable).
- No audit log detail page in web (list shows summary/metadata; detail endpoint exists).
- No export/reporting.
- No browser E2E verification performed.
