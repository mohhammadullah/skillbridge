# Phase 15C.4 — Seven-Day Earnings Hold: Implementation & Test Report

**Date:** 2026-12-09
**Policy:** P-04 (adopted 15B.1.2). Fee policy (15C.1), appointment/contract eligibility (15C.2), and fulfillment blocking (15C.3) unchanged.

## 1. Read-only audit findings (Phase 1)
- **Earning creation:** all three earning types are created at *payment settlement* (`applyVerifiedPaymentTransition`), snapshotting gross/2%-fee/net from the Payment row. Settlement time is **not** completion and never starts a hold in this implementation.
- **Authoritative completion events (all persisted, absolute instants):**
  - Freelancer (contract Order): `Order.completedAt` — set only by the `complete` transition (customer acceptance).
  - Seller (product order): `ProductOrder.deliveredAt` — set only by the seller `DELIVERED` transition (`commerce.service.ts`).
  - Appointment provider: `AppointmentBooking.completedAt` — set only by the provider `complete` transition.
- **No pre-existing hold state:** no `holdUntil`/release/freeze fields existed; `FreelancerEarning.availableForPayout` defaulted true and was never toggled; seller/provider earnings had no availability field at all. Balance was computed as `Σnet − reversals − reserved` with immediate availability.
- **Payout entry points:** `PayoutsService.requestPayout` (advisory-locked balance computation via `computeAvailable`) is the sole allocation path; admin transitions afterwards only change payout status. No other code path allocates earnings. No scheduler/cron infrastructure exists anywhere in the API.
- **Freeze-relevant records:** unresolved `Refund` rows (REQUESTED/PROCESSING) had no balance effect until completion created reversal entries; `Dispute` rows link only to contract orders and had no payment effect; chargebacks have no records or handling anywhere.

## 2. Implementation (no schema migration required)
Availability is **derived at payout time** from persisted completion timestamps inside `PayoutsService.computeAvailable` — the single balance computation used by both `getMyBalance` and `requestPayout` (advisory-locked per user+recipientType+currency):

- **Hold start:** the linked resource's completion instant above. Payment settlement alone never releases an earning; a null completion timestamp means held indefinitely (fail-safe).
- **Release calculation:** `releaseAt = completionAt + 7 × 24h` in absolute milliseconds (`EARNING_HOLD_MS`, exported helpers `earningReleaseAt`/`isEarningReleased`). Eligible when `now >= releaseAt` — exactly at the boundary is eligible; 1 ms before is not. No timezone/DST or client-clock dependence (server `Date.now()` vs persisted instants).
- **Accounting:** `available = releasedNet − frozen − ΣcompletedReversals − reserved`, where `totalEarnedCents` remains the historical Σnet, and new additive breakdown fields `heldCents` (unreleased net) and `frozenCents` (released-but-frozen portions) are returned. Gross/fee/net snapshots and all ledger history are untouched; the 2% fee is never recalculated.

## 3. Freeze behavior (Phase 3)
- **Unresolved refunds (REQUESTED/PROCESSING):** freeze the prorated net portion of the affected earning only — `floor(refundAmount × net / gross)`, capped at net — from the *released* pool. On completion, the existing reversal ledger entries take over (the freeze lifts as `reversedCents` absorbs the same amount; no double-count). On rejection, the freeze lifts with no balance change.
- **Unresolved disputes (contract orders):** an OPEN/UNDER_REVIEW/AWAITING_* dispute on the earning's order freezes the full earning net until the dispute reaches a resolved/closed/rejected state; resolution (without refund) restores availability in full. Disputes are the only currently supported freeze signal besides refunds.
- **Chargebacks:** no schema, records, or gateway signals exist today, so no chargeback freeze can be established — documented limitation. The refund/dispute freeze paths above are the only freeze mechanisms; nothing silently unfreezes (holds release only by time + absence of unresolved freeze records; reversals are permanent ledger entries).
- Refund-completion guard (`adminCompleteManualRefund`) intentionally unchanged: it still prevents a completion that would drive the *total* balance negative. With holds, `requestPayout` independently re-gates on released-available funds under lock, so no held/reversed amount can be paid out; a completion against a held earning simply reduces future availability via its reversal entry (conservative direction).

