# SkillBridge — Bug Fixes F-1 / F-2 / F-5 Implementation Report (LOCAL)

**Date:** 2026-12-09
**Basis:** `docs/production/BUG_INVESTIGATION_F1_F2_F5.md` (root causes) + `REAL_BROWSER_E2E_AUDIT.md` (observed failures)
**Scope:** Local implementation only. **No production or staging mutation occurred.** No deploy, no push, **no commit** (kept in working tree per instructions). Unrelated pre-existing dirty file `apps/api/src/booking/booking.service.unit.spec.ts` preserved untouched (executed in regression only); untracked `docs/deployment/`, `tmp-routes.txt` preserved.

## Verdicts per finding

- **F-1 — IMPLEMENTED + TESTED.** Services with bookings archive (never hard-delete); zero-booking services hard-delete; FK race → HTTP 409 (never 500); archived services vanish from public list/detail/search and cannot be booked (pre-existing APPROVED+isActive guards in booking/slot paths now also see `ARCHIVED`).
- **F-2 — IMPLEMENTED + TESTED.** Approve/reject and category create/delete now write exactly one audit event inside the same `$transaction` as the mutation, with the authenticated admin as actor (controller-resolved, never body-supplied). Audit failure rolls the mutation back (unit-proven with rollback-faithful fake).
- **F-5 — IMPLEMENTED + TESTED.** Reviews accept exactly one source — completed order (existing flow unchanged) **or** completed service booking (new). Parties derived from the persisted source row; ownership/status/self/duplicate guards mirrored; DB CHECK enforces exactly-one-source; aggregation includes booking reviews. Frontend: completed bookings show Review (deep-link prefill) / Reviewed badge; reviews page handles both sources and null-safe rendering (incl. admin reviews list).

## Files changed (14 modified + 1 new migration + this report)

Backend:
- `prisma/schema.prisma` — `ServiceStatus.ARCHIVED`; `Review.orderId` nullable + `bookingId` FK + `Booking.reviews` back-relation + `@@unique([bookingId, reviewerId])` (existing order unique retained).
- `prisma/migrations/20261209120000_f1_f2_f5_service_archive_review_booking/migration.sql` (new, hand-written — see §Migration).
- `apps/api/src/marketplace/marketplace.service.ts` — guarded `deleteService` (archive vs hard-delete, P2003→409 backstop); transactional `approveService`/`rejectService`/`createCategory`/`deleteCategorySafely` with `AdminAuditService`; constructor injection.
- `apps/api/src/marketplace/marketplace.module.ts` — imports `AdminAuditModule`.
- `apps/api/src/marketplace/admin-services.controller.ts`, `admin-categories.controller.ts` — `@CurrentUser` + `AuthService.getAuthenticatedUser` actor passed to service (house pattern).
- `apps/api/src/reviews/dto/create-review.dto.ts` — `orderId?`/`bookingId?` optional UUIDs (exactly-one enforced in service, backstopped by DB CHECK).
- `apps/api/src/reviews/reviews.service.ts` — source-branched `create()` (order path verbatim; booking path mirrors guards, parties derived from Booking row); `reviewInclude` gains `booking` select; notification wording per source.

Frontend:
- `apps/web/src/app/dashboard/customer/bookings/page.tsx` — fetches my reviews (best-effort), shows **Review** button (deep link `?bookingId=`) on COMPLETED unreviewed bookings and a **Reviewed** badge thereafter.
- `apps/web/src/app/dashboard/customer/reviews/page.tsx` — booking mode from `?bookingId=` (prefilled, hides order-ID field), submits correct source, null-safe source label in submitted list.
- `apps/web/src/app/dashboard/admin/reviews/page.tsx` — null-safe source label (would have crashed on booking reviews).
- `apps/web/src/app/dashboard/freelancer/services/page.tsx` — ARCHIVED badge tone; delete confirm copy now explains archive-instead semantics for booked services.

