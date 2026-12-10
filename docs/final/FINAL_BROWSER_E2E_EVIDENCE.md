# SkillBridge — Final Browser E2E Evidence Log

**Date:** 2026-12-10 · **Environments:** staging (fix code, preview frontend + canonical staging API) — production read-only probes only.
Every row below was **actually clicked/filled/submitted** unless marked otherwise. Synthetic staging accounts only; no production interaction beyond read-only health/status probes.

## Customer (staging-customer@skillbridge.test)
- Discovery: `/services` search “fitness”→1 result; Clear filters→21; category Events & Lifestyle→2; sort low→high (cheapest first); pagination→Page 2 (different first item). [Guest+customer]
- Booking: Alpha service detail → date 2026-12-14 → Check availability (slots returned) → slot click (highlight verified) → notes → **Submit** → REQUESTED in My bookings.
- Pre-completion review probe (Delta REQUESTED): deep-link submit → rejected, 0 reviews created.
- Product: TEST16 Product detail → Add to cart (“Added to cart”) → cart checkout (synthetic address) → **Place order** → PAID after Stripe test payment; second order likewise; third order declined-card attempt → Stripe decline shown, order stays pending.
- Appointment: (15F prod-verified; staging provider built in 15F-staging pass — see Phase 15F report).
- Project: create TEST16 Project → draft → **Publish** → proposals inbox.
- Proposal accept → contract created → **Accept contract** (timestamp persisted).
- Order: pay via Stripe (BDT 7,500) → PAID/SUCCEEDED → **Accept delivery** after freelancer submission → COMPLETED.
- Disputes: product-order attempt rejected (“Order not found”); contract-order attempt pre-work rejected (“not eligible”); post-submission dispute **OPEN** created.
- Reviews: booking review submitted via deep link (PUBLISHED, “Service booking”); duplicate rejected; **Reviewed** badge on bookings; order review submitted (PUBLISHED, “Order ORD-…”); aggregation total=2 avg=5.
- Payments: history shows 3 SUCCEEDED + 1 PROCESSING (declined attempt); refund request submitted on Order1 (→ admin completion, below).
- Messages: sent “TEST16 synthetic message…” in order conversation (timestamped);
- Notifications: opened via Open link (pre-approval pass); list verified.

## Freelancer (staging-freelancer@skillbridge.test)
- Services: created Alpha/Bravo/Charlie/Delta/Echo/Foxtrot (PENDING), **Delete Alpha→ARCHIVED** (badge verified), **Delete Bravo→hard-deleted** (absent after reload).
- Seller: profile created ACTIVE; product DRAFT→**Publish→ACTIVE**; order fulfillment Processing→Shipped→Delivered only after payment (pre-payment attempt rejected by server); **Archive** product on prod pass / staging product remains ACTIVE (3 orders placed against it).
- Provider: profile saved ACTIVE; appointment service ACTIVE; availability Mon 09–17 saved.
- Bookings: Accept→Complete Alpha (COMPLETED cross-verified by customer).
- Contract: Accept contract → ACTIVE; Order CREATED observed.
- Work: Start work → IN PROGRESS; submit delivery with message → SUBMITTED (timeline entries verified).
- Proposal: discovered TEST16 Project → submitted 750000 proposal → PENDING → ACCEPTED on award.
- Earnings: seller gross/fee/net exact (1000−20=980 ×2); payout request 50000 rejected (“exceeds available balance” — 7-day hold).
- Messaging: opened conversation, saw customer message, **replied** (timestamped); notifications 11 unread → **Mark all read → 0**.
- Cross-owner (freelancer2 registered in-session): DELETE foreign Delta service → **403**; accept foreign booking → **403**.

## Admin (staging-admin@skillbridge.test, bootstrapped this phase)
- Approvals: Echo **Approve**, Foxtrot **Reject** (plus Alpha/Bravo/Charlie/Delta under interim code — see 15F report honesty note).
- Categories: create via BFF API 201 (no create UI — defect noted); delete empty 200; delete non-empty **409**; audit events verified each step.
- Audit logs: final recount **total 4** [CREATED, DELETED, APPROVED, REJECTED] with actor “Staging Admin 15F”; unauthorized customer approve/delete attempts (403) added **zero** rows.
- Disputes: queue → Resolve with note → RESOLVED (no financial movement).
- Chargebacks: record (confirm dialog) → OPEN freeze → **Payee lost** (confirm) → reversal **980.00** exact; duplicate-event second case → closed as **Duplicate**, no double reversal.
- Refunds: queue → **Mark manual complete** (reference+evidence, confirm) → SUCCEEDED, seller reversals → **1,960.00** total exact.
- Reconciliation: **Run → COMPLETED, 0 findings** (Critical 0/High 0).
- Finance aggregates live-verified (stripe/configured, fee 200bps, gross/net/reversals above).

## Payment-provider interactions (browser)
- SSLCommerz Pay now → “could not initialize payment session” (no redirect) — blocker evidence.
- Stripe: `cs_test_` redirect → checkout page “BDT 1,000.00 / bdt” → test card 4242… success ×3; declined card 4000…0341 → “Your card was declined. Try another card.”
- Stripe dashboard (test): destination deliveries 0% error; **Resend** → “Resent manually” → no double settlement (dedup verified).

## Negative/authorization checks executed
Customer approve→403 · customer2 delete→403 · freelancer2 delete foreign→403 · freelancer2 accept foreign booking→403 · IDOR review (customer2 on customer1 booking)→rejected · pre-completion review→rejected · duplicate review→rejected · dispute on product order→rejected · dispute pre-work→rejected · payout under hold→rejected · seller fulfillment pre-payment→rejected · guarded category delete→409 · declined card→no charge/order pending.

## Not executed (with reason)
- Positive payout approval→paid: blocked by 7-day hold design (no releasable balance exists); unit-proven instead.
- Expired-session live flow: 35-min session vs session length; unit-proven expiry/sweep logic.
- Appointment-product review sources: not implemented (booking+order only).
- Responsive/mobile viewport: no viewport tooling in harness.
- Live Stripe/SSLCommerz production payments: prohibited (no real money in tests).
