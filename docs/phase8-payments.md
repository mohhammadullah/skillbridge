# Phase 8 — Payment & Finance (Foundation / Hardening)

## Status
- **Implemented (foundation):** DB models/migration, payment service/controller, provider abstraction, webhook idempotency skeleton, fee/ledger/earning recording, basic customer/freelancer/admin finance UI, BFF routes.
- **Not production-verified:** No real payment provider credentials used. No real money flow verified. SSLCommerz adapter is config-gated and does not fake success.

## Architecture
- Provider abstraction: `PaymentProvider` interface (`apps/api/src/payments/providers/*`).
- Default provider: `none` (`NoopPaymentProvider`) -> initiation/refund return "not configured" (503).
- SSLCommerz adapter: skeleton only; initiation/refund disabled until verified credentials/integration; webhook HMAC verification implemented for configured secret but **not verified against official SSLCommerz contract**.
- Money: integer minor units (`amountCents`), currency stored explicitly. Platform fee from `PLATFORM_FEE_BPS` (default 0). Fee uses integer arithmetic (round half up).

## Data model (additive migration)
`prisma/migrations/20261207030000_phase8_payments_finance/migration.sql`
- `Payment` (one per order, unique `orderId`, unique `idempotencyKey`)
- `PaymentAttempt`
- `Refund` (unique `idempotencyKey`)
- `WebhookEvent` (unique `provider+eventId`)
- `LedgerEntry` (immutable)
- `FreelancerEarning` (unique `paymentId`, fee snapshot)
- `Payout` (model only; no real payout processing)

## API endpoints
- `GET /api/payments/provider-status`
- `POST /api/payments/orders/:orderId/initiate` (customer/admin, ownership + trusted DB amount)
- `GET /api/payments/me`
- `GET /api/payments/:id`
- `GET /api/payments/earnings/me` (freelancer/admin)
- `GET /api/payments/admin/summary` (admin)
- `POST /api/payments/:id/refunds` (customer/admin)
- `POST /api/payments/webhooks/:provider` (signature verified, idempotent)

## Security / reliability
- Ownership/role checks on all user endpoints.
- Amount/currency sourced from DB order contract; frontend amounts not trusted.
- DB transactions + row locks for initiation/refund/webhook.
- Webhook signature required; invalid/unverified webhook never marks payment successful.
- Webhook idempotency by unique `(provider,eventId)` + processed-state checks; P2002 race handled.
- Ledger/earning recorded once for successful payment (unique earning + SUCCEEDED guard).
- No secrets/tokens/card data stored or exposed.

## Known limitations / blockers
- SSLCommerz real API contract (initiation/callback/webhook payload/signature) not verified; adapter must remain disabled for production until verified.
- No real provider checkout/refund calls; no real money flow tested.
- No payout execution.
- Payment model currently tied to `Order` (safe for current scope). Future sources (project/product/appointment) need an additive, integrity-preserving design (separate nullable FKs or dedicated payment-source table) — not implemented.
- Refund endpoint creates REQUESTED refund record but does not execute provider refund.
- Admin finance UI is minimal summary only.
- No browser E2E performed in this environment.
- Webhook stores JSON payload; ensure provider secrets are not included in payloads before production.

## Manual Chrome verification checklist
- Login as customer/freelancer/admin in separate profiles.
- Customer: open order detail, click Pay with provider unconfigured -> see server error, no success state.
- Customer: open `/dashboard/customer/payments` (loading/empty/data).
- Freelancer: open `/dashboard/freelancer/earnings`.
- Admin: open `/dashboard/admin/payments` summary.
- Confirm no tokens in localStorage/sessionStorage; BFF routes used.
- Confirm network errors/console clean.

## Env vars
- `PAYMENT_PROVIDER=none|sslcommerz`
- `PLATFORM_FEE_BPS=0`
- `SSLCOMMERZ_STORE_ID=`
- `SSLCOMMERZ_STORE_PASSWORD=`
- `SSLCOMMERZ_WEBHOOK_SECRET=`
- `SSLCOMMERZ_SANDBOX=true`