# SkillBridge — Production Bug Investigation: F-1, F-2, F-5

**Date:** 2026-12-09
**Prior evidence:** `docs/production/REAL_BROWSER_E2E_AUDIT.md` (commit `9c791d1`, local, unpushed)
**Scope:** INVESTIGATION ONLY. No source changes, no production mutations, no deploys, no pushes. Evidence classes: **CODE** (source/schema inspection), **PROD-READ** (read-only production probes), **TEST-RUN** (locally executed unit tests), **AUDIT** (prior browser evidence).

## Executive summary

| Finding | Root cause (confirmed?) | Severity | One-line fix direction |
|---|---|---|---|
| **F-1** Approved TEST service cannot be deleted (500) | **CONFIRMED (CODE + PROD-READ + AUDIT):** `Booking.serviceId → Service onDelete: Restrict` (`schema.prisma:244`); `deleteService` hard-deletes with no error handling, so the FK violation escapes as unhandled **P2003 → HTTP 500** | Medium (cleanup impossible; any booked service undeletable; hard-delete semantics wrong for history) | Guarded delete: hard-delete only with zero bookings; otherwise soft-archive (`isActive=false` + new `ARCHIVED` status) with 409-style clear messaging; wrap P2003 as backstop |
| **F-2** Admin service approval writes no audit entry | **CONFIRMED (CODE + AUDIT):** `approveService`/`rejectService` are bare updates — no `AdminAuditService` dependency in `MarketplaceModule`, controller doesn't even pass the actor, no transaction. Every other admin module (payments, payouts, disputes, reviews, reports, verifications, reconciliation, local-business) logs inside `$transaction` via `AdminAuditService.log` | Medium (accountability gap on the platform's primary moderation action; same defect in reject + category create/delete) | Inject `AdminAuditModule`, pass actor from controller, wrap status update + `audit.log` in one `$transaction` (`SERVICE_APPROVED`/`SERVICE_REJECTED`, entityType `SERVICE`) |
| **F-5** Completed service booking cannot be reviewed | **CONFIRMED (CODE + AUDIT):** `Review` is order-only by schema (`orderId NOT NULL`, `@@unique([orderId, reviewerId])`); `ReviewsService.create` accepts only `orderId` and requires `OrderStatus.COMPLETED`; booking completion (`BookingStatus.COMPLETED`) creates **no Order** (pure transition + notification in `booking.service.ts:256-310`) | Medium (entire service-booking review path missing; 2 pre-existing + 1 TEST completed bookings unreviewable) | Generalize Review with nullable source FKs (`bookingId`, `appointmentBookingId` later) + per-source uniqueness; derive parties from source row server-side (existing trusted pattern); additive migration, order flow unchanged |

**Common theme (§5):** three independent lifecycle-completeness gaps, not one bug: (a) delete assumes zero dependents, (b) moderation module predates/bypasses the shared audit pattern, (c) review model assumes the contract/order world only. Authorization/ownership mechanics themselves are sound in all three paths (owned-service check, DB-derived review parties, admin-gated audit list) — the defects are missing lifecycle handling, not missing guards.

**TEST service status today (PROD-READ, verified this phase):** still publicly visible — `GET /api/services/test-15e2r-service-booking` → 200, `status=APPROVED`, `isActive=true`, id `8fb7b45f-5b60-49d7-92ce-34584c240306`, found by search (total=1 for the TEST query). No cleanup was attempted in this phase.

---

## F-1 — Approved TEST service cannot be deleted (500)

