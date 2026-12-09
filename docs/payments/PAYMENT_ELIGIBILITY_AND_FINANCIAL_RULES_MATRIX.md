# Payment Eligibility & Financial Rules Matrix (Phase 15B.1)

**Date:** 2026-12-09 · Companion to `PAYMENT_ARCHITECTURE_AND_READINESS_AUDIT.md`. Read-only audit — all entries from source inspection unless marked otherwise. No payment was initiated for this matrix.

## 0. Adopted policy baseline (Phase 15B.1.2) — approved policy vs current gaps

The matrix in §1–§2 records **current implementation** as audited in 15B.1. The adopted baseline below (register: `PRODUCT_PAYMENT_POLICY_DECISION_REGISTER.md`) is the approved target; every row is an `IMPLEMENTATION_GAP` until a future implementation phase verifies it. Nothing here is implemented by 15B.1.2.

| Source | Adopted eligibility (USER_APPROVED_POLICY) | Current gap |
|---|---|---|
| Appointment | Initiate/settle only when `CONFIRMED`, completed before appointment start; PENDING never charged; post-cancellation verified payment stays in manual-review hold | **Implemented 15C.2:** initiation CONFIRMED-only + before-start (row-locked), settlement at/after start -> manual-review hold, UI gate fixed to CONFIRMED+future. Legacy PENDING-initiated payments still settle pre-start. |
| Product order | Unchanged alignment: unpaid `PENDING_PAYMENT` only; full amount; settlement → `PAID` | None for eligibility (expiry P-07 still missing) |
| Contract order | Initiate only when contract `ACTIVE` and order unpaid pre-work; **pay before work starts**; start+complete blocked while unpaid | **Implemented 15C.2 (initiation) + 15C.3 (fulfillment):** ACTIVE + party-match + CREATED/not-started initiation gates (contract row locked); order start/submit/revise/complete blocked unless Payment persisted SUCCEEDED (cancel exempt); UI gates fixed (Pay CREATED; fulfill actions paid-only). |
| Service booking | No direct payment (initial release); contract-mediated path only | Matches current implementation |
| Fee (all sources) | **2% / 200 BPS, payee-borne only; never charged to customers**; snapshotted at settlement; refunds reverse fee proportionately | **Implemented 15C.1** (code default 200 BPS; strict override validation) |
| Holds/payouts | 7-calendar-day hold from verified completion; dispute/refund/chargeback freeze; manual weekly payouts, BDT 500 minimum, released-available funds only | **Hold implemented 15C.4; minimum implemented 15C.6** (BDT 500 server-side at request, BDT-only scope). Weekly schedule UNDECIDED (day/timezone/cutoff decision needed); chargeback records (P-08) still missing. |
| Refunds | Tiered by lifecycle stage (full pre-start cancellations; admin-reviewed partial after start; no auto-refund post-acceptance); manual evidence-based initial release; ledger reversals incl. fee | **Implemented 15C.5:** source lifecycle tiers enforced at request (reason required after start) and completion (explicit approved amount after start; prorated fee/earning reversal from snapshots) |
| Expiry | 30-minute pending-checkout expiry, server-side + idempotent; expired never settles; exactly-once slot/stock semantics to be designed at implementation | **Implemented 15C.7:** persisted-createdAt boundary enforced at initiation + settlement (late success -> manual-review hold, no earning); idempotent admin sweep transitions to EXPIRED and cancels+restocks product orders exactly once; appointment bookings not auto-cancelled (slot release via cancel paths) |
| Currency | BDT-only; reject unsupported currencies server-side | **Implemented 15C.9:** `assertBdtCurrency` enforced at initiation (all sources), provider checkout, and settlement (non-BDT never settles); BDT-only payout requests; legacy non-BDT refunds/chargebacks follow original currency |

## 1. Payment eligibility matrix (current implementation, 15B.1 audit)

