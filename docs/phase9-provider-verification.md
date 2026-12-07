# Phase 9.4 — Provider Verification & Trust

## Scope
Implemented: provider verification application workflow, admin review, trusted public verified status/badge, notifications, BFF/dashboard pages.
Not implemented: real KYC/third-party identity checks, document uploads, automatic role/financial privilege changes.

## Existing features reused
- JWT/RBAC (`JwtAuthGuard`, `RolesGuard`, `CurrentUser`, `AuthService`), Prisma, BFF HttpOnly cookie auth (`authorizedBackendFetch`), notifications, dashboard shell patterns.
- Preserved Phase 9.1 Reviews, 9.2 Reports, 9.3 Disputes.

## Roles allowed to apply
- Authenticated `FREELANCER` and `CUSTOMER` users (non-admin) may apply.
- `ADMIN` reviews applications (cannot review own application).
- Roles are from existing `UserRole` enum; no new roles added. Model supports future extension via `ProviderVerificationType`.

## Schema and migration (additive)
`prisma/migrations/20261207070000_phase9_provider_verification/migration.sql`
- Enums: `ProviderVerificationStatus` (`PENDING`,`UNDER_REVIEW`,`NEEDS_INFORMATION`,`APPROVED`,`REJECTED`), `ProviderVerificationType` (`SERVICE_PROVIDER`,`FREELANCER`,`BUSINESS`).
- `provider_verifications` table: applicant/reviewer FKs, type/status, fullName/businessName/professionalTitle, bio, experienceSummary, skills/serviceCategories arrays, optional https portfolio/profile URLs, adminNote/rejectionReason, submitted/reviewed timestamps.
- Indexes: applicant+createdAt, status+createdAt, type+status.
- Partial unique index: one active/approved application per `(applicantId,type)` for statuses `PENDING,UNDER_REVIEW,NEEDS_INFORMATION,APPROVED` (history preserved; resubmission after rejection creates new row).
- `NotificationType` extended: VERIFICATION_SUBMITTED/UNDER_REVIEW/NEEDS_INFORMATION/APPROVED/REJECTED.
- No sensitive identity document fields, no passwords/tokens.

## Application lifecycle
- Submit: creates `PENDING` (or updates existing `NEEDS_INFORMATION` row back to `PENDING` for resubmission).
- Admin transitions: `PENDING -> UNDER_REVIEW|NEEDS_INFORMATION|APPROVED|REJECTED`; `UNDER_REVIEW -> NEEDS_INFORMATION|APPROVED|REJECTED`; `NEEDS_INFORMATION -> UNDER_REVIEW|APPROVED|REJECTED`.
- `APPROVED` and `REJECTED` terminal. Rejection allows new application row (history preserved).
- Reason/note required for REJECTED/NEEDS_INFORMATION.

## API endpoints
- `POST /api/provider-verification` (auth) — submit/resubmit
- `GET /api/provider-verification/me` (auth) — my applications/history
- `GET /api/provider-verification/:id` (auth owner/admin) — detail
- `GET /api/provider-verification/admin` (admin) — queue/filter
- `PATCH /api/provider-verification/:id/review` (admin) — review/transition
- `GET /api/provider-verification/status/:applicantId` (public) — trusted verified status (approved only)

## BFF routes and pages
- BFF: `/api/provider-verification`, `/api/provider-verification/me`, `/api/provider-verification/admin`, `/api/provider-verification/[id]`, `/api/provider-verification/[id]/review`, `/api/provider-verification/status/[applicantId]` (public proxy)
- Pages: `/dashboard/provider/verification` (applicant form/status/history), `/dashboard/admin/verifications` (admin queue/review)
- Verified badge added to `/providers/[providerId]/reviews` (shown only when public status `verified===true`).

## Security checks
- Admin-only review/list admin endpoints; applicant cannot review own application.
- Applicant can only read own applications (admin can read all).
- Reviewer/applicant identity from JWT DB-backed user; client IDs/roles not trusted.
- No verified badge from pending/rejected/needs-information states; public endpoint returns approved-only minimal status.
- Invalid transitions rejected server-side.
- URLs validated as https-only; no file uploads/arbitrary document storage.
- No sensitive identity numbers/documents stored.

## Tests and results
- Unit: `apps/api/src/provider-verification/provider-verification.service.unit.spec.ts` — **4/4 pass**.
- Integration (real PostgreSQL isolated schema): `apps/api/tests/provider-verification.integration.test.mjs` — **3/3 pass**.
- Full API unit specs: **87 tests, 87 pass, 0 fail**.
- Full PG integrations (booking, contract-order, chat-notifications, payment, review, report, dispute, provider-verification): **39 tests, 39 pass, 0 fail**.

## Build/typecheck/lint
- `pnpm --filter @skillbridge/prisma exec prisma validate` — PASS
- `pnpm --filter @skillbridge/prisma exec prisma generate` — PASS
- `pnpm --filter @skillbridge/prisma exec prisma migrate status` — PASS (DB up to date)
- `pnpm --filter @skillbridge/api typecheck` — PASS
- `pnpm --filter @skillbridge/api build` — PASS
- `pnpm --filter @skillbridge/web typecheck` — PASS
- `pnpm --filter @skillbridge/web build` — PASS
- `pnpm lint` — PASS

## Remaining limitations
- No real KYC/third-party identity verification.
- No secure document upload/storage (portfolio/profile URLs are optional public https links only).
- No admin audit log for verification actions (Phase 9 audit system not implemented).
- Public badge currently surfaced on provider reviews page; other provider surfaces can be wired later.
- No rate limiting for submissions.
- No browser E2E verification performed in this environment.
