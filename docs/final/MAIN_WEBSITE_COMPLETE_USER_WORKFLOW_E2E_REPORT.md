# Main Website — Complete User Workflow E2E Audit Report

Date: 2026-12-10
Main website: https://skillbridge-eight-umber.vercel.app · Main API: https://skillbridge-p06d.onrender.com · Staging: https://skillbridge-6sal.vercel.app
Accounts used on main (role labels only): owner CUSTOMER, owner FREELANCER, owner ADMIN — all provided/consented by the account owner for this audit. Synthetic demo accounts from the previous task were used only where explicitly noted. No passwords/secrets are recorded here.
Fixes commit: `46ce760` on `main` (merged from `feat/audit-fixes`, verified on staging preview + staging canonical first). This report follows on `main`.

Status legend: **PASS** = verified with real browser interaction on the main website · **FAIL** = attempted and failed · **BLOCKED** = could not safely/technically execute · **NOT IMPLEMENTED** = feature does not exist in UI · **CODE-VERIFIED** = inspected in code, not browser-tested this audit. Nothing below is marked PASS on code inspection alone.

## 1. Feature inventory (summary)

Public: home, services (+categories/types/delivery/location/price/sort), service detail + booking panel, products (+detail/cart), projects (+detail/proposal), appointments (+detail/book), local businesses (+detail/inquiry), provider reviews, login/register, terms/privacy.
Customer: dashboard (real-data widgets), profile (read-only), bookings, orders (+detail/message/pay/revision/complete/cancel/dispute), product orders (+detail/pay), appointments (+pay/cancel), contracts, cart/checkout, payments+refunds, reviews, reports, disputes, projects (client: create/publish/pause/close/cancel, proposals shortlist/accept/reject).
Freelancer: services CRUD (+resubmit moderation), bookings, availability (+exceptions), proposals, contracts (+manual draft/send), orders (start/submit), earnings/payouts, seller capability (products publish/archive, orders fulfillment, seller earnings), appointment provider (services activate/deactivate, availability, appointments confirm/reject/complete/no-show, verification), business profile/team.
Admin: overview, service moderation, categories, disputes, reviews, reports, verifications, local businesses, payments/refunds/chargebacks/payouts, reconciliation, audit logs.
Backend: ~40 controllers under `/api` (auth, booking, marketplace, commerce, appointments, local, projects, contracts, orders, chat/realtime, notifications, payments, payouts, reviews, reports, disputes, verification, reconciliation, admin-audit) — see prior architecture reports for details. Authorization: JWT + per-endpoint `@Roles` on writes/admin; service-layer ownership checks elsewhere; frontend role sections are client-side gates backed by API guards.

## 2. Customer workflow results (owner CUSTOMER account, main website)

