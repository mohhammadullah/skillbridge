# Phase 9.1 — Reviews & Ratings

## Scope
Implemented: order-based reviews/ratings for completed SkillBridge orders only.
Not implemented (deferred): Reports, Disputes, Provider Verification, Admin Audit, Project/Product/Appointment reviews.

## Supported transaction type
- **Order** (`OrderStatus.COMPLETED` only). Existing completed booking/order flow is the source of truth.
- Future: projects/products/appointments require real completed-transaction workflows before review eligibility is added.

## Eligibility & authorization (server-enforced)
- Only authenticated `CUSTOMER` (or admin acting as platform operator) can submit; reviewer identity comes from JWT.
- Review is allowed only for an order owned by the customer (`order.customerId == current user`).
- Order must be `COMPLETED`.
- `reviewerId` and `revieweeId` are derived from the order (not frontend input).
- Self-review prevented (customer cannot equal freelancer).
- Duplicate review prevented by DB unique constraint (`orderId`, `reviewerId`) and service conflict handling.
- Rating validated server-side: integer 1–5.
- Public read: only `PUBLISHED` reviews. Hidden reviews excluded from public list/summary.
- Moderation: ADMIN only (`PATCH /api/reviews/:id/moderate`).

## Database (additive migration)
`prisma/migrations/20261207040000_phase9_reviews/migration.sql`
- Enum: `ReviewStatus` (`PUBLISHED`, `HIDDEN`)
- Table: `reviews` (order/reviewer/reviewee FKs, rating, comment, status, moderation fields)
- Constraints/indexes: unique `(orderId, reviewerId)`, indexes for provider/status/date, reviewer/date, orderId.
- `NotificationType` extended additively with `REVIEW_PUBLISHED`.

Unused draft models/enums (Report/Dispute/ProviderVerification/AuditLog) were removed from schema before migration.

## API endpoints
- `POST /api/reviews` (auth, CUSTOMER/ADMIN) — submit review
- `GET /api/reviews/me` (auth) — my submitted reviews
- `GET /api/reviews/provider/:providerId` (public) — published reviews + rating summary
- `GET /api/reviews/:id` (public, published only)
- `GET /api/reviews/admin` (ADMIN) — moderation list
- `PATCH /api/reviews/:id/moderate` (ADMIN) — hide/publish

## Rating calculation
- Aggregated server-side from `PUBLISHED` reviews only (`AVG(rating)`, `COUNT`).
- Average rounded to 1 decimal for response; no client-controlled totals.
- Hidden reviews excluded from public aggregate automatically.

## Frontend / BFF
- BFF routes under `apps/web/src/app/api/reviews/*` (HttpOnly cookie auth for protected routes; public provider route proxies backend).
- Pages: `/dashboard/customer/reviews` (submit + history), `/dashboard/admin/reviews` (moderation), `/providers/[providerId]/reviews` (public list/summary).
- No tokens exposed to browser JS. No fake data.

## Notifications
- On successful review creation, provider receives `REVIEW_PUBLISHED` notification (best-effort after persisted review).

## Tests
- Unit: `apps/api/src/reviews/reviews.service.unit.spec.ts` (eligibility, ownership, duplicate, rating bounds, admin moderation).
- Integration: `apps/api/tests/review.integration.test.mjs` (real PostgreSQL isolated schema; DB constraints, duplicate prevention, published/hidden aggregation).

## Limitations
- No review edit/delete/reporting workflow.
- No Project/Product/Appointment review sources.
- No full admin audit log/report/dispute system.
- Public provider route has no dedicated provider profile page integration beyond direct URL.
- No browser E2E automation in this environment.