### Root cause (CONFIRMED)
Chain, link by link:
1. **Frontend:** `apps/web/src/app/dashboard/freelancer/services/page.tsx:42-53` — `onDelete` → native `confirm("Delete this service? This cannot be undone.")` → `deleteService(id)` (`apps/web/src/lib/marketplace/client.ts:52-54`: `DELETE /api/marketplace/services/:id`); caught error message is rendered verbatim (observed toast text: “Internal server error”).
2. **API:** `ServicesController.remove` (`services.controller.ts:103-112`) — `FREELANCER` role, resolves full user, calls `deleteService(owner, id)`, `@HttpCode(204)`.
3. **Service:** `MarketplaceService.deleteService` (`marketplace.service.ts:217-220`) — ownership check via `getOwnedServiceOrThrow` (ADMIN bypass or owner match, lines 257-266 — **passed**, since the caller owns the listing), then bare `prisma.service.delete(...)` with **no try/catch**. Sibling methods (create/update) route errors through `handlePrismaWriteError` (lines 407-415: P2002→409 slug conflict, P2003→400); `deleteService` does not.
4. **Database:** `Booking.service → Service onDelete: Restrict` (`schema.prisma:244`). The TEST service has a COMPLETED `Booking` (created in the browser audit, verified cross-role). Deleting the parent violates the FK → Prisma `P2003` → unhandled → Nest default **500** with generic message. `ServiceImage` is the only other child relation and is `Cascade` (line 168), so images are not a factor (the TEST listing has none anyway).
5. **Why it only bites booked services:** any service with ≥1 booking is undeletable — including the 2 pre-existing seeded services with COMPLETED bookings (“Sit in dolor adipis”, “Birthday Event Planning Consultation”). Services with zero bookings delete cleanly (no other Restrict children exist: Service relations are only `images`, `bookings` — lines 153-154).

