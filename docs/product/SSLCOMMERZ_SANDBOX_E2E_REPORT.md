# SSLCommerz Sandbox E2E Report

**Date:** 2026-12-09  
**Scope:** Local isolated sandbox E2E attempt (preflight).  
**Result:** **BLOCKED** before checkout.

## Preflight

| Check | Result | Evidence |
|---|---|---|
| Local API SSLCommerz configured | PASS | Prior verified local response: `{"provider":"sslcommerz","configured":true,"platformFeeBps":0}` (after local env fix). |
| `SSLCOMMERZ_IS_LIVE=false` (sandbox) | PASS | Presence-only local env check; code selects sandbox base URL when not live. |
| Sandbox credentials loaded | PASS (presence only) | Store ID/password present/non-empty in local loaded env (values not shown). |
| Sandbox gateway URL (code) | PASS | Code uses `https://sandbox.sslcommerz.com` when not live. |
| Success/Fail/Cancel/IPN URLs present | PASS (presence only) | All four present/non-empty in local env. |
| Callback/IPN URLs are local-isolated | **FAIL (blocker)** | All four are present as `https://` non-local URLs (hostname redacted; not localhost/127.0.0.1). |
| No production endpoints involved | **FAIL/BLOCKED** | Non-local callback/IPN URLs may target production/public deployment endpoints; cannot guarantee isolation. |
| Isolated test DB | PASS | Local DB is `localhost:5432` (confirmed earlier). |
| Production DB involved | PASS (not involved) | Local DB only. |

## Stop condition
Real SSLCommerz sandbox checkout was **not initiated** because callback/IPN URLs are non-local and could route gateway callbacks to a non-local (possibly production) environment. This violates the required isolation rule: "Confirm no production endpoints or databases are involved" / "Never test against production".

## Tests not executed (blocked)

| Test | Result |
|---|---|
| Checkout session creation (real sandbox gateway) | BLOCKED |
| Gateway response/transaction reference | BLOCKED |
| Server-side amount/currency verification via live sandbox checkout | BLOCKED |
| Successful payment callback | BLOCKED |
| Failed payment callback | BLOCKED |
| Cancelled payment callback | BLOCKED |
| Invalid callback/signature rejection (gateway E2E) | BLOCKED (code/integration tests already PASS) |
| Duplicate callback/IPN idempotency (gateway E2E) | BLOCKED (integration tests PASS) |
| Service booking payment E2E | BLOCKED |
| Product order payment E2E | BLOCKED |
| Appointment payment E2E | BLOCKED |
| Refund sandbox E2E | BLOCKED |
| Reconciliation/earnings via real gateway | BLOCKED |

## Existing automated evidence (safe, isolated)
These do **not** replace real gateway sandbox E2E, but confirm logic:
- `payment-callback-ipn.integration.test.mjs` PASS
- `payment-webhook-hardening.integration.test.mjs` PASS
- `payment.integration.test.mjs` PASS
- `payment-product-order.integration.test.mjs` PASS
- `payment-appointment.integration.test.mjs` PASS
- `refund-earning.integration.test.mjs` PASS
- `payout.integration.test.mjs` PASS
- `reconciliation.integration.test.mjs` PASS

## Required to unblock
1. Provide a sandbox-safe callback/IPN strategy that does not hit production (e.g. local tunnel/public dev URL mapped to local API, or a dedicated staging environment with sandbox config).
2. Confirm those URLs are set in local/staging env (without exposing secrets) and are not production.
3. Re-run preflight, then execute sandbox checkout/callback/idempotency/refund tests in isolated environment.

## Safety
- No checkout initiated. No payments created. No real money. No production DB/config changed. No secrets exposed. `.env` not committed.