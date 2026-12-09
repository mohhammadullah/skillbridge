# Phase 15C.3 — Unpaid Contract Fulfillment Blocking: Implementation & Test Report

**Date:** 2026-12-09
**Scope:** P-03 fulfillment protection only. No gateway/sandbox/production operation occurred; all DB-backed tests ran on proven disposable isolated schemas (15B.2 pattern, re-verified: loopback host, appended schema param wins, scoped DROP cleanup, all providers mocked/stubbed).

## 1. Transition inventory (preflight findings)
Every `Order` is contract-linked (`contractId` is required + unique in `prisma/schema.prisma`), so the gate scope is **all orders** — there are no non-contract `Order` rows to accidentally affect. All fulfillment transitions funnel through one private method, `OrdersService.transition` (`apps/api/src/orders/orders.service.ts`), already row-locked (`SELECT … FOR UPDATE` on the order) and party/role-checked:

| Transition | From → To | Actor | Gated in 15C.3? |
|---|---|---|---|
| `start` | CREATED/REVISION_REQUESTED → IN_PROGRESS | freelancer | **Yes** |
| `submit` | IN_PROGRESS → SUBMITTED | freelancer | **Yes** |
| `requestRevision` | SUBMITTED → REVISION_REQUESTED | customer (revision-limit checked) | **Yes** |
| `complete` | SUBMITTED → COMPLETED | customer | **Yes** |
| `cancel` | CREATED/IN_PROGRESS/REVISION_REQUESTED/SUBMITTED → CANCELLED | either party | **No (exempt)** — unpaid cancel is legitimate and moves no money |

No other backend path transitions Order status today: contract acceptance only *creates* the order; settlement writes Payment/ledger/earning rows without touching `Order.status`; dispute/review modules were checked and do not transition orders. The central `transition()` is therefore the single authoritative enforcement point.

## 2. Implementation
In `transition()`, after the existing from-status validity check and before any mutation (still inside the order-row-locked transaction), for every non-CANCELLED target:
1. `order.contract.status` must be `ACTIVE` — else 409 *"Contract must be ACTIVE before fulfillment"* (covers cancelled/rejected/expired/draft contracts).
2. The linked Payment (`tx.payment.findUnique({ where: { orderId } })`) must exist with persisted status **`SUCCEEDED`** — else 409 *"Contract order payment must be successfully settled before work can proceed"*. PENDING, PROCESSING (including risk/manual-review holds), FAILED, EXPIRED, and absent payments never count as paid. Authority is the persisted Payment row only; no client input is consulted.
3. `cancel` is exempt, preserving legitimate unpaid cancellation.

Payload: `orderInclude` now also selects `payment.status`, so UIs can gate accurately. Frontend: freelancer order detail hides Start/Submit unless `payment.status==="SUCCEEDED"` (with an explanatory notice); customer order detail gates Accept-delivery and the revision section the same way. Backend remains authoritative regardless of UI.

## 3. Concurrency / race safety
- Fulfillment transitions lock the order row and re-read payment state inside that transaction → check-and-transition is atomic w.r.t. other order transitions.
- Settlement locks the Payment row and re-reads locked status; `SUCCEEDED` is terminal there (later FAILED/CANCELLED events cannot overwrite it; duplicates return early). Therefore once the gate observes `SUCCEEDED`, that state cannot regress underneath the transition.
- Initiation (15C.2) locks order + contract rows; start cannot interleave between initiation's eligibility check and Payment creation — and even if it could, a just-created payment is PENDING, which the gate rejects.
- Settlement-vs-start race: if start reads first → rejects (safe direction; retry succeeds after settlement, tested); if settlement commits first → start proceeds on a genuinely SUCCEEDED payment. No interleaving produces start-on-unpaid (tested invariant).
- Concurrent duplicate completes on a paid order: exactly one succeeds (order lock + status re-check), tested.

## 4. Tests executed (serial, isolated schemas, mocked providers)
New/updated coverage in `apps/api/tests/payment.integration.test.mjs` (+1 test):
- No payment → start 409, status unchanged; PENDING/PROCESSING/FAILED/EXPIRED payments → start 409 each.
- Unpaid cancel succeeds (exempt path).
- Pre-seeded IN_PROGRESS (no payment) → submit 409; pre-seeded SUBMITTED (no payment) → complete 409 and revision 409.
- DRAFT and CANCELLED contracts with SUCCEEDED payment rows → start 409 (ACTIVE gate).
- Authorization preserved (customer start 403, non-party submit denied).
- SUCCEEDED payment → full lifecycle start→submit→revision→start→submit→complete all pass.
- Concurrent completes ×3 → exactly one fulfills.
- Settlement-vs-start race → invariant holds either interleaving; retry after settlement succeeds.

Results:
- `payment.integration.test.mjs`: **9/9 pass** · `payment-appointment`: **6/6** (15C.2 gate intact) · callback-ipn 5/5 · webhook-hardening 7/7 · product-order 5/5 · payout 5/5 · refund-earning 9/9 · reconciliation 4/4 · finance-summary 4/4 → **integration total 54/54 pass, 0 fail, 0 skipped**.
- `contract-order.integration.test.mjs`: **3/3 pass** (raw-status lifecycle style unaffected); `http-authorization.integration.test.mjs`: **9/9 pass**.
- Payment unit tests: **14/14 pass** (15C.1 fee unchanged).
- API build PASS · web typecheck PASS · web production build PASS · ESLint on changed files PASS.
- Post-run: dev schema 0 payment/refund/payout/ledger rows; today's nine isolated schemas all dropped by test cleanup; pre-existing `phase*` leftovers untouched.

Two initial test failures were in my new test seeding only (exclusion-constraint collisions from overlapping seed windows; a `Risk hold:`-seeded PROCESSING payment correctly staying held) — fixed in test data, no product-code changes, no assertions weakened.

## 5. Remaining gaps (explicitly not in 15C.3)
- Settlement itself still does not advance `Order.status` (payment and fulfillment states remain separate records; the gate reads Payment status directly).
- P-04 hold, P-05 refund tiers, P-06 payout minimum/schedule, P-07 expiry, P-08 freezes, P-10 currency allowlist: unimplemented.
- P-09 staging isolation: still `BLOCKED_BY_STAGING`; no sandbox transaction authorized.
- Appointment/product fulfillment payment-coupling beyond existing backend rules was out of scope (product orders already gate seller transitions on payment states; appointments settle per 15C.2).

## 6. Safety confirmation
No SSLCommerz request, sandbox checkout, callback/IPN against any real endpoint, production/staging DB access, env/deployment change, or real payment/refund/payout/settlement occurred. All DB-backed tests used disposable isolated schemas on the loopback database with scoped cleanup; no credentials were printed.