## 4. Payout enforcement (Phase 4)
`requestPayout` → `computeAvailable` inside the existing advisory-locked transaction: held earnings (unreleased or never completed), dispute-frozen earnings, refund-frozen portions, already-reserved (REQUESTED/APPROVED/PROCESSING/PAID) amounts, and completed reversals are all excluded before the amount check. Frontend state is never consulted. Authorization, idempotency keys, row locking, ledger-on-PAID, and audit logging are unchanged. P-06 minimum/schedule were **not** implemented (per scope).

## 5. Idempotency, concurrency, and operations (Phases 5–6)
- **No release ledger entries exist by design:** release is a derived state, not a transaction, so repeated evaluation cannot duplicate anything and there is no double-release path. `evaluateReleasedBalance` (idempotent read-only evaluation, safe to call any number of times) is the operational release check; a future scheduler may call it for reporting/materialization but correctness never depends on it having run, because payout creation re-evaluates under lock.
- **Concurrency:** refund completion takes the same per-payee advisory lock (`payout:{user}:{type}:{currency}`) as payout requests/balance reads, so a freeze (refund completion/reversal) racing a payout request serializes correctly — the payout either sees the pre-refund released balance and reserves against it (refund completion then re-checks reserved balances and blocks if it would go negative) or sees the post-refund balance. Dispute creation does not take that lock (pre-existing); worst case a payout is reserved in the same instant a dispute opens, after which the dispute freeze excludes the earning from *new* requests and admin review handles the reserved payout — documented residual, no silent unfreeze.
- **Scheduler requirement (future ops):** none required for correctness. If/when materialized release timestamps or reminder jobs are wanted, add a real scheduler (external cron hitting an admin endpoint, or a queue) — explicitly **not** an in-process timer.

## 6. Tests (all isolated schemas, mocked providers, serial)
New/updated coverage:
- Unit (`payouts.service.unit.spec.ts`, new): release = completion + exactly 604,800,000 ms (DST-spanning date), null completion never releases, boundary −1ms/exact/+1ms, default-now behavior.
- Integration (`payout.integration.test.mjs`, +1 test; seed helpers now stamp authoritative completions):
  - Held (completion now) → available 0, `heldCents` = full net, payout request rejected.
  - Null completion → held indefinitely (settlement alone never releases).
  - Boundary: exactly 7 days → released; 7d−1s → held.
  - Seller and provider sources held symmetrically.
  - Refund freeze: REQUESTED partial refund freezes prorated portion (10000 gross/net seed → 4000 frozen, 6000 available, 6001 rejected); admin rejection restores full availability.
  - Dispute freeze: OPEN dispute → full freeze + payout rejection; RESOLVED → restored.
  - Release evaluation idempotent: repeated calls deep-equal, zero payout rows created.
- Regression (serial): payment suites **54/54** (payment 9, callback-ipn 5, hardening 7, product-order 5, appointment 6, payout 6, refund-earning 9, reconciliation 4, finance-summary 4), contract-order **3/3**, payment unit **16/16** (14 prior + 2 new hold). API build PASS · ESLint changed files PASS. No frontend files changed this phase (web checks not required). Dev schema verified untouched (0 payment/refund/payout/ledger rows); pre-existing `phase*` leftovers untouched.

## 7. Remaining gaps
- P-05 refund tiers/windows, P-06 minimum BDT 500 + weekly schedule, P-07 30-min expiry, P-08 chargeback records/freezes (no schema/mechanism today), P-10 currency allowlist: unimplemented.
- Earnings *summary* endpoints still report historical gross/net totals (not hold-adjusted); the payout balance endpoint is the authoritative available figure.
- Dispute-create vs payout-request race relies on admin review of reserved payouts (documented above).
- P-09 staging isolation: still `BLOCKED_BY_STAGING`; no sandbox transaction authorized.

## 8. Safety confirmation
No SSLCommerz request, sandbox checkout, callback/IPN against a real endpoint, production/staging DB operation, env/deployment change, or real payment/refund/payout/settlement occurred. All DB-backed tests ran on disposable isolated schemas (loopback, empirically verified in 15B.2 pattern) with scoped cleanup; no credentials were printed.
