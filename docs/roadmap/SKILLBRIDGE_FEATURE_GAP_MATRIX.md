# SkillBridge — Feature Gap Matrix

Baseline: production audit `docs/final/MAIN_WEBSITE_COMPLETE_USER_WORKFLOW_E2E_REPORT.md` (`46ce760` fixes, `362c771` report) + code re-inspection 2026-12-10.
Status vocabulary: **Verified** (browser-tested on main) · **Implemented** (works, code + prior evidence, not re-clicked this pass) · **Partial** (backend or UI only / placeholder) · **Missing** (neither) · **Fixed** (was FAIL in audit, fixed in `46ce760`, re-verified).

## 1. The 8 audited gaps — current classification

| # | Gap | Classification | Evidence today | Roadmap |
|---|---|---|---|---|
| 1 | Session refresh-token race | **Fixed (deployed to production 2026-12-10)** | `2bccf6b`: family-scoped rotation + 60s previous-token grace (`auth.service.ts`), single-flight + retry in `lib/auth/server.ts`; staging probe 5/5 + browser burst 12/12; prod burst/two-tab/logout verified post-deploy, reconciliation 0 findings | AUTH-01 (P0) — closed; see Phase 1 report |
| 2 | Seller product detail/edit | **Implemented (prod deployed 2026-12-10)** | Real detail/edit page (`8963f70`): `GET seller/products/:id` added (own-check), form mirrors create, publish/archive retained; staging-verified stock edit | SELL-01 |
| 3 | Seller order detail | **Implemented (prod deployed 2026-12-10)** | Real detail page reusing party-checked `GET product-orders/:id`; items/buyer/shipping/tracking + status actions; staging-verified | SELL-02 |
| 4 | Freelancer proposal detail | **Implemented (prod deployed 2026-12-10)** | Real detail page (`GET proposals/:id` party-checked added); withdraw retained; staging-verified | FREE-01 |
| 5 | Booking-start chat | **Implemented (prod deployed 2026-12-10)** | BFF `POST /api/conversations/booking/[bookingId]` + Message buttons on both booking lists and detail; staging-verified end-to-end message | COMM-01 |
| 6 | Product-order cancel (customer) | **Implemented (prod deployed 2026-12-10)** | Cancel button on customer product-order detail (unpaid states), confirm dialog, stock-restore messaging; staging-verified | CUST-01 |
| 7 | Product reviews | **Implemented on staging (prod pending approval)** | `fe38dbb`: `productOrderId` source + exactly-one-of-three CHECK; DELIVERED-gated create, product list by order, seller aggregate | REV-01 |
| 8 | Profile editing | **Implemented (prod deployed 2026-12-10)** | `PATCH /api/auth/me` (name only, trimmed 1–100) + editable profile form; email/role changes deliberately deferred; staging-verified change+revert | CUST-02 |

## 2. Customer features

| Feature | Status | Notes / Roadmap |
|---|---|---|
| Registration, login, logout | Verified | Session race is AUTH-01 |
| Profile edit (name) | Implemented (prod deployed) | CUST-02; email/role still deferred |
| Password change / email change | Missing | No endpoints found; include in CUST-02 design (email change needs verification flow — policy decision) |
| Service discovery (search/filter/sort) | Implemented (Verified search; filters CODE-VERIFIED) | DSC-01 depth |
| Service detail + slots + book | Verified | Duplicate-slot prevention verified |
| Booking reschedule (service bookings) | Missing | No endpoint/UI found for service-booking reschedule (appointment reschedule = APPT-01) |
| Booking cancel/reject tracking/review | Verified | — |
| Booking chat start | Implemented (prod deployed) | COMM-01: BFF + Message buttons (lists + detail); staging + prod verified |
| Orders (contract) pay/start/submit/revision/complete/cancel | Verified | Cancel button exists on order detail |
| Product cart qty update/remove | Fixed | Was FAIL, controls added in `46ce760` |
| Product checkout/pay/track | Verified | — |
| Product-order cancel | Implemented (prod deployed) | CUST-01: detail-page cancel for unpaid orders; staging + prod verified |
| Product reviews | Implemented on staging (Gap 7) | REV-01 (`fe38dbb`); browser loop integration-proven, not clicked (no delivered synthetic order) |
| Appointments book/cancel/pay | Verified | — |
| Appointment reschedule | Implemented (prod deployed) | APPT-01: customer request panel + provider accept; full loop staging + prod verified |
| Projects publish/manage proposals | Verified | — |
| Contracts view/accept | Verified | — |
| Messaging (order conversations) | Verified | COMM-02 grouping next |
| Notifications in-app | Verified | Email channel missing (COMM-04) |
| Reviews (order/booking/product) | Verified; badges Implemented on staging | REV-02 (`fe38dbb`): `sourceKind` + verified-transaction badge on all three sources |
| Reports | Verified | — |
| Disputes | Verified | Transition-aware UI polish (ADM-04) |
| Refund requests | Verified | Manual completion intentionally unexecuted in audit |
| Payment history | Verified | TEST badges present post-fix |
| Invoices | Missing | ADM-03 |
| Favorites/saved | Implemented on staging | LOC-02 (`e4325c3`): toggle/list/remove, visibility-gated, Saved Items page + nav; browser-proven save/list/remove |
| Saved searches/alerts | Missing | DSC-01 |

## 3. Freelancer features

