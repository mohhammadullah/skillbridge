# Product Payment Policy Decision Register (Phase 15B.1.1)

**Date:** 2026-12-09
**Type:** Documentation only. No policy in this register is approved by virtue of appearing here. No code, configuration, environment variable, or deployment was changed; no payment was created or initiated.
**Inputs:** `PAYMENT_ARCHITECTURE_AND_READINESS_AUDIT.md`, `PAYMENT_ELIGIBILITY_AND_FINANCIAL_RULES_MATRIX.md` (Phase 15B.1), targeted re-inspection of current code paths listed per decision.

Status vocabulary: `UNDECIDED` (no policy chosen) · `CURRENT_IMPLEMENTATION` (behavior exists in code; described, not endorsed) · `REQUIRES_PRODUCT_APPROVAL` (a human product/business decision is needed before implementation) · `BLOCKED_BY_STAGING` (cannot proceed until isolation exists) · `FUTURE_CAPABILITY` (not implemented today; could be built later).

---

## Adopted policy baseline (Phase 15B.1.2) — selected defaults, NOT implemented behavior

The user explicitly approved P-01 (fee). For P-02…P-08 and P-10/P-11 the user delegated selection of recommended defaults; the values below are recorded as the **USER_APPROVED_POLICY baseline** for future implementation. `IMPLEMENTATION_GAP` marks where current code diverges. Nothing below describes implemented behavior unless explicitly said.

| ID | Adopted baseline (approved policy) | Current implementation gap |
|---|---|---|
| P-01 | **Platform fee 2% (200 BPS), borne only by the payee** (freelancer/seller/provider). Customers never pay commission. Calculated on successfully settled eligible amounts; refunds reverse the fee proportionately; fee snapshots + ledger entries preserved. | **Implemented 15C.1:** code default is now 200 BPS (no silent zero fallback; strict env-override validation incl. empty-string rejection). Env/deployment values unchanged. |
| P-02 | **Appointment: pay only after provider CONFIRMED; payment completed before the appointment begins.** Unconfirmed (PENDING) bookings must not be charged. Cancellation before successful payment creates no payable earning. Verified payment arriving after cancellation keeps the existing manual-review hold until an authorized resolution path exists. | **Implemented 15C.2:** initiation CONFIRMED-only + strictly before start (row-locked tx); settlement at/after start diverted to manual-review hold; UI Pay gate fixed to CONFIRMED+future. Legacy PENDING-initiated payments still settle pre-start (initiation is the enforcement point). |
| P-03 | **Contract: contract must be ACTIVE before initiation; customer pays before work starts; start and completion blocked while unpaid.** Milestones excluded from initial release (`FUTURE_CAPABILITY`). | **Implemented 15C.2 (initiation) + 15C.3 (fulfillment):** ACTIVE-contract + party-match + CREATED/not-started initiation gates (contract row locked); order start/submit/revise/complete blocked unless linked Payment is persisted SUCCEEDED (cancel exempt); UI gates fixed.  |
| P-04 | **7-calendar-day earnings hold** after verified completion of the relevant service/order. Held earnings are not payout-available; dispute/refund/chargeback freezes the affected amount; release only after hold ends with no unresolved dispute. | **Implemented 15C.4:** derived availability in payout balance computation — hold starts at authoritative completion (`Order.completedAt` / `ProductOrder.deliveredAt` / `AppointmentBooking.completedAt`), releases at completion + 7 days (absolute ms, boundary-inclusive), unresolved-refund (prorated) and open-dispute freezes excluded; payout enforcement inside advisory-locked tx. No schema change; no release ledger entries by design. |
| P-05 | **Refunds:** provider/seller cancellation before delivery/service start → full refund (verified payment); customer cancellation before work/service starts → full refund (per resource cancellation rules); after work/service begins → admin review with evidence, refund only the undelivered/materially deficient portion where objectively supportable; completed+accepted work → no automatic refund (documented dispute review still possible). Initial release: existing manual evidence-based process. Gateway-automated refunds `FUTURE_CAPABILITY`. Reversals must adjust payee earnings and fee ledger entries correctly. | Current request path allows any SUCCEEDED payment anytime with no window/state tiers; execution is manual (matches initial-release channel). Eligibility tiers must be implemented. |
| P-06 | **Payouts: manual admin-controlled; minimum BDT 500 (50000 minor units); weekly processing schedule; only available+released earnings; held/disputed/refunded/paid amounts excluded.** Automated payouts `FUTURE_CAPABILITY`. | No minimum, no schedule, no hold/dispute exclusion in balance computation today. |
| P-07 | **Pending checkout expiry: 30 minutes**, enforced server-side and idempotently. Expired attempts never settle or mark resources paid. Slot release (appointments) and stock restoration (product orders) must be exactly-once if/when expiry is tied to those resources; contract work remains blocked if payment expires (per P-03 unpaid block). | **Implemented 15C.7:** persisted-createdAt boundary enforced at initiation+settlement; idempotent admin sweep (product orders cancel+restock exactly once); cron trigger still required operationally. |
| P-08 | **Disputes/chargebacks:** freeze affected available/held earnings and block payout while unresolved; record evidence, provider references, timestamps, decision, and admin audit; release/reverse only after an authorized documented decision. Chargeback handling manual initially; no automatic gateway dispute handling is claimed. | **Implemented 15C.8:** disputes (order-scoped, existing) + new payment-linked Chargeback model; prorated freezes in payout computation for freelancer/seller/provider; admin resolution with capped debit+reversal; gateway automation remains FUTURE_CAPABILITY. |
| P-09 | **Staging isolation remains `BLOCKED_BY_STAGING`. No sandbox transaction is authorized.** | Unchanged (see P-09 section). |
| P-10 | **BDT-only initial release; reject unsupported currencies server-side.** Multi-currency `FUTURE_CAPABILITY`. | Resource currencies flow through unchecked (payouts validate 3-letter format only). |
| P-11 | **No direct payment for standalone service bookings in initial release.** Keep booking/proposal → contract → order → payment. | Matches current implementation (no booking payment source). |