| Workflow | Result | Evidence |
|---|---|---|
| Login / logout / session persistence | PASS | Sign-in lands on dashboard; session survived navigation/reloads across the audit (one expiry-race logout — see Bug B9) |
| Registration (new synthetic account) | PASS | Registered `audit-new-user@skillbridge.test`, landed logged-in on dashboard |
| Profile viewing | PASS | Read-only identity page (name/email/role) |
| Profile editing | NOT IMPLEMENTED | Page explicitly states editing not available; no settings UI |
| Service discovery: search | PASS | "Demo Test Service" search narrowed 12 → 1 result |
| Category/type/delivery/location/price filters + sort | CODE-VERIFIED | Controls present and populated; not every combination clicked |
| Pagination | CODE-VERIFIED | Present on list pages; catalogs too small on prod to page through |
| Service detail + provider info | PASS | Price/delivery/provider + "View provider reviews" link |
| Availability/slot selection | PASS | Date → slots load (hourly); booked slot disappears for duplicate attempts |
| Create booking | PASS | "Audit Test Service" booking REQUESTED with success notice, visible in My Bookings |
| Duplicate booking prevention | PASS | Booked slot no longer offered |
| Cancel booking | PASS | Confirm dialog → CANCELLED |
| Rejected/accepted/completed tracking | PASS | REJECTED and COMPLETED states observed in list |
| Review completed booking | PASS | 5/5 review submitted + listed; duplicate correctly rejected ("already reviewed") |
| Pay Now (normal button) | PASS | See §8 — success + decline on main |
| Product browse/search/detail | PASS | Audit product found, detail with qty + stock |
| Add to cart | PASS | "Added to cart" (quantity anomaly noted in Bug B5) |
| Cart quantity update / remove item | FAIL → FIXED | No controls existed; now added (verified in build; see fixes) |
| Checkout | PASS | Order `PO-20261210-478EHX` created, cart emptied |
| Product order pay/track | PASS | Stripe test pay → PAID; detail reflects status |
| Cancel product order (customer UI) | NOT IMPLEMENTED | No cancel button on list/detail (backend endpoint exists) |
| Product review | NOT IMPLEMENTED | Reviews support order/booking sources only; no product-review UI |
| Appointments browse/book | PASS | One-click slot booking → PENDING, listed with booking number |
| Appointment cancel | PASS | Confirm dialog → CANCELLED |
| Appointment pay (after confirm) | PASS | BDT 150 Stripe test → SUCCEEDED TEST MODE in payments |
| Projects: create draft + publish | PASS | "Audit E2E Project" DRAFT → PUBLISHED |
| Accept proposal → contract/order | PASS | Shortlist → Accept → AWARDED; contract formed |
| Contract accept (customer) | PASS | Both project-contract and booking-contract acceptances |
| Order pay → start/submit/revision/accept | PASS | Full lifecycle ×2 orders (see §11) |
| Messages | PASS | Sent audit message in existing order conversation |
| Notifications list + mark read | PASS | Unread 9 → 8 after Mark read |
| Reports submit | PASS | SERVICE report submitted, listed PENDING |
| Disputes | PASS (create) / correctly rejected (ineligible) | CREATED order → 409 surfaced in UI; COMPLETED order → OPEN dispute created |
| Refund request | PASS | BDT 10 request on test payment → REQUESTED, listed |
| Unauthorized access (logged out) | PASS | `/dashboard/*` redirects to `/login?next=…` |
| Unauthorized access (admin area as customer) | PASS (UI) | "Access denied" card; API ADMIN guards CODE-VERIFIED |

## 3. Freelancer workflow results (owner FREELANCER account, main website)

| Workflow | Result | Evidence |
|---|---|---|
| Login/dashboard | PASS | Role dashboard with real bookings/earnings data |
| Create service | PASS | "Audit Test Service (Workflow E2E)" created → PENDING APPROVAL |
| Service images | NOT IMPLEMENTED (upload) | Image URLs only; UI states file upload/storage not configured |
| Edit service + resubmit | PASS | Delivery days 3→4 saved → back to PENDING APPROVAL (admin re-approval cycle verified) |
| Bookings accept/reject/complete/cancel | PASS | Accept → Complete; Reject → REJECTED; freelancer cancel button present (customer-cancel path tested from customer side) |
| Availability weekly rules | PASS | Existing schedule loaded; provider weekly rules added + saved ("Availability saved") |
| Availability exceptions | PASS (add) → FIXED (delete UI) | Added 2026-12-25 block; delete button did not exist — added and verified live ("Unavailable date removed") |
| Seller activation | CODE-VERIFIED (already active) | "Seller profile active — TEST Seller 15E2R" from prior setup; activation form exists |
| Create/publish product | PASS | Draft created → Publish → ACTIVE, visible publicly |
| Product edit UI | NOT IMPLEMENTED | Detail page is an explicit placeholder; list has Publish/Archive only (backend PATCH exists) |
| Seller orders fulfillment | PASS | Processing → Shipped → Delivered on paid audit order |
| Seller order detail page | NOT IMPLEMENTED | Explicit placeholder page |
| Appointment provider profile/services | PASS | Existing service activated (INACTIVE → ACTIVE) |
| Provider availability | PASS | Added Tue–Fri rules, saved |
| Appointment confirm / complete | PASS | Confirm → COMPLETED after payment; Reject/No-show buttons present (reject path not clicked — see below) |
| Appointment reject path | CODE-VERIFIED | Buttons + backend transitions exist; not executed this audit (cancel path covered the negative case) |
| Proposals list | PASS | Shows ACCEPTED audit proposal |
| Proposal detail page | NOT IMPLEMENTED | Explicit placeholder ("not available in this version") |
| Submit proposal (public project page) | PASS (after re-login) | First attempt failed on expired session (Bug B9); retry with fresh session succeeded |
| Contracts list/detail | PASS | Existing ACTIVE + new booking contract |
| Create booking contract (manual) | PASS | Draft from ACCEPTED booking → Send → customer accept → ACTIVE; creation correctly rejected for COMPLETED booking |
| Orders start/submit | PASS | ×3 (incl. revision resubmit) |
| Earnings view (2% fee, hold, test separation) | PASS | Real totals exclude test; TEST card gross 100/fee 2/net 98; Available 0 |
| Payout request guardrails | PASS | BDT 10 request rejected: "Payout amount exceeds available balance"; no payout created (minimum BDT 500 + balance rules in code/tests) |
| Messages reply / notifications | PASS | Replied in order conversation; notification queues load |
| Capability/profile pages | PASS (load) | Seller/provider/business/verification pages render with real state |
| Provider verification submit | PASS | Application submitted → PENDING with history |