| Dimension | Service booking (`Booking`) | Product order (`ProductOrder`) | Appointment booking (`AppointmentBooking`) | Project → contract order (`Contract`/`Order`) |
|---|---|---|---|---|
| Payment source / endpoint | **None.** `Payment` has no `bookingId` source; no initiate endpoint exists for bookings | `payment.productOrderId`; `POST /payments/product-orders/:id/initiate` | `payment.appointmentBookingId`; `POST /payments/appointments/:id/initiate` | `payment.orderId`; `POST /payments/orders/:orderId/initiate` (Order auto-created when contract activates) |
| When payment is permitted | N/A — monetization only via booking→contract→order (freelancer creates contract from ACCEPTED booking) or proposal→contract→order | Only when `status = PENDING_PAYMENT` (initiation **409** otherwise) | Only when `PENDING` or `CONFIRMED` (else **409**) | Any order status except `CANCELLED` — **no status gate** (CREATED…COMPLETED all payable; contract must have been ACTIVE for the Order to exist) |
| Full vs partial | N/A | Full `totalCents` only (single Payment per order) | Full `priceMinorSnapshot` only | Full `contract.totalAmountCents` only |
| Before/after fulfillment | N/A | Before fulfillment in practice: seller transitions from unpaid are rejected (409) except Cancel; settlement moves order `PENDING_PAYMENT → PAID` | **Either**: initiable while PENDING (before provider confirms) and after CONFIRMED; payment does not change booking status; booking can complete without payment (no payment check in complete transition) | **Uncontrolled**: order can start/submit/complete unpaid; payment can also occur after completion. Backend enforces nothing about timing |
| Duplicate payment prevented | N/A | Yes: unique `productOrderId` on Payment + SUCCEEDED→409 + amount/currency recheck on reuse | Yes: unique `appointmentBookingId` + SUCCEEDED→409 | Yes: unique `orderId` + SUCCEEDED→409 |
| Cancellation effect | Booking cancel has no payment interaction | Customer cancel allowed only unpaid (`PENDING_PAYMENT/PAYMENT_PENDING`); seller cancel from unpaid allowed and restores stock; settlement against cancelled/refunded order → 409 | Verified payment arriving after cancel/reject/no-show/completed → held in `PROCESSING` "Manual review required" (no earning) | Order cancel has no payment check; paying a cancelled order is blocked at initiation (409), but cancelling a paid order does not auto-refund (manual refund flow only) |
| Refunds supported | N/A | Yes — generic refund flow on the Payment (request → admin manual completion) | Yes — same generic flow | Yes — same generic flow |
| Owner/linkage correctness | N/A | Payee = `productOrder.sellerId`; initiation requires owning customer (or ADMIN); settlement revalidates parties+amount vs payment row | Payee = `appointment.providerUserId`; initiation requires owning customer (or ADMIN); settlement revalidates parties+snapshot amount | Payee = `order.freelancerId`; initiation requires owning customer (or ADMIN); settlement trusts Payment row (no order revalidation branch) |
| Frontend eligibility vs backend | No pay UI (correct — no source) | ✓ Aligned: "Pay now" only on `PENDING_PAYMENT` detail | ✗ **Misaligned**: UI gate `status==='ACCEPTED'` never renders (backend: PENDING/CONFIRMED) — payment unreachable via UI | ✗ **Misaligned**: UI gate `Order.status==="ACCEPTED"` (not an enum value) never renders — payment unreachable via UI; backend would allow it |
| Settlement side effects | N/A | Order→`PAID` (+paidAt), SellerEarning, 3 ledger entries | Appointment status unchanged; ProviderEarning, 3 ledger entries | Payment→`SUCCEEDED` (paidAt), FreelancerEarning, 3 ledger entries; **Order status unchanged** |

Key inconsistencies (require product decisions, not silent fixes):
1. **Contract order pay-timing is undefined** — UI can't pay at all; backend allows pay anytime (even post-completion) and fulfillment ignores payment. Decide: pay-before-start, pay-before-completion, or pay-anytime; then fix UI gate + backend gate consistently.
2. **Appointment pay-timing is undefined** — backend allows paying a merely-PENDING (unconfirmed) appointment, creating captured-but-held money if the provider later rejects/cancels; UI never shows the button. Decide pay-after-confirm vs pay-to-reserve.
3. **Product order is the only fully-aligned flow** (initiation gate, UI gate, settlement gate all `PENDING_PAYMENT`-centric).

## 2. Financial rules audit

