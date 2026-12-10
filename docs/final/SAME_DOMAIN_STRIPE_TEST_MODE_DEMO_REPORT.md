# Same-Domain Stripe Test Mode Demo — Architecture & E2E Report

Date: 2026-12-10
Commits: `a0e6716` (feat) fast-forward merged to `main`, plus `8454854` (demo shell refresh), plus this report.
Frontend: https://skillbridge-eight-umber.vercel.app/demo — demo sign-in, bookings, Pay Now, Stripe test checkout, return, PAID status, and freelancer earnings all stay on the main domain. No redirect to staging anywhere in the flow (verified: zero staging-domain links on the page).

## Architecture

```
Reviewer browser
  └─ https://skillbridge-eight-umber.vercel.app/demo/**        (main Vercel frontend, unchanged domain)
       ├─ pages: /demo, /demo/login, /demo/register,
       │         /demo/bookings, /demo/earnings                 (persistent "STRIPE TEST MODE — NO REAL MONEY" banner)
       └─ BFF:  /api/demo/**  (server-side, whitelisted proxy)
            │  DEMO_API_URL=https://skillbridge-staging.onrender.com
            ▼
     Dedicated TEST backend (Render service "skillbridge-staging")
       ├─ PostgreSQL: skillbridge-staging-db (isolated, synthetic data only)
       ├─ PAYMENT_PROVIDER=stripe, Stripe TEST keys only, fee 200 bps (2%)
       ├─ Webhook: POST /api/payments/webhooks/stripe (sandbox account, signature-verified)
       └─ PAYMENT_RETURN_BASE_ALLOWLIST=
            https://skillbridge-eight-umber.vercel.app,https://skillbridge-6sal.vercel.app
```

Isolation boundaries (all enforced in code/config, verified live below):

- **Separate session**: demo tokens live in `sb_demo_access_token`/`sb_demo_refresh_token` cookies and are only ever sent by the demo BFF to the test backend. Production cookies are never read by `/api/demo/**`, and demo cookies are meaningless to the production BFF/APIs.
- **Whitelisted proxy only**: `/api/demo/[...path]` forwards only `auth/me`, `bookings/**` (list/accept/complete/cancel/reject), `services/:id/available-slots`, `payments/me|earnings/me|bookings/:id/initiate|provider-status`, `payouts/balance|me` (GET) to the test API. Everything else 404s before leaving the server.
- **Fail-closed**: if `DEMO_API_URL` is unset on a deployment, every demo BFF route returns 503 "Demo backend is not configured" — there is no fallback to the production API. (Observed live during rollout before the prod deployment carrying the env vars became Ready.)
- **Return routing without open redirect**: the demo BFF injects `returnBaseUrl` = `DEMO_FRONTEND_URL` (per-deployment env) or the served origin. The test API exact-match validates it against `PAYMENT_RETURN_BASE_ALLOWLIST` and builds Stripe `success_url`/`cancel_url` as `{base}/demo/bookings?payment=success|cancelled&bookingId=…`. The Stripe adapter accepts per-payment return URLs (env fallback preserved for non-demo flows). Live probe: `returnBaseUrl=https://evil.example.com` → HTTP 400, no payment row created.
- **Production untouched**: production API still `{"provider":"none","configured":false}`. No live Stripe keys anywhere; the only Stripe account used is the existing test-mode sandbox. Demo accounts do not exist in the production database (prod login with demo credentials → 401, see probes).

Demo data (test DB only): accounts `demo-customer@skillbridge.test` (Demo Customer) and the staging freelancer account presented as Demo Freelancer (service owner; credentials published on the demo pages — synthetic, isolated). Four seeded COMPLETED bookings (service `TEST15F Service Delta`, BDT 100.00) created via the test API with freelancer availability configured; two since paid (one via staging domain, one via main domain), two with declined-card attempts (`PROCESSING`, still payable via Pay Now / expiry-reset).

## Browser E2E evidence (real interaction)

Verified first on the staging canonical domain (same code/env shape), then on the main domain after enabling `DEMO_API_URL`/`DEMO_FRONTEND_URL` on the production Vercel project and pushing through a fresh production deployment:

1. Main `/demo`: banner "STRIPE TEST MODE — NO REAL MONEY", demo credentials, zero external staging links.
2. Demo sign-in via quick-fill → `/demo/bookings` on the same domain; nav shows the demo account/role.
3. **Success**: Pay Now on a completed booking → Stripe Checkout (test mode, BDT 100.00) → card `4242…` → browser returns to `…/demo/bookings?payment=success&bookingId=…` **on the main domain** → signed webhook settles → page polls and shows **PAID**.
4. **Declined**: card `4000 0000 0000 0002` → Stripe "Your card was declined" → booking remains **Pay Now**, never PAID (both domains).
5. **Earnings** (demo freelancer, main domain): Gross BDT 7800.00 · Fee BDT 156.00 (2.00%) · Net BDT 7644.00 · Available BDT 0.00 (7-day hold) — including the two new BDT 100.00/2.00/98.00 booking earnings.
6. **Duplicate webhook**: in the Stripe test dashboard (Workbench → Events → the `checkout.session.completed` for the main-domain payment → delivery to `/api/payments/webhooks/stripe`), used **Resend** → new attempt "201 OK Delivered Retried manually". Earnings re-checked afterwards: totals and earning rows **unchanged** (no double settlement).

## Isolation probes

- Prod `GET /api/payments/provider-status` → `{"provider":"none","configured":false,"platformFeeBps":0}` (unchanged; 0 is the pre-existing launch-baseline env, not modified).
- Test API provider-status → `{"provider":"stripe","configured":true,"platformFeeBps":200}`.
- Demo credentials against **prod** `/api/auth/login` → 401 (both accounts); against test API → 200.
- Real owner customer on production: payments list shows exactly 1 record — the pre-existing `PENDING`/`none` attempt from the prior consented smoke — and **0 SUCCEEDED**. No demo/test payment exists in production records.

## Deployment notes

- Env vars (non-secret values): `DEMO_API_URL=https://skillbridge-staging.onrender.com` and per-project `DEMO_FRONTEND_URL` set on both Vercel projects (Production+Preview); `PAYMENT_RETURN_BASE_ALLOWLIST` set on the staging Render API only. (One dashboard edit initially renamed an unsaved form row; it was cancelled before saving and the saved state was verified key-by-key — no values were altered.)
- The Vercel UI "Redeploy" action did not create a deployment in this session; the env-enabled production deployment was instead produced by the `8454854` push, which is also the deployment serving the main-domain demo today.
- Staging Render API branch was temporarily `feat/demo-same-domain`, then restored to `main`. Production Render API (`PAYMENT_PROVIDER=none`) received the same code via `main` (return-base logic dormant there: no allowlist env set, provider none).
- Unit/local: 35/35 payment tests pass (incl. allowlist exact-match, trailing-slash, subdomain-injection and fail-closed cases; invalid return base rejected before payment creation); API+web typecheck, lint, and both builds pass.

## Rollback

Unset `DEMO_API_URL` on the production Vercel project (demo BFF immediately fails closed with 503) and/or platform-rollback the frontend. The test API allowlist/code changes are additive and dormant when the env vars are absent. No production data migration is involved in the demo path.