Tests:
- `apps/api/src/marketplace/marketplace.service.unit.spec.ts` — fake audit + booking counts + rollback-faithful `$transaction`; signature updates; +7 tests (hard delete, archive+hidden+booking intact, P2003→409, approve audit-once/no-dup, reject audit, audit-failure rollback, category audit + guarded-delete-no-audit).
- `apps/api/src/reviews/reviews.service.unit.spec.ts` — booking fakes; +8 tests (completed booking happy path w/ derived parties, incomplete→409, cross-customer IDOR→403, duplicate→409, both/neither source→400, spoofed reviewer/target ignored, self-review→400, aggregation includes booking reviews).

## Schema & migration safety review

Migration `20261209120000_f1_f2_f5_service_archive_review_booking` (additive only):
1. `ALTER TYPE "ServiceStatus" ADD VALUE 'ARCHIVED'` — value not referenced inside the same migration (PG12+ tx-safe).
2. `reviews.orderId DROP NOT NULL` + `ADD COLUMN bookingId TEXT` — no existing rows rewritten; all current rows keep exactly-one-source (orderId set).
3. Unique index `reviews_bookingId_reviewerId_key` — new index on predominantly-NULL column; PG treats NULLs as distinct, existing order reviews unaffected.
4. FK `reviews_bookingId_fkey` → `bookings(id)` ON DELETE RESTRICT (mirrors orderId).
5. CHECK `reviews_exactly_one_source` — DB-level exactly-one enforcement (not frontend-only).

**Isolated test executed:** fresh scratch schema `f1f2test` on the local dev database → `prisma migrate deploy` applied **all 29 migrations** incl. this one (exit 0). Probes (real Prisma client against scratch schema): seed graph ✓; booking-source review insert ✓; duplicate booking review → **P2002** ✓; source-less review → rejected by `reviews_exactly_one_source` CHECK ✓; `ARCHIVED` enum value usable and excluded by the public where ✓; historical COMPLETED booking intact after archive ✓. Scratch schema dropped afterwards (`DROP SCHEMA … CASCADE` confirmed). `prisma validate` ✓ and `prisma generate` ✓ ran clean.

**Rollback strategy:** code revert is safe anytime before booking-source reviews exist (extra nullable column/uniques/enum value are inert to old code). After booking reviews exist, dropping `bookingId` would lose those rows — rollback then = keep column, revert app code only. The `ARCHIVED` enum value cannot be dropped in PG; it is inert if unused (caveat: old-code reads of ARCHIVED rows via listMine could error on unknown enum — if archiving happened in prod, reset those rows to REJECTED/isActive=false before any code rollback). No existing order/booking/review/financial rows are modified by the migration itself.

## Authorization & transaction behavior (before → after)

- **Delete:** owner-or-admin check unchanged (`getOwnedServiceOrThrow`). Before: hard delete → 500 if booked. After: booked → ARCHIVED+inactive (history preserved, publicly invisible, unbookable via existing APPROVED+isActive guards in slot/booking creation); unbooked → hard delete; race → 409 Conflict with actionable message.
- **Approve/reject/categories:** `ADMIN` role guard unchanged; actor now resolved server-side from session (`getAuthenticatedUser`), body fields cannot spoof it (controllers ignore body identity; service signature takes actor explicitly). Mutation+audit atomic in one tx; idempotent re-approve/reject writes no duplicate audit. Audit metadata carries only ids/statuses/slug/name/counts (existing sanitizer also redacts sensitive keys).
- **Reviews:** CUSTOMER/ADMIN only (unchanged); exactly-one source (400 otherwise, DB CHECK backstop); parties derived from source row (client-supplied reviewer/reviewee fields ignored — unit-proven); source customer ownership enforced (403 IDOR), COMPLETED enforced (409), self-review blocked (400), duplicates 409 via DB uniques. Order path behavior byte-identical.

## Tests executed (exact)

