# SkillBridge — Master Feature Inventory

**Date:** 2026-12-10 · **Basis:** production + staging browser E2E (Phases 15D–15F + Final), code inspection, unit/integration tests.
**Legend:** ✅ verified working (browser) · ◐ partial (verified partway / payment-gated) · ⛔ blocked by design/config · — not implemented · Status reflects *staging* (fix code) unless noted production.

## Roles & entry
| Role | Entry | Verified |
|---|---|---|
| Guest | `/`, `/services`, `/products`, `/projects`, `/appointments`, `/local`, `/categories/[slug]`, `/providers/[id]/reviews`, `/terms`, `/privacy` | ✅ browse/search/filter/pagination (20+ interactions) |
| CUSTOMER | `/register`, `/login` → `/dashboard/customer/*` | ✅ register (staging), login/logout, session cookie (httpOnly), role-guarded areas |
| FREELANCER | + capabilities: seller (`/dashboard/seller`), provider (`/dashboard/provider/*`), business (`/dashboard/business/*`) — capability-gated, not separate roles | ✅ |
| ADMIN | `/dashboard/admin/*` (role ADMIN only) | ✅ |

## CUSTOMER
| Feature | Route(s) | Permission / ownership | E2E status |
|---|---|---|---|
| Register / sign-in / sign-out | `/register`, `/login` | self | ✅ (staging registration of customer2 + logins/logouts all roles) |
| Profile | `/dashboard/profile` | self, read-only | ◐ loads; **no editing exists** (by design copy) |
| Service discovery (search/filter/sort/pagination) | `/services`, `/services/[slug]`, `/categories/[slug]` | public | ✅ type/search/filter/sort/page verified |
| Service booking | detail widget → `/dashboard/customer/bookings` | customer=buyer; freelancer owns service | ✅ REQUESTED→ACCEPTED→COMPLETED cross-role |
| Booking availability slots | slots API | APPROVED+active services only | ✅ slots returned; archived → 404 |
| Cart & product order | `/products`, `/products/[id]`, `/dashboard/customer/cart`, `/dashboard/customer/product-orders[/id]` | customer owns cart/order | ✅ add→checkout→PENDING PAYMENT→PAID (Stripe sandbox); qty edit in cart — none (F-6) |
| Product payment | order detail “Pay now” | customer of order | ✅ Stripe test PAID; declined card stays pending; SSLCommerz staging creds REJECTED by sandbox (blocker, §Fin) |
| Appointments | `/appointments[/serviceId]`, `/dashboard/customer/appointments` | customer books provider slots | ✅ book (slot-click instant) → CONFIRMED → COMPLETED (prod); staging provider flow built in 15F |
| Projects | `/dashboard/client/projects[/new|/id]` | customer owns project | ✅ draft→publish→proposals→award |
| Contracts | `/dashboard/customer/contracts[/id]` | parties only | ✅ two-party accept → ACTIVE |
| Orders (contract) | `/dashboard/customer/orders[/id]` | customer party | ✅ CREATED→(pay)→IN PROGRESS→SUBMITTED→COMPLETED |
| Proposals review | project manage page | project owner | ✅ accept/reject/shortlist visible; accept verified |
| Messaging | `/dashboard/messages[/conversationId]`, order “Message” | participants only | ✅ send/receive both directions (order conversation) |
| Notifications | `/dashboard/notifications` | recipient only | ✅ list + mark-all-read (11→0 verified) |
| Reviews | `/dashboard/customer/reviews` | customer of source | ✅ order-source + booking-source; duplicate/IDOR/pre-completion rejected |
| Payments history | `/dashboard/customer/payments` | self | ✅ SUCCEEDED/refundable balances shown |
| Refund requests | payments page form | payment customer | ✅ requested → admin manual completion verified |
| Disputes | `/dashboard/customer/disputes[/id]` | order customer | ✅ create on SUBMITTED order; ineligible states rejected; product orders excluded by design |
| Reports | `/dashboard/customer/reports` | any user → admin moderation | ◐ form verified; submission not exercised in final phase |
| Favorites/saved | — | — | — not implemented |
| Help/support | footer/legal pages | public | ◐ `/terms`, `/privacy` load; no support workflow |

