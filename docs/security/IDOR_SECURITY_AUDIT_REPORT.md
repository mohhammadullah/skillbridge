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
- Full API integration suite: **22/22 PASS** (isolated DB, 2026-12-09).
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

## Not fully tested / gaps
- Runtime 401/403 matrix for every endpoint (HTTP).
- Cross-tenant IDOR attempts for notifications, contracts, orders, local-business member actions, file/image URLs, admin detail endpoints.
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