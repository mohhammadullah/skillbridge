# Phase 15D.1 — Staging Infrastructure Setup & Configuration Report

**Date:** 2026-12-09
**Prior phase:** `STAGING_ISOLATION_SANDBOX_READINESS_AUDIT.md` (15D verdict: BLOCKED — USER ACTION REQUIRED)
**Scope:** Create isolated staging (Vercel frontend, Render API, PostgreSQL, env, sandbox-mode provider config, migrations, synthetic seed). Production resources were **not** modified. No SSLCommerz API was called, no checkout/callback/IPN was triggered, and the expiry endpoint was **not** executed.

## Outcome summary

- **STAGING INFRASTRUCTURE CREATED — VERIFIED** (separate Vercel project, Render web service, Render Postgres; all free tier, all distinct identities below).
- **STAGING CONFIGURATION COMPLETE — PARTIAL**: frontend/API/database/env/callbacks/migrations/seed done; expiry scheduler **NOT configured** (no free scheduler available — see §6); merchant-dashboard-side verification **UNVERIFIED** (no session).
- **READY FOR ISOLATION RE-AUDIT — YES.** Sandbox E2E is **not** authorized by this phase; the next phase must independently re-audit isolation first.

## 1. Resources created (separate identities)

| Resource | Identity | Plan / notes |
|---|---|---|
| Vercel frontend | Project `skillbridge-6sal`, domain `skillbridge-6sal.vercel.app`; root directory `apps/web`, Next.js preset, GitHub `mohhammadullah/skillbridge`, branch `main` | Hobby; Production deployment from commit `8397290` reached **Ready** |
| Render API | Service `skillbridge-staging` (`srv-dcciei0ae00c739rbea0`), `https://skillbridge-staging.onrender.com`, Oregon (US West), Node | Free instance (spins down when idle; first request may take ~50s). Build: `pnpm install --frozen-lockfile && pnpm run build && pnpm --filter @skillbridge/prisma exec prisma migrate deploy`; Start: `pnpm --filter @skillbridge/api start:prod` |
| Render Postgres | Database `skillbridge-staging-db` (`dpg-dccibkvb9u1s73e5t6kg-a`), database name `skillbridge_staging`, user `skillbridge_staging_user` | Free; **expires ~30 days after creation (~2027-01-08)**; inbound rule `0.0.0.0/0` (Render default) |

Production counterparts (unchanged): Vercel `skillbridge` → skillbridge-eight-umber.vercel.app; Render `skillbridge` (`srv-dcbl09jrjlhs738049hg`) → skillbridge-p06d.onrender.com.

## 2. Environment configuration (names only — values never recorded)

