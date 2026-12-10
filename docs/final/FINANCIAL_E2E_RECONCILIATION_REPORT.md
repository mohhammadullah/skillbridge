# SkillBridge — Financial E2E & Reconciliation Report (Staging Sandbox)

**Date:** 2026-12-10 · **Environment:** staging only (Stripe **test mode**; SSLCommerz sandbox attempt blocked — §1). No real money moved anywhere.

## 1. Provider readiness (inspected before any payment attempt)

| Check | SSLCommerz (staging) | Stripe (staging, fix branch) |
|---|---|---|
| Implementation | Existing adapter preserved | Adapter deployed to staging via `fix/f1-f2-f5-staging` (commit `f992996`) |
| Env identity | `PAYMENT_PROVIDER` was `sslcommerz`, `IS_LIVE=false` per setup record | Flipped **staging-only** to `stripe` after SSLCommerz sandbox rejection (below); `STRIPE_*` test vars staged in 15E.0 (secret key test-mode, webhook secret, success/cancel URLs) |
| Sandbox initiation | **FAILED:** “SSLCommerz could not initialize payment session.” (sandbox endpoint rejected credentials; no redirect, no session) → **financial E2E via SSLCommerz BLOCKED** (merchant-side store/credential verification still outstanding — dashboard has no session; user action) | **SUCCEEDED:** `cs_test_…` Checkout Sessions created; page shows “BDT 1,000.00 / Currency: bdt” and sandbox account banner |
| Webhook | n/a (never reached) | Test destination → staging `/api/payments/webhooks/stripe`; deliveries show **0% error rate**; signature verification via official SDK `constructEvent` (unit-proven + live settlements) |
| BDT / minor units | n/a | **Empirically verified:** BDT 1,000.00 and BDT 7,500.00 sessions accepted (poisha minor units = `amountCents` verbatim) |
| Isolation | Callbacks staging-only (15D.2); no prod callback possible | Success/cancel URLs = staging frontend; webhook destination = staging API; livemode/test-key guards in adapter (live key refused, live events rejected — unit-proven) |

## 2. Payment workflows exercised (browser, staging)

| # | Workflow | Result |
|---|---|---|
| 1 | Product checkout success (Order1 BDT 1,000) | ✅ Stripe test card 4242… → PAID; payment SUCCEEDED; fee 20.00, seller net 980.00 |
| 2 | Contract-order checkout success (BDT 7,500) | ✅ PAID/SUCCEEDED; freelancer net 7,350.00 (fee 150.00) |
| 3 | Second product checkout (Order2 BDT 1,000) | ✅ PAID/SUCCEEDED (chargeback subject below) |
| 4 | Failed checkout (declined card 4000…0341) | ✅ Stripe decline shown (“Your card was declined”); order stays PENDING PAYMENT; payment PROCESSING (no false success) |
| 5 | Cancelled checkout | ◐ No cancel endpoint by design (return-to-merchant); abandoned session expires via 35-min session expiry + 30-min sweep logic (unit-proven; live expiry not waited out) |
| 6 | Duplicate webhook | ✅ Dashboard **Resend** of a completed event → “Resent manually” delivered → **no double settlement** (payments still 3 SUCCEEDED, balances unchanged) — dedupe by `provider_eventId` upsert |
| 7 | Invalid signature | ✅ Unit-proven (tampered payload rejected by real SDK verification); live forgery not attempted (would require signing secret handling) |
| 8 | Amount/currency mismatch | ✅ Unit-proven (existing payments suite: DB-trusted amount/currency equality before settlement) |
| 9 | Duplicate initiation / idempotency | ✅ Adapter passes attempt idempotencyKey to Stripe; re-clicking Pay after success is blocked by order state (no second payment row: 4 payments total incl. declined-process) |
| 10 | Replay (browser return without webhook) | ✅ Success redirect alone never settles — settlement observed only via webhook (order flipped after delivery; payment Paid timestamp = webhook time) |
| 11 | Unpaid fulfillment blocking | ✅ Seller Processing pre-payment → “Cannot transition order from PENDING_PAYMENT to PROCESSING”; contract order detail states payment gate in text |
| 12 | Payment↔order consistency | ✅ 1 payment per order (3 SUCCEEDED ↔ 2 product orders PAID/DELIVERED + 1 contract order paid→completed path) |

## 3. Platform fee verification (live math)

