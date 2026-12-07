# Phase 9.2 — Reports & Moderation

## Scope
Implemented: user/service/review reporting, admin moderation queue, reporter history, notifications on resolve/dismiss.
Not implemented: disputes, provider verification, full admin audit system, auto-suspension/deletion.

## Supported targets
- `USER` (cannot self-report)
- `SERVICE` (must exist)
- `REVIEW` (must exist; cannot report own review)
Target existence/type validated server-side. No unsafe polymorphic DB FK; integrity enforced in service + UUID target IDs.

## Schema (additive migration)
`prisma/migrations/20261207050000_phase9_reports/migration.sql`
- Enums: `ReportStatus`, `ReportTargetType`, `ReportReason`
- Table: `reports` (reporter, targetType/targetId, reason, description, status, resolver, resolutionNote, timestamps)
- Indexes: status+createdAt, reporter+createdAt, targetType+targetId
- Partial unique index: one active (`PENDING`/`UNDER_REVIEW`) report per reporter+targetType+targetId
- `NotificationType` extended: `REPORT_RESOLVED`, `REPORT_DISMISSED`

## API endpoints
- `POST /api/reports` (auth) — submit report
- `GET /api/reports/me` (auth) — my reports
- `GET /api/reports/:id` (auth, owner/admin)
- `GET /api/reports/admin` (admin) — queue/filter
- `PATCH /api/reports/:id/moderate` (admin) — UNDER_REVIEW/RESOLVED/DISMISSED

## Moderation lifecycle
`PENDING -> UNDER_REVIEW|RESOLVED|DISMISSED`
`UNDER_REVIEW -> RESOLVED|DISMISSED`
`RESOLVED/DISMISSED` terminal. Resolution note required for resolve/dismiss. Resolver/timestamps recorded. No automatic user/service/review mutation.

## Security
- Reporter identity from JWT; no client-provided reporter/admin IDs trusted.
- Admin-only moderation endpoints.
- Cross-user report detail blocked.
- Duplicate active report rejected (DB partial unique + service check).
- Invalid target/type rejected.

## Frontend/BFF
- BFF: `/api/reports`, `/api/reports/me`, `/api/reports/admin`, `/api/reports/[id]/moderate` (HttpOnly cookie auth).
- Pages: `/dashboard/customer/reports` (submit/history), `/dashboard/admin/reports` (moderation).
- Provider reviews page includes report links prefilled for provider/review.

## Notifications
- Reporter notified on `RESOLVED`/`DISMISSED` (best-effort after successful moderation transaction).

## Tests
- Unit: `apps/api/src/reports/reports.service.unit.spec.ts`
- Integration: `apps/api/tests/report.integration.test.mjs` (real PostgreSQL isolated schema)

## Limitations
- No rate limiting (no compatible existing mechanism added); document gap.
- No attachment/evidence upload.
- No admin action automation (suspend/delete/hide on report).
- No disputes/verification/audit log.