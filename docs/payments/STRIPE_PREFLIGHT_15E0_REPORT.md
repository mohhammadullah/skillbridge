# Phase 15E.0 — Stripe Account Preflight + Staging Integration Preparation

**Date:** 2026-12-09
**Directive:** User elected Stripe instead of SSLCommerz. This phase: verify Stripe account/sandbox/BDT eligibility (read-only), inspect existing payment architecture, and — only if eligible — prepare a staging-only Stripe Checkout integration behind the existing provider abstraction. No Checkout Sessions were created, no webhook events were triggered, no sandbox checkout was run, and **nothing was pushed/deployed** (see §9).

## 1. Stripe account country & eligibility (no sensitive details)

- Authenticated dashboard session obtained via user sign-in handoff; all inspection read-only thereafter.
- **Account country: United States** (Settings → Business → Country). Account display is a named sandbox account; the same Stripe account also carries another product's webhook destination — existing destinations were not touched.
- Live eligibility was **not** assessed and is not needed for this phase; sandbox/test usage only. No KYC/verification steps were bypassed or faked.

## 2. Sandbox availability — VERIFIED

- Dashboard shows “You're testing in a sandbox” banner; URLs under `/test/` (e.g. `/test/apikeys`, `/test/workbench/webhooks`).
- Test publishable key present; one test secret key exists (Full access, created 2026-11-18, last used 2026-11-23). Test keys can also be created. Values were never printed (clipboard transfer + classification only).

## 3. BDT compatibility — VERIFIED at docs level; empirical test deferred (prohibited this phase)

- Stripe official currency documentation lists **BDT among supported presentment currencies** (no asterisk restriction) for card payments; amounts are in minor units (poisha, two-decimal) — matching SkillBridge's `amountCents` model exactly.
- US accounts are Stripe's widest-support category (135+ presentment currencies). Settlement for this account defaults to USD (money-management shows USD bank slot); BDT-presented charges convert to the settlement currency — a settlement-side property that does not affect staging sandbox preparation or the BDT-only charge policy. No BDT settlement bank is configured (none needed for sandbox; live settlement design is out of scope).
- Empirical confirmation (creating a BDT test Checkout Session) is an API call and was **prohibited in this phase**; it remains a next-phase verification step. USD substitution was not used anywhere.

## 4. Existing architecture findings (no engine rewrite)

- Provider abstraction (`PaymentProvider` interface + factory by `PAYMENT_PROVIDER` env) cleanly admits a third adapter; SSLCommerz and Noop implementations untouched.
- Service layer is provider-agnostic: DB-trusted amounts, `assertBdtCurrency` at initiation and settlement, idempotency keys, attempt records, webhook dedupe (`provider_eventId` unique upsert), amount/currency equality vs DB, late-success/risk manual-review holds, 30-min expiry sweep, fee split (200 bps payee-only), ledger/earnings settlement, manual refunds/chargebacks with audit. `provider.refund` is never called by the service (manual flow) — Stripe adapter preserves that.
- Webhook route `POST /api/payments/webhooks/:provider` already passes **raw body** (enabled in `main.ts`) — sufficient for Stripe signature verification without controller changes. Browser callbacks remain SSLCommerz-specific and non-authoritative; Stripe success redirects go to the frontend (env-configured), settlement only via verified webhooks.
- `provider-status` is generic (`provider.name` + `isConfigured()` + fee) — no endpoint change needed.

## 5. Stripe staging implementation — COMPLETED LOCALLY (not deployed)

New `StripePaymentProvider` (`apps/api/src/payments/providers/stripe-payment.provider.ts`), selected by `PAYMENT_PROVIDER=stripe`:

- **Server-created Checkout Sessions only**, `mode=payment`, server-derived `unit_amount` (= persisted `amountCents`), **BDT-only hard assert** (rejects any other currency; never converts), `client_reference_id=paymentId`, metadata `{paymentId, orderId}`, Stripe **idempotency key** from the attempt key, 35-min session expiry (aligned to the 30-min sweep), minimal persisted provider response (no customer PII payloads).
- **Webhook verification with the official SDK** (`constructEvent` over the raw body + `stripe-signature` header). `checkout.session.completed` (paid → SUCCEEDED; unpaid → no transition pending async success), `async_payment_succeeded` → SUCCEEDED, `async_payment_failed` → FAILED, `expired` → CANCELLED. Duplicate/out-of-order events collapse into the existing dedupe + state-machine + manual-hold handling; browser redirects never settle.
- **Environment identity guards:** live secret keys refused unless `STRIPE_ALLOW_LIVE=true`; live-mode events/sessions rejected on test configurations (`livemode` checks). Amounts/currency (upper-cased `BDT`) are matched against DB values by the existing service before any settlement.
- Refunds: throws manual-review (existing admin complete-manual flow unchanged). No Connect, no automated payouts. Stripe processing fees are **not** added to customer charges and are not conflated with the 2% platform fee (ledger logic untouched).
- Approved policies preserved verbatim: 2% payee-only fee, 7-day hold (derived), refund tiers/reversals, BDT 500 payout minimum, chargeback freezes, 30-min expiry, locking/idempotency/audit.