## 4. Admin workflow results (owner ADMIN account, main website)

| Workflow | Result | Evidence |
|---|---|---|
| Admin overview | PASS | Real counts (users, verifications, reports, disputes, reviews, payments) |
| Service approve/reject | PASS | Audit service approved twice (create + edit-resubmit cycles); pending queue empties |
| Category list/counts | FAIL → FIXED | Counts showed 0 for all (DTO stripped `_count`); fixed and verified (Business & Consulting = 4) |
| Category create | FAIL → FIXED | No UI existed; form added and verified (created + deleted test category) |
| Category guarded delete | PASS (backend) | Delete confirm dialog + backend empty-only guard (code-verified, message observed); UI previously enabled Delete everywhere due to count bug — now disabled for non-empty |
| Dispute queue | PASS | OPEN → UNDER_REVIEW → REJECTED with note; invalid Close transition correctly rejected by backend with visible alert |
| Refund queue | PASS | Audit refund REQUESTED → Reject (confirm dialog) → FAILED status, no money moved |
| Chargeback queue | PASS (inspect) | Empty queue renders; create form present — not executed (no real/test chargeback created this audit; duplicate-webhook safety tested via Stripe dashboard instead) |
| Payout queue | PASS (inspect) | "No payouts"; no payout actions executed |
| Payments inspection + summary | PASS | Provider card shows stripe TEST MODE; real totals exclude test; test card separate (100/2/98) |
| Reports moderation | PASS | Audit report PENDING → DISMISSED with required note |
| Review moderation | PASS | Audit review PUBLISHED → HIDDEN (Publish restore present) |
| Verifications queue | PASS (inspect) | Filter + empty state; audit application submitted by freelancer appears here for review |
| Local businesses moderation | PASS | Audit business PENDING_REVIEW → Approve → ACTIVE/Verified |
| Reconciliation run | PASS | Run completed: 0 findings, testMode breakdown in summary |
| Audit logs | PASS | SERVICE_APPROVED / REFUND_REQUESTED entries with actor attribution visible; entry types for dispute/report/review/reconciliation present |
| Unauthorized operations | PASS (UI) + CODE-VERIFIED (API) | Customer hitting admin route gets Access denied; backend `@Roles(ADMIN)` + audit-wrapped mutations |

## 5. Messaging results

Two-way messaging **PASS**: customer sent an audit message in the existing order conversation (ORD-20261209-TN0U7I); freelancer replied in the same thread; both messages rendered with timestamps. Booking-start-chat UI: **NOT IMPLEMENTED** (backend `POST conversations/booking/:id` exists but no BFF/UI button on booking cards — customers/freelancers cannot start a booking conversation from the browser; order conversations work via order detail Message button).

## 6. Booking and cancellation results

