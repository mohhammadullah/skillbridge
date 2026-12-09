# Payment UI/Backend Alignment Plan (Phase 15B.1.1)

**Date:** 2026-12-09 · **Documentation only — no fixes are made in this phase.** This plan maps each known UI/backend payment-eligibility mismatch to exact files/functions, the product decision it depends on (see `PRODUCT_PAYMENT_POLICY_DECISION_REGISTER.md`), and acceptance criteria to verify after approval + implementation in a future phase.

Companion register decisions: P-01 fee · P-02 appointment timing · P-03 contract timing · P-04 escrow/hold · P-05 refunds · P-07 expiry.

**Phase 15B.1.2 update:** the decisions below are now **adopted policy** (see `PRODUCT_PAYMENT_POLICY_DECISION_REGISTER.md` baseline section). Each issue now records the decided gate; the gaps remain `IMPLEMENTATION_GAP` until a future implementation phase — nothing here is implemented by 15B.1.2.

**Phase 15C.2 update:** Issues 1–2 frontend+backend gates are now **implemented** (appointment CONFIRMED+before-start initiation and settlement cutoff hold; contract ACTIVE+pre-work initiation; both UI gates fixed). Issue 3 (fulfillment blocking) remains for Phase 15C.3; Issue 4 hold retained with resolution path still future.

**Phase 15C.3 update:** Issue 3 is now **implemented** — the central order transition gate blocks start/submit/revise/complete unless the linked Payment is persisted `SUCCEEDED` and the contract is `ACTIVE` (cancel exempt); freelancer/customer order UIs hide gated actions while unpaid. Issue 4's hold is retained; its resolution path remains future work. See `PAYMENT_FULFILLMENT_BLOCKING_15C3_REPORT.md`.

**Phase 15C.4 update (P-04):** the 7-day earnings hold is implemented as derived payout-time availability (completion + 7 days; refund/dispute freezes) — earnings pages' payout balances now reflect held/frozen amounts automatically via the balance endpoint; no UI gate changes were needed. See `EARNINGS_HOLD_15C4_IMPLEMENTATION_REPORT.md`.

**Phase 15C.5 update (P-05):** refund lifecycle tiers are implemented server-side (pre-start full via manual review; started/completed require request reason + explicit admin approved amount + evidence; gateway automation remains future). The admin refunds UI gained an optional approved-amount input (defaults to requested amount pre-start). Issue 4's manual-review hold is retained; its resolution path now also covers refund completion with tier metadata. See `REFUND_POLICY_15C5_IMPLEMENTATION_REPORT.md`.

**Phase 15C.6 update (P-06):** the BDT 500 minimum is implemented server-side at payout request (all payee types, BDT scope); the weekly schedule remains **undecided** — register wording ("weekly processing schedule") suggests admin processing batches, but day/timezone/cutoff were never established, so no cutoff was invented. Decision needed before any schedule gate is built. See `PAYOUT_POLICY_15C6_IMPLEMENTATION_REPORT.md`.

**Phase 15C.7 update (P-07):** 30-minute checkout expiry is implemented server-side — initiation and settlement enforce the persisted-`createdAt` boundary (late successes held for manual review, never settled), and an idempotent admin sweep (`POST /payments/admin/expire-stale`, external-cron invoked) transitions aged payments to `EXPIRED` (product orders additionally cancel + restore stock exactly once; appointment bookings are not auto-cancelled). No UI countdown exists or is relied upon. See `PAYMENT_EXPIRY_15C7_IMPLEMENTATION_REPORT.md`.

**Phase 15C.8 update (P-08):** chargebacks are now modeled (payment-linked, provider-event idempotent) with prorated payout freezes for all payee types and admin resolution (won = freeze release only; lost = capped `CHARGEBACK_DEBIT` + prorated reversal, never double-reversing refunds). Manual recording only — no gateway dispute API was invented or called. Admin payments UI gained a chargebacks section. See `CHARGEBACK_HARDENING_15C8_REPORT.md`.

**Phase 15C.9 update (P-10):** BDT-only enforcement is implemented server-side (`assertBdtCurrency` at initiation/provider/settlement; BDT-only payout requests). No UI currency gates were added — backend rejection is authoritative; resource-creation currency labels remain unrestricted (non-BDT resources simply cannot be paid for). Legacy non-BDT refunds/chargebacks follow original currency. See `BDT_ONLY_CURRENCY_15C9_REPORT.md`.

