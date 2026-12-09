# Core Marketplace Workflow E2E Report

**Date:** 2026-12-09  
**Phase:** 15A (booking browser lifecycle completed in Phase 15A.1 — see addendum)  
**Status:** COMPLETE for browser verification scope — booking (15A.1), seller/cart/order (15A.2), appointment + project/proposal/contract (15A.3) all BROWSER-VERIFIED. Payment-boundary stops apply (orders unpaid; no payment initiation anywhere).

## Safety gate (PASS before mutation)
- DB config inspected without exposing URL/credentials.
- Verified local DB: `host=localhost`, `local=true`, `db=skillbridge` (from `prisma/.env`).
- No production DB/config touched. No real payments/refunds/payouts.

## Workflow map (from code/tests)
- **Service booking:** `POST /api/booking/bookings` (customer), slots endpoint, accept/reject/cancel/complete transitions; UI `BookingPanel` on service detail. Integration: `booking.integration.test.mjs` 9/9 PASS.
- **Product/order:** seller product CRUD, cart, product order, seller order status. Integration: `product-commerce.integration.test.mjs` PASS.
- **Appointment:** provider services/availability/booking lifecycle. Integration: `appointment-booking.integration.test.mjs` PASS.
- **Project/proposal:** project create/propose/accept/reject/withdraw. Integration: `project-proposal.integration.test.mjs` PASS.
- **Contract:** contract endpoints exist (`/api/contracts/*`). No dedicated browser E2E executed.

## Real browser execution (attempted)
- Attempted real Playwright browser booking as synthetic `E2E Customer` on local app against existing approved local service (`Phase 5 Manual Test Service`).
- Test: `apps/web/e2e/workflow-booking.spec.ts` (local-only, synthetic). Result: **SKIPPED** (no available slot for chosen date; availability/timezone-dependent).
- No booking record created by this skipped run.

## API/integration evidence (existing, isolated DB)
- Booking lifecycle, overlap conflict, ownership: **PASS** (`booking.integration.test.mjs`).
- Product commerce/order: **PASS**.
- Appointment booking lifecycle: **PASS**.
- Project/proposal: **PASS**.
- Payment initiation/ownership/idempotency (no real gateway): **PASS**.

## Addendum — Phase 15A.1 deterministic booking browser E2E (2026-12-09)

The Phase 15A skip root cause was fixture-side: the synthetic freelancer had Sunday-only 09:00–11:00 UTC availability. Phase 15A.1 adds a snapshot/restore fixture (`apps/web/e2e/booking-fixture.mjs`) with weekday-independent all-week Asia/Dhaka availability, and the full booking lifecycle was completed in the real Playwright browser:

- Customer login UI → published synthetic service → deterministic date/slot (real slots API verified first: 8 slots, first `09:00 Asia/Dhaka`) → submit via UI (**201**, `REQUESTED`) → visible in customer dashboard.
- Owning freelancer login UI → same booking → Accept via UI (**200**, `ACCEPTED`) → Complete via UI (**200**, `COMPLETED`); status verified in UI and by direct local-DB reads at every step.
- Invalid transition (reject from `ACCEPTED`): **400**, no DB mutation (UI renders no Reject action for `ACCEPTED`; exercised via authenticated browser-context API).
- Cross-user (other synthetic freelancer): booking absent from dashboard; GET/accept/complete **403**; DB unchanged.
- Cleanup deleted only the fixture booking/notifications and restored prior availability exactly.

Full evidence: `docs/testing/DETERMINISTIC_BOOKING_E2E_REPORT.md`. Regression: full Playwright suite 28 passed / 0 failed / 0 skipped (serial, `workers: 1`); Vitest 3/3; web typecheck + production build PASS.

**Browser-verified (15A.1):** service-booking lifecycle (create → accept → complete, ownership, invalid-transition and cross-user denials, DB persistence).
**API/integration-only (unchanged):** reject and customer-cancel booking paths, and all product/order, appointment, project/proposal, contract, and payment flows.

## Addendum — Phase 15A.2 seller product/cart/order browser E2E (2026-12-09)

Real-browser lifecycle completed with deterministic local fixture (`apps/web/e2e/seller-order-fixture.mjs`, snapshot/residue-only cleanup, strict localhost gate):

