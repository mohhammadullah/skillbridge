# Phase 15C.6 — Minimum Payout & Weekly Schedule (P-06): Implementation Report

**Date:** 2026-12-09
**Scope:** P-06 only. Minimum implemented; weekly schedule **not implemented** — it is blocked on an explicit product decision (see §3). No P-10 currency enforcement, no automatic payouts.

## 1. Read-only audit findings
- **Request path:** `PayoutsService.requestPayout` — per-payee advisory lock (`payout:{user}:{recipientType}:{currency}`), idempotency-key replay, then `computeAvailable` (15C.4 hold/freeze-aware) and amount ≤ available check, then reservation row creation. Previously **no minimum existed** at any amount.
- **Admin path:** approve (REQUESTED→APPROVED), markProcessing (APPROVED→PROCESSING), markPaid (→PAID, evidence+reference mandatory, idempotent `PAYOUT_DEBIT` ledger), reject/failed (release reservation), requester cancelOwn (REQUESTED only). All transitions audit-logged; role enforced in controller + service.
- **Balances:** available = releasedNet − frozen − completedReversals − reserved, per recipientType+currency (15C.4). Earnings summaries are historical totals, not eligibility.
- **Scheduler:** none exists (no cron/queue/timer infrastructure in the API). Existing "processing" is purely manual admin action on individual payouts, any day.
- **Currency:** normalized to 3-letter uppercase; any currency with a balance was requestable (P-10 allowlist does not exist).

## 2. Weekly interpretation — ambiguity resolved only partially, remainder blocked
The adopted register text reads: *"manual admin-controlled; minimum BDT 500; weekly processing schedule"*. The word **processing** supports interpreting "weekly" as the cadence of **admin processing batches**, not a submission window — requests may be submitted anytime and processed in a weekly batch. However, the register establishes **no processing day, no timezone, and no cutoff time**, and no existing code or ops runbook defines them. Per phase instructions, inventing a weekday/cutoff/timezone is prohibited. Therefore:
- **Implemented:** requests remain submittable any time (unchanged); admins continue manual processing through the existing idempotent transitions (unchanged, safe to retry/delay at any time).
- **Not implemented:** any weekly cutoff/batch gate — pending the product decision in §6.
This report therefore records P-06 as **partially implemented**: minimum enforced; weekly schedule `UNDECIDED` (decision required: processing day, timezone, cutoff semantics, and confirmation of processing-vs-request interpretation).

## 3. Minimum payout enforcement (implemented)
- Constant `MINIMUM_PAYOUT_CENTS_BDT = 50000` (BDT 500) in `payouts.service.ts`.
- Enforcement point: inside `requestPayout`'s advisory-locked transaction, **after** the idempotent-replay return and the available-balance check (preserving existing insufficient-balance error precedence), **before** reservation creation: BDT requests with `amountCents < 50000` → 400 *"Minimum payout amount is BDT 500"*. Server-calculated balance is used; no client balance is trusted.
- Applies identically to FREELANCER, SELLER, and APPOINTMENT_PROVIDER (single code path).
- **Non-BDT:** the approved minimum is BDT-specific; non-BDT requests keep prior behavior (no minimum) — documented, tested. Introducing BDT-only enforcement is P-10, out of scope here; a USD request therefore bypasses the BDT minimum by design of the adopted text ("minimum payout request: BDT 500"), and multi-currency policy remains a P-10 decision.
- Held/frozen/reserved/reversed amounts were already excluded from `availableCents` (15C.4/15C.5), so they cannot satisfy the minimum: the balance check fires first for insufficient available funds.

## 4. Accounting, authorization, concurrency (preserved + evidenced)
Reservation/ledger invariants, per-payee advisory locking, idempotency (replay returns the existing payout even below minimum — correctly, since it was created under prior rules), audit logging, and insert-time balance checks are unchanged. Rejected/failed/cancelled payouts release only their own reservation (existing transitions); duplicate admin completion cannot double-pay (existing ledger guard + status machine). Customers still cannot request payouts for others (userId-bound), and only ADMIN approves/executes (existing role checks).

## 5. Tests (isolated schemas, serial)
New/updated in `payout.integration.test.mjs` (+1 test; existing amount fixtures rescaled so requests satisfy the new minimum with identical assertion relationships):
- BDT 49999-equivalent (49999 minor) rejected with minimum error; exactly 50000 accepted (freelancer).
- Same 49999 rejection for seller and appointment-provider types.
- Held earnings (available 0) cannot satisfy the minimum → exceeds-available error.
- Fully-reserved balance cannot satisfy a second minimum request → exceeds-available.
- Non-BDT (USD) request of 1000 minor accepted against a USD released balance (documents BDT-only scope).
- Unit: `MINIMUM_PAYOUT_CENTS_BTD` constant = 50000 asserted in `payouts.service.unit.spec.ts`.
- Refund suite seed rescaled (seller reservation fixture 4000 → 100000 gross) so its reservation-block scenario remains above the minimum; assertions unchanged in meaning.
Regression (serial, disposable schemas): payment integration **62/62** (payment 9, callback-ipn 5, hardening 7, product-order 5, appointment 6, payout 8, refund-earning 11, reconciliation 4, finance-summary 4, contract-order 3), payment/payout/dispute unit **21/21**. API build PASS · ESLint changed files PASS · dev schema verified untouched afterwards (0 payment/refund/payout/ledger rows; today's isolated schemas all dropped; pre-existing `phase*` leftovers untouched).

## 6. Operational requirements & decision needed (weekly)
To implement the weekly schedule in a follow-up phase, the product owner must decide: (1) confirm **processing-batch** semantics (requests anytime; admins process in a weekly batch) vs any submission window; (2) processing **weekday** (e.g. Monday) and **cutoff time**; (3) **timezone** for the boundary (recommend Asia/Dhaka, the platform's operating timezone — requires explicit confirmation); (4) whether payouts REQUESTED before cutoff but processed after remain eligible without re-check (recommended: re-evaluate available balance at processing time under lock — current transitions already re-check status, and balance re-validation at approval is a small follow-up); (5) scheduler mechanism (external cron hitting an admin endpoint — safe because all transitions are idempotent and lock-guarded — vs a job queue; no in-process timer). Until decided, the manual any-day processing path remains authoritative and safe to delay/retry.

## 7. Safety confirmation
No SSLCommerz/gateway request, sandbox checkout, callback/IPN, real payout/refund/payment/settlement, production/staging DB operation, or environment/deployment change occurred. All DB-backed tests ran on proven disposable isolated schemas with scoped cleanup; no credentials were printed. P-01 fee, P-02/P-03 eligibility, P-04 hold, and P-05 refund code were not modified beyond the payout request gate and test fixtures.