**Acceptance criteria for the future implementation phase (derived from the adopted baseline):** 2% fee deducted from payee earnings only with snapshots/ledger preserved · no customer-borne commission in any charge · appointment initiation only when CONFIRMED and settlement before appointment start · contract initiation only when ACTIVE with start/completion blocked while unpaid · 7-day hold enforced in payout-available computation · refund eligibility tiers + proportional fee/earning reversals with ledger entries · manual weekly payouts with BDT 500 minimum over released-available funds only · 30-minute idempotent server-side payment expiry with exactly-once resource release · dispute freeze of affected earnings with audited release/reversal decisions · BDT-only currency rejection server-side.

## P-01 — Platform fee model, value, and bearer
**Status:** `USER_APPROVED_POLICY` (2% / 200 BPS, payee-borne — user-approved 15B.1.2) · Implementation: `CURRENT_IMPLEMENTATION` mechanics match; implemented 15C.1 (default 200 BPS in code; strict validated env override; no silent zero)

**Current implementation (observed; updated by 15C.1):**
- `getPlatformFeeBps()` (`apps/api/src/payments/payments.service.ts`) reads `PLATFORM_FEE_BPS` with **approved default 200 BPS** (`APPROVED_PLATFORM_FEE_BPS`, implemented 15C.1); invalid/non-integer/out-of-range/empty → 503; explicit `0` is the only zero path. Historical note: before 15C.1 the default was `"0"` and the variable was locally unset (0% effective).
- `calculatePlatformFee(amountCents, feeBps)` (`payments.service.ts:34`): integer arithmetic, round-half-up `floor((amount*bps + 5000)/10000)`; `net = gross − fee`. Unit-tested (12/12 payment unit tests executed in 15B.1).
- Fee is computed **at settlement time** from the then-current env value and snapshotted (`platformFeeBps`, gross/fee/net) onto the earning row (`FreelancerEarning` / `SellerEarning` / `AppointmentProviderEarning`) plus a `PLATFORM_FEE` ledger entry. Later config changes do not rewrite snapshots.
- Bearer today: the **payee** bears the fee implicitly (net earning = gross − fee; customer always pays the resource total).

