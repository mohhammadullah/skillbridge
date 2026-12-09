# SkillBridge — Live Production Role-Based E2E Capability Audit

**Date:** 2026-12-09
**Target:** Production frontend `https://skillbridge-eight-umber.vercel.app`, API `https://skillbridge-p06d.onrender.com`
**Method:** Real-browser navigation as CUSTOMER, FREELANCER, ADMIN (sequential sign-ins via user handoff; roles verified in-app, never inferred). Strictly read-only: no creates/submits/bookings/orders/proposals/contracts/messages/reviews/payouts/refunds/disputes, no admin actions, no deletions, no reconciliation runs, no settings changes, no payments/webhooks. Evidence: **UI** (browser-observed), **API** (read-only probes / BFF-backed page data), **CODE** (source inspection where noted). Statuses: PASS / PARTIAL / FAIL / NOT TESTED / BLOCKED.

## 1. Executive verdict

Production read surfaces are functional for all three roles: authenticated dashboards, role-scoped navigation, public catalogs, and BFF-backed data loading all work, and cross-role records reconcile (the customer's 2 COMPLETED bookings are the freelancer's same 2 bookings). However, **no complete money lifecycle can finish in production today**: `provider-status` is `none/configured=false`, finance ledgers are all zero, and every workflow that must end in payment, payout, refund, or settlement is therefore **PARTIAL/BLOCKED by design** (fail-closed), not broken. Most write paths were intentionally **NOT TESTED** (production mutation rules). Production data is thin and largely seeded (21 services incl. low-quality seeded listings; only 7 users platform-wide per admin overview: 4 customers, 2 freelancers, 1 admin). No production data was changed by this audit.

## 2. Account verification by role (safe labels only)

| Role | Sign-in | In-app verification | Sign-out |
|---|---|---|---|
| CUSTOMER | PASS (user handoff) | Dashboard shows Role: Customer; customer nav/workspace | PASS (Logout → /login) |
| FREELANCER | PASS (user handoff; first attempt did not complete, second succeeded) | Dashboard shows Role: Freelancer; freelancer nav/workspace | PASS |
| ADMIN | PASS (user handoff) | Dashboard shows Role: Admin; admin nav + Admin workspace | PASS |

Notes: account identities are recorded by role label only (no names/emails in this report). The FREELANCER and ADMIN sessions displayed the same display name in-app, consistent with the owner's separate role accounts; they were audited as distinct sessions. No credentials were printed, screenshotted, or stored. Unauthenticated `/dashboard` redirects to `/login?next=/dashboard` (PASS).

## 3. Safety inventory (baseline before interaction)

- `GET /health` → 200 `status:ok` (API up; free-tier cold starts occasionally 503 for automated fetchers).
- `GET /api/payments/provider-status` → `{"provider":"none","configured":false,"platformFeeBps":0}` — **payments disabled in production** (unchanged baseline across 15D→15E.0→now).
- Admin overview aggregates: Users 7 (Customers 4 · Freelancers 2 · Admins 1); pending verifications 0; open reports 0; active disputes 0; published reviews 0; no orders; no payments.
- Public catalogs: **21 services** (2 pages); **0 products**; **0 published projects**; **0 appointment services**; **0 local businesses**.
- Customer account baseline: bookings 2 (both COMPLETED), orders 0, product orders 0, appointments 0, payments 0, refund requests 0, disputes 0, reviews 0, reports 0, cart empty, conversations 0 unread, notifications present (booking lifecycle events seen).
- Freelancer account baseline: bookings 2 (same COMPLETED pair), proposals 0, contracts 0, orders 0, earnings/payouts all BDT 0.00, seller/provider/business capabilities **not enabled** (setup flows present).
- Console (captured): only benign repeated 404s from capability probes (`/api/sellers/me`, `/api/appointment-providers/me` ×10 each — expected when capabilities absent) and this audit's own blocked direct-fetch probes. No fatal JS errors observed.

