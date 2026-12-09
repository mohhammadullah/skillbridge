# IDOR / Security Audit Report

**Date:** 2026-12-09  
**Type:** static code audit + existing integration evidence (partial).  
**No production mutation. No secrets exposed.**

## Executive result
- **Critical exploitable IDOR found in code:** none confirmed.
- **Confidence:** PARTIAL (not a full runtime HTTP penetration test).

## Evidence reviewed
- Controller guards/roles scan (25 controllers).
- Services/tests for ownership-sensitive domains: booking, chat, product orders, payments, appointments, projects/proposals, reviews/reports/disputes, payouts, refunds, reconciliation.
- Full API integration suite: **24/24 PASS** (isolated DB, 2026-12-09), includes `authorization-idor.integration.test.mjs` and `http-authorization.integration.test.mjs`.
- HTTP-level negative test (in-process NestJS app + real HTTP fetch, isolated DB): 9/9 PASS. Verified 401 on protected endpoints incl. /auth/me,/notifications,/payments/mine,/admin/audit-logs,/payouts/admin/list,/orders/me,/contracts/me,/reports/me,/disputes/me. 403 for CUSTOMER on admin endpoints (/admin/audit-logs,/admin/reconciliation/runs,/payments/admin/summary,/reports/admin,/reviews/admin). Owner 200 for /auth/me and /notifications. Cross-user PATCH /notifications/:id/read denied and DB unchanged. Admin 200 / customer 403 for /admin/audit-logs. Wrong-customer POST /payments/orders/:id/initiate denied and no wrong-customer payment row created. Cross-user GET/PATCH cancel on /orders/:id and /contracts/:id denied and DB status unchanged. Admin reports list 200 for admin / 403 for customer.
- New negative test (service-level, isolated DB): notifications cross-user markRead blocked (403) + no mutation; payouts cross-user cancelOwn blocked (403) + no mutation; owner cancel allowed; payment initiation for another user's order blocked + no payment row created; admin audit list works for admin context (service lacks role arg).
- Payment security suites: webhook hardening 7/7 PASS; callback/IPN 5/5 PASS.

## Areas checked

| Area | Control observed | Evidence | Status |
|---|---|---|---|
| Auth session (`/auth/me`) | JWT guard | auth controller | PASS (static) |
| Booking | role + ownership checks in service; integration covers unauthorized access | booking integration PASS | PASS |
| Conversation/messages | participant-scoped queries/checks | chat-notifications PASS | PASS |
| Product orders | customer ownership/admin checks | product-commerce/payment-product-order PASS | PASS |
| Payments | ownership + server-side amount + idempotency + webhook signature | payment suites PASS | PASS |
| Appointments | provider/customer ownership checks | appointment/payment-appointment PASS | PASS |
| Projects/proposals | owner/freelancer rules | project-proposal PASS | PASS |
| Reviews/reports/disputes | eligibility/ownership/moderation rules | review/report/dispute PASS | PASS |
| Payouts/refunds/reconciliation | admin/owner checks | payout/refund-earning/reconciliation PASS | PASS |
| Admin endpoints | `JwtAuthGuard + RolesGuard + @Roles(ADMIN)` | static scan | PASS (static) |
| Public endpoints | only health/categories + explicit auth public routes + provider-status (non-secret) | static scan | PASS (reviewed) |

## CSRF/Cookie/CORS (code-inspected, partial)
- API CORS configured in `apps/api/src/main.ts` with allowlist from `CORS_ORIGIN` (split list). `credentials` option not set in API CORS config; BFF/cookie architecture needs web-side verification.
- No helmet/csrf middleware visible in API main.ts. Cookie auth is handled via web BFF (per project architecture); CSRF protections must be verified in web BFF routes.
- Rate limiting, upload validation, mass-assignment: NOT TESTED.

## Not fully tested / gaps
- Runtime 401/403 matrix for every endpoint is still incomplete. HTTP-level coverage expanded (auth, notifications, payments, admin audit/reconciliation/payments summary, payouts admin list, orders/contracts read+cancel cross-user, reports admin list, disputes/reports 401). Remaining: disputes/reports/reviews detail+mutation cross-user HTTP, profile updates, seller/provider/admin mutations, nested ID tampering, body owner-field tampering, file URLs.
- Cross-tenant IDOR attempts still needed for: contracts, orders (all endpoints), local-business member actions, file/image URLs, admin detail endpoints, profile updates, reviews/reports/disputes full HTTP surface.
- Defense-in-depth gap: `AdminAuditService.list` and `PayoutsService.adminList` do not enforce role at service layer (controllers do enforce ADMIN). Low risk if controllers remain guarded; consider adding service-level role checks.
- Rate limiting / brute-force protection.
- CSRF/session-cookie hardening (SameSite/Secure/Domain/path) review in deployed config.
- CORS allowed origins verification.
- File upload content-type/size/path traversal/malware scanning.
- Mass assignment / over-posting review on all DTOs.
- Privilege escalation via role/capability registration edge cases (runtime).

## Recommended next safe fixes/tests
1. Add HTTP negative tests: CUSTOMER/FREELANCER cannot call admin endpoints.
2. Add HTTP negative tests: user A cannot read/mutate user B resources (bookings/orders/appointments/contracts/messages/notifications/payouts/disputes).
3. Add rate-limit tests for auth and payment/webhook endpoints.
4. Verify cookie flags and CORS in staging/prod configs.
5. Run dependency audit and triage high/critical findings.