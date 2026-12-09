# Endpoint Authorization Matrix

**Date:** 2026-12-09  
**Basis:** static controller inspection + integration tests (not full runtime HTTP matrix).  
**Legend:** PASS = guard/role present in code or verified by tests; PARTIAL = code guard present but no dedicated negative runtime test; BLOCKED = not runtime-verified.

## Controller summary (static)

| Controller | Base | Routes | JWT guard | Roles | Notes |
|---|---|---:|---:|---:|---|
| admin-audit | /admin/audit-logs | 4 | Yes | Yes | Admin-only |
| appointments | (mixed) | 28 | Yes | Yes | Public browse endpoints may exist; provider/customer/admin split in code |
| auth | /auth | 5 | Partial | No | register/login/refresh/logout public; `/me` guarded |
| booking | (mixed) | 13 | Yes | Yes | Customer/freelancer role checks |
| chat | /conversations | 9 | Yes | No | Auth required; ownership in service/tests |
| commerce | (mixed) | 20 | Yes | Yes | Seller register guarded FREELANCER/ADMIN |
| contracts | /contracts | 8 | Yes | Yes | Role/ownership checks |
| disputes | /disputes | 5 | Yes | Yes | |
| health/liveness | /health | 1 | No | No | Public by design |
| health/readiness | /health/ready | 1 | No | No | Public by design |
| local-marketplace | (mixed) | 25 | Yes | Yes | Admin/public/member split |
| marketplace/admin-categories | /admin/categories | 2 | Yes | Yes | Admin-only |
| marketplace/admin-services | /admin/services | 3 | Yes | Yes | Admin-only |
| marketplace/categories | /categories | 2 | No | No | Public read by design |
| marketplace/services | /services | 6 | Yes | Yes | public read + guarded writes |
| notifications | /notifications | 5 | Yes | No | Auth required; user-scoped |
| orders | /orders | 8 | Yes | Yes | |
| payments | /payments | 21 | Yes | Yes | provider-status public (non-secret); others guarded; webhooks signature-verified |
| payouts | /payouts | 11 | Yes | Yes | |
| projects | (mixed) | 17 | Yes | Yes | |
| provider-verification | /provider-verification | 6 | Yes | Yes | |
| realtime | /realtime | 1 | Yes | No | Auth required socket ticket |
| reconciliation | /admin/reconciliation | 4 | Yes | Yes | Admin-only |
| reports | /reports | 5 | Yes | Yes | |
| reviews | /reviews | 6 | Yes | Yes | |

## High-risk endpoint checks

| Area | Expected | Evidence | Status |
|---|---|---|---|
| Admin audit/categories/services/reconciliation/payments admin | ADMIN only | `@Roles(UserRole.ADMIN)` + guards in controllers | PASS (static) |
| Seller registration | FREELANCER/ADMIN only | `commerce.controller.ts` register guarded | PASS (static) |
| Provider registration | FREELANCER/ADMIN only | `appointments.controller.ts` register guarded | PASS (static) |
| Payment webhooks/IPN | Signature/verification required; no auth token trust | `payment-webhook-hardening` 7/7 PASS, `payment-callback-ipn` 5/5 PASS | PASS |
| Booking ownership | owner/freelancer/admin rules | `booking.integration.test.mjs` PASS (9 tests) | PASS (integration) |
| Chat conversation ownership | participants only | `chat-notifications.integration.test.mjs` PASS | PASS (integration) |
| Product order/payment ownership | owner/admin rules | product/payment integration tests PASS | PASS (integration) |
| IDOR full HTTP matrix | every resource endpoint negative-tested | partial: service-level + HTTP-level subset (6 HTTP cases) | PARTIAL |
| HTTP 401 protected endpoints | unauth required | http-authorization.integration.test.mjs PASS | PASS |
| HTTP 403 admin endpoints (customer) | ADMIN only | http-authorization.integration.test.mjs PASS | PASS |
| HTTP cross-user notification mark-read | owner only | http-authorization.integration.test.mjs PASS + DB unchanged | PASS |
| HTTP cross-user payment initiation | owner/admin only | http-authorization.integration.test.mjs PASS + no DB mutation | PASS |

## Gaps
- No endpoint-by-endpoint 401/403 runtime matrix generated.
- No automated CSRF/cookie/CORS/rate-limit tests.
- Need negative tests for admin endpoints with CUSTOMER/FREELANCER tokens (HTTP-level).
- Need ownership negative tests for orders/contracts/disputes/payouts/notifications/files.