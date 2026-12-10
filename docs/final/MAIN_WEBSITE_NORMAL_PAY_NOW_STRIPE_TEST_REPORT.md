# Main Website Normal Pay Now — Stripe Test Mode Report

Date: 2026-12-10
Main website: https://skillbridge-eight-umber.vercel.app
Code commit: `bc88f41` on `main` (this report follows on `main`). Live Stripe payments remain **disabled** everywhere; only Stripe **test-mode** credentials are configured.

## Exact normal Pay Now flow (the only payment experience)

1. Open the main website → normal login (`/login`) as a customer.
2. Dashboard → My Bookings (`/dashboard/customer/bookings`).
3. Open a completed booking → click the existing **Pay Now** button.
4. The normal payments BFF initiates via the production API; the API derives customer/payee/amount/currency/booking server-side (booking snapshot price, BDT-only, ownership + COMPLETED checks, one payment row per booking) and returns a Stripe **test-mode** Checkout URL. The BFF pins the return origin server-side; the API exact-match validates it against `PAYMENT_RETURN_BASE_ALLOWLIST` and returns to `/dashboard/customer/bookings?payment=success|cancelled&bookingId=…`.
5. Stripe Checkout (test card) → return to the normal bookings page → the page polls `payments/me` until the signed webhook settlement appears → **PAID** badge (+ amber **TEST** badge for test-mode payments). Declines/cancels leave the booking unpaid with Pay Now still available.
6. The bookings page, customer payments page, freelancer earnings page and admin finance page all carry an unmistakable **STRIPE TEST MODE** disclosure whenever flagged test payments exist / test mode is configured.

No `/demo` visit, demo login, demo booking or demo-only button is involved (the `/demo` surface was removed — see below).

## Stripe test environment variables configured (names only)

Production API (Render `skillbridge`): `PAYMENT_PROVIDER=stripe`, `STRIPE_SECRET_KEY` (copied from staging; verified `sk_test_`-prefixed by classification only, never printed), `STRIPE_WEBHOOK_SECRET` (signing secret of the new production-*URL* destination in the same Stripe sandbox; transferred clipboard-only), `STRIPE_SUCCESS_URL`, `STRIPE_CANCEL_URL` (both to the normal main bookings page), `STRIPE_ALLOW_LIVE=false`, `PLATFORM_FEE_BPS=200` (aligned to the approved 2% policy), `PAYMENT_RETURN_BASE_ALLOWLIST` (main + staging canonical origins). No staging database/JWT/session/cookie secrets were copied — only the Stripe test-mode configuration above.

Webhooks: sandbox destination **"SkillBridge Production Webhook (Test Mode)"** → `https://skillbridge-p06d.onrender.com/api/payments/webhooks/stripe`, Snapshot payloads, API version `2026-10-28.endive`, listening to `checkout.session.completed`, `checkout.session.expired`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed` — mirroring the staging destination. Settlement is webhook-signature-verified only; browser returns are never authoritative.

Frontends: `NEXT_PUBLIC_PAYMENT_TEST_MODE=true` and `PAYMENT_RETURN_BASE_URL` (per-project canonical origin) on both Vercel projects. Obsolete `DEMO_API_URL`/`DEMO_FRONTEND_URL` variables were deleted from both projects.

## Test/real financial separation

- Migration `20261210120000_payment_test_mode_flag`: additive `Payment.isTestMode` (default `false`) + index; historical Stripe `cs_test_*` sessions/attempts backfilled to `true`. Existing rows/revenue untouched.
- Providers expose `isTestMode()` (Stripe: `sk_test_` only; live keys remain refused unless `STRIPE_ALLOW_LIVE=true`, which is not set). Every initiated payment is flagged at creation and re-affirmed at checkout initiation (so reused pre-flag rows are corrected on initiation, never silently).
- Payout availability (`computeAvailable`) excludes test-mode earnings and test-mode reversal ledger entries for all recipient types — test settlements can never become payable balances or payouts.
- Earnings summaries return real totals plus separate `testModeTotals`; items carry `isTestMode`. UI shows a distinct amber test-earnings card and **TEST** labels.
- Admin summary: real `payments/refunds/earnings/…` aggregates exclude test payments; separate `testPayments/testEarnings/testSellerEarnings/testProviderEarnings/testRefunds/testEarningReversals` returned and rendered as an excluded test-mode card. Payout liabilities are unaffected by test records.
- Reconciliation: booking-source payments now count correctly in source validation and reversal mapping (pre-existing bug fixed), and the run summary includes a `testMode` breakdown (counts + succeeded gross) distinct from real totals.
- Refund/chargeback earning-reversal caps are scoped to the payment's own mode (test reversals cannot consume real balances and vice versa).

## Browser E2E evidence (real interaction)

Staging first (canonical `skillbridge-6sal.vercel.app`, normal login as the staging customer): banner shown; completed booking Pay Now → Stripe test checkout → success card → return to normal bookings → **PAID + TEST**; decline card → still unpaid; freelancer earnings showed real totals BDT 0 with all settlements in the test section (gross 7900 / fee 158 / net 7742 incl. backfilled history), Available BDT 0.

Main website (normal login as synthetic `demo-customer@skillbridge.test`; freelancer `demo-freelancer@skillbridge.test`; service "Demo Test Service (Stripe Test Mode)", BDT 100.00, approved by admin; two completed bookings seeded):

- Success: Pay Now on the 12/12 booking → Stripe Checkout test mode → `4242…` → returned to `/dashboard/customer/bookings?payment=success&bookingId=…` on the **main domain** → "Payment confirmed — this booking is PAID" with **PAID + TEST** badges.
- Declined: `4000…0002` on the 12/11 booking → Stripe decline → booking remains **Pay Now**, never PAID.
- Duplicate webhook: resent the production destination's `checkout.session.completed` delivery in the Stripe dashboard ("201 OK — Retried manually", 05:34:24 UTC). Freelancer earnings afterwards unchanged: exactly one test earning (gross BDT 100.00 · fee BDT 2.00 · net BDT 98.00).
- Freelancer (main): real Gross/Net/Available all **BDT 0.00**; amber test card shows 100.00/2.00/98.00 "excluded from payout balance"; 7-day hold preserved (Available 0).
- Admin (main): Provider `stripe · Configured · fee 200 bps · STRIPE TEST MODE`; Gross captured (real) **BDT 0.00**; test-mode card 100.00/2.00/98.00 marked excluded; payout liability BDT 0.00.
- Owner customer (main, consented): payments still exactly 1× `PENDING`/`none` attempt from the earlier consented smoke, **0 succeeded** — production financial history unchanged by this work.

## Removed obsolete demo surface

Deleted: `apps/web/src/app/demo/**` (landing, login, register, bookings, earnings, layout/shell/accounts), `apps/web/src/app/api/demo/**` (login/register/logout/catch-all BFF), `apps/web/src/lib/demo/**`, and the footer "Test Mode Demo" link. `/demo` now 404s on both frontends (verified). Reference searches confirm no remaining `/demo`, `DEMO_API_URL`, or `sb_demo_*` usages in web/API source.

Preserved: Stripe provider + webhook endpoints (staging and production destinations), payment initiation/settlement/refund/chargeback/payout code, migrations, return-base allowlist validation, and all payment/security unit tests (36/36 payment suites, 4/4 payout tests; API+web typecheck/lint/builds pass; isolated-schema migration probe passed for the new flag migration).

## Deployment order actually used

Staging API branch→feature + migrated DB (its build command already ran `migrate deploy`) → staging canonical E2E passed → production DB migrated via temporary build append on the feature deploy (build-command reverted verbatim, branch restored to `main`) → fast-forward merge `bc88f41` to `main` and push → production Stripe **test** env configured (values clipboard-only; redacted) → production E2E passed. Staging Render branch restored to `main`. Provider-status probes: prod `{"provider":"stripe","configured":true,"testMode":true,"platformFeeBps":200}`, staging identical. Live mode: **disabled** (test keys only, `STRIPE_ALLOW_LIVE=false`, live-mode webhook events rejected by the adapter).

## Remaining issues / notes

- Synthetic demo customer/freelancer accounts and their two bookings exist in the production database as clearly-labeled test fixtures (required for the reviewer journey without using real accounts); the unpaid declined-attempt booking remains payable/retryable via Pay Now (expiry-reset in place).
- Preview deployments return to canonical origins on Stripe return (allowlist is canonical-only by design); canonical domains are the supported E2E paths.
- The staging API build command still contains its original `migrate deploy` append (idempotent; left as-is and documented here).
- Production historical fee env was `0`; it is now `200` as part of the test-mode configuration. No other production env values were changed.
- Rollback: unset the Stripe env vars on the production API (provider fails closed) and/or platform-rollback the frontend/API deploys; the `isTestMode` column is additive and backward-compatible.
