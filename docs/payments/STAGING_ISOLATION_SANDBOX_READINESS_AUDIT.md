# Phase 15D — Staging Isolation Verification & SSLCommerz Sandbox Readiness Audit

**Date:** 2026-12-09
**Type:** READ-ONLY audit. No payment/checkout/callback/IPN was initiated, no SSLCommerz API was called, no database was modified, no migration was run, and no environment/deployment setting was changed. Evidence levels: **CODE** (source inspection), **ENV** (presence/host-class checks; values never printed), **PROD-READ** (read-only GETs to the public health/provider-status endpoints), **DASH** (authenticated dashboard inspection, names/metadata only), **TEST** (prior isolated-suite evidence).

## Final verdict: **BLOCKED — USER ACTION REQUIRED**

Sandbox testing is **not authorized and not safe** in the current state. The decisive evidence: the local environment's four SSLCommerz callback/IPN URLs point at the **production API host** (`skillbridge-p06d.onrender.com`, exact host match verified without printing the URLs), production has **no payment provider configured at all** (`provider=none`), and **no staging frontend, API, or database exists** in either Vercel or Render. Authenticated Vercel/Render dashboard sessions **do** exist in the connected browser (new evidence vs. earlier phases), but no staging resources have been created and creating them needs explicit approval. The SSLCommerz merchant dashboard has **no session** (login wall).

## Go / No-Go table

| Area | Evidence | Result |
|---|---|---|
| Frontend isolation | One production Vercel project (`skillbridge` → skillbridge-eight-umber.vercel.app) with recent auto-deploys; no staging frontend project exists in the account. Env var *names*: `API_INTERNAL_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL` (values masked, not revealed). | **FAILED** (no staging frontend) |
| API isolation | One Render web service (`skillbridge`, oregon, updated minutes before audit); no staging/second API service exists. Production `GET /health` OK. | **FAILED** (no staging API) |
| Database isolation | Render workspace contains exactly **one** service (the API) — no Render Postgres/staging DB. Production `DATABASE_URL` exists (masked; identity unverifiable without revealing it). Local dev DB is loopback-only (verified). No evidence of any isolated staging database. | **FAILED** (no staging DB) / identity **UNVERIFIED** |
| Callback isolation | Local env success/fail/cancel/IPN URLs: all four host-classified as **production-api** (exact host match to the Render production host, https). | **FAILED** |
| IPN isolation | Same as callback (IPN URL also production-api). Production would fail-closed today (`provider=none`, no SSLCommerz env vars) but routing sandbox IPN to production is unacceptable regardless. | **FAILED** |
| SSLCommerz sandbox mode | Local: `PAYMENT_PROVIDER=sslcommerz`, `SSLCOMMERZ_IS_LIVE=false` (code selects sandbox host), credentials present (presence-only). Production: **no** `PAYMENT_PROVIDER`/`SSLCOMMERZ_*` variables at all (Render env name list verified) → `provider=none, configured=false`. | **BLOCKED** (sandbox config exists only locally, pointing at prod callbacks) |
| Credential separation | Cannot be established: production has no credentials; whether local credentials are sandbox-grade (vs live) cannot be verified without the merchant dashboard (login wall) or values (never disclosed). | **UNVERIFIED** |
| BDT support | Code enforces BDT-only at initiation/provider/settlement/payout (15C.9, tested). Merchant-account currency support is a provider-side property that cannot be verified without dashboard access. | **VERIFIED** (code) / provider-side **UNVERIFIED** |
| Migration readiness | 28 migrations incl. `20261209000000_add_chargebacks`; clean-DB `migrate deploy` proven repeatedly by isolated test schemas (incl. the enum-add migration). Dev DB shows pre-existing history drift (8 migrations modified after apply) — affects only pre-existing databases, not a fresh staging DB. Dev DB also lacks the chargeback migration in its history table (applied via `db execute` in 15C.8). | **VERIFIED** for clean staging DB (with documented drift caveat) |
| Operational readiness | Expiry sweep endpoint exists (admin-gated, idempotent) but **no scheduler** is configured anywhere; manual-review holds (risk/expiry/ineligible) have no release UI; refund/chargeback/payout admin flows + audit exist; monitoring is health-endpoint only. | **FAILED** (no scheduler; hold-resolution ops incomplete) |

## Step 1 — Local architecture audit (known vs unverified)
**Known (CODE/ENV):** provider factory (`PAYMENT_PROVIDER`), sandbox/live host selection (`SSLCOMMERZ_IS_LIVE`), callback/IPN routes (browser success/fail/cancel non-authoritative; IPN via `/payments/webhooks/:provider`, signature+store+server-validation mandatory), BFF pass-throughs, Prisma datasource from `prisma/.env` (loopback, `public` schema), API env loading (`../../prisma/.env` fallback), expiry sweep admin endpoint (external trigger required), migration set (28).
**Unverified:** value-level env contents anywhere (by design), production deployed commit age (provider-status fee `0` at probe time indicates production predates 15C.1 or its env explicitly sets 0 — deployed-code version is **UNVERIFIED**; Render showed a deploy updated minutes before the audit, so this may have changed after probing), production DB identity/host, merchant account mode/currency.