- Seller creates product via real form (201, `DRAFT`; public detail 404 while draft) → self-publishes via UI (200, `ACTIVE`; no admin approval exists for products/sellers).
- Customer discovers via public search → detail → adds to cart (merge to qty 2), cart totals DB-verified → invalid quantity rejected → checkout via real UI (201, `PENDING_PAYMENT`, total 5000, stock 10→8, cart cleared, **no payment record created — payment never initiated**; "Pay now" button present but not clicked).
- Order visible in customer orders (+detail, refresh-persistent) and seller orders; ownership/totals DB-verified at each step.
- Negatives (DB unchanged each time): customer create-product 403, no-profile freelancer 403 (+UI alert), invalid product payload 400, seller invalid transition 409, other-seller GET 403 / PATCH 404 / status 404, unrelated user 403, unauthenticated 401, unknown id 404, duplicate checkout 400 (single order).

Full evidence: `docs/testing/SELLER_PRODUCT_CART_ORDER_E2E_REPORT.md`. Regression: seller spec 2/2 standalone; full Playwright 30 passed / 0 failed / 0 skipped; Vitest 3/3; web typecheck + production build PASS.

**Browser-verified (15A.2):** seller product create/publish, public visibility rules, customer discovery/cart/checkout to unpaid order, seller order visibility, ownership + persistence.
**API/integration-only (unchanged):** payment initiation/IPN, seller fulfillment transitions, product archive/edit flows, cart quantity-edit/remove endpoints (no corresponding cart-page UI controls — genuine UI gap).

## Addendum — Phase 15A.3 appointment + project/proposal/contract browser E2E (2026-12-09)

**Appointment:** provider creates service via UI (DRAFT → public 404), sets all-week availability via UI, activates; real slots API verified (16 slots, first 09:00 Asia/Dhaka); customer books via UI (PENDING, slot then gone), duplicate 409; provider confirms (CONFIRMED) and completes (COMPLETED) via UI; second booking customer-cancelled via UI; invalid/past/outside-window/cross-user/unauthenticated negatives verified with DB unchanged. Three UI defects found and fixed: provider actions gated on never-occurring `REQUESTED` status (→`PENDING`), customer cancel used PATCH vs POST-only BFF (→POST), client manage page loaded projects via the public endpoint so DRAFT projects (and Publish) were unreachable (→owner list). See `docs/testing/APPOINTMENT_WORKFLOW_E2E_REPORT.md`.

**Project/proposal/contract:** customer creates+p publishes project via UI (DRAFT public-404 verified); freelancer discovers and submits proposal (201; duplicate 409 via DB unique constraint); customer shortlists (invalid re-shortlist 409 via UI alert) and accepts → project AWARDED + contract created `PENDING_ACCEPTANCE`; freelancer accepts, customer accepts → contract ACTIVE + Order CREATED (no payment row). Cross-user/role/invalid-payload negatives verified. See `docs/testing/PROJECT_PROPOSAL_CONTRACT_E2E_REPORT.md`.

Regression: appointment spec 2/2, project/proposal/contract spec 2/2, full Playwright **34 passed / 0 failed / 0 skipped**, Vitest 3/3, web typecheck + production build PASS.

**Browser-verified (15A.3):** appointment publish/availability/booking/confirm/complete/customer-cancel; project publish, proposal submit/shortlist/accept, contract creation + both-party acceptance to ACTIVE with order.
**API/integration-only (unchanged):** reschedule/no-show flows, booking-sourced contract creation, project pause/close/cancel, proposal withdraw/reject UI paths, order fulfillment beyond CREATED, all payment initiation/IPN.

## Not completed (blocked/gap)
- Browser UI reject-from-REQUESTED and customer-cancel booking actions: covered at API/integration level only; not exercised in the browser lifecycle above.
- Appointment reschedule/reject/no-show and project pause/close/withdraw browser paths: backend-enforced and integration-covered; not exercised via UI in 15A.3 (documented in the 15A.3 reports).
- Appointment browser booking flow: NOT RUN.
- Project/proposal browser flow: NOT RUN.
- Contract browser lifecycle: NOT RUN.
- DB persistence evidence for browser-created records: NOT CAPTURED (no successful browser mutation).

## Payment boundary
- No SSLCommerz checkout. No payment transactions. No paid status fabrication. No gateway callbacks.