### Affected production records (exact, non-sensitive)
- Service `8fb7b45f-5b60-49d7-92ce-34584c240306`, slug `test-15e2r-service-booking`, status APPROVED, isActive=true (PROD-READ this phase).
- Its 1 COMPLETED booking (audit evidence #13/#18; booking references the service — the Restrict blocker). No other dependents: no images, no payments (provider disabled), no conversations (none created), no reviews (impossible — F-5).
- Class-wide impact: every service with ≥1 booking platform-wide (at least the 3 above).

### Existing tests (TEST-RUN this phase)
`marketplace.service.unit.spec.ts` — **PASS** (part of 12/12 with reviews spec). Its delete test (“ownership is enforced for update/delete”) uses an in-memory mock with no FK semantics, so it cannot observe P2003 — the gap is precisely untested.

### Recommended permanent fix (by file)
1. `apps/api/src/marketplace/marketplace.service.ts` — `deleteService`: count bookings first (`booking.count({where:{serviceId}})` + `_count` include). If 0 → hard delete (images cascade) as today. If >0 → **soft-archive**: `isActive=false` (and status `ARCHIVED` once enum added — see migration note), return the archived service. Wrap the delete in try/catch → `handlePrismaWriteError` + explicit P2003→`ConflictException("Service has bookings and cannot be deleted; it has been archived instead")` backstop so a race (booking created mid-flight) can never 500.
2. `prisma/schema.prisma` — add `ARCHIVED` to `ServiceStatus` (additive enum migration; PG supports adding enum values). Public queries already require `APPROVED + isActive=true` (`buildPublicWhere` lines 268-274; `getPublicServiceBySlug` lines 96-105), so archived records vanish from list/detail/search automatically — verify category counts (`_count.services` on categories page counts all statuses — decide whether archived should count; recommend counting only non-archived in `listCategories`).
3. `apps/web/.../freelancer/services/page.tsx` + `lib/marketplace/client.ts` — replace one-size “Delete” with: bookings==0 → “Delete” (current confirm); else “Archive” with confirm copy explaining history preservation. Surface server message (already does).
4. DTO/mapper: expose `status` (already exposed) so UI can label ARCHIVED distinctly from REJECTED.

### Safe cleanup plan for the TEST record (requires separate approval — §10)
- **Preferred (reversible, no code):** one targeted update via admin tooling/DB (approval-gated): `UPDATE services SET is_active=false WHERE slug='test-15e2r-service-booking'` (status stays APPROVED). Public list/detail/search exclude it immediately (both queries gate on `isActive`). Rollback: set `is_active=true`. Booking history untouched.
- **After code fix ships:** freelancer-owner “Archive” action (or admin) achieves the same via API; hard delete remains correctly refused while the booking exists.
- **Verification (read-only):** `GET /api/services/test-15e2r-service-booking` → 404; search `TEST 15E2R` → 0; freelancer My-services still shows the booking/service history with ARCHIVED/Inactive label.
- Impact note: hard-deleting the booking+service rows is **not** recommended (destroys audit history; FK chain Conversation/Notification references booking with Cascade/Restrict mixes — notifications reference bookingId as plain string resource, actually `resourceId` is untyped, but booking deletion is out of scope and unnecessary).

### Regression tests to add
Unit: delete with mocked booking count >0 → archive path (no `service.delete` call); P2003 race → ConflictException (not 500); zero bookings → hard delete. Integration (isolated test DB): create service+booking → delete → 409/archive; public slug GET → 404 after archive; booking still readable by customer/freelancer.

---

## F-2 — Admin approval creates no audit-log entry

### Root cause (CONFIRMED)
1. **Endpoint:** `AdminServicesController.approve/reject` (`admin-services.controller.ts:31-45`) — takes only `@Param id`; **no `@CurrentUser` actor is even injected**, so no `actorId` is available downstream. (`@Roles(ADMIN)` + guards are correctly applied.)
2. **Service:** `approveService`/`rejectService` (`marketplace.service.ts:227-255`) — bare `prisma.service.update`, no `$transaction`, no audit call. `MarketplaceService` constructor injects only `PrismaService` (line 33); `MarketplaceModule` imports only `AuthModule` (no `AdminAuditModule`).
3. **Expected pattern (present everywhere else):** `AdminAuditService.log(db, {actorId, action, entityType, entityId, summary, metadata})` called inside the action's `$transaction` — payments (refunds/chargebacks), payouts, disputes, review moderation, reports, provider verifications, reconciliation, local-business moderation (`local-marketplace.service.ts:271`). Marketplace moderation is the outlier.
4. **List side is healthy:** `AdminAuditService.list` (admin-audit.service.ts:59-74) is a plain paginated `findMany+count` with optional exact filters; controller requires ADMIN + resolves user. UI default (no filters) showed “0 total” after approval (AUDIT #29) — consistent with **genuinely no row**, not a query/UI hiding bug. The entry cannot exist because no code path writes it.
5. **Atomicity today:** approval is a single UPDATE (atomic by itself) but approval+audit are **not atomic** because audit doesn't happen. After fix (single `$transaction` wrapping update + log, the house pattern), they become atomic: audit failure rolls back the status change — desirable for moderation accountability.
6. **Same defect class:** `rejectService` (identical shape) and category create/delete (`AdminCategoriesController` — also no actor, no audit; `createCategory`/`deleteCategorySafely` bare writes). Service create/update by freelancers are owner actions (not admin) — audit optional there.

### Affected production records
- The TEST service approval (2026-12-09, AUDIT #12) — no `AdminAuditLog` row exists for it (list total was 0 immediately after; no other admin actions have occurred on this platform per audit).
- No other production records affected (no other approvals/rejections/category changes have ever been made — queues were empty).

### Recommended fix (by file)
1. `apps/api/src/marketplace/marketplace.module.ts` — import `AdminAuditModule`.
2. `marketplace.service.ts` — inject `AdminAuditService`; `approveService(actor, serviceId)` / `rejectService(actor, serviceId)`: `$transaction` { find-or-throw → status update → `audit.log(tx, {actorId: actor.id, action: "SERVICE_APPROVED", entityType: "SERVICE", entityId, summary: "Service <id> approved", metadata:{fromStatus,toStatus,ownerId}})` }. Keep idempotent early-return when already APPROVED/REJECTED **without** writing a duplicate audit row (match current semantics; optionally log only on transition).
3. `admin-services.controller.ts` — add `@CurrentUser` + `authService.getAuthenticatedUser` (house pattern) and pass actor.
4. Same treatment (optional same PR): `createCategory`/`deleteCategorySafely` → `SERVICE_CATEGORY_CREATED/DELETED` audit in tx; controller passes actor.
5. No schema change needed (`AdminAuditLog` model exists; sanitization already handles metadata).

### Tests
Unit: approve with mock audit → assert `log` called inside same mock tx with actor/action/entity; already-approved → no duplicate log; audit throws → update rolls back (mock tx semantics). Integration (isolated DB): approve → `adminAuditLog` row visible via list endpoint; reject likewise. Browser (post-deploy, approved): approve a fresh pending TEST listing → Audit Logs UI shows entry.

---

## F-5 — Completed service booking cannot be reviewed

### Root cause (CONFIRMED)
1. **Schema:** `Review` (`schema.prisma:852-873`) has **only** `orderId String` (NOT NULL, FK Restrict to Order) and `@@unique([orderId, reviewerId])`. There is no booking/appointment/product-order source column. `CreateReviewDto` mirrors this: `@IsUUID() orderId` required, no alternative.
2. **Service:** `ReviewsService.create` (reviews.service.ts:27-66) loads the **Order**, requires `OrderStatus.COMPLETED`, ownership (`order.customerId`), derives reviewer/reviewee from the order row (trusted — good pattern), P2002→duplicate conflict. Booking UUIDs fail at “Order not found” even before eligibility.
3. **Lifecycle disconnect:** booking completion (`booking.service.ts:256-258` via generic `transition`, lines 260-310) is a pure status flip + notification — **creates no Order** (verified in code and in prod: customer Orders stayed 0 after booking COMPLETED; orders are created only from accepted contracts). So the population of completed bookings (2 pre-existing + TEST) can never satisfy the review precondition.
4. **Frontend:** customer reviews page form is order-ID-only (AUDIT #28); attempting with a CREATED order id was correctly rejected (“Only completed orders can be reviewed” guidance; no review persisted — eligibility gate works).

### Is there a stable source identifier? Yes.
`Booking` has `id`, `customerId`, `freelancerId`, `serviceId`, `status` — everything needed to derive reviewer/reviewee exactly as orders do. `AppointmentBooking` is analogous (customer/providerUser, COMPLETED exists in its lifecycle). Product orders are also unreviewable today (reviews are contract-order-only) — same generalization would cover them optionally.

### Recommended design (preserve order flow verbatim)
**Option A (recommended) — polymorphic source columns on Review:**
- Schema: `orderId String?` (nullable), add `bookingId String?` FK→Booking Restrict, `appointmentBookingId String?` FK→AppointmentBooking Restrict (phase it: booking now, appointment in same migration is cheap), optional `productOrderId` later. Add uniques: `@@unique([bookingId, reviewerId])`, `@@unique([appointmentBookingId, reviewerId])` (Postgres unique indexes ignore NULLs, so existing order-only rows unaffected; Prisma accepts nullable unique fields). Check constraint for exactly-one-source is hard in Prisma — enforce in service (exactly one source id present).
- API: `CreateReviewDto` → optional `orderId?`, `bookingId?`, `appointmentBookingId?` (at-least-one validated in service; keep `orderId` path byte-compatible). `create()`: resolve source by discriminator inside tx → derive `reviewerId`/`revieweeId` from source row (`Booking.customerId/freelancerId`) → require source `COMPLETED` → not-self → duplicate via unique (P2002→409 as today). Notification body generalizes (“order” wording → keep orderNumber for order path; booking path uses booking id/service title).
- Display/aggregation: `listForProvider` already keys on `revieweeId+status` — booking reviews flow in **unchanged** (average/total include them — desired; note in release notes that provider averages will shift as booking reviews arrive). `reviewInclude` gains optional booking select for orderNumber-less display.
- UI: add “Review” entry points on completed booking rows (customer bookings list — rows are currently inert, F-3) and appointment rows, deep-linking a prefilled review form (`?bookingId=`); keep manual order-ID form for contract orders. Admin moderation unchanged (works on Review rows regardless of source).
- **Backward compatibility:** additive nullable columns + new uniques; no backfill; existing order reviews/API clients unaffected. Rollback: code revert tolerates extra columns; drop columns only if no booking reviews were created meanwhile.

**Option B (rejected):** auto-create an Order on booking completion — pollutes the contract/payment-coupled Order model (payment gates, settlement reads) for a review nicety. **Option C (rejected):** separate BookingReview model — forks moderation/aggregation/notification logic indefinitely.

### Risks addressed in design
Duplicate review (per-source unique + P2002 mapping ✓), IDOR/cross-customer (parties derived from source row; caller must be `source.customerId` — existing pattern ✓), fabricated completion (status read from DB row in tx ✓), self-review (check ✓), rating bounds (DTO ✓). Appointment-product-order extensions reuse the same resolver shape.

### Tests
Unit: booking-source happy path (mock tx), booking-not-completed → 409, wrong-customer → 403, duplicate booking review → 409, self-review → 400, order path regression (existing spec). Integration (isolated DB): seed booking COMPLETED → create via API → row + provider aggregate includes it; order review still works. Browser (post-fix, approved fixtures): complete booking → Review button → submit → appears on provider profile + admin moderation queue.

---

## Cross-cutting analysis (§5)

- **Audit-in-transaction discipline** exists as a house pattern (finance modules) but marketplace moderation/categories predate or bypass it — F-2 is an adoption gap, fix by aligning to the pattern, not inventing new machinery.
- **Delete handling:** category delete already implements the correct guarded pattern (`deleteCategorySafely`: count dependents → explicit error, marketplace.service.ts:63-78) — the service delete simply never got the same treatment, plus soft-delete (`isActive`) infrastructure already exists unused for this purpose.
- **Source-type assumptions:** reviews (order-only) mirror payments (order/productOrder/appointment triple-FK pattern at schema lines 564-570 — payments already solved polymorphic sources with separate nullable FKs; reviews should copy that precedent).
- **Frontend/backend mismatches:** F-1 error surfaces raw 500 text; F-5 guidance text is honest but the eligible population is empty by construction; F-3 (inert booking rows) compounds F-5 by hiding booking ids. No authorization defects were found in these paths (ownership, derived parties, role guards all present and correct).

## Regression test plan (consolidated, for the fix phase)
1. Unit (mocked, run in CI): delete-with-bookings → archive-not-delete; P2003 race → 409; approve/reject write audit in-tx with actor; category create/delete audit; booking review create happy/eligibility/ownership/duplicate/self paths; order review unchanged.
2. Integration on isolated test schema/DB: service+booking fixture → archive hides public slug (404) but booking history readable; approval → audit row via list API; completed booking → review → provider aggregate updates; incomplete booking → 409.
3. Browser (approved TEST fixtures in staging first, then prod smoke with approval): delete/archive flows, approval audit visibility, booking-row Review deep-link end-to-end (the exact journey that failed in F-5).

## What remains unverified
- Prod DB-level row counts beyond public API (no DB access taken; booking count for TEST service = 1 from audit evidence + FK logic, not a SELECT).
- Whether Render/Vercel runtime logs retain the original P2003 stack (no log access via API keys used; dashboard log viewing was out of scope — root cause does not depend on it).
- Category `_count.services` display semantics post-archive (design decision noted).
- Whether any pre-existing bookings exist on the 2 seeded services beyond the 2 COMPLETED seen (assumed ≥1 each from customer/freelancer lists).

## Approval requirements for any production mutation (none taken here)
1. F-1 cleanup of THIS record: either (a) code fix deploy (separate change approval) then owner “Archive” click, or (b) direct one-line `is_active=false` update — each needs your explicit approval; rollback is `is_active=true`.
2. F-1/F-2/F-5 code fixes: normal change approval + deploy; F-1 enum migration (`ARCHIVED`) needs migration approval (additive, low-risk).
3. Post-fix verification fixtures (new TEST listing/booking/approval/review) need the same fixture approval pattern as the last audit.

## Recommended implementation order
1. **F-1 code fix + TEST-record archive** (unblocks cleanup; smallest blast radius) — ship archive-guard, then archive the TEST service via UI.
2. **F-2 audit wiring** (approve/reject + categories) — small, pattern-following, high accountability value.
3. **F-5 review generalization** (schema migration + API + UI deep-links) — largest; land after 1–2, with booking-row Review buttons also resolving F-3 partially.

## Tests actually executed in this investigation
- **TEST-RUN:** `marketplace.service.unit.spec.ts` + `reviews.service.unit.spec.ts` via node:test — **12/12 PASS** (6 marketplace incl. ownership/delete-mock + approve/reject status; 6 reviews incl. order eligibility/ownership/duplicate/moderation). These suites pass today precisely because they don't cover the F-1 FK case, F-2 audit assertion, or booking-source reviews.
- **PROD-READ:** health 200; TEST service public GET 200 (APPROVED/isActive, id above); search finds it (total=1). No authenticated prod calls made (code path for audit list inspected; prior AUDIT evidence: 0 rows post-approval).
- **CODE:** full delete/approve/review traces cited by file:line above. No other tests were run; no test results are claimed beyond the above.

## Git
Documentation-only local commit (this report); **not pushed, nothing deployed**. Branch `main` ahead of origin by prior unpushed commits plus this one. Unrelated dirty/untracked files preserved (`apps/api/src/booking/booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt`).