---

## Issue 1 — Appointment Pay button can never render
- **Current frontend behavior:** `apps/web/src/app/dashboard/customer/appointments/page.tsx` renders "Pay now" only when `a.status==='ACCEPTED'`. `ACCEPTED` is not an `AppointmentBookingStatus` (backend values: PENDING, CONFIRMED, REJECTED, CANCELLED, RESCHEDULE_REQUESTED, COMPLETED, NO_SHOW), so the button never appears. (Cancel button on the same page works for eligible states.)
- **Current backend behavior:** `POST /payments/appointments/:id/initiate` (`initiateAppointmentPayment`, `apps/api/src/payments/payments.service.ts`) permits initiation for `PENDING` or `CONFIRMED` bookings by the owning customer; settlement settles only from those statuses and diverts verified payments on terminal bookings to manual-review hold.
- **Exact affected code:** `dashboard/customer/appointments/page.tsx` (gate + `payAppointment` helper); `payments.service.ts` (`initiateAppointmentPayment`, appointment settlement branch in `applyVerifiedPaymentTransition`); BFF `apps/web/src/app/api/payments/appointments/[appointmentBookingId]/initiate/route.ts` (pass-through, no change expected).
- **Product decision (ADOPTED 15B.1.2, P-02):** pay **only after provider CONFIRMED**, completed **before the appointment begins**; PENDING must not be charged. Decided frontend gate: `CONFIRMED` only (and before start). Decided backend gate: initiation only from `CONFIRMED` (PENDING → 409).
- **Acceptance criteria (post-implementation):** (a) Pay button visible exactly when booking is `CONFIRMED` and appointment start is in the future, hidden otherwise; (b) initiation while PENDING (or after start) returns 409 and creates no Payment (DB-verified); (c) clicking initiates via the existing BFF→backend path (no client-side payment creation); (d) confirmed-booking UI payment completes initiate→verified settlement in sandbox E2E (when P-09 clears); (e) 30-minute expiry (P-07) interacts idempotently — expired attempts never settle.

## Issue 2 — Contract-order Pay button can never render
- **Current frontend behavior:** `apps/web/src/app/dashboard/customer/orders/[id]/page.tsx` renders "Pay now" only when `item.status==="ACCEPTED"`. `OrderStatus` values are `CREATED|IN_PROGRESS|SUBMITTED|REVISION_REQUESTED|COMPLETED|CANCELLED` — `ACCEPTED` never occurs, so the button never appears.
- **Current backend behavior:** `initiateOrderPayment` (`payments.service.ts`) allows payment for any non-CANCELLED order (amount from `contract.totalAmountCents`), owner-only; settlement creates earning/ledger rows but does not change Order status.
- **Exact affected code:** `dashboard/customer/orders/[id]/page.tsx` (gate + `pay()`); `payments.service.ts` (`initiateOrderPayment`, order settlement branch); `orders.service.ts` transitions (no payment checks — see Issue 3).
- **Product decision (ADOPTED 15B.1.2, P-03):** contract must be **ACTIVE** before initiation; customer **pays before work starts**. Decided frontend gate: unpaid order in pre-work state (CREATED) under an ACTIVE contract. Decided backend gates: initiation requires contract `ACTIVE`; `orders.service.ts` `start` *and* `complete` transitions blocked while unpaid.
- **Acceptance criteria:** (a) Pay button renders for unpaid CREATED orders of ACTIVE contracts and nowhere else; (b) initiation when contract not ACTIVE or order already paid/cancelled → 409 with no Payment row; (c) `start`/`complete` while unpaid → 409 with DB unchanged (integration-verified); (d) eligible UI payment completes initiate→verified settlement in sandbox E2E; (e) order/payment status relationship matches P-03 model in UI copy.

