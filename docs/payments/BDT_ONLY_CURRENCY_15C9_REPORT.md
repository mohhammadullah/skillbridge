# Phase 15C.9 — BDT-Only Currency Enforcement (P-10): Implementation Report

**Date:** 2026-12-09
**Scope:** P-10 only. No schema migration, no env/deployment change, no gateway operation. All DB-backed tests ran on proven disposable isolated schemas with mocked providers.

## 1. Read-only audit findings (currency boundaries)
- **Initiation (3 sources):** amount/currency are derived server-side from persisted resources (`contract.totalAmountCents/currency`, `productOrder.totalCents/currency`, `appointment.priceMinorSnapshot/currencySnapshot`); initiation DTOs carry no amount/currency fields, so client manipulation was already impossible — but a resource *stored* in USD would flow straight into a Payment and the provider request.
- **Provider request:** `initiateProviderCheckout` sends the persisted `payment.currency` verbatim to SSLCommerz.
- **Callback/IPN settlement:** verification already required callback currency == persisted payment currency (mismatch → 409, no settle) plus gateway-validation cross-checks — but a legacy non-BDT payment could still settle.
- **Refunds:** refund currency is copied from the payment; completion re-checks currency equality. **Chargebacks:** currency derived from the payment at creation. **Payouts:** any 3-letter currency with a balance was requestable (15C.6 deliberately left non-BDT without the BDT minimum).
- **Resource creation** (services/products/appointment services) accepts free-form 3-letter currencies — outside the payment boundary; see §5 residual.

## 2. Historical non-BDT audit (local dev DB, aggregate-only, read-only)
Grouped counts over `public`: payments/refunds/payouts/ledger/earnings — **0 rows** (no historical financial records exist locally, BDT or otherwise). Contracts: 1× BDT. Services: 2× BDT + 1× `NOS` (a junk-currency service row from earlier manual dev data — **not** a payment record; untouched). Products/appointment services/product orders/appointment bookings: 0 rows. No backfill, conversion, cancellation, or deletion was performed or is needed; production state was not accessed.

## 3. Enforcement implemented (single authoritative helper)
`SUPPORTED_PAYMENT_CURRENCY = "BDT"` + `assertBdtCurrency()` (trim+uppercase compare, 400 on anything else) in `payments.service.ts`, applied at:
1. **All three initiations** — after amount validation, before payment creation/replay: non-BDT resource currency → 400 *"Only BDT payments are supported"*, no Payment row created. Replay of a pre-policy BDT payment is unaffected; replay against a legacy non-BDT payment is rejected rather than re-issued (no mutation).
2. **Provider checkout** — defense-in-depth assert on the persisted payment currency before any provider call.
3. **Settlement** — a persisted non-BDT payment can never settle: verified success is recorded as a processing error and rejected (409) with no earning/ledger writes, regardless of callback currency agreement.
4. **Payout requests** (`PayoutsService.requestPayout`, inside the advisory-locked tx after the balance check): non-BDT → 400 *"Payouts must be in BDT"*. Balance *reads* for historical non-BDT earnings remain available (no records rewritten).

Refunds and chargebacks intentionally **follow the original payment currency** for legacy non-BDT payments (tested end-to-end in USD: refund debit/reversal and chargeback debit/reversal all USD), so historical obligations stay settleable in their original currency while no new non-BDT money movement can be initiated.

## 4. Tests (isolated schemas, serial)
- Unit (`payments.service.unit.spec.ts`): `assertBdtCurrency` accepts `BDT`/`bdt`/`" BDT "`, rejects USD/EUR/empty/malformed.
- `payment.integration.test.mjs` (+1): USD contract order initiation → 400, zero Payment rows; BDT initiation reaches provider with captured `currency="BDT"` and unchanged customer amount (5000); legacy USD payment refund completes in USD (debit 5000 USD, reversal 4900 USD).
- `payment-product-order` (+1): USD order initiation → 400, no payment.
- `payment-appointment` (+1): USD snapshot initiation → 400, no payment.
- `payout.integration.test.mjs`: USD payout request now rejected (`/Payouts must be in BDT/`, zero payout rows) while USD balance read still returns the historical amount.
- `chargeback.integration.test.mjs` (+1): legacy USD payment chargeback freezes prorated USD portion and resolves PAYEE_LOST with USD debit 40000 / reversal 39200.
- Regression: integration **79/79** (payment 11, callback-ipn 5, hardening 7, product-order 7, appointment 8, payout 8, refund-earning 11, reconciliation 4, finance-summary 4, contract-order 3, dispute 4, chargeback 7), unit **24/24**; API build PASS · ESLint changed files PASS · dev schema verified untouched afterwards (0 financial rows; pre-existing `phase*` leftovers untouched).

## 5. Remaining limitations
- Resource-level currency creation (services/products/appointment services) still accepts non-BDT labels; such resources simply can never be paid for (initiation rejects). Tightening creation DTOs is a follow-up product decision, not silently introduced here.
- Legacy non-BDT payments (none exist locally; production state unknown by design of this audit) remain refundable/chargeback-able in their original currency and readable in balances, but can no longer settle or pay out.
- Provider-side (SSLCommerz account) currency configuration was not inspected or changed; server-side enforcement makes provider currency always BDT for new payments regardless.
- P-06 weekly schedule remains undecided; **P-09 staging isolation remains BLOCKED_BY_STAGING** — no sandbox transaction authorized.

## 6. Safety confirmation
No SSLCommerz/gateway request, sandbox checkout, callback/IPN against a real endpoint, production/staging DB operation, env/deployment change, or real payment/refund/payout/settlement occurred. All DB-backed tests ran on disposable isolated schemas with scoped cleanup; no credentials were printed.