## 6. Tests actually executed (all local, mocked/offline)

| Check | Result |
|---|---|
| `pnpm --filter @skillbridge/api typecheck` | **PASS** |
| ESLint on changed/new provider files | **PASS** |
| `pnpm --filter @skillbridge/api build` | **PASS** |
| Unit: new Stripe spec (9 tests: config gates incl. live-key refusal; BDT session params + idempotency; **genuine SDK signature verification with HMAC-signed payload**; tamper/missing-signature rejection; expired/async-failed/unpaid mapping; live-event rejection; validateTransaction; manual refund) | **9/9 PASS** |
| Unit regression: SSLCommerz provider (10) + payments service (6) | **16/16 PASS** (25/25 total) |

No Stripe API calls, Checkout Sessions, webhook deliveries, or DB writes were made by tests.

## 7. Staging configuration status — PREPARED (inert until code deploy)

- **Render staging API env** now has 20 vars incl. `STRIPE_SECRET_KEY` (test), `STRIPE_WEBHOOK_SECRET` (test), `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL` (staging frontend return paths) — transferred via OS-clipboard paste (length/prefix-class verified; clipboard overwritten). **`PAYMENT_PROVIDER` deliberately left as `sslcommerz`** on staging: the Stripe code is not deployed yet, so flipping now would only make the old code fall back to Noop. Flip is a one-line env change in the deployment phase.
- **Stripe test-mode webhook destination created** (Workbench → Event destinations): “SkillBridge Staging Webhook”, **Active**, URL `https://skillbridge-staging.onrender.com/api/payments/webhooks/stripe`, Snapshot payloads, API version 2026-10-28.endive (dashboard default), listening to exactly the 4 `checkout.session.*` events above. No test events were sent.
- **Secret hygiene incident (handled):** the first webhook signing secret was briefly visible in a dashboard screenshot during setup; it was immediately rolled (expired) in Stripe, the new secret was re-transferred to Render, the old value in Render was overwritten, and the dashboard was left masked. The currently configured staging secret is the rolled value. (The test secret API key was transferred by copy-button only and never displayed.)
- Staging probes after env saves: `/health` ok; `provider-status` still `sslcommerz/configured/200` (expected pre-deploy state). SSLCommerz implementation fully preserved.

## 8. Outstanding blockers / next steps

1. **Deployment authorization:** local commit exists on `main` but was **not pushed** — pushing auto-deploys production (Vercel + Render watch `main`), and this phase prohibits production deployment. Push requires explicit authorization (or a decision to accept the usual auto-deploy pattern with dormant, env-gated code).
2. **Provider flip (post-deploy):** set staging `PAYMENT_PROVIDER=stripe`, verify `provider-status` → `stripe/configured/200` read-only.
3. **Empirical BDT check (next phase):** create one BDT test Checkout Session from staging (first Stripe API call) and deliver one real test webhook; confirm settlement mapping end-to-end. Still gated by the 15D.2 PARTIAL isolation verdict — no session/webhook test until that gate is explicitly lifted.
4. **Scheduler:** unchanged gap from 15D.2 (no expiry scheduler; paid/external decision pending).
5. **Live readiness:** not assessed or claimed. US-account live activation, BDT settlement banking, Stripe fee accounting, and any Connect/payout automation are future decisions.

## 9. Production non-interference evidence

- No production dashboard, env var, service, or project was modified. Post-work probes: production `/health` 200; production `provider-status` = `{"provider":"none","configured":false,"platformFeeBps":0}` (unchanged baseline).
- No code was pushed, so no production (or staging) deployment of the new code occurred; staging redeploys during env saves ran the previously deployed code only.
- Browser tabs used for this phase were closed; clipboard overwritten after transfers.

## 10. Files changed

- `apps/api/src/payments/providers/stripe-payment.provider.ts` (new)
- `apps/api/src/payments/providers/stripe-payment.provider.unit.spec.ts` (new)
- `apps/api/src/payments/providers/index.ts` (factory: `stripe` branch)
- `apps/api/package.json` + `pnpm-lock.yaml` (`stripe` ^23.2.0 dependency)
- `.env.example` (Stripe placeholders, empty secrets)
- `docs/payments/STRIPE_PREFLIGHT_15E0_REPORT.md` (this file)
- `docs/agent-progress/MASTER-PRODUCTION-ROADMAP.md` (Phase 10 note)

## 11. Git status

- Committed **locally only** on `main`: `feat(payments): add Stripe Checkout provider for staging (15E.0)` (see `git log` for hash). **Not pushed** per §8.1.
- Unrelated pre-existing dirty/untracked files preserved untouched: `apps/api/src/booking/booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt`.
