# SSLCommerz Local Env Test Report

**Date:** 2026-12-09  
**Scope:** Local environment/config verification only (no checkout, no payment creation, no financial transaction, no production mutation).  
**Rule:** No secret values printed.

## Summary
- **Root cause:** `PAYMENT_PROVIDER` is **missing** from the env files loaded by the API, so `createPaymentProvider()` falls back to `NoopPaymentProvider` (`provider=none`, `configured=false`) even though SSLCommerz credentials/URLs are present in `prisma/.env`.
- **SSLCommerz vars present in `prisma/.env`:** store id, store password, success/fail/cancel/ipn URLs are present/non-empty. `SSLCOMMERZ_IS_LIVE` is missing (code default = `false` => sandbox mode).
- **Local API provider-status (actual):** `GET http://localhost:4000/api/payments/provider-status` returned `{"provider":"none","configured":false,"platformFeeBps":0}`.

## 1) Environment files inspected

| File | Exists | Notes |
|---|---:|---|
| `apps/api/.env` | No | API first ConfigModule path |
| `.env` (repo root) | No | API second ConfigModule path |
| `prisma/.env` | Yes | API third ConfigModule path; contains DB + SSLCommerz vars (values not shown) |
| `apps/web/.env.local` | Yes | Web app env (not used by API) |
| `apps/api/.env.local`, `apps/api/.env.development`, `.env.local` | No | Not present |

**API config loading (actual code):** `apps/api/src/app.module.ts` uses `ConfigModule.forRoot({ isGlobal:true, envFilePath: [".env", "../../.env", "../../prisma/.env"] })` (relative to API working dir).

## 2) Required SSLCommerz variables (from source)

Source inspected: `apps/api/src/payments/providers/sslcommerz-payment.provider.ts`, `payments.service.ts`, `providers/index.ts`.

| Variable | Required/Optional (code) | Backend reads it | Present in `prisma/.env` | Present in `apps/api/.env` | Present in root `.env` |
|---|---|---:|---:|---:|---:|
| `PAYMENT_PROVIDER` | **Required to select SSLCommerz** (`sslcommerz`) | Yes (`providers/index.ts`) | Missing | file-missing | file-missing |
| `SSLCOMMERZ_STORE_ID` | Required for configured/initiate | Yes | Present (non-empty) | file-missing | file-missing |
| `SSLCOMMERZ_STORE_PASSWORD` | Required for configured/initiate | Yes | Present (non-empty) | file-missing | file-missing |
| `SSLCOMMERZ_IS_LIVE` | Optional (default `false` = sandbox) | Yes | Missing | file-missing | file-missing |
| `SSLCOMMERZ_SUCCESS_URL` | Required for configured/initiate | Yes | Present (non-empty) | file-missing | file-missing |
| `SSLCOMMERZ_FAIL_URL` | Required for configured/initiate | Yes | Present (non-empty) | file-missing | file-missing |
| `SSLCOMMERZ_CANCEL_URL` | Required for configured/initiate | Yes | Present (non-empty) | file-missing | file-missing |
| `SSLCOMMERZ_IPN_URL` | Optional in `isConfigured()`; used when present | Yes | Present (non-empty) | file-missing | file-missing |
| `PLATFORM_FEE_BPS` | Optional (default `0`, validated 0..10000) | Yes (`payments.service.ts`) | Missing | file-missing | file-missing |

Also present in `prisma/.env` (not printed): `DATABASE_URL` (present/non-empty).

## 3) Config loading / runtime validation

| Check | Result | Evidence |
|---|---|---|
| API env file loading mechanism identified | PASS | `ConfigModule.forRoot` loads `.env`, `../../.env`, `../../prisma/.env` |
| `prisma/.env` exists and is loadable path for API | PASS | File exists; local API started and DB ready |
| SSLCommerz vars present in a loaded env file (`prisma/.env`) | PASS | Presence-only check: all required SSLCommerz vars present/non-empty |
| `PAYMENT_PROVIDER` present in loaded env files | FAIL | Missing in `prisma/.env`; no `apps/api/.env` / root `.env` |
| `SSLCOMMERZ_IS_LIVE` explicitly set | FAIL (non-blocking default) | Missing; code defaults to `false` (sandbox) |
| `PLATFORM_FEE_BPS` explicitly set | FAIL (non-blocking default) | Missing; code defaults to `0` |
| Local API startup with existing config | PASS | Started local API on `localhost:4000` (PORT=4000), health 200 |
| Local DB readiness | PASS | `/api/health/ready` => db up |