## 4. Feature checklist — CUSTOMER

| Feature | Status | Evidence |
|---|---|---|
| Sign-in / sign-out | PASS | Handoff login; Logout returns to /login |
| Registration | NOT TESTED | Not created (approval required) |
| Profile & settings | PARTIAL | `/dashboard/profile` loads; identity read-only — **no profile editing exists** (“Profile editing not available here”) |
| Browse/search/filter services | PASS | `/services`: 21 found, category/type/delivery/sort filters render |
| Service detail + availability | PASS | Detail loads (price/delivery/provider); date pick → **Check availability returned real slots** (read-only GET). Booking submit NOT TESTED |
| Bookings list/status | PASS | 2 COMPLETED bookings listed with lifecycle states |
| Cart & products | PARTIAL | `/products` 0 products; cart page + checkout form render (empty cart, BDT 0.00); place-order NOT TESTED. **No products exist to add** |
| Product orders | PARTIAL | Page loads, Total 0 (no records to verify lifecycle) |
| Appointments browse/book | PARTIAL | `/appointments` shows no appointment services; customer appointments Total 0; booking flow NOT TESTED (no providers) |
| Projects (client) | PARTIAL | My projects 0; create-project form renders (draft/publish model); submission NOT TESTED |
| Freelancer discovery | PARTIAL | Provider info visible on service detail (“View provider reviews”); no standalone directory inspected; **no appointment providers registered** |
| Proposals review / contracts | PARTIAL | Contracts 0; no proposals exist to review (0 published projects platform-wide) |
| Messaging | PARTIAL | Inbox loads, 0 conversations; send NOT TESTED |
| Notifications | PASS | List renders with booking lifecycle notifications (unread 0 due already-read state in UI) |
| Reviews | PARTIAL | Submit form renders (order-ID based); submission NOT TESTED (customer has 0 orders → ineligible) |
| Payment history / invoices | PARTIAL | Payments page loads: 0 payments, 0 refund requests. No invoices exist. Payment initiation BLOCKED by provider=none design |
| Refund requests | NOT TESTED | No payments → nothing eligible; UI copy states backend eligibility + admin review |
| Disputes | PARTIAL | Open-dispute form renders (order-ID + reason + description); submission NOT TESTED |
| Reports | PARTIAL | Submit-report form renders; submission NOT TESTED |
| Dashboard/nav/responsive/errors | PARTIAL | Role nav complete; pages load without errors. Responsive NOT TESTED (no viewport control). Minor: “Join SkillBridge” CTA still shown on public pages while signed in |

## 5. Feature checklist — FREELANCER

| Feature | Status | Evidence |
|---|---|---|
| Dashboard/workspace | PASS | Role nav: Proposals, Become a Seller, Provider setup, My Business, Team, Earnings, Verification… |
| Profile & settings | PARTIAL | Profile read-only (no editing, same as customer) |
| Skills/portfolio/completeness | PARTIAL | No dedicated portfolio page observed; verification application collects bio/skills/portfolio URLs (form renders, submit NOT TESTED) |
| Service creation/editing | PARTIAL | Create form renders (“Submit for approval”, admin-review model). **My-services list shows Total 21 — identical to the public catalog count — with Edit/Delete on rows.** Edit form opens read-view (not saved). Whether rows are own-only or all-platform cannot be distinguished from UI (this account may own the seeded catalog); server-side ownership enforcement on save/delete NOT TESTED (mutation) — see Security finding S-2 |
| Availability | PASS (view) | Weekly schedule UI renders (all days Open), exceptions list empty; save NOT TESTED |
| Seller capability | PARTIAL | `/dashboard/seller` shows setup form; product/order/earnings pages exist but gated “Seller profile required” — **not enabled** for this account; registration NOT TESTED |
| Appointment-provider capability | PARTIAL | Provider profile required before services; appointments list Total 0; availability + earnings pages render (all zero); registration NOT TESTED |
| Business/local capability | PARTIAL | Business profile draft form + team/invite pages render; no profile yet; submits NOT TESTED |
| Project discovery | PARTIAL | Public `/projects` = 0 published projects → proposal entry point unavailable in practice |
| Proposals | PARTIAL | My proposals Total 0 (none submitted; none submittable without published projects) |
| Contracts | PARTIAL | List 0; create-contract form renders (booking-based draft); creation NOT TESTED |
| Orders/fulfillment | PARTIAL | Orders Total 0; fulfillment actions unavailable without orders |
| Bookings/appointments mgmt | PASS (view) | Booking requests list = same 2 COMPLETED (cross-role consistent); accept/complete actions NOT TESTED (no pending items) |
| Earnings (held/released/frozen) | PARTIAL | All BDT 0.00 (gross/net/available/reserved); no earnings history — hold/release behavior NOT TESTED (no settled payments exist) |
| Payouts | NOT TESTED | Request form present (manual/admin only); balance BDT 0 → below BDT 500 minimum and nothing to request |
| Refund/dispute visibility | PARTIAL | Nav “Disputes” links to customer disputes URL → **Access denied** page for freelancer (guard works; link is wrong — Finding F-1). No dispute records exist |
| Messaging/notifications | PASS (view) | Inbox 0 conversations; notifications empty state |