## Issue 3 — Contract-order fulfillment is not blocked by unpaid status
- **Current frontend behavior:** freelancer order pages render lifecycle actions based on order status only; nothing surfaces payment state as a gating factor. (Seller product orders similarly render fulfillment buttons unconditionally — see Issue 5.)
- **Current backend behavior:** `apps/api/src/orders/orders.service.ts` transitions (`start` from CREATED/REVISION_REQUESTED, `submit`, `requestRevision`, `complete`, `cancel`) check role/ownership/status/revision-limit only — **no Payment lookup anywhere**. An unpaid order can be started, submitted, and completed; conversely a paid order's status is unaffected by settlement.
- **Exact affected code:** `orders.service.ts` (`transition` central function); `contracts.service.ts` (`accept` creates Order at activation); customer/freelancer order pages (`dashboard/customer/orders/*`, `dashboard/freelancer/orders/*` — action rendering + pay gates per Issue 2).
- **Product decision (ADOPTED 15B.1.2, P-03 + P-04):** start and completion are blocked while the contract order is unpaid; earnings from the eventual settlement enter the 7-day hold (P-04) measured from verified completion.
- **Acceptance criteria:** (a) `start`/`complete` while unpaid → 409 server-side with DB unchanged (integration-verified); (b) UI hides/disables gated actions with explanatory copy while unpaid; (c) paid path end-to-end in sandbox E2E (activate → pay per P-03 → fulfill per lifecycle → earning created once, held 7 days from completion).

## Issue 4 — Appointment payment after cancellation enters manual-review limbo
- **Current frontend behavior:** customer can cancel a PENDING/CONFIRMED appointment from the dashboard (Cancel button; fixed to POST in 15A.3). No UI explains that an already-captured payment may become held. Provider reject/cancel have no payment awareness in UI copy.
- **Current backend behavior:** if a verified payment settles against an appointment that is now CANCELLED/REJECTED/NO_SHOW/COMPLETED, settlement diverts the Payment to `PROCESSING` with `failureReason="Manual review required: …"`, creates **no earning**, and returns `manualReview: true` (`payments.service.ts` appointment branch). No release/refund automation or admin UI for this hold exists in the payments module (admin payments pages list payments/refunds; no hold-release action was found).
- **Exact affected code:** `payments.service.ts` (appointment settlement branch; `requestRefund`/`adminCompleteManualRefund` are the only exits today); `appointments.service.ts` (`cancel`/`reject` transitions — no payment interaction); admin payments UI (`dashboard/admin/payments/page.tsx`).
- **Product decision (ADOPTED 15B.1.2, P-02 + P-05 + P-08):** retain the manual-review hold until an authorized resolution path exists; resolution is a documented admin decision (release or refund per P-05 tiers) with evidence + audit. No automatic gateway refund in initial release.
- **Acceptance criteria:** (a) admin hold-resolution action exists (release or refund-request creation) with audit entries; (b) customer/provider-visible messaging for held funds; (c) integration test: pay → cancel → hold visible, no earning created, resolution path yields consistent ledger; (d) reconciliation surfaces held payments explicitly.

## Issue 5 (related, from 15B.1 F-08) — Seller fulfillment buttons on unpaid product orders
- **Current frontend behavior:** `apps/web/src/app/dashboard/seller/orders/page.tsx` renders Processing/Shipped/Delivered/Cancel unconditionally for every order.
- **Current backend behavior:** `commerce.service.ts` `assertSellerTransition` allows only `PENDING_PAYMENT → CANCELLED`; other transitions from unpaid states return 409 (verified behaviorally in 15A.2). Cancel correctly restores stock.
- **Product decision required:** none for safety (backend is correct); a UX decision on hiding vs disabling with explanation. Recorded here so the alignment pass covers it.
- **Acceptance criteria:** buttons hidden or disabled-with-reason unless order is PAID (or later eligible states); Cancel remains available for unpaid orders; no change to backend rules.

---

## Alignment sequence (for the future implementation phase; P-02/P-03 adopted in 15B.1.2)
1. ~~Record P-01…P-08 decisions (register)~~ — **done in 15B.1.2** (adopted baseline); gates below implement those decisions.
2. Fix frontend gates (Issues 1–2) and fulfillment gating (Issues 3, 5) to the decided rules.
3. Enforce decided rules server-side (initiation eligibility; order/appointment transition payment checks per P-03).
4. Implement manual-review release/refund handling (Issue 4) + expiry sweep if P-07 decided.
5. Add regression coverage: unit (gate logic), integration (409s + DB unchanged), and — only after P-09 staging clears — sandbox browser E2E per workflow.
6. Re-audit (15B.2) before any live-mode consideration.

*Nothing in this plan is implemented by Phase 15B.1.1.*
