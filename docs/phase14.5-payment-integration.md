# Phase 14.5 — Real Payment Integration & Finance Expansion (incremental safe slice)

## 1. Existing payment architecture audit
- Existing: `Payment` (unique `orderId`, required), `PaymentAttempt`, `Refund`, `WebhookEvent`, `LedgerEntry`, `FreelancerEarning`, `Payout`. Payment is coupled to contract/service `Order` only.
- Existing flow: customer/admin initiates order payment (`POST /api/payments/orders/:orderId/initiate`), provider creates attempt, webhook verifies and idempotently finalizes; earnings/ledger created on verified success.
- Existing SSLCommerz adapter was a skeleton (fake/disabled initiation, HMAC header assumption not aligned with official SSLCommerz v4 IPN/validation flow).
- `ProductOrder` and `AppointmentBooking` have no payment relation; no safe multi-source payment constraint existed.
- Existing tests: `apps/api/tests/payment.integration.test.mjs` (7 pass before/after) and provider unit spec.

## 2. Payment domain changes (this slice)
- **No schema migration in this slice** (to avoid risky partial multi-source migration without full service wiring). Existing Order-only model preserved.
- Hardened SSLCommerz provider to use official v4 flow:
  - Initiation: POST `https://sandbox.sslcommerz.com/gwprocess/v4/api.php` (or securepay live) with documented required fields (`store_id`, `store_passwd`, `total_amount`, `currency`, `tran_id`, `product_category`, `success_url`, `fail_url`, `cancel_url`, optional `ipn_url`, plus minimal customer/product fields).
  - Verification: server-to-server Order Validation API `GET /validator/api/validationserverAPI.php?val_id=...&store_id=...&store_passwd=...&format=json` (no trust in browser redirect; no invented HMAC header).
  - Only `VALID`/`VALIDATED` from validation API is treated as success.
- Added browser callback endpoints (`/api/payments/sslcommerz/success|fail|cancel`) that are **not authoritative**; success callback attempts server-side validation path; fail/cancel return safe status without marking PAID.

## 3. Migration names/status
- No new migration added in this slice.
- `prisma validate` / `prisma migrate status` unchanged (up to date).

## 4. SSLCommerz official API documentation used
- https://developer.sslcommerz.com/doc/v4/ (initiation params, IPN params, order validation)
- https://developer.sslcommerz.com/ (IPN listener + validation guidance)
- https://sandbox.sslcommerz.com/doc/v4/order-validation.html (validation endpoint/params/status rules)
- https://sandbox.sslcommerz.com/doc/v4/ipn.html (IPN POST fields)

## 5. Environment variable names
- `PAYMENT_PROVIDER` (`none` or `sslcommerz`)
- `PLATFORM_FEE_BPS`
- `SSLCOMMERZ_STORE_ID`
- `SSLCOMMERZ_STORE_PASSWORD`
- `SSLCOMMERZ_IS_LIVE` (`true`/`false`)
- `SSLCOMMERZ_SUCCESS_URL`
- `SSLCOMMERZ_FAIL_URL`
- `SSLCOMMERZ_CANCEL_URL`
- `SSLCOMMERZ_IPN_URL`

## 6. Checkout flow (current supported: existing contract Order)
1. Authenticated customer/admin calls `POST /api/payments/orders/:orderId/initiate`.
2. Server loads trusted Order/Contract amount+currency from DB, validates eligibility/ownership.
3. Server creates/reuses Payment (idempotent per order) and calls SSLCommerz initiation API.
4. Server stores attempt and returns `checkoutUrl` (GatewayPageURL). Browser may redirect.
5. Browser redirect never marks paid.

## 7. Callback/IPN validation flow
- IPN/webhook: `POST /api/payments/webhooks/sslcommerz` with payload.
- Provider extracts `val_id` + `tran_id`, calls SSLCommerz validation API server-to-server.
- Payment marked SUCCEEDED only when validation response is `VALID/VALIDATED` and tran_id matches.
- Webhook events are idempotent by provider+eventId (`val_id`); duplicate events return duplicate.
- Success browser callback reuses same server-side validation path; fail/cancel do not mark paid.

## 8. Supported resource types
- Supported now: existing contract/service `Order` (existing Phase 8 flow).
- **Not yet implemented safely:** `ProductOrder`, `AppointmentBooking` multi-source payment model/checkout/webhook linkage, project-specific payment UI.

## 9. Refund implementation and limitations
- Existing refund endpoint remains DB-record based for supported flow; provider refund API not enabled.
- SSLCommerz refund throws clear "not enabled / manual review" error (no fake refund).
- No real provider refund execution claimed.

## 10. Ledger/earning/payout behavior
- Preserved existing behavior: ledger/earning created on verified successful payment; idempotent.
- No fake payout/bank transfer.

## 11. Exact test counts
- SSLCommerz provider unit spec (updated): **2 pass, 0 fail**.
- Payment integration (real Postgres isolated schema): **7 pass, 0 fail**.
- Full PG integration suite: **57 pass, 0 fail**.

## 12. Build/typecheck/lint results
- `pnpm --filter @skillbridge/api typecheck` PASS
- `pnpm --filter @skillbridge/api build` PASS
- `pnpm --filter @skillbridge/web typecheck` PASS
- `pnpm --filter @skillbridge/web build` PASS
- `pnpm --filter @skillbridge/api lint` PASS (0 errors; pre-existing warnings in old tests)
- `pnpm --filter @skillbridge/web lint` PASS

## 13. Security safeguards
- No secrets logged/returned.
- Amount/currency/owner derived from DB.
- Browser redirect not authoritative.
- Server-to-server SSLCommerz validation API required for success.
- Webhook idempotency preserved.
- No fake success/refund.

## 14. Known limitations
- Not a complete Phase 14.5 implementation.
- No live sandbox transaction performed/verified (no credentials in environment).
- No multi-resource payment schema (ProductOrder/AppointmentBooking) yet.
- No frontend checkout/result pages added.
- No refund provider API integration.
- Initiation includes minimal required customer/product fields; merchant-specific fields may need adjustment after sandbox testing.
- SSLCommerz IPN signature/hash verification (verify_sign) not fully implemented; validation API is used as the authoritative server-side check (safer than trusting IPN payload alone).

## 15. Manual sandbox testing checklist
- Configure sandbox store creds + callback/IPN URLs in server env.
- Initiate order payment as eligible customer; confirm GatewayPageURL redirect.
- Complete sandbox payment; confirm IPN/validation marks payment SUCCEEDED.
- Repeat IPN (duplicate) -> no duplicate ledger/earning.
- Fail/cancel flow -> no paid status.
- Tampered tran_id/val_id/amount -> rejected. 

**No live gateway verification performed.**

## Phase 14.5.9 - Financial Reconciliation (Local-Only Pass)
- Read-only admin reconciliation service/API/BFF/UI added (run/list/detail/review). No financial mutation/repair.
- Migration: 20261208120000_phase14_5_9_reconciliation (reconciliation_runs, reconciliation_findings).
- Checks: payment source/amount/currency, missing/duplicate capture-fee-earning ledger, missing earning, earning without settled payment, refund/reversal missing/duplicate/excessive, payout missing/duplicate debit mismatches.
- SSLCommerz sandbox: BLOCKED pending merchant credentials + deployed public backend HTTPS callback/IPN URLs.