| Suite | Result |
|---|---|
| Marketplace unit (6 pre-existing + 7 new F-1/F-2) | **13/13 PASS** |
| Reviews unit (6 pre-existing + 8 new F-5, incl. order regressions) | **14/14 PASS** |
| Regression run: payments providers (SSLCommerz+Stripe), payments service, booking (pre-existing modified spec, executed read-only) | part of **59/59 PASS** combined run |
| API typecheck (`tsc --noEmit`) | PASS |
| Web typecheck (`tsc --noEmit`) | PASS |
| API build (`nest build`) | PASS |
| Web production build (`next build`, 142 routes) | PASS |
| ESLint changed API files | PASS |
| ESLint changed web files | PASS |
| `prisma validate` + `generate` | PASS |
| Isolated-schema `migrate deploy` (29 migrations) + 7 constraint/behavior probes | **PASS** (scratch schema dropped) |
| Local API boot smoke (`node dist/main.js`, health + provider-status 200, DI resolves new audit injection) | PASS |

**Browser verification: none** (no local browser E2E run this phase; frontend changes are compile/typecheck-verified only). **Not executed:** full integration suites against a seeded local stack, Playwright E2E.

## Before / after behavior

- Delete booked service: 500 “Internal server error”, listing stays public → **archives silently succeeds (204)**, disappears from `/services`, category pages, search, slug detail (404), and booking creation rejects it; owner list shows ARCHIVED badge; booking history intact.
- Admin approves service: status flips, zero trace → status flips **and** one `SERVICE_APPROVED` audit row (actor, from/to, ownerId) visible in Audit Logs; failure of audit write rolls the flip back.
- Completed booking review: impossible (order-id form only) → **Review button on completed bookings**, prefilled booking-mode form, review publishes and counts into provider rating aggregation; already-reviewed shows badge, no second action.

## Known limitations

- Appointment bookings remain unreviewable (same pattern can extend `appointmentBookingId` later; out of this phase's scope).
- Category `_count.services` still counts archived services (display count only; public service queries unaffected).
- Archived services remain visible in owner/admin management lists by design (history); admin moderation queue lists only PENDING_APPROVAL, so archived never resurfaces there.
- Booking-row deep-link review relies on best-effort `/api/reviews/me` fetch for the Reviewed badge; if that fetch fails, the Review button may show for an already-reviewed booking — submission still safely 409s server-side.
- Fake-transaction unit tests prove rollback semantics at service level; real-PG tx behavior proven only for schema constraints (isolated probes), not for the approve+audit tx end-to-end (covered by code pattern identical to finance modules + boot smoke).

## Production deployment & TEST-service cleanup (REQUIRES separate approval — none taken)

1. Review/approve this change set; commit + push (auto-deploys staging+production per repo workflow — production deploy needs your explicit go-ahead).
2. Run migration `20261209120000_…` on production via the repo's supported `migrate deploy` (additive; §Migration).
3. Deploy code; verify provider-status/health unchanged.
4. Archive TEST service `8fb7b45f-5b60-49d7-92ce-34584c240306`: sign in as freelancer owner → My services → Delete on the TEST row (now archives; confirm dialog explains) — **or** one-off admin action if you prefer owner-side. Verify: `GET /api/services/test-15e2r-service-booking` → 404; search `TEST 15E2R` → 0; customer bookings still lists the COMPLETED TEST booking.
5. Spot-check: approve a fresh pending listing → Audit Logs shows `SERVICE_APPROVED`; complete a booking → Review button → submit → provider reviews aggregate updates.
6. Rollback if needed: revert code (see migration rollback notes — reset any ARCHIVED rows before old-code deploy), redeploy prior build; migration objects can remain harmlessly in place.

## Explicit safety statement

**Production data was not modified.** No production/staging DB writes, migrations, env changes, deploys, pushes, payments, or fixture creations occurred in this phase. Local dev DB received only: `prisma generate` artifacts and a temporary scratch schema (`f1f2test`), created for the isolated migration test and dropped afterwards. Pre-existing unrelated modifications (`apps/api/src/booking/booking.service.unit.spec.ts`) and untracked files (`docs/deployment/`, `tmp-routes.txt`) were preserved untouched. Work is **uncommitted** per instructions (see `git status`: 14 modified + new migration dir + this report).
