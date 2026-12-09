# Phase 15C.8 — Dispute & Chargeback Hardening (P-08): Implementation Report

**Date:** 2026-12-09
**Scope:** P-08 only. No gateway dispute/chargeback API integration (none exists or was verified); chargebacks are admin-recorded from externally supplied provider notices. All DB-backed tests ran on proven disposable isolated schemas with mocked providers; dev schema verified untouched afterwards.

## 1. Read-only audit findings
- **Disputes (existing):** `Dispute` links only to contract `Order` (IN_PROGRESS/SUBMITTED/REVISION_REQUESTED/COMPLETED), participant-created, payout advisory lock on create (15C.5), admin status transitions with mandatory resolution notes + audit + notifications. Freeze is derived in `PayoutsService.computeAvailable` (freelancer earnings only, full-net while unresolved).
- **Chargebacks (before this phase):** no model, fields, endpoints, or handling anywhere (grep-verified). `Payment`/`PaymentAttempt`/`WebhookEvent` carry provider references suitable for *linkage*, but nothing represented a chargeback case, its amount, evidence, or resolution. Reusing `Dispute` would have been unsafe: it requires a contract `Order`, so seller/appointment chargebacks could not be represented.
- **Ledger:** no chargeback debit type existed; refund-completion accounting (snapshot prorating, payout-lock balance guard, dedupe) was directly reusable.
- **Locks:** payout requests, refund completions, and (since 15C.5) dispute creation serialize on `payout:{payee}:{type}:{currency}`; chargeback creation/resolution now join the same lock order (payment row → payout advisory lock, mirroring refund completion).

## 2. Chargeback model and lifecycle (implemented)
New `Chargeback` model (migration `20261209000000_add_chargebacks`, additive only; applied to the local loopback dev DB via `db execute` for client generation because the dev DB has pre-existing unrelated migration drift that blocks `migrate dev` — isolated test schemas receive it via `migrate deploy` normally):
- Links: `paymentId` (FK, Restrict), provider + optional `providerEventId` (unique per provider) + `providerReference`, `amountCents`, `currency` (derived from the Payment, never client-trusted), `status` (`OPEN → UNDER_REVIEW → RESOLVED_PAYEE | RESOLVED_CUSTOMER | CLOSED_DUPLICATE | CLOSED_INVALID`), reason/evidence/resolution notes, reviewer + timestamps.
- New ledger type `CHARGEBACK_DEBIT` (additive enum value). No parallel ledger; reversals reuse the `EARNING_REVERSAL_*` adjustment convention keyed by chargeback id.
- **Creation** (`POST /payments/admin/chargebacks`, ADMIN): payment must be `SUCCEEDED`; amount ≤ payment amount; duplicate `(provider, providerEventId)` returns the existing case (conflict if it belongs to a different payment); audit-logged. No provider call is made and no provider payload is treated as authoritative beyond the recorded identifiers supplied by operations.
- **Resolution** (`POST /payments/admin/chargebacks/:id/resolve`, ADMIN): `UNDER_REVIEW` (non-terminal), `PAYEE_WON`, `DUPLICATE`, `INVALID` (freeze lifts, no accounting), `PAYEE_LOST` (accounting below). Terminal resolutions are idempotent (re-resolving returns the row untouched). Resolution note/evidence required for terminal outcomes; all actions audit-logged with amounts and actor.

## 3. Freeze and payout accounting (exact behavior)
In `computeAvailable` (all three payee types uniformly):
- Unresolved chargebacks (OPEN/UNDER_REVIEW) freeze the **prorated net portion** `floor(chargebackAmount × net / gross)`, capped at net — same treatment as unresolved refunds; refund and chargeback freezes on the same earning take the **maximum** portion (same funds frozen once, never double-subtracted).
- Dispute freeze (freelancer/contract orders) remains full-net and takes precedence within the same max/cap logic.
- Holds still apply first (unreleased earnings are held regardless of freezes); completed reversals then subtract globally — a chargeback surviving past the 7-day boundary keeps its freeze until resolved (tested).
- `requestPayout` enforces inside its advisory-locked transaction, so held/frozen/reserved/reversed amounts can never satisfy a payout, minimum included.

