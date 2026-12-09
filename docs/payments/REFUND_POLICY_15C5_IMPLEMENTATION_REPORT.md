# Phase 15C.5 — Approved Refund Policy (P-05): Implementation & Test Report

**Date:** 2026-12-09
**Scope:** P-05 only. No gateway refund automation, no refund tiers beyond the approved lifecycle classes, no P-06/P-07/P-08/P-10 work. The 2% fee (15C.1), appointment/contract eligibility (15C.2), fulfillment blocking (15C.3), and earnings hold (15C.4) were not modified.

## 1. Read-only audit findings (Phase 1)
- **Request path:** `PaymentsService.requestRefund` — owning customer or ADMIN only, Payment must be `SUCCEEDED`, amount ≤ remaining refundable (REQUESTED+PROCESSING+SUCCEEDED counted), deterministic idempotency key `sha256(payment:amount:reason)`, audit-logged creation. No lifecycle-state checks and no evidence requirement existed at request time; the client-supplied amount was authoritative within the remaining-balance cap.
- **Completion path:** `adminCompleteManualRefund` — ADMIN only, evidenceNote + manualReference required, advisory lock + payment row lock + payout-balance advisory lock, prorated earning reversal from the persisted snapshot, `REFUND_DEBIT` + `ADJUSTMENT` ledger entries, audit log (failure of audit rolls back the transition). Amount completed was always exactly the requested amount; admins had no partial-approval mechanism. Gateway `refund()` throws by design (manual only).
- **Rejection:** `adminRejectRefund` sets status `FAILED` with reason (despite the unused `REJECTED` enum value); the 15C.4 unresolved-refund freeze lifts automatically because FAILED is not counted as unresolved.
- **Authoritative lifecycle state per source:** contract Order — `startedAt`/`status` (COMPLETED ⇒ completed tier); ProductOrder — `PROCESSING/SHIPPED` ⇒ started, `DELIVERED` ⇒ completed; AppointmentBooking — time-relative (`now >= startAt` ⇒ started) with `COMPLETED/NO_SHOW` ⇒ completed. All persisted; no new business events invented.
- **Dispute/payout race (from 15C.4):** dispute creation took no payout lock, so a dispute could commit between a payout's balance computation and its reservation read in the unlocked gap. Narrow fix available (below).

## 2. Enforcement implemented (Phase 2)
`refundTierForPayment` (private, tx-scoped) classifies by source-specific persisted state at decision time:
- **PRE_START** — work/service not started (order not started / product PAID-or-earlier / appointment future).
- **STARTED** — work in progress (order started not completed / product PROCESSING|SHIPPED / appointment time reached, not completed).
- **COMPLETED** — accepted/completed work (order COMPLETED / product DELIVERED / appointment COMPLETED|NO_SHOW).

Rules enforced server-side:
- **Request:** tiers STARTED/COMPLETED require a non-empty `reason` (basis for admin review); PRE_START may omit it. Ownership, SUCCEEDED-only, remaining-balance cap, and idempotency unchanged. A request alone never moves money.
- **Completion:** tier re-evaluated at completion time (state may have advanced since request). For STARTED/COMPLETED tiers, an **explicit `approvedAmountCents` is required** (400 otherwise) and must be ≤ the requested amount; PRE_START completions default to the requested amount. Evidence + manual reference remain mandatory for every completion. Completed/accepted work therefore has no automatic path — every refund still completes only through documented admin review.
- **Accounting:** all completion math (remaining-balance cap, full-vs-partial determination, prorated net reversal, balance guard) now uses the **approved amount**; the refund row's `amountCents` is set to the approved amount at completion, with `requestedAmountCents`, `refundTier`, and approved figures preserved in ledger/audit metadata. Fee snapshots are never recalculated (reversal prorates from the persisted snapshot, reversing the fee portion proportionally with the earning).
- **DTO/UI:** `CompleteRefundDto.approvedAmountCents` (optional, integer ≥1, validated); admin payments page gains an optional approved-amount input (placeholder defaults to the requested amount).

