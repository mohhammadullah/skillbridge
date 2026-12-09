# Phase 15D.2 — Independent Staging Isolation Re-Audit (Read-Only)

**Date:** 2026-12-09
**Basis:** Phase 15D.1 created staging resources (`STAGING_SETUP_15D1_REPORT.md`). This phase is strictly read-only: no payment/checkout/callback/IPN, no DB writes/migrations/seeds, no env/deployment changes, no expiry-endpoint trigger, no logins attempted. Evidence: **DASH** (authenticated dashboard, names/identifiers/masked values only), **PROD-READ** (read-only GET/OPTIONS probes), **CODE** (source inspection), **SETUP** (15D.1 typed-value record).

## Verdicts

1. **Staging isolation verdict: PARTIAL — isolation mostly verified, with clearly listed evidence gaps** (below). No critical isolation failure was found; several boundaries are proven by deployed behavior, not configuration alone.
2. **SSLCommerz merchant verification status: USER ACTION REQUIRED** — no merchant session exists (login wall); sandbox-store/BDT classification is **not independently verified** (owner attestation from 15D.1 does not count as verification).
3. **Expiry scheduler status: NOT CONFIGURED** — no scheduler exists; endpoint present in code but never triggered.
4. **Sandbox E2E readiness: NOT READY.** Do not initiate any sandbox transaction until the remaining user actions (§7) are complete and a follow-up authorization is recorded.

## 1. Resource identity — VERIFIED (DASH)

| Check | Evidence |
|---|---|
| Vercel separation | Team project list shows two distinct projects: `skillbridge` (production, skillbridge-eight-umber.vercel.app) and `skillbridge-6sal` (staging, skillbridge-6sal.vercel.app), both from `mohhammadullah/skillbridge` |
| Render API separation | Workspace contains exactly: web service `skillbridge` (`srv-dcbl09jrjlhs738049hg`, production), web service `skillbridge-staging` (`srv-dcciei0ae00c739rbea0`), Postgres `skillbridge-staging-db` (`dpg-dccibkvb9u1s73e5t6kg-a`). No other services; **no cron job exists** |
| Staging DB distinct | Separate Render Postgres resource created in 15D.1 (free, db `skillbridge_staging`, user `skillbridge_staging_user`); production DB is not a Render service in this workspace and was not referenced by staging setup |
| No fallback to production | Staging service env contains its own `DATABASE_URL` row (16 vars total, names verified); no staging config references production DB/API/frontend hosts (see §2–§3). Production service/project settings untouched |

## 2. Frontend → API isolation — VERIFIED with one masking limitation

- **Dashboard (DASH):** staging project Production env contains `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `API_INTERNAL_URL` (names verified; values masked in UI — `API_INTERNAL_URL` is Secret-type and unrevealable by design; public vars also masked in list view). 15D.1 setup record: all three typed as the staging API host only.
- **Deployed behavior (PROD-READ):** staging frontend `/`, `/login`, `/services` return 200; staging `/services` renders an empty catalog (fresh staging DB) while production `/services` renders populated data with production-hosted imagery — the two frontends are backed by different APIs/databases. Browser resource timing on `/login` and `/services` showed **no client-side API calls on either deployment** (both are SSR shells; inspected pages made only same-origin static/analytics requests), so client-call host proof was not obtainable from those pages.
- **CORS live proof (PROD-READ):** `GET staging-api/health` with `Origin: https://skillbridge-6sal.vercel.app` → `Access-Control-Allow-Origin: https://skillbridge-6sal.vercel.app`; with `Origin: https://skillbridge-eight-umber.vercel.app` → **no ACAO header**. Staging API observably allows only the staging frontend.
- Socket URL: present at build (messages route renders; code throws in production when the var is missing) and set to the staging host per setup record; value masked in current UI.
- Limitation: current-state *values* of the three vars could not be re-read (uniform UI masking). Evidence = presence + 15D.1 typed-value record + SSR/CORS behavior above.

## 3. Callback / IPN isolation — VERIFIED (setup record + configured state), paths verified in code

- Staging env names verified on the service: `SSLCOMMERZ_SUCCESS_URL`, `SSLCOMMERZ_FAIL_URL`, `SSLCOMMERZ_CANCEL_URL`, `SSLCOMMERZ_IPN_URL`, plus `PAYMENT_PROVIDER`, `SSLCOMMERZ_IS_LIVE`, `SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWORD` (values masked; reveal attempts in-page did not expose readable values, and no secret was revealed).
- 15D.1 record: all four URLs typed with staging API host; lengths verified at paste time; clipboard overwritten.
- Effective-config proof: `provider-status` → `configured:true` requires store id + password + success/fail/cancel URLs (`isConfigured()`), so the four URLs are present and non-empty **now**.
- Paths match implemented routes (CODE, `payments.controller.ts`): `POST /api/payments/sslcommerz/success|fail|cancel`, IPN `POST /api/payments/webhooks/sslcommerz`. No callback/IPN was triggered in this audit; no SSLCommerz endpoint was called.
- Limitation: current-state hosts could not be re-classified from the masked dashboard values; host evidence rests on the 15D.1 typed-value record + configured state + CORS live proof.

## 4. Database isolation — VERIFIED (identity/connections), contents PARTIAL