**Options (no recommendation implied):**
1. **Zero fee (persist current default):** simplest; platform revenue zero; no code change beyond documenting.
2. **Single fixed percentage (global bps):** one env value for all sources; smallest change (config only).
3. **Per-source / per-category percentages:** requires schema/config design (fee schedule per payment source or category) and settlement-path changes in three earning branches.
4. **Other explicit models** (e.g. flat fee, tiered by volume): requires new calculation code + snapshot fields.

**Who pays (separate sub-decision):** payee-borne (current math: fee deducted from earning) vs customer-borne (gross charged = amount + fee — changes initiation amounts and keps net = resource total) vs shared. Customer-borne changes what `initiate*Payment` charges and what settlement validates against resource totals — a materially larger change.

**Affected records/code if changed:** `payments.service.ts` (`getPlatformFeeBps`, `calculatePlatformFee`, three settlement branches, earning upserts), `payouts.service.ts` balance computation (uses net), refund reversal math (`adminCompleteManualRefund` prorating), earnings summaries, reconciliation checks. Historical earning rows are immutable snapshots and would not change.

**Consequences to weigh:** margin vs take-rate competitiveness; refund math if fee is refunded or retained on refunds (currently prorated reversal of net; fee portion treatment on partial refunds is implicit in the formula); payout balances shift with any fee change (future settlements only).

## P-02 — Appointment payment timing
**Status:** `USER_APPROVED_POLICY` (pay after CONFIRMED, before appointment start — delegated baseline 15B.1.2) · Implementation: **IMPLEMENTED 15C.2** (initiation CONFIRMED+before-start; settlement cutoff hold; UI gate fixed)

**Current implementation:**
- Backend initiation (`initiateAppointmentPayment`) allows `PENDING` or `CONFIRMED` bookings; settlement (`applyVerifiedPaymentTransition`, appointment branch) settles only from those states; a verified payment landing on CANCELLED/REJECTED/NO_SHOW/COMPLETED is diverted to `PROCESSING` "Manual review required" with no earning.
- Payment does not change booking status; provider can complete an unpaid appointment (no payment check in `complete`).
- **Mismatch:** customer appointments UI gates its Pay button on `status==='ACCEPTED'` (`apps/web/src/app/dashboard/customer/appointments/page.tsx:13`) — `ACCEPTED` is not an `AppointmentBookingStatus`, so the button never renders. Payment is unreachable via UI today.

**Options:**
1. **Pay before provider confirmation (pay-to-reserve):** initiation at `PENDING` allowed. Consequences: money captured before provider commitment; provider reject/cancel after capture → manual-review holds + refund path needed operationally; frontend+backend largely as-is after fixing the UI gate to include PENDING.
2. **Pay after confirmation only:** initiation allowed only at `CONFIRMED`. Consequences: no captured-but-unconfirmed money; customer must wait for provider; backend gate narrows to CONFIRMED; UI gate fixed to CONFIRMED.
3. **Pay after completion:** initiation only at `COMPLETED` (or CONFIRMED+COMPLETED window). Consequences: provider bears no-show risk; aligns with service-delivery-first models; requires backend gate change (COMPLETED currently routes settlement to manual-review hold — that branch would need rework, not just relabeling).
4. **Other (e.g. pay within X hours of confirmation, else auto-cancel):** requires expiry/sweep policy (see P-07).