## 3. Authorization, concurrency, idempotency (Phase 4)
- Payee (freelancer/seller/provider) cannot request (not the payment customer → 403); other customers → 403; non-admins cannot complete/reject (403, service-enforced in addition to route guards); admin actions audit-logged atomically with the transition.
- Concurrent requests serialize on the per-payment advisory lock + payment row lock with the remaining-balance recheck — cannot over-refund (existing suite + new cases).
- Duplicate completion returns the SUCCEEDED refund unchanged (idempotent early return before tier checks); reversal ledger creation is guarded by existence check per refund — no double-reversal (tested).
- Refund-vs-payout: completion takes the same payout advisory lock as payout requests (pre-existing), preserving 15C.4 freeze/balance invariants.
- **Dispute-vs-payout race closed narrowly:** `DisputesService.create` now takes the identical payout advisory lock (`payout:{freelancerId}:FREELANCER:{currency}`) inside its transaction before inserting the dispute, serializing dispute creation against payout balance computation/reservation. Residual: a payout *already reserved* before the dispute commits remains reserved for admin review (documented; no silent unfreeze anywhere).

## 4. Tests (isolated schemas, mocked providers, serial)
New/updated coverage in `refund-earning.integration.test.mjs` (+2 tests) and `payout.integration.test.mjs` (+1 race test); existing completion call sites on completed-tier fixtures now pass explicit `approvedAmountCents` (same amounts — assertions unchanged):
- PRE_START: full completion without explicit amount → full reversal (9500 on 10000@5% seed), REFUND_DEBIT = gross.
- STARTED: completion without approved amount → 400; approved 3000 of 10000 → debit 3000, reversal 2850 (`floor(3000×9500/10000)`), tier+requested preserved in ledger metadata; approved > requested rejected; request over remaining rejected.
- COMPLETED: request without reason → 400; with reason → REQUESTED with zero ledger movement; completion without explicit amount → 400; partial approved 4000 → reversal 3800; repeat completion idempotent (still one reversal); customer/payee approval attempts → 403.
- Freeze isolation: two REQUESTED refunds freeze prorated 4750 total; rejecting one releases only its 2850 portion (1900 remains frozen).
- Dispute/payout race: parallel dispute-create vs full-balance payout → dispute OPEN, full freeze reported, subsequent 1-cent payout rejected.
Results: refund-earning **11/11**, payout **7/7**, payment suites overall **61/61** (payment 9, callback-ipn 5, hardening 7, product-order 5, appointment 6, payout 7, refund 11, reconciliation 4, finance-summary 4, contract-order 3), payment+dispute unit **20/20**, dispute integration **4/4**. API build PASS · web typecheck PASS · web production build PASS · ESLint changed files PASS. Dev schema verified untouched afterwards; pre-existing `phase*` leftovers untouched.

## 5. Remaining limitations
- Gateway-automated refunds remain `FUTURE_CAPABILITY` (provider `refund()` still throws; all completions are manual off-platform movements with evidence — unchanged).
- No refund windows/tiers beyond lifecycle classes (P-05 adopted text implemented as: pre-start full via manual review; started/completed require reason + explicit reviewed amount + evidence). Chargeback records/freezes (P-08) and payout minimum/schedule (P-06) remain unimplemented; 30-min expiry (P-07) remains unimplemented.
- A REQUESTED refund freezes only its prorated portion; a dispute freezes the full earning — both deliberate, documented in 15C.4.
- `REJECTED` refund enum value remains unused by the reject path (sets `FAILED`) — pre-existing, left unchanged in this phase.
- **P-09 staging isolation remains BLOCKED_BY_STAGING**; no sandbox transaction authorized.

## 6. Safety confirmation
No SSLCommerz request, sandbox checkout/callback/IPN/refund call, production/staging DB operation, env/deployment change, or real payment/refund/payout/settlement occurred. All DB-backed tests ran on proven disposable isolated schemas with scoped cleanup; no credentials were printed.