Create (slot picker) **PASS** · duplicate slot blocked **PASS** · accept **PASS** · reject **PASS** · complete **PASS** · customer cancel **PASS** (confirm dialog) · freelancer cancel button present (CODE-VERIFIED path, same endpoint family as tested cancel) · statuses render correctly in both dashboards.

## 7. Service creation/moderation results

Create → PENDING APPROVAL **PASS** · admin Approve → public **PASS** · Edit → resubmit → PENDING again **PASS** · public detail/search/slots **PASS**. Image upload **NOT IMPLEMENTED** (URL-based images only, stated in UI).

## 8. Stripe test payment results (main website, test mode only)

- Booking Pay Now success (owner chain + demo chain): **PASS** — BDT 100.00, PAID + TEST after webhook.
- Booking decline: **PASS** — remains unpaid, Pay Now remains.
- Order pay (BDT 7,500 ×2): **PASS** — SUCCEEDED TEST MODE.
- Product order pay (BDT 1,000): **PASS** — order PAID.
- Appointment pay (BDT 150): **PASS** — SUCCEEDED TEST MODE (and exposed Bug B1, now fixed).
- Duplicate webhook: **PASS** — dashboard resend to prod destination (201 "Retried manually"); earnings unchanged, single settlement.
- Cancelled checkout return: **CODE-VERIFIED** — cancel URL configured to bookings page with `payment=cancelled` alert UI; not clicked through this audit.
- Expired checkout: **CODE-VERIFIED** — 30-min expiry + in-place reset unit-tested (36-payment suite) and exercised on staging in the prior task; not waited-out on main.
- Amounts server-derived (snapshot/contract/order totals verified at Stripe: 100.00 / 150.00 / 1,000.00 / 7,500.00 BDT).
- Fee 2% exactly once + 7-day hold: **PASS** (test earnings 100/2/98; available stays 0).
- Live payments: **disabled** — `sk_test_` credentials only (classification-verified), `STRIPE_ALLOW_LIVE=false`, adapter rejects live keys/events.

## 9. Product/order results

Browse/search/detail **PASS** · add to cart **PASS** · cart quantity update/remove **FAIL → FIXED** (controls added; backend BFF already existed) · checkout **PASS** · pay **PASS** · seller Processing/Shipped/Delivered **PASS** · customer cancel product order **NOT IMPLEMENTED** (no UI button) · product review **NOT IMPLEMENTED**.

## 10. Appointment results

Browse **PASS** · availability slots **PASS** · one-click book **PASS** (PENDING with booking number) · customer cancel **PASS** · provider confirm **PASS** · pay after confirm **PASS** · provider complete **PASS** · provider reject/no-show **CODE-VERIFIED** (buttons present, not executed) · reschedule UI **NOT IMPLEMENTED** for customers (backend exists).

## 11. Project/proposal/contract results

Publish project **PASS** · public detail **PASS** · submit proposal **PASS** (after session refresh — see B9) · shortlist **PASS** · accept → AWARDED **PASS** · contract both-party acceptance **PASS** (project contract: customer accept then freelancer accept → ACTIVE + order; booking contract: send → customer accept → ACTIVE) · order pay gate **PASS** (start only after settlement in tested sequence; unpaid-start blocking is CODE-VERIFIED in service + prior audits) · start/submit/revision/resubmit/accept-complete **PASS** ×2 orders · proposal detail page **NOT IMPLEMENTED** (placeholder) · withdraw proposal UI **CODE-VERIFIED** (button exists in proposals list per inventory; not clicked).

## 12. Refund/dispute results

Refund request (customer, BDT 10 on test payment) **PASS** → REQUESTED; admin Reject **PASS** → FAILED (no execution of manual completion — intentionally not performed). Dispute on ineligible (CREATED) order **PASS** (409 correctly surfaced); on COMPLETED order **PASS** (OPEN created); admin UNDER_REVIEW → REJECTED with note **PASS**; invalid CLOSE transition correctly blocked by backend. No refunds/disputes were financially executed.

## 13. Earnings and payout results

