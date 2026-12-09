# Authenticated E2E Report

**Date:** 2026-12-09  
**Base:** `a7ff17a` (continued)  
**Status:** PARTIAL PASS

## Setup
- Synthetic local test users seeded via `apps/web/e2e/seed-test-users.mjs` (localhost DB only; refuses non-local DB). No credentials documented.
- Real browser login through `/login` UI using Playwright.

## Executed (PASS)
- Command: `pnpm exec playwright test e2e/auth.spec.ts --reporter=line` — **5/5 PASS** (29.6s)
- Full Playwright suite: **19/19 PASS** (smoke + auth)

| Scenario | Result | Evidence |
|---|---|---|
| CUSTOMER login -> dashboard redirect -> role shown -> public nav shows Dashboard (no guest CTAs) -> refresh keeps session -> logout -> guest CTAs restored | PASS | Playwright |
| FREELANCER (no capabilities) login -> onboarding links visible (Become a Seller, Provider setup) -> management links hidden (My Products, Seller Orders) | PASS | Playwright |
| FREELANCER with Seller capability -> seller management links visible (My Products, Seller Orders) -> onboarding hidden | PASS | Playwright |
| FREELANCER with Provider capability -> Appointment Services visible, Provider setup hidden | PASS | Playwright |
| ADMIN login -> /dashboard/admin loads Admin workspace -> /dashboard/admin/payments loads | PASS | Playwright |

## Not executed / blocked
- Customer booking/order/appointment/project/payment end-to-end mutations: NOT RUN.
- Freelancer service/proposal/contract/availability workflows: NOT RUN.
- Seller product/order/earnings CRUD flows: NOT RUN.
- Provider service/availability/appointment management flows: NOT RUN.
- Admin mutation actions (approve/reject/refund/payout etc.): NOT RUN (read-only safety).
- Cross-role unauthorized direct-URL dashboard API side effects: PARTIAL (API HTTP auth tests cover some; UI-level role blocking not fully exercised).
- Logout for every role: only customer flow explicitly tested. 

## Notes
- Initial failures were due to hydration timing and selector mismatch; tests fixed to match actual UI labels. No product auth bug found.