**Cancellation matrix to decide explicitly:** customer cancel after capture (refund eligibility per P-05); provider reject after capture (current: manual-review hold — keep, automate refund, or release?); verified callback arriving after cancellation (current: hold — keep?). Settlement-side-effects per option must be re-verified against `initiateAppointmentPayment` + appointment settlement branch + customer/provider appointment pages.

## P-03 — Contract / project payment timing
**Status:** `USER_APPROVED_POLICY` (ACTIVE contract, pay before work starts, start+complete blocked while unpaid — delegated baseline 15B.1.2) · Milestones: `FUTURE_CAPABILITY` · Implementation: **IMPLEMENTED 15C.2 + 15C.3** (initiation gates; fulfillment blocked while unpaid via central order transition gate)

**Current implementation:**
- Contract activation (both parties accept) auto-creates an unpaid `Order` (`CREATED`) and conversation (`contracts.service.ts` `accept`).
- Order lifecycle (`orders.service.ts`: start/submit/requestRevision/complete/cancel) contains **no payment-state checks** — an unpaid order can be started, submitted, and completed.
- Payment initiation (`initiateOrderPayment`) allows any non-CANCELLED order (including COMPLETED); settlement marks the Payment `SUCCEEDED` and creates earning/ledger rows but **does not change Order status**.
- UI Pay button on the customer order page is gated on `Order.status==="ACCEPTED"` (not an `OrderStatus` value) — never renders.
- Service bookings have **no direct payment source**; monetization path today is booking→contract→order or proposal→contract→order.

**Options:**
1. **Pay before work starts:** gate `start` (and/or initiation) on payment `SUCCEEDED`/PROCESSING. Consequences: freelancer protected from unpaid work; customer must prepay before delivery exists (refund path becomes the protection mechanism, P-05); order `CREATED` sits idle until paid — needs expiry/abandonment rules (P-07).
2. **Pay after activation, before completion:** initiation allowed post-activation; `complete` gated on payment. Consequences: work can proceed unpaid until the completion gate; customer acceptance (complete) becomes the payment trigger point — UI must surface Pay at SUBMITTED.
3. **Pay after completion (current de-facto backend behavior):** formalize pay-anytime; add post-completion pay guidance + reminders; freelancer bears non-payment risk (mitigated only by refund-after-payout guards). Consequences: weakest freelancer protection; disputes likely.
4. **Milestone-based payments:** `FUTURE_CAPABILITY` — current schema has a single contract total + single Order + single Payment per resource; milestones would require new models (milestone entities, partial payments, per-milestone release/refund). Not a policy-only change.

**Impacts to weigh:** contract activation remains payment-independent in all options (order creation at activation is current behavior — decide whether activation itself should require payment initiation); earnings arise only at settlement in all options; customer protection shifts between "don't pay until delivered" and "refund rights" (P-05); completion gating interacts with revision limits.

## P-04 — Escrow / holding period
**Status:** `USER_APPROVED_POLICY` (7-calendar-day hold — delegated baseline 15B.1.2) · Implementation: **IMPLEMENTED 15C.4** (derived hold+freeze computation enforced at payout)

**Current implementation:** no escrow or hold. Earnings are created at settlement with `availableForPayout=true` (`FreelancerEarning`) / no hold field (seller/provider earnings) and count toward payout balance immediately, subject only to refund-balance guards. Two ad-hoc holds exist: `risk_level=1` payments held in `PROCESSING` ("Risk hold: …", durable against later callbacks) and verified-but-ineligible appointment payments held for manual review — neither has a release flow ("not implemented in this slice", `payments.service.ts`).

