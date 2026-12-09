# Payment UI/Backend Alignment Plan (Phase 15B.1.1)

**Date:** 2026-12-09 · **Documentation only — no fixes are made in this phase.** This plan maps each known UI/backend payment-eligibility mismatch to exact files/functions, the product decision it depends on (see `PRODUCT_PAYMENT_POLICY_DECISION_REGISTER.md`), and acceptance criteria to verify after approval + implementation in a future phase.

Companion register decisions: P-01 fee · P-02 appointment timing · P-03 contract timing · P-04 escrow/hold · P-05 refunds · P-07 expiry.

---

## Issue 1 — Appointment Pay button can never render
- **Current frontend behavior:** `apps/web/src/app/dashboard/customer/appointments/page.tsx` renders "Pay now" only when `a.status==='ACCEPTED'`. `ACCEPTED` is not an `AppointmentBookingStatus` (backend values: PENDING, CONFIRMED, REJECTED, CANCELLED, RESCHEDULE_REQUESTED, COMPLETED, NO_SHOW), so the button never appears. (Cancel button on the same page works for eligible states.)
- **Current backend behavior:** `POST /payments/appointments/:id/initiate` (`initiateAppointmentPayment`, `apps/api/src/payments/payments.service.ts`) permits initiation for `PENDING` or `CONFIRMED` bookings by the owning customer; settlement settles only from those statuses and diverts verified payments on terminal bookings to manual-review hold.
- **Exact affected code:** `dashboard/customer/appointments/page.tsx` (gate + `payAppointment` helper); `payments.service.ts` (`initiateAppointmentPayment`, appointment settlement branch in `applyVerifiedPaymentTransition`); BFF `apps/web/src/app/api/payments/appointments/[appointmentBookingId]/initiate/route.ts` (pass-through, no change expected).
- **Product decision required:** P-02 (pay before confirmation vs after confirmation vs after completion). The correct frontend gate cannot be written until P-02 is decided; backend gate must change symmetrically if the decision narrows/widens eligibility.
- **Acceptance criteria (post-approval):** (a) Pay button visible exactly in the decided eligible statuses and hidden otherwise, for both customer-owned bookings in eligible states; (b) clicking initiates via the existing BFF→backend path (no code path creates payment client-side); (c) ineligible-state initiation attempts return 409 and create no Payment (DB-verified); (d) sandbox E2E (when P-09 clears) demonstrates initiate→callback→settlement from the UI in an eligible state.

## Issue 2 — Contract-order Pay button can never render
- **Current frontend behavior:** `apps/web/src/app/dashboard/customer/orders/[id]/page.tsx` renders "Pay now" only when `item.status==="ACCEPTED"`. `OrderStatus` values are `CREATED|IN_PROGRESS|SUBMITTED|REVISION_REQUESTED|COMPLETED|CANCELLED` — `ACCEPTED` never occurs, so the button never appears.
- **Current backend behavior:** `initiateOrderPayment` (`payments.service.ts`) allows payment for any non-CANCELLED order (amount from `contract.totalAmountCents`), owner-only; settlement creates earning/ledger rows but does not change Order status.
- **Exact affected code:** `dashboard/customer/orders/[id]/page.tsx` (gate + `pay()`); `payments.service.ts` (`initiateOrderPayment`, order settlement branch); `orders.service.ts` transitions (no payment checks — see Issue 3).
- **Product decision required:** P-03 (pay before work starts / after activation before completion / after completion). Gate and backend eligibility must be aligned to the chosen point; if "before work starts" is chosen, `orders.service.ts` `start` transition must also check payment state.
- **Acceptance criteria:** (a) Pay button renders exactly in decided-eligible order statuses; (b) initiation outside eligibility → 409 with no Payment row; (c) eligible UI payment completes initiate→verified settlement in sandbox E2E; (d) order status/payment status relationship matches the decided model (documented in UI copy).