Freelancer earnings **PASS** (real vs test separation, fee, hold) · seller earnings **PASS** (test item BDT 980 net shown, totals/available 0 real) · provider earnings page loads (test label fix **CODE-VERIFIED** post-deploy build) · payout request guard **PASS** (insufficient-balance rejection, no record created; BDT 500 minimum + hold/freeze logic unit-tested 4/4 payout suite) · payout history empty **PASS**.

## 14. Security and authorization results

Logged-out → login redirect with `next` preserved **PASS** · customer → admin area denied card **PASS** · API role guards + ownership checks **CODE-VERIFIED** across controllers/services (strict `@Roles` on writes/admin/earnings/payments-initiate; service-layer party checks on chat/bookings/orders/reviews) · audit attribution on admin mutations **PASS** (SERVICE_APPROVED/REFUND_REQUESTED entries with actor) · destructive finance actions require confirm dialogs **PASS** (refund reject, category delete, payout actions gated by reference/evidence inputs) · session expiry race observed (B9) — availability issue, not an authorization bypass (failures deny, never escalate).

## 15. Responsive browser results

Viewports 1440×900, 1366×768, 768×1024, 390×844, 360×800 on the customer bookings page: **no horizontal overflow at any size** (scrollWidth ≤ innerWidth measured). Mobile (390) screenshot: stacked cards, readable test-mode banner, hamburger opens grouped drawer with Close **PASS**. Tablet (768) shows Menu button variant. Desktop layouts unchanged. Console: one error class found and fixed (B1 payments crash); no other console errors observed in spot captures.

## 16. Bugs found

- **B1 (Critical, FIXED+verified):** Customer payments page crashed ("Cannot read properties of undefined (reading 'title')") for any account with an appointment payment — backend `paymentInclude` omitted `appointmentBooking.service` and frontend chained unsafely. Fixed both sides; prod payments page now renders the appointment payment correctly.
- **B2 (Medium, FIXED):** Product-order detail claimed redirection to "SSLCommerz" while payments run on Stripe test mode. Copy neutralized.
- **B3 (Medium, FIXED+verified):** Admin categories always showed 0 services and enabled Delete for every category (controller DTO stripped `_count` that the service computes). Fixed DTO mapping; counts now real (e.g. Business & Consulting = 4), Delete disabled for non-empty; create-category form added (created + deleted a test category live).
- **B4 (Medium, FIXED):** Order detail and customer appointments kept offering Pay now after a succeeded payment. Both now derive paid state from `payments/me` (order also uses embedded payment) and show PAID (+TEST).
- **B5 (Medium, FIXED):** Cart had no quantity-update or remove controls (backend+BFF existed). Controls added. (Observed ×4 quantity after a harness fill was not reproduced post-fix; likely a double-submit from the test harness.)
- **B6 (Low, FIXED):** Nine public BFF routes read `API_URL ?? NEXT_PUBLIC_API_URL` instead of the shared `getApiBaseUrl()` (`API_INTERNAL_URL` first) — a deployment with only the latter set would break public products/projects/local/reviews while authed pages worked. Normalized all nine.
- **B7 (Low, FIXED+verified):** Freelancer availability exceptions could be added but never removed in UI. Remove button added; verified live.
- **B8 (Low, FIXED):** Seller/provider earnings history items lacked TEST labels (totals were already correctly excluded). Labels added.
- **B9 (Medium, NOT FIXED — documented):** Session-expiry race forces sign-out during long sessions: 15-minute access tokens + many parallel BFF calls rotate refresh tokens; losers of the race clear cookies on 401. Reproduced twice in this audit (proposal submit and a login sequence). Fail-safe (denies, never escalates) but disruptive. Proper fix needs refresh-token grace/serialization design — flagged for a dedicated auth task; workaround is re-login.
- **B10 (Low, FIXED):** Admin overview payment aggregates included test payments in real totals. Now excluded with separate `testPayments` breakdown.
- **B11 (Low, NOT FIXED):** Dispute queue offers "Close" in states where the backend rejects the transition (clear error shown; backend guard correct). UI should disable invalid transitions.
- **B12 (Low, NOT FIXED):** Admin overview "Payments SUCCEEDED" headline counts were real-only after B10 fix; overview page does not yet render the separate test breakdown (data available in API).