**Decisions needed:**
1. Immediate availability (current) vs fixed hold (e.g. release N days after settlement) vs completion-triggered release (hold until order/appointment completion, then release window). Each changes `computeAvailable` (`payouts.service.ts`) and refund-completion balance guards.
2. Release conditions: time-based, event-based (completion/delivery confirmation), or hybrid; behavior on dispute opened during hold (P-08), refund requested during hold (P-05), provider/seller cancellation during hold.
3. Risk-hold release process: who reviews, what evidence, which role/UI — required regardless of the general hold decision.
4. Ledger implications: holds are currently representable only via payout reservations (REQUESTED payouts reserve balance); explicit hold would likely need earning availability timestamps/status — schema change, future phase.

## P-05 — Refund policy
**Status:** `USER_APPROVED_POLICY` (tiered eligibility + manual evidence-based execution — delegated baseline 15B.1.2) · Gateway automation: `FUTURE_CAPABILITY` · Implementation: **IMPLEMENTED 15C.5** (lifecycle tiers at request+completion; explicit approved amount for started/completed; manual evidence-based execution retained)

**Currently implemented (observed):**
- Eligibility: any `SUCCEEDED` payment, requested by paying customer or ADMIN (`requestRefund`); **no time window, no resource-state check** (refunds possible after completion/delivery), partial amounts allowed up to remaining refundable balance (REQUESTED+PROCESSING+SUCCEEDED counted).
- Execution: **manual only.** Gateway `refund()` throws by design; admin completes with `evidenceNote` + `manualReference` (off-platform movement), writes `REFUND_DEBIT` + prorated earning-reversal `ADJUSTMENT` entries, blocks completion if payout balance would go negative, audit-logged. Reject path exists (status FAILED with reason).
- Idempotency: sha256(payment:amount:lowercased reason) — same amount with different reason text is a distinct request (still balance-bounded).
- No automatic refund on cancellation of any resource (order/booking/appointment/product-order cancels do not create refunds).

**Decisions needed:**
1. Eligible states per resource (e.g. product order: before shipment? after delivery?; appointment: before/after completion; contract order: before/after acceptance/completion; completed work generally).
2. Window: none (current), fixed days post-payment, or event-based (e.g. until payout released — interacts with P-04 hold).
3. Who may initiate per state (customer self-service vs admin-only after completion, etc.) and evidence requirements for each tier.
4. Full vs partial rules: partial currently unrestricted within balance; decide caps/conditions (e.g. partial only via admin review).
5. Cancellation coupling: which cancellations auto-create refund requests (currently none) vs manual.
6. Execution channel: keep manual-with-evidence (current) vs implement gateway refunds (requires verified SSLCommerz refund API access — `FUTURE_CAPABILITY`, do not assume availability).
7. Fee treatment on refund: prorated net reversal (current) vs fee retained/refunded — interacts with P-01.

## P-06 — Payout policy
**Status:** `USER_APPROVED_POLICY` (manual, BDT 500 minimum, weekly schedule — delegated baseline 15B.1.2) · Automation: `FUTURE_CAPABILITY` · Implementation: minimum **IMPLEMENTED 15C.6** (BDT 500 enforced server-side at request, inside payout lock; BDT-only scope documented); weekly schedule remains `UNDECIDED` pending product decision (processing day/timezone/cutoff) — see 15C.6 report

**Currently implemented:** any freelancer/seller/provider may request a payout ≤ available balance (earnings − reversals − reservations, advisory-locked, per recipientType+currency); **no minimum amount, no schedule, no eligibility window**; admin approves → processing → paid manually with evidence+reference; PAID writes `PAYOUT_DEBIT` ledger; requester can cancel own REQUESTED payout; all admin transitions audit-logged. Currency validated as 3-letter code but any currency with balance is allowed.

**Decisions needed:** minimum payout threshold; schedule (on-demand current vs weekly/monthly batches); hold interaction (P-04); manual-ops staffing vs automated rails (requires payout provider/`FUTURE_CAPABILITY`); failed-payout retry/return handling (currently FAILED releases reservation; re-request is manual); tax/KYC prerequisites for payees (none exist today); currency scope (BDT-only vs multi — see P-10).