- Staging DB page (DASH) shows **open connections as user `skillbridge_staging_user`** — the staging API is connected to the staging database under the staging credentials created in 15D.1.
- Schema proof (PROD-READ, no auth, no writes): `GET staging /api/services` → 200 empty envelope; `GET staging /api/categories` → 200 `[]`. Missing tables would 500; the migrated schema is live. Production `/api/services` returns full data (separate DB).
- Production DB not referenced: staging `DATABASE_URL` is the Datastore reference to `skillbridge-staging-db` (15D.1 picker record; current value masked and deliberately not revealed).
- Contents: by setup record the only accounts ever created on staging are the two synthetic API-registered users; no checkout/payment initiation has occurred since the provider was configured, and no seed/migration/cleanup was run in this audit. A direct SELECT-level inventory was **not** performed (would require credential access or DB writes; out of scope) — contents claim therefore rests on setup record + empty-catalog probes, hence PARTIAL for this sub-item.

## 5. Deployed health & configuration (read-only probes)

| Probe | Result |
|---|---|
| Staging frontend `GET /` | 200 (also `/login`, `/services` 200) |
| Staging API `/health` | `{"status":"ok","service":"skillbridge-api",...}` |
| Staging `/api/payments/provider-status` | `{"provider":"sslcommerz","configured":true,"platformFeeBps":200}` |
| Production API `/health` | 200 `status:ok` |
| Production `/api/payments/provider-status` | `{"provider":"none","configured":false,"platformFeeBps":0}` — **exactly the 15D/15D.1 baseline** |

Notes: production now runs current `main` code (redeployed after the 15D.1 docs push; uptime ~161s at probe) but its payment configuration is unchanged (`none/false`). Free-tier cold starts can intermittently return 503 to automated fetchers; direct requests succeeded.

## 6. SSLCommerz merchant verification — USER ACTION REQUIRED

`merchant.sslcommerz.com` presents **“Login to continue”** — no authenticated session exists; no login was attempted and no credentials were guessed. Therefore: sandbox-store classification **UNVERIFIED independently** (15D.1 owner attestation only), BDT enablement **UNVERIFIED**, credential separation **UNVERIFIED**.

Exact manual steps for the user:
1. Log in to the SSLCommerz merchant dashboard (sandbox merchant account used for the staging store credentials).
2. Confirm the store shown is the **sandbox/test store** (not live), and that **BDT** is enabled for it.
3. Confirm the store ID/password configured on Render staging correspond to that sandbox store (compare in the dashboard UI only — do not paste secrets into chat/tickets).
4. Record only the classification outcome (sandbox yes/no, BDT yes/no) in the next phase; keep values secret.

## 7. Expiry scheduler — NOT CONFIGURED

- Existence: Render workspace inventory (§1) contains no cron job or worker; no external scheduler was configured in 15D.1.
- Endpoint availability: `POST /api/payments/admin/expire-stale` exists in code (`JwtAuthGuard` + `RolesGuard ADMIN`, idempotent 30-min sweep) — **not called** in this audit.
- Still required (from 15D.1 §6): seed a staging ADMIN (paid shell/one-off job or temporary build step), then approve and create a scheduler (Render Cron Job ~$0.7/mo metered at 5-min cadence, or an external free scheduler account) performing login-then-expire with secrets held only in the scheduler’s store. Creating any of this was out of scope here.

## 8. Evidence gaps (why PARTIAL, not PASS)

1. Merchant-side sandbox/BDT verification absent (no session) — gating item for sandbox E2E.
2. Current-state *values* of masked env vars (callbacks, frontend API vars, `DATABASE_URL` target) not re-readable without reveal; host evidence relies on 15D.1 typed-value record corroborated by `configured:true`, CORS live behavior, and SSR separation.
3. DB contents inventory not SELECT-verified (read-only constraint); synthetic-only claim rests on setup record + empty public catalogs.
4. No expiry scheduler (operational gap; required before controlled E2E so stale pending checkouts are swept).
5. Free-tier caveats persist: staging DB expires ~2027-01-08; free web service spin-down delays.

## 9. Exact remaining user actions (in order)

1. Merchant verification per §6 (sandbox store + BDT + credential pairing) — classification only.
2. Scheduler decision + staging ADMIN seed + scheduler creation per §7.
3. Accept this PARTIAL verdict (or request a follow-up verification pass after step 1–2 evidence exists).
4. Only then record explicit authorization for a single controlled sandbox E2E run (Phase 15E scope, not started here).

## 10. Production non-interference evidence

- No production dashboard setting was opened for editing; production probes match baseline exactly (§5); production frontend/API responded normally with production data only.
- No writes of any kind were made (no register/login POSTs, no callback/IPN, no env saves, no deploys triggered by this audit). The only browser loads were dashboard listing pages, public frontend pages, and the merchant login wall.
- Browser tabs opened for this audit were closed afterwards.

## 11. Files changed / git

- `docs/payments/STAGING_ISOLATION_REAUDIT_15D2_REPORT.md` (this file, new)
- `docs/agent-progress/MASTER-PRODUCTION-ROADMAP.md` (Phase 10 + row 17 status)
- Commit: `docs(payments): independently re-audit staging isolation (15D.2)` — pushed to `main` (see git log). Unrelated pre-existing dirty/untracked files preserved (`apps/api/src/booking/booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt`); nothing else staged.