## Issue 3 — Contract-order fulfillment is not blocked by unpaid status
- **Current frontend behavior:** freelancer order pages render lifecycle actions based on order status only; nothing surfaces payment state as a gating factor. (Seller product orders similarly render fulfillment buttons unconditionally — see Issue 5.)
- **Current backend behavior:** `apps/api/src/orders/orders.service.ts` transitions (`start` from CREATED/REVISION_REQUESTED, `submit`, `requestRevision`, `complete`, `cancel`) check role/ownership/status/revision-limit only — **no Payment lookup anywhere**. An unpaid order can be started, submitted, and completed; conversely a paid order's status is unaffected by settlement.
- **Exact affected code:** `orders.service.ts` (`transition` central function); `contracts.service.ts` (`accept` creates Order at activation); customer/freelancer order pages (`dashboard/customer/orders/*`, `dashboard/freelancer/orders/*` — action rendering + pay gates per Issue 2).
- **Product decision required:** P-03 (+P-04 hold interplay: if completion triggers payout eligibility, unpaid completion semantics must be defined).
- **Acceptance criteria:** (a) decided gating point enforced server-side (attempting the gated transition while unpaid → 409, DB unchanged); (b) UI hides/disables gated actions with explanatory copy in ineligible payment states; (c) paid path end-to-end in sandbox E2E (activate → pay per P-03 → fulfill per lifecycle → earning created once).

## Issue 4 — Appointment payment after cancellation enters manual-review limbo
- **Current frontend behavior:** customer can cancel a PENDING/CONFIRMED appointment from the dashboard (Cancel button; fixed to POST in 15A.3). No UI explains that an already-captured payment may become held. Provider reject/cancel have no payment awareness in UI copy.
- **Current backend behavior:** if a verified payment settles against an appointment that is now CANCELLED/REJECTED/NO_SHOW/COMPLETED, settlement diverts the Payment to `PROCESSING` with `failureReason="Manual review required: …"`, creates **no earning**, and returns `manualReview: true` (`payments.service.ts` appointment branch). No release/refund automation or admin UI for this hold exists in the payments module (admin payments pages list payments/refunds; no hold-release action was found).
- **Exact affected code:** `payments.service.ts` (appointment settlement branch; `requestRefund`/`adminCompleteManualRefund` are the only exits today); `appointments.service.ts` (`cancel`/`reject` transitions — no payment interaction); admin payments UI (`dashboard/admin/payments/page.tsx`).
- **Product decision required:** P-02 + P-05 — e.g. auto-refund on post-capture cancellation vs manual-review queue with defined SLA/owner and a release/refund action.
- **Acceptance criteria:** (a) decided behavior implemented (auto-refund request creation or admin hold-release action with audit); (b) customer/provider-visible messaging for held funds; (c) integration test: pay → cancel → (per decision) refund requested/held visibly, no earning created, ledger consistent; (d) reconciliation surfaces held payments explicitly.

## Issue 5 (related, from 15B.1 F-08) — Seller fulfillment buttons on unpaid product orders
- **Current frontend behavior:** `apps/web/src/app/dashboard/seller/orders/page.tsx` renders Processing/Shipped/Delivered/Cancel unconditionally for every order.
- **Current backend behavior:** `commerce.service.ts` `assertSellerTransition` allows only `PENDING_PAYMENT → CANCELLED`; other transitions from unpaid states return 409 (verified behaviorally in 15A.2). Cancel correctly restores stock.
- **Product decision required:** none for safety (backend is correct); a UX decision on hiding vs disabling with explanation. Recorded here so the alignment pass covers it.
- **Acceptance criteria:** buttons hidden or disabled-with-reason unless order is PAID (or later eligible states); Cancel remains available for unpaid orders; no change to backend rules.

---

## Alignment sequence (for the future implementation phase, after P-02/P-03 decisions)
1. Record P-01…P-08 decisions (register) — gates cannot be finalized before P-02/P-03.
2. Fix frontend gates (Issues 1–2) and fulfillment gating (Issues 3, 5) to the decided rules.
3. Enforce decided rules server-side (initiation eligibility; order/appointment transition payment checks per P-03).
4. Implement manual-review release/refund handling (Issue 4) + expiry sweep if P-07 decided.
5. Add regression coverage: unit (gate logic), integration (409s + DB unchanged), and — only after P-09 staging clears — sandbox browser E2E per workflow.
6. Re-audit (15B.2) before any live-mode consideration.

*Nothing in this plan is implemented by Phase 15B.1.1.*