**Payee-lost accounting:** debit = `min(chargebackAmount, paymentAmount − ΣcompletedRefunds − ΣpriorChargebackDebits)`; reversal = remaining net if the debit completes the remaining gross, else prorated `floor(effectiveDebit × net / gross)`, capped at remaining net and deduped by chargeback id. Balance guard mirrors refund completion (blocks if it would drive payout-reserved balance negative). A completed refund therefore caps the chargeback debit (tested: 60000 refunded of 100000 → chargeback debit 40000, reversal brings total reversed net to exactly 98000 — no double-reverse). Payee-won/du­plicate/invalid resolutions create **no** ledger entries.

## 4. Authorization and evidence security
Creation/resolution/list are ADMIN-only at route *and* service layers (customers/freelancers/sellers/providers → 403, tested at service level). Payees cannot resolve their own cases. Evidence fields are admin-supplied free text stored on the row and surfaced only in admin responses; no provider credentials/payloads are logged (audit metadata carries ids/amounts/flags only). Existing dispute ownership/role protections untouched.

## 5. Concurrency evidence
Chargeback create/resolve take the payment row lock plus the payout advisory lock in refund-completion order; payout requests serialize on the same advisory lock. Tested: chargeback-create racing a full-balance payout request → freeze effective immediately after commit and any subsequent payout rejected; repeated resolutions (incl. PAYEE_LOST after terminal) create no duplicate debit/reversal entries. Dispute-create lock from 15C.5 retained.

## 6. Tests (isolated schemas, serial)
New `chargeback.integration.test.mjs` (6 tests): creation+prorated freeze+duplicate-event idempotence+amount ceiling+admin-only; payee-won release + terminal idempotence (zero ledger effects); payee-lost capped debit+reversal over an existing completed refund (no double-reverse, repeat-safe); seller+provider symmetric freezes and unrelated-earning isolation; freeze surviving the hold-release boundary; create-vs-payout race + resolution authorization.
Regression: dispute integration **4/4**, payment suites **65/65** (payment 10, callback-ipn 5, hardening 7, product-order 6, appointment 7, payout 8, refund-earning 11, reconciliation 4, finance-summary 4, contract-order 3, dispute 4 — chargeback suite counted separately at 6), unit **23/23** (incl. new freeze-proration cases). Zero failures/skips. API build PASS · web typecheck PASS · web production build PASS · ESLint changed files PASS. Dev schema verified untouched (0 payment/refund/payout/ledger/chargeback rows in `public`); today's isolated schemas all dropped; pre-existing `phase*` leftovers untouched.

## 7. Remaining limitations / operational requirements
- **No provider integration:** chargebacks are recorded manually by admins from gateway notices; no SSLCommerz dispute/chargeback webhook or API exists in code, and none was invented. Chargeback *evidence* is free-text operational notes, not provider-verified payloads.
- Manual-review holds from risk/expiry (15C.2/15C.7) still have no release UI (unchanged residual).
- A payout already *reserved* in the same instant before a dispute/chargeback commits remains reserved for admin review (freeze applies to new allocations immediately; documented in 15C.4/15C.5).
- P-06 weekly schedule (decision pending), P-10 BDT allowlist (non-BDT requests still permitted by payout path), and **P-09 staging isolation (`BLOCKED_BY_STAGING`)** remain open; no sandbox transaction is authorized.

## 8. Safety confirmation
No SSLCommerz/gateway request, sandbox checkout/callback/IPN, production/staging DB operation, env/deployment change, or real payment/refund/payout/settlement/chargeback occurred. The only schema change is the additive local migration above; all DB-backed tests ran on disposable isolated schemas with scoped cleanup; no credentials were printed.