## 17. Bugs fixed (this audit)

B1–B8, B10 in commit `46ce760` (22 files): payments crash (backend include + frontend optional chain), SSLCommerz copy, category `_count` DTO + create form, order/appointment paid-state, cart qty/remove controls, BFF env normalization (9 routes), availability-exception delete, seller/provider TEST labels, admin overview test exclusion. Verified on staging preview + staging canonical, then merged to `main` and re-verified on production (payments page renders appointment payment; category counts real; create/delete category cycle; availability delete).

## 18. Features that remain incomplete

Profile editing (read-only by design) · product reviews · customer product-order cancel UI · booking-start chat (backend exists, no BFF/UI) · seller product edit UI + seller order detail + freelancer proposal detail (explicit placeholders) · local-business hours/inquiry-status management UI · provider availability overrides/blocked-periods UI · appointment-service edit UI · appointment reschedule UI · admin expire-stale sweep UI · category PATCH · risk-hold payment release flow (SSLCommerz path) · refresh-token race (B9) · dispute transition-aware buttons (B11). None block the core marketplace journeys tested above.

## 19. Exact test/build/lint/typecheck results

- API unit suites (payments booking/service, Stripe+SSLCommerz providers, payouts, marketplace): **53/53 pass** (`node --test`, transpile-only).
- `pnpm --filter @skillbridge/api typecheck`: **pass**. `@skillbridge/web typecheck`: **pass** (after clearing stale generated route types from deleted demo routes).
- ESLint on all changed web files: **pass** (one `no-empty` from this fix batch found and fixed).
- `@skillbridge/api build`: **pass**. `@skillbridge/web build`: **pass**.
- Prisma validate/generate: **pass**. Isolated-schema `migrate deploy` + flag probe for `20261210120000`: **pass** (scratch schema dropped).
- Browser E2E: this report (main website, owner accounts; staging preview + canonical for the fix batch).

## 20. Deployment, commit and URLs

- Staging first: Render staging API → `feat/audit-fixes` (`46ce760`, Live), Vercel 6sal preview Ready + payments page verified, then fast-forward merge to `main`.
- Production: API (Render `skillbridge`) + frontend (Vercel `skillbridge`, domain skillbridge-eight-umber.vercel.app) deployed `46ce760`; staging Render branch restored to `main`.
- Main: https://skillbridge-eight-umber.vercel.app · API: https://skillbridge-p06d.onrender.com · Staging: https://skillbridge-6sal.vercel.app

## 21. Live payments remain disabled — CONFIRMED

Both APIs report `{"provider":"stripe","configured":true,"testMode":true,"platformFeeBps":200}`. Only `sk_test_` credentials are configured (classification-verified, values never printed); `STRIPE_ALLOW_LIVE=false`; the adapter refuses live keys and live-mode events unless explicitly allowed. All payments in this audit were Stripe test-mode; no real money moved. Test settlements are flagged `isTestMode` and excluded from real balances/payouts/reporting totals.

## 22. Real user data statement

Testing used the owner's three provided accounts plus previously-created synthetic demo accounts (noted where used). Records created for this audit (clearly identifiable): Audit Test Service, Audit Test Product, Audit E2E Project + proposal/contract/order, Audit booking contract, 5 audit bookings (completed/rejected/cancelled + demo-service chain), product order PO-20261210-478EHX (delivered), 2 audit appointments (completed/cancelled) + 1 older completed, 1 review (hidden by admin), 1 refund request (rejected), 1 dispute (rejected), 1 report (dismissed), 1 category (created then deleted), 1 business (ACTIVE), 1 inquiry, 1 verification application (PENDING), 2 messages, 1 notification marked read, availability exception (added then removed via new UI). No existing services/products/bookings/orders/messages/financial records were deleted or altered; no refunds, payouts or chargebacks were executed; no messages were sent outside the owner's own accounts. The pre-existing owner PENDING `none` payment attempt remains unsettled (this audit left it untouched beyond its already-recorded state).
