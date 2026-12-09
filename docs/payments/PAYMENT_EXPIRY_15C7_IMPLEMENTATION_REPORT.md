# Phase 15C.7 — Idempotent 30-Minute Payment Expiry (P-07): Implementation & Test Report

**Date:** 2026-12-09
**Scope:** P-07 only. No gateway/sandbox/production operation occurred; all DB-backed tests ran on proven disposable isolated schemas with mocked providers.

## 1. Read-only audit findings
- `Payment` lifecycle before this phase: `PENDING` (row created at initiation) → `PROCESSING` (provider attempt recorded) → `SUCCEEDED`/`FAILED`/`CANCELLED` via verified callback/IPN only. `EXPIRED` existed in the enum but was **never assigned anywhere**; no sweeper, timer, or expiry check existed (grep-verified pre-implementation).
- **Settlement locking:** `applyVerifiedPaymentTransition` locks the payment row, dedupes webhook events by `(provider, eventId)`, is idempotent on `SUCCEEDED`, blocks FAILED/CANCELLED→SUCCEEDED, and already routes ineligible/risk cases to durable manual-review holds. Expiry reuses exactly these mechanisms.
- **Product stock:** decremented at *order creation* (cart checkout), restored exactly once by `restoreStock` inside order-cancellation transitions (customer/seller cancel set status first, then restore — status-guarded). An unpaid `PENDING_PAYMENT` order whose payment expires therefore needs its stock release coupled to a status transition, or a later cancel would restore a second time.
- **Appointment slots:** held by the booking row itself (PENDING/CONFIRMED/RESCHEDULE_REQUESTED bookings block overlapping slots); payment expiry alone has no booking-lifecycle meaning — slot release already occurs exactly once via cancel/reject/complete transitions.
- **Contract orders:** fulfillment already gated on persisted `SUCCEEDED` payment (15C.3), so an expired payment can never permit work without further change.

## 2. Expiry semantics (implemented)
- **Authoritative timestamp:** persisted `Payment.createdAt` (server DB time at initiation). No client/browser timestamps are ever consulted.
- **Boundary:** expired iff `now − createdAt ≥ 30 min` (`PAYMENT_EXPIRY_MS`, absolute-ms arithmetic — timezone/DST independent). 29m59.999s → still eligible; exactly 30m → expired.
- **Status semantics unchanged otherwise:** `EXPIRED` is terminal via the sweep; initiation against an expired (or age-expired) payment → 409 for all three sources; FAILED-payment retry semantics are unchanged (only EXPIRED/aged blocks).

## 3. Implementation
- `isPaymentExpired(createdAt, now)` + `PAYMENT_EXPIRY_MS` exported helpers (unit-tested boundaries).
- **Initiation gates** (all three sources): existing payment in `EXPIRED` status or age-expired → 409 *"Payment has expired…"* (checked inside the existing locked transactions, after ownership/eligibility and SUCCEEDED checks).
- **Settlement cutoff:** in the verified-success path, an `EXPIRED` status **or** age-expired payment is diverted to the durable manual-review hold — payment marked/remains `EXPIRED` with `failureReason` preserved, webhook event recorded as processed with the hold reason, **no earning/ledger/stock effects**, returns `manualReview: true`. Duplicate late callbacks (same event → dedupe shortcut; new event → same hold path) are equally effect-free.
- **Sweep:** `PaymentsService.expireStalePayments(limit)` — batch-scans PENDING/PROCESSING payments aged ≥30m, transitions each under its payment row lock (re-reading status+age inside the lock), counts only actual transitions. For product orders still `PENDING_PAYMENT`, the same transaction (payment lock → product_orders lock, mirroring settlement lock order) cancels the order and restores each item's stock exactly once — later customer/seller cancels see `CANCELLED` and cannot restore again. Exposed as admin-only `POST /payments/admin/expire-stale` for external-cron invocation; **no in-process timer exists and correctness never depends on the sweep having run** (initiation + settlement enforce the boundary independently).

## 4. Reservation-release behavior
- **Product stock:** restored exactly once at expiry (order cancelled in the same transaction); verified stock 3→4 with item qty 1, second sweep no-op, initiation afterwards rejected. Cancel-after-expiry cannot double-restore (status guard).
- **Appointment slots:** payment expiry does not auto-cancel the booking (documented decision: slot release remains with the existing cancel/reject/complete transitions, which are already exactly-once via status guards). Verified: booking remains CONFIRMED after its payment expires; initiation is blocked as expired; late success is held with no earning.
- **Contract orders:** no order mutation on expiry; the 15C.3 fulfillment gate (`SUCCEEDED`-only) permanently blocks work for an expired payment, and initiation is blocked as expired.

## 5. Race handling tested
Expiry vs settlement (either order): settlement-first settles normally (attempt inside window); expiry-first → late success held, no earning/ledger. Duplicate late success (new event id) → held again, still no effects. Concurrent sweeps (`Promise.all` ×2) → exactly one transition counted (`expiredCount` sums to 1). Existing webhook dedupe/risk-hold behavior verified intact by the full hardening/callback suites.

## 6. Tests (isolated schemas, mocked providers, serial)
- Unit (`payments.service.unit.spec.ts` +1): expiry constant value; −1ms/exact/+1ms boundary around a DST-transition date; at-creation not expired.
- `payment.integration.test.mjs` (+1): aged contract payment → sweep EXPIRED, second sweep 0, initiation 409-expired, fulfillment start still blocked, late success + duplicate late success held (payment stays EXPIRED, 0 earnings/ledger), 29-minute payment untouched by sweep, concurrent sweeps exactly-once.
- `payment-product-order.integration.test.mjs` (+1): aged payment → EXPIRED + order CANCELLED + stock 3→4 exactly once across two sweeps; initiation afterwards rejected.
- `payment-appointment.integration.test.mjs` (+1): aged payment → EXPIRED with booking still CONFIRMED; re-initiation 409-expired; late + duplicate late success held with no earning/ledger.
- Regression: payment integration **65/65** (payment 10, callback-ipn 5, hardening 7, product-order 6, appointment 7, payout 8, refund-earning 11, reconciliation 4, finance-summary 4, contract-order 3), payment/payout/dispute unit **22/22**. API build PASS · ESLint changed files PASS · dev schema verified untouched afterwards (0 payment/refund/payout/ledger rows; today's isolated schemas all dropped; pre-existing `phase*` leftovers untouched).

## 7. Operational requirements & remaining limitations
- **Trigger:** an external scheduler must call `POST /payments/admin/expire-stale` periodically (e.g. cron every few minutes) for timely stock/order release; until it runs, expiry is still enforced at initiation and settlement, so safety never depends on the job — only stock-release promptness does. No scheduler was configured in this phase (no production/staging changes permitted).
- Expired product orders are cancelled by the sweep (customer re-orders via cart); appointment bookings are **not** auto-cancelled on payment expiry (slot release via cancel transitions only — revisit only via explicit product decision).
- Late-success manual-review holds have no release UI yet (same residual as 15C.2 risk holds; resolution is manual ops + refund flow).
- P-06 weekly schedule, P-08 chargebacks, P-10 BDT allowlist remain unimplemented; **P-09 staging isolation remains BLOCKED_BY_STAGING** — no sandbox transaction authorized.

## 8. Safety confirmation
No SSLCommerz request, sandbox checkout, callback/IPN against a real endpoint, production/staging DB operation, env/deployment change, or real payment/refund/payout/settlement occurred. All provider paths in tests were mocked/stubbed; DB-backed tests used only proven disposable isolated schemas with scoped cleanup; no credentials were printed.