| Feature | Status | Notes / Roadmap |
|---|---|---|
| Service CRUD + moderation cycle | Verified | Edit resubmits to pending (by design — consider draft-save UX in FREE-02 era) |
| Service image upload | Implemented on staging | FREE-05 (`01289a4`): real upload endpoint + field on service/product/appointment/business forms; staging local-disk provider, prod needs S3 vars |
| Availability weekly + exceptions | Verified | Delete UI fixed & verified |
| Bookings accept/reject/complete | Verified | Freelancer-cancel CODE-VERIFIED |
| Seller activation | Implemented (already active on owner acct) | Activation form exists |
| Product create/publish/archive | Verified | Edit page added SELL-01 (staging) |
| Product stock management | Implemented (prod deployed) | Stock editor on product detail (SELL-01); staging + prod verified |
| Seller orders fulfillment | Verified | Detail page added SELL-02 (staging + prod verified) |
| Appointment provider services | Implemented on staging | FREE-02 (`01289a4`): full edit form incl. image upload; snapshot pricing protects existing bookings |
| Provider availability weekly | Implemented on staging | FREE-03: overrides + blocked-periods UI (same-date replace, timezone-aware); reschedule-accept revalidates |
| Appointments confirm/complete | Verified | Reject/no-show CODE-VERIFIED |
| Verification submit | Verified; workflow Implemented on staging | VER-01 (`78251fd`): stepper, NEEDS_INFORMATION resubmit prefill, locked states; badge display = FREE-06 |
| Proposals list/submit/withdraw | Verified (submit/list); withdraw CODE-VERIFIED | Detail page added FREE-01 (staging + prod verified) |
| Contracts (manual draft/send) | Verified | — |
| Orders start/submit | Verified | — |
| Earnings/payouts | Verified | Guardrails tested; analytics widgets added SELL-03 (staging: real/test split browser-verified with test purchase) |
| Public portfolio/profile page | Implemented on staging | FREE-06 (`01289a4`): `/providers/[id]` safe aggregate + portfolio gallery from approved service images; badge only on APPROVED verification |
| Location/service-area editor | Implemented on staging | LOC-01 (`bd6cd23`): `ServiceArea` + backfill, area editors on service/appointment forms, district/radius search, booking coverage checks |

## 4. Admin features

| Feature | Status | Notes / Roadmap |
|---|---|---|
| Overview | Verified | Test breakdown rendering pending (ADM-04/B12) |
| Service moderation | Verified | — |
| Categories list/counts | Fixed | `_count` DTO bug fixed & verified |
| Category create | Fixed | Form added & verified |
| Category edit (PATCH) | Missing | Backend has no PATCH (inventory-verified) |
| Category guarded delete | Verified (backend guard) | UI now disables non-empty |
| Disputes | Verified | Invalid-transition buttons remain (ADM-04) |
| Refunds (reject verified; manual-complete CODE-VERIFIED only) | Partial | Manual completion intentionally not executed in audits |
| Chargebacks | Partial | Queue/form exist (Verified inspect); create/resolve not executed this audit |
| Payouts queue | Partial | Queue renders; approve/paid actions not executed (no eligible real payouts exist — test funds excluded by design) |
| Expiry sweep UI | Missing | Endpoint exists, no BFF/UI (ADM-03) |
| Risk-hold release | Missing | SSLCommerz risk path has no resolution flow (FIN-02) |
| Reports moderation | Verified | — |
| Review moderation | Verified | — |
| Verifications queue | Verified (inspect); NEEDS_INFORMATION loop Implemented on staging | VER-01 resubmit loop integration-proven; admin browser click-through blocked (no staging admin credentials) |
| Local businesses moderation | Verified | Hours editor + inquiry inbox added FREE-04 (`01289a4`, staging); public hours render integration-verified (no ACTIVE business on staging) |
| Reconciliation | Verified | 0 findings; testMode summary present |
| Audit logs | Verified | Attribution spot-verified |
| User management | Missing | No admin users page/endpoints found (ADM-01) |
| Platform configuration UI | Missing | Env-driven only (documented in deployment guides) |
| Financial analytics | Missing | ADM-02 |

## 5. Cross-cutting

| Area | Status | Notes / Roadmap |
|---|---|---|
| Email notifications | Missing | COMM-04 (no mailer in code) |
| File attachments (chat/deliveries) | Missing | COMM-03: FREE-05 storage now implemented on staging; attachment model/UI still to build |
| Error tracking / uptime alerting | Missing | SEC-02 (no Sentry/alerting in code) |
| Backups/restore drill | Missing (evidence) | SEC-03 |
| SEO metadata/sitemap | Unknown — audit owed | DSC-02 (not inventoried in E2E audit) |
| Accessibility | Partial | Smoke report predates redesign; DSC-03 re-audit owed |
| Performance budgets | Missing | DSC-04 |
| Recommendations | Missing | DSC-05 (deterministic first; AI later) |
| AI features | Missing (planned) | See AI plan; no AI code/endpoints exist today |
| Live payments | Disabled by design | FIN-01 gate; never bundle with feature releases |

## 6. Fixed during the 2026-12-10 audit (for the record)

Payments-page crash on appointment payments · stale SSLCommerz copy · category `_count` + create form · order/appointment paid-state buttons · cart qty/remove controls · public BFF env normalization (9 routes) · availability-exception delete · seller/provider TEST labels · admin overview test exclusion. All in `46ce760`, deployed to staging then production and re-verified (payments page, categories, availability delete live-checked).