## 6. Feature checklist — ADMIN

| Feature | Status | Evidence |
|---|---|---|
| Admin dashboard/analytics | PASS | Overview aggregates load (users 7 breakdown, queues 0, snapshot counts) |
| User listing / role management | NOT TESTED | No dedicated Users page in admin nav (counts only on overview); role changes not attempted |
| Service approval/rejection | PARTIAL | Moderation queue loads: Pending 0 (no submissions to act on); approve/reject NOT TESTED |
| Categories | PARTIAL | 11 categories listed with Delete actions (not clicked). Deletion only for empty categories per UI copy |
| Product/seller moderation | NOT TESTED | No products/sellers exist (0 products; admin nav lacks product queue beyond seller areas) |
| Appointment-provider moderation | NOT TESTED | No providers/applications exist |
| Verification moderation | PARTIAL | Verifications page loads; 0 applications under all filters |
| Booking/order administration | PARTIAL | Via role workspaces (admin sees customer/freelancer areas); no admin-specific order page inspected beyond payments |
| Payments & finance | PARTIAL | Finance page loads read-only aggregates: provider `none`, fee 0 bps shown (env-driven), all amounts BDT 0.00, payout liability 0. “Record chargeback” control present — NOT TESTED (financial) |
| Refund review/completion | NOT TESTED | No refund requests exist; complete-manual flow not exercised |
| Payout review/approval/processing | NOT TESTED | No payout requests exist |
| Disputes | PARTIAL | Admin dispute queue loads: 0 disputes (copy confirms no auto-refund; separate verified refund workflow) |
| Chargebacks | NOT TESTED | Record-chargeback entry exists on Finance; no payments/chargebacks exist to manage |
| Reconciliation | PARTIAL | Page loads (0 runs/findings); **Run button deliberately not clicked** (creates a run record = write) |
| Reviews/reports moderation | PARTIAL | Both queues load empty (0) |
| Local businesses moderation | PARTIAL | Queue loads empty (0); approve/reject/suspend NOT TESTED |
| Audit logs | PASS (view) | Page loads; 0 total entries (no admin financial/moderation actions have ever been recorded) |
| Settings | NOT TESTED | No platform-settings page observed in admin nav |

## 7. Cross-role workflow mapping (lifecycle → final-state reachability)

**A. Service booking:** Customer discovers service (PASS) → picks date, availability API returns slots (PASS) → **Submit booking request (NOT TESTED — mutation)** → freelancer reviews (list PASS; accept/complete NOT TESTED) → historical records show COMPLETED is reachable (2 seeded/completed bookings exist cross-role) → customer review (form PASS; submit NOT TESTED, requires completed order — bookings are not orders in UI model). *Verdict: PARTIAL — front half verified live; middle/end verified only as historical records.*