| Rule | Current implementation | Evidence | Gap / decision |
|---|---|---|---|
| Platform fee | **Implemented 15C.1:** approved 200 BPS default in code (`APPROVED_PLATFORM_FEE_BPS`); explicit `PLATFORM_FEE_BPS` env override strictly validated (invalid/empty -> 503, never silent zero; explicit `0` is the only zero path); integer bps 0-10000; fee = `floor((amount*bps + 5000)/10000)` (round half up), snapshotted on earning at settlement (all three sources share the one calculation). Local env values unchanged (variable unset -> 200 default applies) | CODE + UNIT-RUN (15C.1: 14/14 unit incl. 2% exact/rounding/config; 51/51 integration incl. per-source 2% snapshot assertions) | Per-source/category differentiated rates remain a future decision (P-01 options); current model is single global approved rate |
| Gross vs net | Gross = payment amount; net = gross − fee; earning row stores all three + bps + currency | CODE (calculatePlatformFee, earning upserts) | — |
| Receivable amount | Net credited as the payee's earning; payout balance = Σnet − reversals − reserved payouts, per recipientType+currency | CODE (payouts.service computeAvailable) | No hold period (see below) |
| Currency | Resource currency trusted as-is (snapshot fields); no allowlist (any string stored on resource flows through; payout request validates `^[A-Z]{3}$`). Gateway amount sent as decimal BDT-style `(cents/100).toFixed(2)` with resource currency | CODE | Decision: restrict to BDT explicitly or document multi-currency intent |
| Rounding/precision | Fee: integer half-up. Gateway amount parse: exact decimal-string parser (rejects >2dp/malformed). Initiation float `(cents/100).toFixed(2)` — safe at current magnitudes, theoretically lossy for very large ints | CODE + UNIT-RUN | Low risk; note only |
| Refund amounts | Partial refunds allowed: any amount ≤ remaining refundable (REQUESTED+PROCESSING+SUCCEEDED count against balance); prorated earning reversal `floor(refund*net/gross)`, final full-refund completes net reversal; currency must match payment | CODE | **Decision needed:** refund window/policy (none exists — a SUCCEEDED payment is refundable indefinitely, any partial amount, customer-initiated) |
| Refund execution | Gateway refund **not implemented** (provider throws). Admin "complete-manual" requires evidenceNote + manualReference (off-platform movement), writes REFUND_DEBIT + reversal entries, blocks if payout balance would go negative, audit-logged | CODE | Ops SOP decision required; automation deferred |
| Payout eligibility/timing | Balance-gated requests (advisory-locked), admin approve→processing→paid manual flow (evidence+reference for PAID), `PAYOUT_DEBIT` ledger at PAID; no schedule/hold/threshold config — available immediately after settlement | CODE | **Decision needed:** hold period, minimum payout, payout schedule |
| Escrow/holding | **None implemented.** Exception: `risk_level=1` payments held in PROCESSING pending a manual review flow that does not exist yet; verified-vs-ineligible appointment payments held as PROCESSING manual-review | CODE | Decision: escrow model + risk-hold release process |
| Partial payments | **None** — exactly one full-amount Payment per resource; re-initiation reuses it (new attempt) | CODE | Decision if deposits/installments are ever wanted |
| Chargebacks/disputes | **Implemented 15C.8 (manual):** Chargeback model (payment-linked, provider-event idempotent) + prorated freeze in payout computation for all payee types; admin resolution (won=release/no accounting, lost=capped debit+prorated reversal, duplicate/invalid=close); gateway chargeback API mechanism remains FUTURE_CAPABILITY | CODE + TEST (15C.8: chargeback suite 6/6, dispute 4/4) | Provider chargeback semantics unverified; manual ops recording only |
| Reconciliation | Internal consistency engine (admin-triggered + finding review with audit): source/amount/currency/ledger/earning/refund/payout/reference cross-checks with severities. **No gateway settlement ingestion** — cannot detect gateway-side discrepancies | CODE | Decision: settlement-report reconciliation before scale |
| Expiry | `PaymentStatus.EXPIRED` defined, never assigned; no sweeper, no stale-payment finding | CODE | Decision: pending-payment expiry window |

## 3. Authorization & idempotency summary (detail in audit doc §3)
Ownership + role enforced server-side on every initiation/refund/payout path; amounts/currencies are never client-supplied on initiation (DTO = description only; global `forbidNonWhitelisted`); payee derived from resource; deterministic idempotency keys + unique constraints + webhook dedupe + locks everywhere money moves; failures cannot mark resources paid (verified-callback-only settlement).

## 4. Existing test inventory (evidence levels)

**Executed this phase (read-only):** compiled unit specs — `payments.service.unit.spec.ts` (fee math) + `sslcommerz-payment.provider.unit.spec.ts` (signature/store/validation/amount parsing, mocked fetch): **12/12 passed**, no network, no DB.

**Inventoried, NOT run this phase** (DB-backed isolated-schema integration suites; titles from source):
- `payment.integration.test.mjs` (7) — order initiation idempotency/concurrency/ownership, state-transition block, webhook dedupe, amount/currency mismatch, refund balance.
- `payment-callback-ipn.integration.test.mjs` (5) — IPN signature/store checks, browser-callback validation, duplicate convergence, risk-hold bypass attempts.
- `payment-webhook-hardening.integration.test.mjs` (7) — verified settlement once budget, duplicate/concurrent/replay safety, mismatch rejections, risk hold.
- `payment-product-order.integration.test.mjs` (5) — ownership/status gates, settlement once, duplicates, risk hold, mismatches.
- `payment-appointment.integration.test.mjs` (5) — PENDING/CONFIRMED gates, settlement once, stale-after-cancel manual review, risk hold.
- `refund-earning.integration.test.mjs` (9) — full/partial reversals per source, idempotent request/complete, payout-reservation blocking, concurrency, audit atomicity.
- `payout.integration.test.mjs` (5) — balance-gated requests, isolation, idempotency/concurrency, cancel-release, admin manual-paid evidence.
- `reconciliation.integration.test.mjs` (4) — clean-dataset zero findings, admin-only, defect detection, transactional review+audit.
- `finance-summary.integration.test.mjs` (4) — earning histories, reversal status, admin summary liabilities, admin list filters.
- Prior roadmap evidence claims the API integration suite passed 24/24 in earlier phases; those runs were **not** repeated here (read-only boundary).

**Frontend payment tests:** none exist for payment flows (only `site-header.test.tsx` in web). No Playwright payment specs exist (by design — initiation would create gateway sessions).

**Not covered anywhere (gaps):** real gateway sandbox round-trip; browser-callback landing UX on the remote callback host; payment expiry; chargeback; gateway refund execution; settlement-report reconciliation; load/concurrency at gateway level.
