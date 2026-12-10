# Phase 2 — Core Marketplace Loops Report

Date: 2026-12-10
Branch: `feat/phase2-core-loops` @ `8963f70` (+ this report) · Deployed to **staging only** (Render staging API + Vercel 6sal preview). **Production is untouched** — no merge, no migration, no env changes. Awaiting separate production approval.
Scope: SELL-01, SELL-02, CUST-01, COMM-01, FREE-01, CUST-02, APPT-01, CUST-03 only. Financial policies unchanged (2% payee fee, BDT-only, 7-day hold, BDT 500 minimum, 30-min expiry, manual finance; Stripe test mode only).

## Read-only audit findings (before implementation)

All eight tasks reused existing backend functionality; only three small additive endpoints were needed (seller-product GET, proposal GET, profile PATCH). No schema changes, no duplicate endpoints. Confirmed pre-existing: seller product/order + proposal detail placeholders (7-line stubs), booking-chat backend endpoint with zero web references, product-order cancel endpoint with zero UI, reschedule endpoints + BFF routes with zero UI, read-only profile with no PATCH.

## What was implemented

| Task | Backend | BFF | Frontend |
|---|---|---|---|
| SELL-01 Seller product detail/edit | `GET seller/products/:id` (own-check incl. drafts; 404 cross-seller) | GET handler added to existing `[id]` route (PATCH existed) | Real detail/edit page: title/description/category/brand/sku/price/compare-at/currency/stock/image URLs, Save (PATCH), Publish/Archive; archived state disables editing with notice; list gains "View / edit" |
| SELL-02 Seller order detail | None needed — existing party-checked `GET product-orders/:id` reused | Existed | Real detail page: items, buyer, ship-to/contact/tracking, allowed-transition buttons (mirrors backend state machine) with tracking inputs, cancel confirm; list gains "View details" |
| CUST-01 Product-order cancel | None needed — `POST product-orders/:id/cancel` (unpaid-only, stock restore, seller notified) | Existed | Cancel button on customer product-order detail for `PENDING_PAYMENT`/`PAYMENT_PENDING`, confirm dialog, success message with stock-restore note |
| COMM-01 Booking chat | None needed — `POST conversations/booking/:bookingId` existed | New `POST /api/conversations/booking/[bookingId]` (mirrors order route) | Message buttons on customer + freelancer booking lists and customer booking detail → opens/reuses conversation |
| FREE-01 Proposal detail | `GET proposals/:id` (freelancer owner / project owner / admin; 404 unknown, 403 outsider) | New `GET /api/proposals/[id]` | Real detail page (project, terms, status, contract link when present, withdraw for own PENDING/SHORTLISTED); list titles/buttons link to it |
| CUST-02 Profile editing | `PATCH /auth/me` name-only (`UpdateProfileDto`: trimmed 1–100 chars) | PATCH handler on existing me route (session shape preserved) | Editable name field on profile page with save/error/success states; email/role remain read-only by design |
| APPT-01 Reschedule | None needed — request/accept endpoints + slot validation existed | Existed (reschedule + accept) | Customer detail: date/slot/note reschedule panel (slots from public availability); provider list: requested-time banner + "Accept reschedule" (only when requester is the other party); customer accept likewise on detail |
| CUST-03 Detail depth | None needed — booking/appointment GET endpoints exist | Existed | New customer booking detail (status/paid+TEST/reviewed states, Message/Cancel/Pay Now/Review actions) and appointment detail (pay/cancel/reschedule/accept); list titles link to details |

## Tests executed (exact results)

- **New unit tests:** commerce seller-product access (3), projects proposal access (3), auth `updateProfileName` (1) — pass.
- **All API unit specs:** **149/149 pass** (includes a test-only repair of the pre-existing orders-spec fake, which lacked the `payment` model the fulfillment gate queries; no production code changed for that).
- **New integration suite** `phase2-workflows.integration.test.mjs` (real HTTP against scratch schema): **6/6 pass** — seller-product own/other/customer access; profile PATCH + blank rejection; proposal party access/outsider/missing; booking conversation party-create/outsider-denied + reuse; product-order cancel (stock 3→5 restored, second cancel 409, missing 404); reschedule request → requester-accept 403 → other-party accept → CONFIRMED at new time.
- **Full integration regression:** **27/27 suites pass** (26 prior + Phase 2 suite).
- **Typecheck:** API pass, web pass (two invalid Button `variant="default"` usages in new pages found and fixed to `"primary"`). **ESLint** on all changed files: pass. **Builds:** API + web pass.

## Staging browser evidence (real interaction, staging accounts, preview deployment)

- **SELL-01:** seller product "TEST16 Product" detail loaded prefilled → stock 2→3 → "Product saved."
- **SELL-02:** seller order detail rendered items/buyer/ship-to/tracking + Cancel action for the pending-payment order.
- **CUST-01:** customer cancelled pending product order PO-20261210-B80DKU (confirm dialog) → "Order cancelled. Items have been returned to stock." + CANCELLED status; stale "SSLCommerz" copy already fixed in Phase 1 audit batch remains correct.
- **COMM-01 + CUST-03:** booking detail page (PAID+TEST+Reviewed states) → Message → booking conversation created with both participants → message sent and rendered. Freelancer bookings list shows Message buttons (8).
- **FREE-01:** proposal detail loaded for the accepted staging proposal (project, amounts, contract reference).
- **CUST-02:** profile name changed and reverted on the staging customer ("Profile name updated" ×2); original name restored.
- **APPT-01:** created+activated staging appointment service + Mon–Fri availability → customer booked Mon 09:00 → detail-page reschedule request to 11:00 (success notice + requested banner) → provider "Accept reschedule" → appointment **CONFIRMED at 11:00**.
- **Responsive spot-check:** 390px on freelancer bookings (new Message buttons): no horizontal overflow, clean stacked layout.

## Security considerations

All new endpoints enforce ownership server-side (seller-own product 404 cross-seller; proposal party check; profile PATCH self-only via JWT subject; booking chat participant checks in existing chat service; reschedule accept blocked for the requester in backend). No new schemas, no financial code touched, no env/config changes. Product-order cancel remains unpaid-only with transactional stock restore (integration-verified).

## Remaining limitations / notes

- CUST-01 cancel lives on the product-order **detail** page (list cards are whole-card links; avoiding nested interactive elements) beside Pay now.
- CUST-02 covers display name only; email/role changes remain deferred (documented on the page) pending a verified-email flow decision.
- Appointment reschedule "reject" semantics: provider Reject cancels the whole appointment (pre-existing backend semantics, unchanged); Accept is the path for moving the time.
- Staging test account data created during verification (Phase2 appointment service + profile/availability, edited TEST16 product stock, cancelled staging product order, booking conversation + message, profile name round-trip) is confined to the staging database.
- Production currently still serves the pre-Phase-2 build; merging `feat/phase2-core-loops` to `main` is the only step remaining and is **awaiting separate approval**. No migration is required for this release (no schema changes), so production deployment is a plain merge/push when approved.
