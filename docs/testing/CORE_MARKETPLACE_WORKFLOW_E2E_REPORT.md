# Core Marketplace Workflow E2E Report

**Date:** 2026-12-09  
**Phase:** 15A (booking browser lifecycle completed in Phase 15A.1 — see addendum)  
**Status:** PARTIAL — service-booking lifecycle BROWSER-VERIFIED (15A.1); seller/order, appointment, project/proposal, and contract browser flows still NOT RUN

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

## Not completed (blocked/gap)
- Browser UI reject-from-REQUESTED and customer-cancel booking actions: covered at API/integration level only; not exercised in the browser lifecycle above.
- Seller product create + cart + order browser flow: NOT RUN (prereq seeder schema mismatch fixed partially; not executed end-to-end).
- Appointment browser booking flow: NOT RUN.
- Project/proposal browser flow: NOT RUN.
- Contract browser lifecycle: NOT RUN.
- DB persistence evidence for browser-created records: NOT CAPTURED (no successful browser mutation).

## Payment boundary
- No SSLCommerz checkout. No payment transactions. No paid status fabrication. No gateway callbacks.