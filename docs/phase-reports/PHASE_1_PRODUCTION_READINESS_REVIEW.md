# Phase 1 — Production Readiness Review (AUTH-01)

Date: 2026-12-10 · Scope: read-only review. **No deployment, merge, migration, env change, or production modification was performed for this review.** Production was only probed with safe GET requests (`/health`, `/api/payments/provider-status`) and dashboard reads.

## Verdict: **GO** — conditional on Step 0 (pre-deploy Neon snapshot) below

No blocking risks found. The release is two commits, the migration is strictly additive against a 38.67 MB database, rollback does not require reversing the migration, and the authentication change was verified on staging (live concurrent-refresh probe + browser burst/multi-tab/offline tests). The single condition: create a Neon snapshot immediately before deploying (takes seconds; see §3).

## 1. Git and release integrity

- Branch: `feat/phase1-auth-refresh`; HEAD: `b88e336`; base `main` at `666ae08` (fast-forward merge path, no divergence).
- Commits intended for production (exactly 2):
  - `2bccf6b` — implementation: `auth.service.ts` (grace rotation), `lib/auth/server.ts` (single-flight + retry), schema + migration, unit tests, orders-spec fake repair, new integration suite. 7 files, +411/−43.
  - `b88e336` — documentation only: Phase 1 report + AUTH-01 status lines in roadmap/gap matrix. 3 files, +62/−2. **No runtime behavior.**
- `git diff main..HEAD`: 10 files, +473/−45 — every file belongs to AUTH-01 or its docs/tests.
- Working tree exclusions confirmed: the pre-existing dirty `apps/api/src/booking/booking.service.unit.spec.ts` and untracked `docs/deployment/`, `tmp-routes.txt` are **not** in either commit and will not enter the release.
- Tested implementation = deployed-to-staging implementation = release candidate: staging ran `2bccf6b` (Render Live, build chained with `migrate deploy`); `b88e336` changes only docs and was pushed to the branch after staging verification.

## 2. Database migration safety

Exact SQL (`prisma/migrations/20261210150000_refresh_token_family_grace/migration.sql`, 12 lines):

```sql
ALTER TABLE "refresh_tokens" ADD COLUMN "familyId" TEXT;
ALTER TABLE "refresh_tokens" ADD COLUMN "replacedByHash" TEXT;
ALTER TABLE "refresh_tokens" ADD COLUMN "revokedReason" TEXT;
CREATE INDEX "refresh_tokens_familyId_idx" ON "refresh_tokens"("familyId");
UPDATE "refresh_tokens" SET "familyId" = "id" WHERE "familyId" IS NULL;
```

