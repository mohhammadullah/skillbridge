# SkillBridge — Feature Gap Matrix

Baseline: production audit `docs/final/MAIN_WEBSITE_COMPLETE_USER_WORKFLOW_E2E_REPORT.md` (`46ce760` fixes, `362c771` report) + code re-inspection 2026-12-10.
Status vocabulary: **Verified** (browser-tested on main) · **Implemented** (works, code + prior evidence, not re-clicked this pass) · **Partial** (backend or UI only / placeholder) · **Missing** (neither) · **Fixed** (was FAIL in audit, fixed in `46ce760`, re-verified).

## 1. The 8 audited gaps — current classification

| # | Gap | Classification | Evidence today | Roadmap |
|---|---|---|---|---|
| 1 | Session refresh-token race | **Fixed (deployed to production 2026-12-10)** | `2bccf6b`: family-scoped rotation + 60s previous-token grace (`auth.service.ts`), single-flight + retry in `lib/auth/server.ts`; staging probe 5/5 + browser burst 12/12; prod burst/two-tab/logout verified post-deploy, reconciliation 0 findings | AUTH-01 (P0) — closed; see Phase 1 report |
| 2 | Seller product detail/edit | **Partial — UI placeholder** | `seller/products/[productId]/page.tsx` placeholder; backend PATCH + BFF exist | SELL-01 |
| 3 | Seller order detail | **Partial — UI placeholder** | `seller/orders/[orderId]/page.tsx` placeholder; list actions work | SELL-02 |
| 4 | Freelancer proposal detail | **Partial — UI placeholder** | `freelancer/proposals/[proposalId]/page.tsx` placeholder; list + withdraw path exists | FREE-01 |
| 5 | Booking-start chat | **Partial — backend only** | `chat.controller.ts:42` endpoint exists; zero web BFF/UI references (grep-verified) | COMM-01 |
| 6 | Product-order cancel (customer) | **Partial — backend only** | Commerce cancel endpoint exists; no button in customer product-order pages (grep-verified) | CUST-01 |
| 7 | Product reviews | **Missing** | No product-order source in reviews service/DTOs; no UI | REV-01 |
| 8 | Profile editing | **Missing** | Read-only profile page; no PATCH endpoint in auth controller | CUST-02 |

## 2. Customer features

| Feature | Status | Notes / Roadmap |
|---|---|---|
| Registration, login, logout | Verified | Session race is AUTH-01 |
| Profile edit (name) | Missing | CUST-02 |
| Password change / email change | Missing | No endpoints found; include in CUST-02 design (email change needs verification flow — policy decision) |
| Service discovery (search/filter/sort) | Implemented (Verified search; filters CODE-VERIFIED) | DSC-01 depth |
| Service detail + slots + book | Verified | Duplicate-slot prevention verified |
| Booking reschedule (service bookings) | Missing | No endpoint/UI found for service-booking reschedule (appointment reschedule = APPT-01) |
| Booking cancel/reject tracking/review | Verified | — |
| Booking chat start | Partial (Gap 5) | COMM-01 |
| Orders (contract) pay/start/submit/revision/complete/cancel | Verified | Cancel button exists on order detail |
| Product cart qty update/remove | Fixed | Was FAIL, controls added in `46ce760` |
| Product checkout/pay/track | Verified | — |
| Product-order cancel | Partial (Gap 6) | CUST-01 |
| Product reviews | Missing (Gap 7) | REV-01 |
| Appointments book/cancel/pay | Verified | — |
| Appointment reschedule | Partial (backend only) | APPT-01 |
| Projects publish/manage proposals | Verified | — |
| Contracts view/accept | Verified | — |
| Messaging (order conversations) | Verified | COMM-02 grouping next |
| Notifications in-app | Verified | Email channel missing (COMM-04) |
| Reviews (order/booking) | Verified | REV-02 verified-badge polish |
| Reports | Verified | — |
| Disputes | Verified | Transition-aware UI polish (ADM-04) |
| Refund requests | Verified | Manual completion intentionally unexecuted in audit |
| Payment history | Verified | TEST badges present post-fix |
| Invoices | Missing | ADM-03 |
| Favorites/saved | Missing | LOC-02 |
| Saved searches/alerts | Missing | DSC-01 |

## 3. Freelancer features

| Feature | Status | Notes / Roadmap |
|---|---|---|
| Service CRUD + moderation cycle | Verified | Edit resubmits to pending (by design — consider draft-save UX in FREE-02 era) |
| Service image upload | Missing | URL-only (FREE-05) |
| Availability weekly + exceptions | Verified | Delete UI fixed & verified |
| Bookings accept/reject/complete | Verified | Freelancer-cancel CODE-VERIFIED |
| Seller activation | Implemented (already active on owner acct) | Activation form exists |
| Product create/publish/archive | Verified | Edit missing (SELL-01) |
| Product stock management | Partial | Stock set at create; no stock editor (SELL-01 covers) |
| Seller orders fulfillment | Verified | Detail page missing (SELL-02) |
| Appointment provider services | Partial | Create/activate/deactivate verified; edit UI missing (FREE-02) |
| Provider availability weekly | Verified | Overrides/blocked periods UI missing (FREE-03) |
| Appointments confirm/complete | Verified | Reject/no-show CODE-VERIFIED |
| Verification submit | Verified | Badge display = FREE-06/VER-01 |
| Proposals list/submit/withdraw | Verified (submit/list); withdraw CODE-VERIFIED | Detail missing (FREE-01) |
| Contracts (manual draft/send) | Verified | — |
| Orders start/submit | Verified | — |
| Earnings/payouts | Verified | Guardrails tested; analytics = SELL-03 |
| Public portfolio/profile page | Partial | Reviews page exists; no rich public profile (FREE-06) |
| Location/service-area editor | Missing | LOC-01 |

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
| Verifications queue | Verified (inspect) | Approve loop = VER-01 |
| Local businesses moderation | Verified | Hours/inquiry ops UI missing (FREE-04) |
| Reconciliation | Verified | 0 findings; testMode summary present |
| Audit logs | Verified | Attribution spot-verified |
| User management | Missing | No admin users page/endpoints found (ADM-01) |
| Platform configuration UI | Missing | Env-driven only (documented in deployment guides) |
| Financial analytics | Missing | ADM-02 |

## 5. Cross-cutting

| Area | Status | Notes / Roadmap |
|---|---|---|
| Email notifications | Missing | COMM-04 (no mailer in code) |
| File attachments (chat/deliveries) | Missing | COMM-03 depends FREE-05 |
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
