# QA Acceptance Matrix

**Status:** Evidence-based baseline  
**Date:** 2026-12-09

## 1. Test environments
- **Local isolated integration DB:** localhost Postgres (confirmed), per-test schema create/migrate/drop. SAFE for automated integration tests.
- **Local browser QA:** localhost:3001/4000 when running. Requires known test credentials.
- **Production:** read-only smoke/role checks only unless explicitly authorized and safe. No mutating/financial actions.

## 2. Role-based smoke matrix

| Area | Guest | Customer | Freelancer | Seller cap | Provider cap | Admin |
|---|---|---|---|---|---|---|
| Public pages load | PASS (sampled) | PASS | PASS | N/A | N/A | PASS |
| Login/logout | PASS page | PASS live | PASS live | N/A | N/A | PASS live |
| Dashboard access | Redirect/guard | PASS | PASS | PASS when profile | PASS when profile | PASS |
| Seller/provider onboarding visibility | N/A | No (denied/hidden) | PASS when missing | N/A | N/A | Access allowed by role |
| Admin pages | Denied/guard | Denied | Denied | Denied | Denied | PASS (sampled) |
| Unauthorized API access | 401/403 expected | 403 expected | 403 expected | 403 expected | 403 expected | Allowed |

## 3. Workflow acceptance

| Workflow | Acceptance criteria | Evidence | Status |
|---|---|---|---|
| Booking lifecycle | create/accept/reject/cancel/complete; overlap blocked; invalid transition blocked; ownership enforced | `booking.integration.test.mjs` 9/9 PASS | PASS (automated) |
| Product commerce/order | cart/order/ownership/status/validation | `product-commerce.integration.test.mjs` PASS | PASS |
| Appointment booking | service/availability/booking transitions/conflicts | `appointment-booking.integration.test.mjs` PASS | PASS |
| Project/proposal | create/publish/propose/accept/reject/withdraw | `project-proposal.integration.test.mjs` PASS | PASS |
| Messaging/notifications | participants only, unread/read/notifications | `chat-notifications.integration.test.mjs` PASS | PASS |
| Reviews | eligible only, duplicate prevented, moderation rules | `review.integration.test.mjs` PASS | PASS |
| Reports/disputes | create/moderate/status rules | report/dispute tests PASS | PASS |
| Payments/webhooks | idempotency, signature verification, invalid callbacks rejected | payment suites PASS | PASS (automated) |
| Refund/payout/reconciliation | guarded transitions, admin auth, ledger/summary consistency | refund-earning/payout/reconciliation/finance-summary PASS | PASS |
| Provider verification | submit/review/status | provider-verification PASS | PASS |
| Local marketplace/business | listing/inquiry/member/invitation flows | local-marketplace/business-team PASS | PASS |
| Admin audit | audit log creation/query | admin-audit PASS | PASS |

## 4. Security tests (required)

| Test | Status |
|---|---|
| Role guard enforcement on admin endpoints | PARTIAL PASS |
| Seller/provider registration role enforcement | PASS (code) / runtime POST BLOCKED |
| IDOR/object ownership checks (all resources) | PARTIAL (integration coverage exists; full audit not done) |
| Webhook signature verification | PASS (automated) |
| Payment idempotency/duplicate callbacks | PASS (automated) |
| Rate limiting/auth abuse | PARTIAL (not fully audited) |
| CORS/cookie/session security | NOT TESTED |
| XSS/file upload validation | NOT TESTED |

## 5. UI/responsive/browser

| Test | Status |
|---|---|
| Public route smoke (live) | PASS |
| Authenticated role nav/access (live read-only) | PASS (Customer/Freelancer/Admin sampled) |
| Console/network error capture (sampled) | PASS (only expected 404 test route) |
| 1440/768/390/360 viewport automation | NOT TESTED |
| Mutating UI E2E (safe isolated) | BLOCKED (local creds/session) |
| Mutating UI E2E (production) | BLOCKED (safety) |

## 6. Release gates (must pass before go-live)
- All builds/typechecks/lints pass.
- Integration suite passes on isolated DB.
- Auth/role/ownership tests pass for critical resources.
- Payment sandbox E2E passes (initiate/callback/IPN/success/fail/cancel/idempotency/refund path as applicable).
- No P0/P1 security or money-integrity defects.
- Deployment commit SHA confirmed on Vercel/Render.