- **Strictly additive:** three nullable columns, one index, one backfill UPDATE. No DROP/RENAME/type changes; no existing values overwritten except `familyId` null→own-id (itself new).
- **Locking:** nullable ADD COLUMN is metadata-only in Postgres 11+ (brief `ACCESS EXCLUSIVE`); `CREATE INDEX` (non-concurrent, required inside Prisma's transactional migration runner) takes a `SHARE` lock blocking writes to `refresh_tokens` for the build duration; the UPDATE rewrites `familyId` for all rows under row locks. Production DB total size is **38.67 MB** (Neon console-verified), so all three steps complete in well under a few seconds; the write-block window is negligible and confined to refresh-token writes (login/refresh) during that build.
- **Transaction behavior:** Prisma `migrate deploy` applies the migration in a transaction — failure rolls back all five statements; no partial schema state.
- **Old-code compatibility (both directions):** current prod build (pre-fix) ignores unknown columns — it can run safely **after** the migration (rotation still works; it simply never writes/reads the new fields, and its theft path remains user-wide until the new build lands). Conversely the new build must not serve traffic **before** the migration (its queries select the new columns); the build-append sequence in §5 guarantees the migration runs inside the build, before the new instance swaps in — zero window.
- **Temp build-append strategy (same as used for prior prod migrations):** append `&& pnpm --filter @skillbridge/prisma exec prisma migrate deploy` to the prod API build command → merge/push → Render build runs install + build + migrate (DB reachable from build environment; first-ever attempt in a prior release hit a transient `P1002` connect error and succeeded on one retry — plan one retry) → deploy swaps only on build success → revert the append verbatim → clean redeploy. Staging's build command already retains its append (documented, idempotent `migrate deploy` no-ops when current).

## 3. Backup and rollback

- Production DB is **Neon** (`skillbridge-prod`, AWS US West 2, Free plan, 1 branch `production`, created 2026-12-08, 38.67 MB, console-verified read-only).
- **Point-in-time recovery:** Neon "Backup & Restore" shows a **6-hour history window** (Free plan) with restore-to-any-point available now; **no snapshots exist yet** and no schedule is set. That is sufficient for an emergency rollback within 6 hours, but the recommended pre-deploy step is stronger:
  - **Step 0 (condition of GO):** create a manual snapshot named e.g. `pre-auth-grace-2026-12-10` from Backup & Restore immediately before the build-append deploy. Neon snapshots are copy-on-write/instant; no downtime.
- **Recovery procedure:** (a) app-level: Render "Rollback" to the previous deploy of the API service (instant, previous build already cached); (b) data-level if ever needed: restore the pre-deploy snapshot to a new Neon branch, verify, repoint nothing until validated (branch restore does not overwrite `production`).
- **Migration rollback:** not required and not performed — additive columns are harmless to the old build (see §2). Rolling back the app leaves `familyId/replacedByHash/revokedReason` values in place; re-deploying the fix later reuses them correctly (legacy semantics: rows without `replacedByHash` get no grace, exactly today's behavior for those tokens).

## 4. Authentication security review

Final implementation reviewed in `apps/api/src/auth/auth.service.ts` (`refresh`, `rotateRefreshToken`, `revokeTokenFamily`, `logout`) and `apps/web/src/lib/auth/server.ts`:

- **Logout/theft cannot use grace:** grace requires `revokedReason === "ROTATED"` (or legacy-null **with** a `replacedByHash`); `LOGOUT` and `THEFT` reasons short-circuit to family revocation + 401. Logout writes `revokedReason=LOGOUT` only on the presented token; a concurrent in-flight refresh that loses the rotation race re-reads the row, sees LOGOUT, and fails closed.
- **Replay outside grace:** age > 60s, missing successor, successor expired, or successor in another family → family-wide `THEFT` revocation (scoped to the compromised family; other devices/sessions survive, unlike the old user-wide blast radius).
- **Multi-instance safety:** the DB is the arbiter — rotation is an atomic conditional `updateMany` (count must be 1) inside a transaction. Instances racing produce exactly one rotation; losers follow the `replacedByHash` chain. Chain following is bounded (25 hops) and hop-exhaustion denies **without** revocation (benign deep storms can't self-destruct the session; retry with the freshest token converges). Frontend single-flight is a per-instance optimization only and is not relied on for correctness.
- **Lifetime:** no lifetime changes (access 15m / refresh 7d defaults from env unchanged). Each rotation issues a fresh 7d refresh expiry — pre-existing sliding-window behavior, unchanged by grace; grace rotations count as ordinary rotations.
- **Chain abuse bound:** an attacker replaying one stolen just-rotated token can, within 60s, force rotations of the legitimate successor (denial-of-convenience), but gains only tokens for the victim's own account via the normal refresh endpoint — the same capability as holding the stolen token itself — and loses all access at grace expiry. No cross-user path: successor lookup is hash-addressed and user-checked.
- **Cookies/transience:** refresh network failures return 502 from the BFF without clearing cookies (one 250ms retry); definitive 401s (expired/revoked/invalid) keep existing clear-and-relogin semantics. Tokens remain httpOnly; nothing new exposed to browser JS.

## 5. Deployment plan (exact sequence, on approval)

0. **Snapshot (condition):** Neon console → `skillbridge-prod` → Backup & Restore → Create snapshot `pre-auth-grace-2026-12-10`. Verify it appears in the snapshot list.
1. **Prep (no behavior change):** Render prod API (`skillbridge`) → Settings → Build Command: append `&& pnpm --filter @skillbridge/prisma exec prisma migrate deploy`. (Save may trigger a no-op-migrate deploy of current main — harmless.)
2. **Merge:** fast-forward `feat/phase1-auth-refresh` → `main`, push. (Prod API auto-deploy builds `b88e336` **with** the append → migration applies to the Neon DB during build → swap. Vercel prod frontend auto-deploys the same commit incl. single-flight BFF code; no env changes needed.)
3. **Wait & gate:** Render deploy = "Deploy succeeded". If the build fails at the migrate step with a transient connect error (`P1002`), retry the deploy **once**; a second failure stops the release (old instance keeps serving; migration transaction rolled back).
4. **Revert append:** restore build command verbatim to `pnpm install --frozen-lockfile && pnpm run build`; wait for the clean redeploy to succeed.
5. **Health checks (must all pass):** `GET /health` 200 on a fresh instance; `GET /api/payments/provider-status` = `{"provider":"stripe","configured":true,"testMode":true,"platformFeeBps":200}` (unchanged); staging-equivalent login flow on prod with owner customer (login → dashboard → payments page loads).
6. **Post-deploy auth tests (prod, owner accounts, read-only-ish):** login; burst of 12 simultaneous protected BFF calls (all 200); second tab navigation; logout → protected page redirects to login; re-login works. Do **not** run the concurrent-refresh script against prod tokens beyond normal use (staging already proved the mechanism; prod verification stays at human-flow level).
7. **Reconciliation spot-check:** admin runs reconciliation (read-only) — expect COMPLETED, 0 critical/high findings.

**Immediate rollback criteria** (any one → rollback now): deploy does not succeed after one migrate retry; `/health` non-200 for >3 minutes post-swap; login failure reports or forced-logout storm (unexpected 401s on ordinary navigation); provider-status differs from stripe/testMode/200; reconciliation critical findings appear. Rollback = Render previous-deploy rollback (migration stays, harmless per §2) + revert announcement; no DB restore needed unless data corruption is evidenced (none is plausible from this additive change).

## 6. Financial isolation — CONFIRMED unchanged

- Prod provider-status (read-only GET during this review): `{"provider":"stripe","configured":true,"testMode":true,"platformFeeBps":200}` — identical before and after Phase 1 staging work. Only `sk_test_` keys are configured on both environments (classification-verified earlier; values never printed); `STRIPE_ALLOW_LIVE=false` untouched.
- No payment, refund, payout, chargeback, webhook-resend, or financial record was created, modified, or executed during this readiness review (GET probes and dashboard reads only). Policies intact: 2% payee fee, BDT-only, 7-day hold, BDT 500 payout minimum, 30-min expiry, manual finance handling, `isTestMode` separation.
- This release contains **zero** payment-code changes (diff touches auth service, web auth BFF helper, schema/migration for refresh tokens, tests, docs).

## Recommendation

**GO**, subject to Step 0 (Neon pre-deploy snapshot). After deployment, update the AUTH-01 status in the roadmap/gap matrix to "Fixed (deployed)" via a docs commit on `main`, and only then consider Phase 2.