**B. Product purchase:** Browse (0 products — FAIL of catalog content, PASS of page) → cart (empty; add NOT TESTED, nothing to add) → place order (NOT TESTED; would create pending-payment order) → payment (BLOCKED: provider=none) → seller fulfillment (seller capability not enabled on audited account; 0 orders) → completion (NOT TESTED). *Verdict: BLOCKED (empty catalog + payments disabled).*

**C. Appointment:** Discover providers (0 appointment services — none registered) → book slot (NOT TESTED, no providers) → provider confirms (provider accounts exist as UI shell only; appointments 0) → payment eligibility (BLOCKED provider=none) → appointment/completion (NOT TESTED). *Verdict: BLOCKED (no supply side).*

**D. Project → proposal → contract:** Customer creates project (form PASS; submit NOT TESTED) → published projects list (0) → freelancer proposal (entry unavailable; proposals 0) → customer review/accept (NOT TESTED) → contract draft (form PASS; create NOT TESTED) → order/work (orders 0) → completion (NOT TESTED). *Verdict: PARTIAL — forms render; lifecycle has zero live instances.*

**E. Finance:** Initiate (BLOCKED: provider=none, fail-closed — verified by status probes + admin finance UI showing none/0bps) → provider confirmation (NOT TESTED; no provider configured in prod) → settlement/fee (all zero; NOT TESTED) → 7-day hold (NOT TESTED) → release → payout (NOT TESTED; balances zero). *Verdict: BLOCKED by design (payments intentionally disabled in production).*

**F. Refund/dispute/chargeback:** Customer refund visibility (payments page PASS, 0 requests) → request (NOT TESTED, nothing eligible) → admin review/complete-manual (NOT TESTED, no requests) → freeze/reversal (NOT TESTED) → dispute open (form PASS; submit NOT TESTED) → admin dispute decision (queue PASS, 0 cases; decision NOT TESTED) → chargeback record/resolve (NOT TESTED, no payments). *Verdict: PARTIAL — read surfaces verified; every state-changing step awaits existing records + approval.*

## 8. Broken features & reproducible observations

- **F-1 (UX, low):** Freelancer nav “Disputes” → `/dashboard/customer/disputes` renders “Access denied” for freelancers. Repro: sign in as FREELANCER → click Disputes. (Guard itself PASS — server/UI role check works.)
- **F-2 (UX, low):** Public pages show “Join SkillBridge” CTA while signed in. Repro: sign in → open `/products` header/footer.
- **F-3 (data quality, medium):** Production catalog contains seeded/demo-grade listings (e.g., service priced BDT 3.27 with placeholder gibberish text, “__probe__” category visible in filters). Repro: `/services` as guest. No invalid operations result, but this is customer-facing production content.
- **F-4 (noise, low):** Capability-probe 404 console errors on most dashboard loads for accounts without seller/provider capabilities (`/api/sellers/me`, `/api/appointment-providers/me`).

## 9. Authorization / security findings

- **S-1 PASS:** Role guards enforced — freelancer denied customer-disputes area (F-1 page); unauthenticated `/dashboard` → login redirect; admin queues gated to admin session; customer/freelancer dashboards show mutually distinct areas matching their roles (verified in 3 sessions).
- **S-2 UNVERIFIED (needs mutation approval):** Freelancer “My services” lists 21 services = entire public catalog, each row with Edit/Delete. If the audited freelancer owns only a subset, Edit/Delete visibility would be an ownership-display flaw; if the account owns all seeded services, behavior is correct. Server-side enforcement on save/delete could not be tested without writes. **Recommend approval-scoped test:** attempt edit-save on a known foreign service with a throwaway listing and expect 403.
- **S-3 INFO:** App uses BFF/server-side API calls (browser-direct cross-origin fetch to the API fails), so API authorization was verified through BFF-backed page data + guard pages rather than raw fetches. No token/cookie values were inspected or recorded.
- **S-4 INFO:** No profile-editing surface exists for any role (identity read-only by design per UI copy) — reduces account-takeover-via-profile-settings surface; account changes require support/admin process (not in UI).
- No credentials, tokens, cookies, or other users' private data were exposed in this audit; account data observed belonged only to the three authorized sessions (admin aggregate counts only).