- Product BDT 1,000.00 → fee **BDT 20.00**, seller net **BDT 980.00** (customer charged exactly 1,000 — fee is payee-side only, never added to customer total).
- Contract BDT 7,500.00 → fee **BDT 150.00**, freelancer net **BDT 7,350.00**.
- Admin finance aggregates matched exactly: GROSS CAPTURED (freelancer) 7,500 · PLATFORM FEES 150 · FREELANCER NET 7,350 · SELLER NET 1,960 (=2×980).
- Integer minor-unit math (no floats): unit-proven rounding (half-up) in fee tests.

## 4. Seven-day hold

- Live: seller/freelancer **AVAILABLE = BDT 0.00** immediately after settlement+completion while TOTAL EARNED (NET) shows full amounts (980×2 seller; 7,350 freelancer contract earning posted at settlement).
- Payout attempt BDT 500 (the minimum) → **rejected** “Payout amount exceeds available balance”.
- Boundary semantics (completion+7 calendar days, derived — no schema clock): unit/integration-proven in prior phases (P-04/P-06 suites). Live release after 7 real days **not waited out** (documented limitation; staging DB expires before a live release could be observed anyway).

## 5. Refund E2E

- Customer requested full refund on Order1 payment (BDT 1,000 minor 100000) via payments page → REQUESTED (count 1).
- Admin **Mark manual complete** with reference `TEST16-REF-1` + evidence note → refund **SUCCEEDED**.
- Ledger: SELLER earning reversals increased by exactly **980.00** (980 chargeback + 980 refund = 1,960 total — see §6/§8 reconciliation). Proportional fee reversal included in the same entry logic (unit-proven tiers).
- Duplicate/concurrent protections: refundable-balance tracking shown per payment (“Remaining refundable”); payout-vs-refund race covered by advisory-lock pattern (unit/integration-proven in 15C suites).

## 6. Chargeback E2E

- Admin recorded chargeback on Order2 payment (BDT 1,000, synthetic provider-event id, evidence note) → OPEN freeze (reversals still 0 at freeze stage, copy verified on-page).
- **Payee lost** resolution (confirm dialog) → reversal **BDT 980.00** exact (fee portion retained by platform per policy math: gross 1000 → debit 980 net earning).
- **Duplicate attempt:** recording a second chargeback (new provider-event id) on the same payment **succeeded in creating a second OPEN case** — no per-payment uniqueness guard at create-time (defect D-CB1). Resolved it as **Duplicate** → closed with **zero additional reversal** (reversals stayed exactly 980 from this payment). Recommend adding a uniqueness/application guard (one open/resolved-lost chargeback per payment) — tracked in final report.

## 7. Disputes

- Product-order dispute attempt → rejected “Order not found” (disputes are contract-order scoped by design).
- Contract-order dispute pre-work (CREATED) → rejected “not eligible in current state”.
- Post-submission dispute → **OPEN** → admin **Resolve** with note → RESOLVED, **no auto-refund** (payment/earnings unchanged — confirmed by finance snapshot after resolution).
- Earnings freeze during dispute: dispute resolution path does not itself reverse (separate refund/chargeback workflows) — verified by unchanged reversals at resolve time.

## 8. Reconciliation (live, staging admin)

`Run reconciliation` executed → **COMPLETED, RUNS 1, FINDINGS 0 (Critical 0 · High 0)** across payments, provider references, webhook events, ledger entries, earning snapshots, refunds, chargebacks, payouts (none). Balances reconcile to the cent with §§3–6 amounts above. Audit event `RECONCILIATION_RUN_CREATED` pattern verified in code + prior audit-log recounts.

## 9. Payouts (positive path)

Not live-exercised: every staging earning is inside the 7-day hold (AVAILABLE=0), so no lawful payout ≥ BDT 500 can be requested yet. Minimum-enforcement and held-funds rejection verified live (§4); approval/processing/paid transitions are unit/integration-proven (15C.6 suites) and admin-queue-verified empty. **Remaining blocker:** time travel/release — either wait (staging DB expires first) or accept unit-level proof for the payout happy path.

## 10. Expired/late callbacks

- Session expiry set to 35 min in adapter; DB sweep at 30 min (admin endpoint, no scheduler configured — known gap from 15D.2, unchanged).
- Late-success manual-review hold: unit/integration-proven (15C.7); live late callback not simulated (would require holding a Stripe session open >35 min then paying — session would be expired/invalid at Stripe, which is itself the correct outcome).

## Bottom line

Sandbox money lifecycle **verified live** on Stripe test mode: checkout (success/decline), webhook settlement + dedupe, 2% fee math, hold enforcement, refund completion + reversal, chargeback freeze→payee-lost reversal, dispute lifecycle, exact reconciliation. SSLCommerz staging path remains **blocked at credential validity** (documented, no fallback attempted).