**Render staging API (16 vars):** `CORS_ORIGIN` (= staging frontend origin only), `DATABASE_URL` (Datastore reference to `skillbridge-staging-db` internal URL — set via Render's "Datastore URL" picker, so the secret never transited through tooling/chat), `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (generated in the Render UI, staging-only; one initially generated value was discarded and regenerated before any deploy after brief unintended visibility in agent tooling — the deployed secret was never printed), `JWT_ACCESS_EXPIRES_IN=15m`, `JWT_REFRESH_EXPIRES_IN=7d`, `NODE_ENV=production`, `PAYMENT_PROVIDER=sslcommerz`, `PLATFORM_FEE_BPS=200`, `SSLCOMMERZ_IS_LIVE=false`, `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD`, `SSLCOMMERZ_SUCCESS_URL`, `SSLCOMMERZ_FAIL_URL`, `SSLCOMMERZ_CANCEL_URL`, `SSLCOMMERZ_IPN_URL`.

**Vercel staging frontend (3 vars, Production environment):** `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL` (Config type — public by design), `API_INTERNAL_URL` (Secret type), all pointing only to `https://skillbridge-staging.onrender.com`.

**Local discovery (presence/classification only):** `prisma/.env` holds loopback `DATABASE_URL`, JWT secrets, SSLCommerz vars with `SSLCOMMERZ_IS_LIVE=false` and all four callback/IPN URLs on the **production** host (from 15D) — none of those production-pointing URLs or local JWT/DB values were reused for staging callbacks/JWT/DB. `apps/web/.env.local` likewise points at production and was not reused.

## 3. SSLCommerz sandbox configuration

- Mode: **sandbox only** — `SSLCOMMERZ_IS_LIVE=false` (code selects `sandbox.sslcommerz.com`); no live credentials were configured anywhere.
- Credentials: present → transferred from local env to Render staging via OS-clipboard paste after explicit owner confirmation that the local credentials are sandbox-grade (values never printed in terminal/chat/commits; clipboard overwritten afterwards; length-verified only). **Owner-attested sandbox; provider-side verification UNVERIFIED** — the merchant dashboard has no session, so sandbox-store active status and BDT enablement on the merchant account still need a user login to confirm.
- Resulting effective config (read-only probe): `{"provider":"sslcommerz","configured":true,"platformFeeBps":200}` — structurally complete (store id/password + success/fail/cancel URLs per `isConfigured()`) and fail-closed if any piece is removed.
- Callback/IPN isolation (host = staging API for all four, paths from `payments.controller.ts`):
  - `https://skillbridge-staging.onrender.com/api/payments/sslcommerz/success`
  - `https://skillbridge-staging.onrender.com/api/payments/sslcommerz/fail`
  - `https://skillbridge-staging.onrender.com/api/payments/sslcommerz/cancel`
  - `https://skillbridge-staging.onrender.com/api/payments/webhooks/sslcommerz` (IPN)
- **No provider API requests were made** in this phase; no checkout session exists.

## 4. Database isolation evidence

- Staging API `DATABASE_URL` is a Render Datastore reference to `skillbridge-staging-db` (selected in the dashboard picker; duplicate-row error during setup was resolved by deleting the empty manual row, keeping the referenced row). It cannot fall back to production: production's `DATABASE_URL` lives only on the production service, and the staging service has no other datasource.
- Identity proof (functional, read-only): staging migrations applied (build step exit 0), then synthetic user registration returned `201` and login `200` against the staging API — only possible if its datasource is the migrated staging database. Database/user names are the ones created in §1 (`skillbridge_staging` / `skillbridge_staging_user`), distinct from local dev (`skillbridge`, loopback) and production (identity masked, untouched).
- No production data was imported; staging contains only synthetic accounts (§5).

## 5. Migrations & synthetic seed

- Method: `prisma migrate deploy` appended to the **staging service's own build command** (Render builds have the service env + private-network access to its Postgres; Render Shell/one-off jobs require a paid plan upgrade and were not used). Every staging deploy now re-runs `migrate deploy` (idempotent no-op once applied) — this keeps staging schema current automatically.
- Result: deploy succeeding with the extended build chain incl. all 28 migrations (`20261209000000_add_chargebacks` included). Clean-database `migrate deploy` was already proven in 15C isolated suites; dev-DB history drift does not affect this fresh database.
- Seed (synthetic only, via public staging API — the repo e2e seed script refuses non-local DBs by design and was not modified): `staging-customer@skillbridge.test` (CUSTOMER) and `staging-freelancer@skillbridge.test` (FREELANCER) registered with the repo's standard e2e test password; login verified. No payments/bookings/financial records seeded. **No ADMIN user exists on staging yet** (public registration cannot create one) — needed for the scheduler (§6). Rotate/replace synthetic passwords and remove these accounts before any broader use.

## 6. Expiry sweep scheduler — NOT configured (documented plan)

Endpoint (inspected, **not triggered**): `POST /api/payments/admin/expire-stale` — admin JWT (`JwtAuthGuard` + `RolesGuard ADMIN`), body `{limit?}` (default 100), idempotent sweep of >30-min pending checkouts.

Why not configured: Render Cron Jobs have **no free plan** (metered from $0.00016/min on the smallest compute). A 5-minute cadence job would cost roughly **$0.7/month** — cheap, but paid/metered configuration requires explicit approval per phase rules. External free schedulers (e.g. cron-job.org) would need an account and would hold staging admin credentials.

Exact setup when approved:
1. Create a staging ADMIN (run `apps/api/src/scripts/bootstrap-admin.ts` against staging — needs Render Shell/one-off job on a paid plan, or a temporary build-command step; store the password only in the scheduler's secret store).
2. Create a Render Cron Job (staging workspace, `0.5c-512mb`, schedule `*/5 * * * *`) whose command logs in (`POST /api/auth/login`) and then calls `POST /api/payments/admin/expire-stale` with the returned bearer token — or equivalent two-step on an external scheduler. Never commit the admin password/token to the repo.

## 7. Read-only verification results

| Check | Result |
|---|---|
| Staging frontend `GET https://skillbridge-6sal.vercel.app/` | **VERIFIED** — 200, SkillBridge homepage served |
| Staging API `GET /health` | **VERIFIED** — `{"status":"ok",...}` |
| Staging provider-status | **VERIFIED** — `sslcommerz / configured:true / platformFeeBps:200` (no secrets exposed) |
| Frontend → staging API wiring | **VERIFIED** (config) — all three Vercel vars = staging API host; deployment Ready |
| CORS | **VERIFIED** (config) — staging API `CORS_ORIGIN` = staging frontend origin only |
| Callback/IPN hosts | **VERIFIED** (config) — all four = staging API host (§3) |
| Migrations + synthetic seed + login | **VERIFIED** — build-chain `migrate deploy` exit 0; register 201 ×2; login 200 |
| Scheduler | **NOT CONFIGURED** (§6; paid/external approval needed) |
| Merchant-side sandbox/BDT verification | **UNVERIFIED** (no dashboard session) |

## 8. Production non-interference confirmation

- Production Vercel project and Render service (`skillbridge` / `srv-dcbl09jrjlhs738049hg`) were only **viewed** (read-only); no settings, env vars, build/start commands, or deployments were changed.
- Post-setup probes: production `/health` 200 (via direct request; an automated fetcher intermittently saw cold-start 503s on the free instance), production `provider-status` unchanged: `{"provider":"none","configured":false,"platformFeeBps":0}`; production app logs show normal startup. Production DB/DNS untouched; no production data accessed beyond health/status GETs.
- Note: the docs commit for this phase will trigger the usual auto-deploys of identical code on push (same as prior phases); no production configuration changes are part of it.

## 9. Remaining user actions (exact)

1. **Re-audit (next phase):** independent isolation re-audit of the above before authorizing any sandbox transaction.
2. **Merchant verification:** log in to the SSLCommerz merchant dashboard; confirm the sandbox store is active, BDT is enabled, and the configured credentials are the sandbox pair (record classification only).
3. **Scheduler decision:** approve Render Cron Job (~$0.7/mo metered) or provide an external free scheduler account; then seed a staging ADMIN and enable the §6 two-step job.
4. **Housekeeping:** free Postgres expires ~30 days after creation (~2027-01-08) and free web service spins down — plan recreation/upgrade if staging must persist; rotate synthetic staging passwords when done smoke-testing.

## 10. Files changed / git

- `docs/payments/STAGING_SETUP_15D1_REPORT.md` (this file, new)
- `docs/agent-progress/MASTER-PRODUCTION-ROADMAP.md` (Phase 10 + row 17 status)
- No source, schema, env, or secret files changed or committed. Pre-existing unrelated dirty/untracked files preserved (`apps/api/src/booking/booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt`).
- Browser tabs opened during setup were closed afterwards.