## Step 2 — Cloud sessions (dashboard evidence, names/metadata only)
- **Vercel:** authenticated session present. Projects list contains the single production `skillbridge` project; no staging project. Env var names only were inspected; no values revealed, nothing saved/modified.
- **Render:** authenticated session present. Exactly one active service (`skillbridge`, Node, oregon). Environment names on the production service: `CORS_ORIGIN`, `DATABASE_URL`, `JWT_ACCESS_EXPIRES_IN`, `JWT_ACCESS_SECRET` (inferred from sequence), `JWT_REFRESH_EXPIRES_IN`/`JWT_REFRESH_SECRET`, `NODE_ENV`, `PLATFORM_FEE_BPS` — **no** `PAYMENT_PROVIDER`, **no** `SSLCOMMERZ_*`, no `PORT` (platform-provided). Values masked; nothing revealed or changed.
- **SSLCommerz merchant:** login wall (`Login to continue`) — **no session**. Sandbox-vs-live account mode and credential separation therefore **UNVERIFIED**; no login was attempted.

## Step 3 — Database isolation proof attempt
Cannot be established: no staging database exists in Render (single-service workspace), production `DATABASE_URL` host/database identity is masked and was deliberately not revealed, and health-endpoint success proves nothing about DB identity. Local dev DB is loopback-isolated (verified), which is the *only* proven-isolated database. Result: **FAILED/UNVERIFIED — isolation does not exist to prove.**

## Step 4 — Callback/IPN isolation
Failed (see table): all four local URLs target the production API host exactly. Code-side, callbacks are non-authoritative and IPN is signature+validation-gated, and production currently fail-closes (`provider=none`) — but routing any sandbox callback/IPN to production is a hard isolation violation regardless of fail-closed behavior, because it would write webhook/payment-attempt records into the production database and mix environments.

## Step 5 — SSLCommerz sandbox readiness
- Sandbox mode: **configured locally only** (`IS_LIVE=false`, sandbox base URL in code).
- Credentials: present locally (presence-only); production: absent entirely. Separation sandbox-vs-live: **UNVERIFIED** (merchant dashboard inaccessible).
- Structural validity: `isConfigured()` requires store ID/password + success/fail/cancel URLs — satisfied locally; **provider-verified: NOT VERIFIED** (no transaction or dashboard evidence, by design).
- Currency: code enforces BDT (15C.9); merchant-account BDT support unverifiable without dashboard.
- URL correctness for staging: **failed** (point at production).

## Step 6 — Migration readiness
`prisma migrate status` (read-only): 28 migrations; dev DB missing only `add_chargebacks` in history (applied via `db execute` in 15C.8). Historical drift: 8 migrations were modified after being applied to the dev DB (pre-existing; `migrate dev` refuses, `migrate deploy` on pre-existing DBs may complain). For a **clean** staging database, `migrate deploy` applies current files in order — proven by every isolated test schema run (incl. the chargeback enum-add migration). Safe future procedure: provision empty staging DB → `migrate deploy` with staging `DATABASE_URL` (secure ops context) → verify `_prisma_migrations` count = 28 → seed synthetic users via the existing seeder pointed at staging (never production). No migration was run in this phase; no migration files were altered.

## Step 7 — Operational readiness
- **Expiry sweep:** admin-gated idempotent endpoint exists; **no scheduler configured** anywhere (no cron config in repo). Required before sandbox: external trigger (e.g. platform cron) calling it every few minutes against the *staging* API.
- **Manual-review holds** (risk-level, post-expiry late success, ineligible appointment settlements): no release/resolution UI exists — ops would resolve via DB/admin tooling not yet built.
- **Refund/chargeback/payout ops:** manual admin flows with evidence+audit exist (15C.5/15C.6/15C.8); weekly payout schedule still undecided (P-06 remainder).
- **Monitoring:** health endpoint + admin audit logs only; no alerting/uptime config in repo.
- **Before controlled sandbox E2E:** isolated staging stack (below), sandbox credentials verified in merchant dashboard, callbacks repointed to staging and re-verified, sweep scheduler configured, synthetic staging accounts seeded, and an explicit authorization decision recorded.

## Step 8 — What user action unblocks this (exact evidence required)
1. **Create staging resources (approval + possible cost):** separate Vercel frontend project, separate Render API service, separate isolated database (Render Postgres or external), all in the authenticated accounts already available in this browser.
2. **Configure staging env (securely, values never shared):** sandbox-mode SSLCommerz credentials on the staging API only; `SSLCOMMERZ_IS_LIVE=false`; all four callback/IPN URLs → staging API; `PLATFORM_FEE_BPS` explicit (200 recommended default is in code); synthetic seed users.
3. **Merchant verification:** log in to the SSLCommerz merchant dashboard (user action — OTP/credentials) and confirm sandbox store, BDT support, and credential separation (evidence: dashboard screenshots/classification recorded without secrets).
4. **Re-audit:** repeat this checklist against staging; only then authorize a single controlled sandbox E2E run.

## Safety confirmation
No payment transaction was initiated; no SSLCommerz API was called; no callback/IPN was triggered; no database was modified; no migration was run; no environment variable or deployment setting was changed; no production money or data was accessed or mutated (production contact was limited to read-only `GET /health`, `GET /api/payments/provider-status`, the public frontend root, and masked-name dashboard inspection). Browser tabs opened for this audit were closed afterwards.