## FREELANCER (+ seller/provider capabilities)
| Feature | Route(s) | Permission | E2E status |
|---|---|---|---|
| Services CRUD + approval | `/dashboard/freelancer/services[/new|/id/edit]` | owner; admin approve/reject | ✅ create→PENDING→APPROVED/REJECTED; edit resubmits; archive booked / hard-delete unbooked |
| Availability | `/dashboard/freelancer/availability` | self | ✅ save persists (slots appeared after save) |
| Bookings inbox | `/dashboard/freelancer/bookings` | service owner | ✅ accept/reject/complete |
| Seller onboarding + products | `/dashboard/seller*` | capability-gated | ✅ profile ACTIVE; product DRAFT→Publish ACTIVE→Archive |
| Seller orders | `/dashboard/seller/orders` | seller owns product | ✅ pre-payment transition rejected; post-payment Processing→Shipped→Delivered |
| Provider onboarding + appointment services | `/dashboard/provider/*` | capability-gated | ✅ profile→service ACTIVE→availability→confirm→complete |
| Earnings (freelancer/seller/provider) | `*/earnings` | self; backend-calculated | ✅ gross/fee/net/hold verified live (980/1960/7350) |
| Payouts | earnings pages → request | min BDT 500, available-only | ✅ held-funds rejection verified; positive payout **time-gated by 7-day hold** (unit-proven boundary; live release not waited out) |
| Proposals | `/dashboard/freelancer/proposals`, `/projects/[id]` | freelancer | ✅ submit → PENDING → ACCEPTED on award; withdraw present (unexercised) |
| Contracts | `/dashboard/freelancer/contracts[/new|/id]` | parties | ✅ accept → ACTIVE; unpaid start blocked by payment gate |
| Orders (contract) | `/dashboard/freelancer/orders[/id]` | freelancer party | ✅ start/submit; payment-gate enforced |
| Verification | `/dashboard/provider/verification` | self apply; admin review | ◐ form verified; submit/review cycle not exercised in final phase |
| Business profile/team/invites | `/dashboard/business/*` | owner/manager/staff | ◐ pages render; create/invite not exercised |
| Reviews received | `/providers/[id]/reviews` | public read | ✅ aggregation includes booking+order reviews (avg verified) |
| Messaging/notifications | shared | participants/recipient | ✅ reply + notifications verified |

## ADMIN
| Feature | Route(s) | Permission | E2E status |
|---|---|---|---|
| Overview analytics | `/dashboard/admin` | ADMIN | ✅ counts (users/queues) verified |
| Service moderation | `/dashboard/admin/services` | ADMIN (+audit F-2) | ✅ approve/reject exercised + audited |
| Categories | `/dashboard/admin/categories` (+API create) | ADMIN (+audit) | ✅ create/delete audited; guarded delete 409; **no create UI** (API/BFF only) |
| Finance summary/payments | `/dashboard/admin/payments` | ADMIN | ✅ aggregates reconciled live |
| Refund queue complete-manual | finance page | ADMIN, irreversible+evidence | ✅ exercised (full refund SUCCEEDED, reversal exact) |
| Chargebacks | finance page | ADMIN manual records | ✅ record→freeze→payee-lost reversal exact; duplicate-create gap F-6b (see defects) |
| Payout queue | finance page | ADMIN | ◐ queue verified empty; approve/paid paths **time-gated** (no releasable balance exists yet in staging) — unit-proven |
| Disputes queue | `/dashboard/admin/disputes` | ADMIN | ✅ resolve with note; no auto-refund confirmed |
| Reviews/reports moderation | admin pages | ADMIN (+audit) | ◐ queues verified; moderation actions unit-proven, live queue empty at test time |
| Verifications queue | `/dashboard/admin/verifications` | ADMIN (+audit) | ◐ page verified; no applications existed to act on |
| Local businesses moderation | `/dashboard/admin/local-businesses` | ADMIN (+audit in code) | ◐ page verified empty |
| Reconciliation | `/dashboard/admin/reconciliation` | ADMIN | ✅ RUN executed: COMPLETED, **0 findings** |
| Audit logs | `/dashboard/admin/audit-logs` | ADMIN | ✅ exact event counts/actor/metadata verified |
| User listing/role mgmt | — | — | — **no UI exists** (counts only on overview) |

## Cross-cutting
| Area | Status |
|---|---|
| AuthN/Z (cookie sessions, role+ownership guards, IDOR) | ✅ extensive negative tests (403s) pass |
| Payments (Stripe test) | ✅ Checkout→webhook settlement, duplicate-webhook dedupe, decline path |
| Payments (SSLCommerz) | ⛔ staging creds rejected by sandbox endpoint (blocker doc'd); prod provider=none |
| Fee 2% payee-only | ✅ live math exact on 3 payments |
| 7-day hold | ✅ available=0 live; boundary math unit-proven |
| Payout min BDT 500 | ✅ enforced (held/insufficient rejections) |
| Expiry sweep (30m) | ◐ endpoint exists (admin); scheduler **not configured**; session-expiry live test not waited out |
| WebSocket chat | ◐ conversation UI works over HTTP polling/transport; raw socket transport not separately inspected |
| i18n/responsive | — single-language; responsive **not tested** (no viewport tooling) |

## Known defects carried forward
F-1 fixed (archive) · F-2 fixed (audit) · F-5 fixed (booking reviews) · remaining: freelancer Disputes nav (fixed this phase, frontend), Vercel staging promotion not landing (canonical domain lags fix branch), duplicate-chargeback create not blocked (resolution path safe), cart qty controls absent, booking rows inert (no detail route), profile editing absent (by design), categories have no create UI, admin user-management UI absent, scheduler absent.
