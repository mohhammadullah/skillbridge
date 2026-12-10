# SkillBridge — Production Release Readiness

**Date:** 2026-12-10 · **Release candidate:** `fix/f1-f2-f5-staging` @ `68e0e9c` (+ this docs commit) — byte-identical to the code E2E-verified on staging (API) and preview (frontend), **except** the one-line freelancer-Disputes nav fix (`68e0e9c`, typecheck/lint/build-verified, no staging redeploy of frontend required for backend behavior).

## Environment separation (verified)
| | Production | Staging |
|---|---|---|
| Frontend | Vercel `skillbridge` → skillbridge-eight-umber.vercel.app (branch `main`) | Vercel `skillbridge-6sal` (canonical domain still pre-fix build; fix code served via Ready preview + promotion pending) |
| API | Render `skillbridge` (branch `main`, Live `1ca38e6`) | Render `skillbridge-staging` (**branch `fix/f1-f2-f5-staging`, Live fix code**) |
| Database | Production Postgres (identity masked, untouched) | Separate Render Postgres `skillbridge-staging-db` (free, expires ~2027-01-08) |
| Provider | **none** (`PAYMENT_PROVIDER` unset → Noop; fee probe 0 config-independent) | **stripe** test-mode (flipped staging-only this phase; SSLCommerz sandbox creds rejected — see Financial report) |
| Migration state | Pre-fix schema (28 migrations) | Fix migration applied via build (29th) |

## Release candidate contents vs production (`main` @ `ac4f268` local / `1ca38e6` origin)
Fix branch adds exactly: `f992996` (F-1 archive/delete, F-2 transactional audit, F-5 booking reviews, migration `20261209120000_…`, tests, 15E.0 Stripe adapter dormant-by-env) + `93ff0e1` (15F evidence doc) + `68e0e9c` (nav fix) + final-docs commits. **Main must first absorb the 4 ahead-of-origin commits** (`fb87716` Stripe provider — env-gated, inert without `PAYMENT_PROVIDER=stripe` + test/live guards; `ae461a5`, `9c791d1`, `ac4f268` docs) — merging the fix branch fast-forwards all of them cleanly (fix branch is strictly ahead of local `main`).

## Pre-launch checklist
- [x] Staging E2E: F-1/F-2/F-5 PASS (browser), finance sandbox PASS (Stripe test), reconciliation 0 findings.
- [x] Migration isolated-tested (fresh schema 29/29 + constraint probes) and staging-applied.
- [x] Unit/integration: 59/59 (implementation phase) + 27/27 re-run; typecheck/lint/builds green.
- [ ] **Explicit launch approval** (this document's gate — see below).
- [ ] Production migration execution plan: prod Render build command has **no** migrate step → for launch, temporarily append `&& pnpm --filter @skillbridge/prisma exec prisma migrate deploy` to the **production** service build command (approved config change), deploy, verify, then revert the append (second deploy). Alternative: run `prisma migrate deploy` from an admin shell/one-off job with prod `DATABASE_URL` (more secret handling; build-append preferred — same pattern proven on staging).
- [ ] Payments decision: prod stays `provider=none` at launch (no Stripe/SSLCommerz live config change in this release). Enabling Stripe live later is a separate launch (US account live activation, BDT settlement banking, fee accounting) — **not** part of this release.
- [ ] Post-deploy smoke: health/provider probes, homepage, login (owner handoff), archive prod TEST service `test-15e2r-service-booking` via freelancer UI (now archives cleanly), verify slug 404 + history intact.
- [ ] Rollback readiness: previous build retained by Vercel/Render instant rollback; migration is additive (enum value + nullable column + CHECK + uniques) — code rollback safe **before** any ARCHIVED rows/booking reviews exist in prod; after that, reset ARCHIVED→REJECTED+inactive rows first (documented in implementation report).

## Known limitations carried into production
1. Prod TEST service remains public until archived post-launch (approval item above) — seeded/demo listings also still visible (data-hygiene cleanup separate).
2. No expiry scheduler (30-min sweep endpoint exists; needs external trigger job) — payments are disabled in prod, so impact is nil until a provider is enabled.
3. Duplicate-chargeback create guard absent (D-CB1): second OPEN case possible per payment; resolution-as-duplicate is safe (no double reversal) — fix recommended follow-up.
4. Category create has no UI (API-only); admin user-management UI absent.
5. Free-tier runtimes (spin-down) on both environments; staging DB expiry 2027-01-08.

## Deployment & smoke-test plan (upon approval)
1. Merge `fix/f1-f2-f5-staging` → `main` (fast-forward), push `main`.
2. Append migrate step to prod Render build command → prod API deploys (migration applies) → revert append → redeploy clean.
3. Verify: prod health 200, provider-status still `none/false` (fee value per prod env), Vercel prod Production deployment = new main commit Ready.
4. Owner handoff login (prod freelancer) → archive TEST service via Delete (observe ARCHIVED) → shell-probe slug 404 → customer booking history intact (owner customer login).
5. Admin spot-check: approve-life audit still 0→ after a trivial audited action only if you want a live probe (avoid unnecessary prod mutations; unit+staging proof suffices).

**Gate: no step above will be executed without your explicit launch approval ("approve launch").**
