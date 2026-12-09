# Payment & Finance Spec

**Status:** Evidence-based (code + tests + read-only runtime checks)  
**Date:** 2026-12-09

## 1. Payment provider (actual)
- **Integrated provider:** SSLCommerz (`apps/api/src/payments/providers/sslcommerz-payment.provider.ts`).
- **Adapter interface:** `PaymentProvider` (`payment-provider.interface.ts`) supports initiate/verifyWebhook/validateTransaction/refund.
- **Env vars (names only):** `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_IS_LIVE`, `SSLCOMMERZ_SUCCESS_URL`, `SSLCOMMERZ_FAIL_URL`, `SSLCOMMERZ_CANCEL_URL`, `SSLCOMMERZ_IPN_URL`, `PLATFORM_FEE_BPS`.
- **Mode selection:** `SSLCOMMERZ_IS_LIVE === "true"` => `https://securepay.sslcommerz.com`; otherwise sandbox `https://sandbox.sslcommerz.com`.
- **Production status (read-only, 2026-12-08):** `GET /api/payments/provider-status` => `{"provider":"none","configured":false,"platformFeeBps":0}`. Sandbox/live cannot be positively verified as configured on production.

## 2. Data model (finance)
- `Payment` (order/productOrder/appointmentBooking link, amountMinor/currency, status, provider refs, idempotency key).
- `PaymentAttempt`, `WebhookEvent` (dedupe/signature/processing metadata).
- `Refund` (status, amount, provider ref).
- `LedgerEntry` (type-safe ledger records).
- `FreelancerEarning`, `SellerEarning`, `AppointmentProviderEarning`.
- `Payout` (recipient type, status, amount).
- `ReconciliationRun`, `ReconciliationFinding`.

## 3. Checkout/initiation flows
### Service/order payment
- Endpoint: `POST /payments/orders/:orderId/initiate` (CUSTOMER/ADMIN).
- Preconditions: auth, ownership/admin override, order payable/valid amount, no duplicate completed payment; idempotent payment record by order.

### Product order payment
- Endpoint: `POST /payments/product-orders/:productOrderId/initiate` (CUSTOMER/ADMIN).
- Uses product order total/currency; idempotency and ownership checks.

### Appointment payment
- Endpoint: `POST /payments/appointments/:appointmentBookingId/initiate` (CUSTOMER/ADMIN).
- Uses appointment booking amount/currency snapshot; ownership/status checks.

### Common
- Server-side amount from stored order/booking records (not client-trusted amount).
- Platform fee calculated server-side (`calculatePlatformFee`, integer bps).
- Provider checkout initiation returns provider session/redirect data.

## 4. Verification / callback / IPN / webhooks
- Webhook/IPN verification includes signature validation (`verify_sign`/`verify_key`), merchant/store validation, server-side validation path, and idempotent event handling (tests: `payment-callback-ipn`, `payment-webhook-hardening`).
- Duplicate events protected by `WebhookEvent`/idempotency patterns.
- Payment state transitions guarded; invalid transitions rejected.

## 5. Payment lifecycle (intended/implemented)
1. Eligible payable entity exists (order/product order/appointment).
2. Customer initiates payment (server validates ownership/amount/status).
3. Payment record created/found (idempotent).
4. Gateway checkout initiated.
5. Gateway callback/IPN received and signature/validation verified server-side.
6. Payment marked succeeded/failed/cancelled per verified outcome.
7. Linked entity/earnings/ledger updated atomically where implemented.
8. Refunds/payouts handled via guarded admin/provider flows.

## 6. Fees, earnings, payouts
- **Platform fee:** bps (`PLATFORM_FEE_BPS`), integer math, bounds-checked.
- **Earnings:** separate earning records for freelancer/seller/provider.
- **Payouts:** `Payout` model + `/api/payouts/*` endpoints (request/cancel/admin approve/reject/processing/paid/failed). Integration: `payout.integration.test.mjs` PASS.
- **Reconciliation:** runs/findings and admin review endpoints; integration PASS.

## 7. Refunds
- Refund model/statuses and admin endpoints exist (`/payments/:id/refunds`, `/payments/admin/refunds*`).
- SSLCommerz refund API requires verified merchant access; code throws service-unavailable/manual-review when not enabled.
- Refund state/authorization guarded (integration: `refund-earning.integration.test.mjs` PASS).

## 8. Security controls (verified/required)
- Server-side amount validation: **Yes**.
- Ownership/role checks on initiation and finance endpoints: **Yes** (code + tests).
- Webhook signature verification: **Yes** (SSLCommerz adapter).
- Idempotency/duplicate protection: **Yes** (payment idempotency keys, webhook event handling).
- Raw-body handling for webhook verification: present in controller (`RawBodyRequest`).
- No client-trusted payment success: required; browser redirect not authoritative (per code comment).
- Secrets exposure: no secrets printed by provider-status endpoint.

## 9. Gaps / blockers
- Production provider not configured (`provider none`). **BLOCKED** for real/sandbox E2E on production.
- Sandbox E2E not executed (no confirmed sandbox credentials/callback/IPN). 
- No full finance UI E2E with real gateway.
- Payout automation depends on provider/bank/manual operational process; refund automation limited by SSLCommerz merchant refund API access.
- Currency/decimal handling should be kept minor-units integer-only (already used) — verify all new flows.

## 10. Safe testing policy
- Use only verified sandbox/test mode.
- Never use live credentials or real money.
- Never manually mark paid.
- Validate IPN/callback idempotency and invalid signature rejection before any go-live.