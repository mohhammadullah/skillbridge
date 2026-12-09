# Gap Analysis & Roadmap

**Status:** Evidence-based  
**Date:** 2026-12-09

## 1. Summary
SkillBridge has broad feature coverage (79 web routes, 25 API controllers, 70 Prisma models, 22/22 integration tests passing). Main gaps are production payment configuration/verification, complete mutating E2E evidence, some missing product surfaces (password reset, payouts UI, admin user/role management), and full security/viewport audit.

## 2. Keep / Fix / Complete / Add / Move / Merge / Remove / Review

| Item | Category | Evidence | Priority |
|---|---|---|---|
| Role/profile-capability model (Seller/Provider as profiles) | KEEP | schema + guards + dashboard | P0 |
| Server-side guards for admin/sensitive endpoints | KEEP/FIX | controllers/guards; complete full audit | P0 |
| Payment idempotency/webhook signature handling | KEEP | payment tests PASS | P0 |
| SSLCommerz production/sandbox configuration verification | FIX/BLOCKED | provider-status configured=false | P0 |
| Password reset/forgot password | ADD | no routes/endpoints found | P1 |
| Full IDOR audit across all resources | FIX/COMPLETE | partial coverage | P0 |
| Seller/provider onboarding + capability-gated nav | KEEP | implemented | P1 |
| Customer dashboard IA grouping/naming cleanup | MOVE/MERGE | mixed orders/contracts/bookings labels | P2 |
| Duplicate/confusing nav labels (Disputes/Earnings/Admin sections) | MERGE | dashboard shell | P2 |
| Admin user/role management UI | ADD/REVIEW | not found | P2 |
| Admin payouts management UI | ADD | payout API exists, no admin UI found | P2 |
| Provider calendar/upcoming/completed views | ADD | basic pages exist | P3 |
| Seller inventory/store settings/refund UI | COMPLETE | partial | P2 |
| Portfolio/rich freelancer profile | ADD/REVIEW | limited | P3 |
| Project payment/milestone/escrow model | REVIEW | not evidenced | P1 |
| Email verification/MFA | REVIEW/ADD | not evidenced | P2 |
| Full responsive/a11y/SEO audit | COMPLETE | partial | P2 |
| Frontend automated tests | ADD | no web test runner | P2 |
| Public legal pages content finalization | COMPLETE | draft terms/privacy | P3 |
| Remove dead/unused routes/components | REVIEW | needs dependency proof | P3 |

## 3. Broken/incomplete (evidence-based)
- **Production payments not configured** (provider none) — blocks real/sandbox checkout E2E.
- **Mutating live E2E not executed** — safety/intent/environment constraints.
- **Local mutating browser E2E blocked** by unavailable local test credentials in session.
- **No password reset flow**.
- **No confirmed Vercel/Render deployed commit SHA** via dashboard access.
- **Viewport automation (360/390/768/1440)** not executed in latest pass.

## 4. Redundant/possibly unnecessary
- Multiple dashboard entry labels overlap (Customer/Freelancer/Admin plus overview) — keep but simplify grouping.
- Shared disputes route under customer path used by multiple roles (`/dashboard/customer/disputes`) — MOVE/RENAME to shared path later (careful with links).
- "My Business" / local business features are useful but should be clearly separated from freelancer service/seller/provider capabilities.

## 5. Prioritized roadmap

### P0 (security/data/money correctness)
1. Confirm/lock auth guards and ownership checks for all controllers (endpoint audit + tests).
2. Configure/verify SSLCommerz sandbox in non-production; run full payment E2E (initiate, success, fail, cancel, IPN, idempotency, refund path).
3. Confirm production envs/secrets and deployed commit SHA on Vercel/Render.
4. Add missing negative authz tests (IDOR/cross-role).

### P1 (core workflows)
1. Complete booking→payment→earning lifecycle verification by role.
2. Complete product order lifecycle (cart→checkout→payment→seller fulfillment→earnings).
3. Complete appointment lifecycle (request→confirm/reschedule/cancel/complete→payment).
4. Add password reset flow (if approved).
5. Decide project payment model (direct/milestone/escrow) before implementation.

### P2 (finance/admin/UX)
1. Add admin payouts UI and user/role management (if required).
2. Improve dashboard IA grouping and naming (shared disputes route, finance sections).
3. Add frontend tests and responsive automation.
4. Complete seller/provider settings, inventory, refund visibility.

### P3 (polish)
1. Calendar/analytics enhancements.
2. SEO/accessibility hardening.
3. Legal content finalization.
4. Cleanup dead code after dependency proof.

## 6. Implementation planning template (per task)
- Files/modules:
- Backend:
- Frontend:
- DB/migration: none unless proven necessary
- Tests:
- Risk:
- Acceptance criteria: