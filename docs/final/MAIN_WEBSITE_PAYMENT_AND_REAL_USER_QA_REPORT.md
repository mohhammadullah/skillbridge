# Main Website Payment & Real-User QA Report

Date: 2026-12-10
Branch: `feat/ui-ux-polish` fast-forward merged to `main` at `8505180` (this report is the follow-up docs commit on `main`)
Scope: completed-service-booking **Pay Now** (server-side booking→payment lifecycle), public **Test Mode demo** entry, and launch of the UI/UX redesign to production. Production payments remain **disabled** (`PAYMENT_PROVIDER=none`); nothing in this release charges real money anywhere.

## What shipped

- **Booking payments**: a customer can pay for a `COMPLETED` service booking after completion. Amount/currency are derived server-side from booking-time price snapshots (`priceCentsSnapshot`/`currencySnapshot`, legacy fallback to current service price), never from client input. One payment row per booking (unique `bookingId`), settlement is webhook-only, 2% payee fee, 7-day earnings hold via `booking.completedAt`, refund/chargeback source switches treat booking like order (FREELANCER recipient).
- **Migrations** (additive): `20261209130000_booking_payment_source` (snapshot/completedAt columns, `Payment.bookingId`, `LedgerEntry.bookingId`, `FreelancerEarning.bookingId` + nullable `orderId`, exactly-one-source checks) and `20261209140000_fix_payments_one_source_check` (see bug below).
- **Frontend**: customer bookings page shows **Pay Now** only on completed+unpaid bookings and a **PAID** badge after webhook settlement; freelancer earnings is null-safe for booking earnings; public `/demo` page labelled "TEST MODE — No real money is charged" linking only to the isolated staging site, plus a footer "Test Mode Demo" link.

## Staging E2E evidence (real browser interaction)

Staging frontend preview + Render staging API (`stripe`, test mode, 200 bps):

1. `TEST15F Service Alpha` (COMPLETED): **Pay Now** visible; incomplete Delta booking showed no Pay Now. Click → Stripe Checkout `BDT 100.00`. Test card → webhook settlement → payment `SUCCEEDED` (paidAt recorded), bookings page flipped to **PAID**, Pay Now gone.
2. Freelancer earnings for that booking: **Gross BDT 100.00 · Fee BDT 2.00 · Net BDT 98.00**, `Available BDT 0.00` (7-day hold enforced), payout request therefore rejected by balance.
3. Declined-card path: Delta was accepted+completed by the freelancer in-browser, customer paid with Stripe's generic-decline test card → Stripe showed "Your card was declined", payment stayed `PROCESSING`, booking kept **Pay Now** and no PAID state. Retry reuses the same payment row (no duplicate).
4. `/demo` page: TEST MODE banner, test-card guidance, link only to staging canonical URL; footer link present on the homepage.

### Bugs found and fixed during staging E2E

- **B1 (blocker)**: first Pay Now attempt returned HTTP 500. Root cause: the phase-14.5.3a migration's `payments_one_source_check` counts only order/product/appointment sources and rejected booking-source payments (reproduced locally with full Prisma error `23514`). Fix: new migration `20261209140000_...` replaces that constraint (and the duplicate from `...130000`) with a single four-source check — no edits to already-applied migrations.
- **B2**: bookings-page PAID derivation read `.items` from `/api/payments/me`, which returns a bare array. Fixed to accept both shapes; PAID badge verified live afterwards.
- **B3 (latent)**: after the 30-minute payment expiry, the unique-`bookingId` row dead-ended the booking forever ("already expired" conflict). Initiation now resets an expired booking payment in place (fresh idempotency key + expiry window, same row) instead of erroring.
- **Copy fix**: demo page decline-card number corrected from Stripe's attach-failure card to the documented generic-decline test card (`...0002`), which was the card used in the declined-path verification above.

## Verification performed

- Unit: booking-payment spec (snapshot pricing, legacy fallback, incomplete/wrong-customer/wrong-role rejection, already-succeeded block, expired-reset-in-place, 404) plus payment/provider suites — **32/32 pass**. API + web typecheck and both builds pass.
- Isolated scratch-schema `migrate deploy` of all migrations including both new ones: booking payment/earning/ledger inserts pass; duplicate booking payment rejected (`P2002`); source-less payment/earning rejected by checks. Scratch schema dropped afterwards.
- Local initiation repro against a migrated dev DB confirmed B1's fix end-to-end (payment row created, then fail-closed when provider is `none`).

## Production release sequence (repeatable)

1. Fast-forward merge `feat/ui-ux-polish` → `main` locally (no conflicts; unrelated working-tree changes preserved untouched).
2. On the production Render API service only: temporarily point branch at `feat/ui-ux-polish` and append `&& pnpm --filter @skillbridge/prisma exec prisma migrate deploy` to the build command, manual deploy. The `&&` chain means a "Deploy succeeded" proves migrations exited 0. (Branch-save auto-deploys and settings-save deploys also fired; the live deploy carried the migration. First attempt style P1002 risk noted — build succeeded first try this time.)
3. Revert build command to its exact original (`pnpm install --frozen-lockfile && pnpm run build`), restore branch to `main`.
4. Push `main` (`ad40138..8505180`): production API clean deploy succeeded (3m10s). Staging Render branch reset to `main`; staging API Live on `8505180`. Both Vercel frontends deployed the new code (verified: prod `/demo` 200 with banner + staging link; staging canonical `/demo` 200 with corrected card text).
5. Final probes: prod health `ok`, prod provider-status `{"provider":"none","configured":false,"platformFeeBps":0}` (unchanged), staging `{"provider":"stripe","configured":true,"platformFeeBps":200}`.

Note on prod fee env: production returns `platformFeeBps: 0` — this is the pre-existing launch-baseline env value (`none` provider), **not changed** in this phase. Align it to the approved 200 bps before any future payment-enablement gate.

## Production smoke (owner accounts, real interaction)

With the owner's CONSENTED main-website accounts (sign-in via clipboard-pasted credentials, clipboard overwritten afterwards; no credentials recorded here):

- CUSTOMER: sign-in OK; redesigned grouped sidebar live (OVERVIEW/FINANCE/DISCOVER/MY ACTIVITY…). My bookings lists 3 completed bookings including the archived `TEST 15E2R` service booking (history intact), each showing **Pay Now**. Clicking Pay Now on the TEST booking produced the expected fail-closed error — "Payment provider is not configured…" — no checkout redirect, no PAID state, no money moved. Side effect, owner-consented: a single `PENDING` payment attempt row now exists for that booking (reused/reset in place on future clicks; it cannot settle while the provider is `none`). The other two completed bookings were not clicked.
- FREELANCER: sign-in OK; earnings page loads, all BDT 0.00, no earnings/payouts — i.e. no production financial records changed by this release.
- ADMIN: sign-in OK; redesigned admin navigation (OPERATIONS/FINANCE/ADMINISTRATION groups) live.
- All three sessions signed out afterwards.

## Known gaps / not re-proven this phase

- Duplicate-webhook resend was not re-run for booking settlement specifically (proven for product orders in the financial E2E phase; booking settlement uses the same already-succeeded guard, unit-covered for initiation).
- Positive payout release still constrained by the 7-day hold window (unit-proven; staging lifetime).
- No expiry-sweep scheduler (endpoint exists; manual/admin trigger only) — unchanged.
- SSLCommerz sandbox credentials remain unverified; the demonstrable payment path is Stripe test mode on staging only, per policy.
- Production fee env value `0` (above) to be aligned at payment-enablement time.

## Rollback

Platform instant rollback per Vercel/Render service to the previous deploy. Migrations are additive and backward-compatible with the previous code (nullable columns; four-source check still accepts exactly-one of the original three sources). The only persistent prod data effect is the single `PENDING` TEST-booking payment attempt noted above.