## P-07 — Payment expiry
**Status:** `USER_APPROVED_POLICY` (30-minute server-side idempotent expiry — delegated baseline 15B.1.2) · Implementation: **IMPLEMENTED 15C.7** (initiation+settlement boundary enforcement, product-order cancel+stock restore exactly once, admin sweep endpoint; appointment auto-cancel intentionally not introduced)

**Currently implemented:** `PaymentStatus.EXPIRED` exists in the enum but is **never assigned**; PENDING/PROCESSING payments never expire; re-initiation reuses the existing Payment row (new attempt, same deterministic `tran_id`); no sweeper/job exists; reconciliation has no staleness check. Resource side-effects of unpaid states today: product stock is decremented at checkout (before payment) and only restored on cancel; appointment slots are blocked by PENDING bookings indefinitely; contract orders sit unpaid indefinitely.

**Decisions needed:** expiry window per source (e.g. hours for appointments vs days for orders); what expiry does to the linked resource (release slot? restore stock? cancel order? — each is a business rule with its own side effects); retry behavior after expiry (new Payment vs revive — currently impossible since one Payment per resource; expiry would need a re-initiation path); whether a background sweep job is required (likely yes — new infrastructure decision); reconciliation finding for near-expiry pendings in the interim.

## P-08 — Chargebacks and disputes
**Status:** `USER_APPROVED_POLICY` (freeze + documented manual handling — delegated baseline 15B.1.2) · Implementation: **IMPLEMENTED 15C.8** (Chargeback model + prorated freezes all payee types + capped debit/reversal resolution; gateway automation FUTURE_CAPABILITY)

**Currently implemented:** zero chargeback handling in payments code. The separate `Dispute` model attaches only to contract `Order` (statuses OPEN→UNDER_REVIEW→AWAITING_*/RESOLVED/REJECTED/CLOSED) with no payment, ledger, or earning linkage; dispute resolution does not move money. Refund flow (P-05) is the only money-back mechanism.

**Decisions needed:** dispute lifecycle design (intake channels incl. gateway chargeback notifications if/when SSLCommerz exposes them — capability unverified, do not assume); evidence requirements and response SLAs; automatic earning/payout freezes while a dispute is open (interaction with P-04 holds and payout reservations); ledger representation of chargeback debits vs refund debits; reconciliation detection (new finding codes); named operational owner for manual review queues (also covers P-04 risk-hold and manual-review appointment holds).

## P-09 — Staging isolation
**Status:** `BLOCKED_BY_STAGING` (unchanged by 15B.1.2; no sandbox transaction authorized)

**Carried-forward 15B.1 finding (exact):** staging isolation is **NOT established**. Local callback/IPN URL values are remote https hosts (hostnames withheld); their environment identity is unverified, so a sandbox IPN could reach a non-isolated deployment and the wrong database. No staging frontend/API/database exists; no cloud dashboard access was available in prior phases; creating resources may be paid/disruptive and needs explicit approval.

**Evidence required to clear (all mandatory, none currently satisfied):**
1. Separate staging frontend deployment (distinct project/URL from production).
2. Separate staging API deployment with sandbox-mode payment config (`PAYMENT_PROVIDER=sslcommerz`, `SSLCOMMERZ_IS_LIVE=false`).
3. Separate staging database, provably distinct from production (different host/credentials; migration/seed state documented).
4. Sandbox-only SSLCommerz credentials configured only on staging (values never printed; presence verified via provider-status).
5. All four callback/IPN URLs verified to target the staging API (hostnames recorded in the staging runbook at approval time).
6. Proof no production webhook/database routing is involved (e.g. staging IPN received + processed only in staging DB during a controlled test).
7. Synthetic test accounts on staging; isolated logs/audit.
Until every item is evidenced, **no sandbox transaction is authorized** (see roadmap).