## 10. Production mutations intentionally not performed

Booking submission; cart add/checkout; product order creation; project creation/publish; proposal submission; contract creation/acceptance; order acceptance/fulfillment/completion; appointment booking/confirmation; seller/provider/business registration; verification application; availability saves; service create/edit/delete; category deletion; review/report/dispute submissions; messages sent; notifications marked read/deleted; payout requests (all three recipient types); refund requests/completions; chargeback recording/resolution; reconciliation run; admin approvals/rejections/suspensions; role changes; file uploads; payment initiation (impossible: provider=none); sign-outs were the only state changes (session-local, reversible by sign-in).

## 11. Exact user approvals required to finish blocked workflows

1. **Controlled write-path E2E on production** (separate approval per workflow): submit one service booking (customer→freelancer accept→complete→review); create one draft product (requires enabling seller capability on a freelancer account) → order → fulfill; register one appointment provider → book/confirm/complete; publish one project → proposal → accept → contract → order completion.
2. **S-2 ownership test:** approve one edit-save attempt on a foreign-owned service (expect 403) and one on own service (expect success + admin re-review), using throwaway listings.
3. **Finance E2E:** requires first enabling a payment provider in production (Stripe live-readiness is a separate project — 15E.0 was sandbox-only) — then one BDT checkout → webhook settlement → fee/hold verification → payout request/approval → refund → dispute/chargeback drills. Do not do this on the current production accounts without a dedicated test-data plan.
4. **Reconciliation run** approval (creates run record) if admin finance verification is wanted pre-provider.
5. **Data cleanup decision:** remove/replace seeded demo listings currently customer-visible in production (21 services).

## 12. Recommended fixes (priority order)

1. **P1 — Production data hygiene:** remove or clearly quarantine seeded demo services (BDT 3.27 gibberish listing, `__probe__` category) from the public catalog.
2. **P2 — Verify & fix freelancer services ownership scoping (S-2)** with the approved test in §11.2; scope list API to owner or hide foreign Edit/Delete.
3. **P2 — Payments remain disabled in prod by design;** keep `provider=none` until Stripe live readiness is a separately approved project (15E.0 staging prep is local-only, unpushed).
4. **P3 — F-1:** point freelancer Disputes nav to a freelancer-appropriate view or hide it for roles without access.
5. **P3 — F-2/F-4:** hide “Join” CTA when authenticated; stop capability-probe 404 noise (return 200/null capability payloads or gate probes).
6. **P3 — Profile editing absent:** if self-service account changes are a product requirement, build them deliberately (currently support/admin-only by design).

## 13. Recommended fixes — evidence index

UI-tested: every page in §4–§6 (3 sessions, ~45 routes). API-tested: health/provider-status probes; availability slot GET via UI; BFF-backed page data for all lists. Code-inspected only where noted (guards/dedupe paths from prior phases; no source changes made). NOT TESTED: all mutations (§10), responsive viewports, raw cross-origin API authz (BFF architecture), Stripe (not configured in prod).

## 14. Production non-interference evidence

- Read-only GETs and page views only; final probes identical to baseline (`provider=none`, health ok); all three sessions signed out; audit tab closed; console capture stopped.
- No deploys, pushes, env changes, DB writes, or financial operations. The only writes in the environment during the audit window were the platform's normal session cookies (local to the browser, discarded on tab close).
- Git: documentation-only local commit (see `git log`); **not pushed** per instructions. Unrelated dirty/untracked files preserved (`apps/api/src/booking/booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt`).