## 4) SSLCommerz provider detection (actual)

| Check | Result | Evidence |
|---|---|---|
| Local `/api/payments/provider-status` responds | PASS | HTTP 200 JSON returned |
| SSLCommerz selected by API | FAIL | Response: `provider:"none"` |
| Provider configured | FAIL | Response: `configured:false` |
| Sandbox/live mode detected as SSLCommerz | BLOCKED | Provider not selected; `isLive` not exposed by provider-status. Code default is sandbox when `SSLCOMMERZ_IS_LIVE` missing. |

**Actual local response (non-secret):** `{"provider":"none","configured":false,"platformFeeBps":0}`

## 5) Callback/IPN configuration validation (presence-level)

| Check | Result | Evidence |
|---|---|---|
| `SSLCOMMERZ_SUCCESS_URL` present | PASS | Present/non-empty in `prisma/.env` |
| `SSLCOMMERZ_FAIL_URL` present | PASS | Present/non-empty in `prisma/.env` |
| `SSLCOMMERZ_CANCEL_URL` present | PASS | Present/non-empty in `prisma/.env` |
| `SSLCOMMERZ_IPN_URL` present | PASS | Present/non-empty in `prisma/.env` |
| URLs are sandbox-compatible/correct for deployed environment | BLOCKED | Values not inspected/printed; requires owner confirmation against SSLCommerz sandbox + public callback reachability |
| IPN public reachability from gateway | BLOCKED | No checkout/IPN test performed; local localhost URLs would not be publicly reachable |

## 6) Root cause
1. `createPaymentProvider()` selects SSLCommerz only when `PAYMENT_PROVIDER=sslcommerz` (case-insensitive). Default is noop.
2. `PAYMENT_PROVIDER` is not set in any API-loaded env file (`apps/api/.env` missing, root `.env` missing, `prisma/.env` missing the key).
3. Therefore API returns noop provider (`none`, not configured), despite SSLCommerz credentials/URLs existing in `prisma/.env`.

## 7) Exact recommended remediation (no secrets, no config changes made)
1. Add `PAYMENT_PROVIDER=sslcommerz` to the env file actually loaded by the API (prefer `apps/api/.env` for API-specific config, or the chosen local env convention) — **do not commit**.
2. Explicitly set `SSLCOMMERZ_IS_LIVE=false` for local sandbox testing.
3. Optionally set `PLATFORM_FEE_BPS` explicitly (integer 0..10000).
4. Ensure success/fail/cancel/IPN URLs are valid for the environment being tested (localhost for browser redirects; IPN needs a publicly reachable URL for real gateway callbacks).
5. Restart API and re-check `/api/payments/provider-status` (expect provider `sslcommerz`, configured `true` when required values load).
6. Only after sandbox mode is positively verified: run sandbox checkout + success/fail/cancel + IPN idempotency tests (no real money).

## 8) Safety confirmation
- No secret values printed.
- No `.env` files modified.
- No production config changed.
- No checkout initiated.
- No payments created.
- No financial transactions performed.
- No production DB mutated.
- Temporary local API process started for verification was stopped after checks.
## 9) Local sandbox configuration fix (executed 2026-12-09)

### Authorized local change
- Modified **only** prisma/.env (local). No other env files changed.
- Added PAYMENT_PROVIDER=sslcommerz (key was missing).
- Added/kept SSLCOMMERZ_IS_LIVE=false (key present).
- PLATFORM_FEE_BPS unchanged.
- All existing environment variables/credentials preserved.
- No secret values printed.

### Post-fix verification (actual)
| Check | Result | Evidence |
|---|---|---|
| /api/payments/provider-status | PASS | {"provider":"sslcommerz","configured":true,"platformFeeBps":0} |
| Provider is sslcommerz | PASS | response provider=sslcommerz |
| Configured is true | PASS | response configured=true |
| Sandbox mode (code-level) | PASS | SSLCOMMERZ_IS_LIVE=false in local env; provider code uses sandbox base URL when not live (https://sandbox.sslcommerz.com) |
| API health | PASS | /health 200 status ok |
| DB readiness | PASS | /api/health/ready 200 database up |
| Checkout/payment created | NOT RUN | no financial transaction performed |

### Notes
- The first fix attempt added SSLCOMMERZ_IS_LIVE but PAYMENT_PROVIDER was missing after append; detected by presence-only check and corrected immediately.
- .env file not committed.