## P-10 — Currency scope
**Status:** `USER_APPROVED_POLICY` (BDT-only initial release — delegated baseline 15B.1.2) · Multi-currency: `FUTURE_CAPABILITY` · Implementation: **IMPLEMENTED 15C.9** (assertBdtCurrency at initiation/provider/settlement; BDT-only payout requests; legacy non-BDT refunds/chargebacks follow original currency)

Resource currencies are free-form strings snapshotted into payments; earnings/payouts are segregated per currency. Decide: BDT-only (enforce allowlist at resource/payment creation) vs intentional multi-currency (gateway account currency must match; SSLCommerz sandbox is BDT-centric — capability limits to be verified before any multi-currency promise). Affects initiation validation, payout requests, and reconciliation currency checks.

## P-11 — Direct service-booking payment
**Status:** `USER_APPROVED_POLICY` (no direct booking payment in initial release — delegated baseline 15B.1.2) · Current implementation matches (absent by design today)

Today a `Booking` cannot be paid; money enters only via contract `Order`. Decide whether direct booking payment is wanted (new Payment source, eligibility by booking status, settlement side-effects on booking) or whether contract-mediated payment is the intended model permanently. This register does not presume either.

---

## Decision summary table

| ID | Decision | Status | Blocks sandbox E2E? |
|---|---|---|---|
| P-01 | Platform fee model/value/bearer | USER_APPROVED_POLICY (2%/200bps, payee-only) — **IMPLEMENTED (15C.1)** | Sandbox still blocked by P-09 |
| P-02 | Appointment pay timing | USER_APPROVED_POLICY (after CONFIRMED, before start) — **IMPLEMENTED (15C.2)** | Sandbox UI E2E still blocked by P-09 |
| P-03 | Contract/project pay timing (+milestones) | USER_APPROVED_POLICY (ACTIVE, pay before work; milestones FUTURE_CAPABILITY) — **IMPLEMENTED (15C.2 initiation + 15C.3 fulfillment blocking)** | Sandbox UI E2E still blocked by P-09 |
| P-04 | Escrow/hold + risk-hold release | USER_APPROVED_POLICY (7-day hold) — **IMPLEMENTED (15C.4)** | Risk-hold manual release path remains future work |
| P-05 | Refund eligibility/windows/channel | USER_APPROVED_POLICY (tiered, manual initial) — **IMPLEMENTED (15C.5)** | Gateway automation remains FUTURE_CAPABILITY |
| P-06 | Payout minimums/schedule/automation | USER_APPROVED_POLICY (manual, BDT 500 min, weekly) — **minimum IMPLEMENTED (15C.6)**; weekly schedule UNDECIDED (decision needed: day/timezone/cutoff) | Automation FUTURE_CAPABILITY |
| P-07 | Payment expiry + sweep | USER_APPROVED_POLICY (30-min server-side expiry) — **IMPLEMENTED (15C.7)** | Operational cron trigger still required (documented; correctness independent of sweep) |
| P-08 | Chargebacks/disputes | USER_APPROVED_POLICY (freeze + manual handling) — **IMPLEMENTED (15C.8, manual recording)** | Gateway automation FUTURE_CAPABILITY; P-09 still blocks sandbox |
| P-09 | Staging isolation | BLOCKED_BY_STAGING | **Yes — hard blocker** |
| P-10 | Currency scope | USER_APPROVED_POLICY (BDT-only initial) — **IMPLEMENTED (15C.9)** | Resource-creation currency labels remain free-form (payment boundary enforced); legacy non-BDT records untouched |
| P-11 | Direct booking payment | USER_APPROVED_POLICY (none in initial release) — matches current implementation | No (contract path exists) |

*End of register. Phase 15B.1.2 adoption: P-01 was explicitly user-approved; P-02…P-08/P-10/P-11 record the delegated recommended baseline selected by the assistant per user instruction. Adopted ≠ implemented — every item above still requires its implementation phase, and P-09 continues to block any sandbox transaction.*
