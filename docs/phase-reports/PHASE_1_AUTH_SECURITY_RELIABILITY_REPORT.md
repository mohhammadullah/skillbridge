# Phase 1 — Authentication, Security & Reliability Report

Date: 2026-12-10
Branch: `feat/phase1-auth-refresh` @ `2bccf6b` (+ this report) · Staging only — **production is untouched and the fix is NOT deployed there pending separate approval.**
Scope: AUTH-01 (session refresh-token race) only. No Phase 2 work, no AI, no financial-policy changes.

## Root cause (confirmed in code)

1. Access tokens expire after 15 minutes; every BFF call then triggers a refresh-token rotation (`apps/api/src/auth/auth.service.ts` `rotateRefreshToken`, atomic revoke-old + create-new).
2. `refresh()` treated **any** revoked token as theft: reuse of a revoked token revoked **all** of the user's refresh tokens (`auth.service.ts` pre-fix lines 112–121).
3. Concurrent BFF calls (dashboard pages fire many in parallel) and multiple tabs all present the same pre-rotation token. The first rotates; the rest present the just-rotated token → theft path → mass revocation → forced logout everywhere, sometimes mid-form (reproduced twice in the production audit, incl. a lost proposal submission).

## Implementation (`2bccf6b`)

**Backend — family-scoped rotation with grace (`apps/api/src/auth/auth.service.ts`, `prisma/schema.prisma`, migration `20261210150000_refresh_token_family_grace`)**
- `RefreshToken` gains additive nullable columns `familyId`, `replacedByHash`, `revokedReason` (+ `familyId` index; legacy rows backfilled `familyId = id`). No existing rows/values altered.
- Login/register issue a token with `familyId = its own id` (family root). Rotation keeps the family, revokes the old token with `revokedReason=ROTATED`, and records `replacedByHash` (successor hash) atomically in the same transaction.
- `refresh()` follows a bounded hop loop (≤25): active token → rotate; just-rotated token within **60s grace** (`REFRESH_ROTATION_GRACE_MS`) → follow `replacedByHash` to the active successor and rotate that instead; anything else (LOGOUT/THEFT-revoked, grace expired, missing/expired successor) → revoke **only that family** with `revokedReason=THEFT`. Legacy tokens without family fall back to the previous user-wide containment.
- Logout records `revokedReason=LOGOUT` (never grace-eligible). Rotation itself is unchanged (still revoke-old + issue-new per refresh; no lifetime extensions).
- Hop-budget exhaustion denies the attempt **without** family revocation (benign deep race chains from many concurrent rotations; caller retries with its freshest token).

**Frontend — single-flight + transient-failure tolerance (`apps/web/src/lib/auth/server.ts`)**
- `authorizedBackendFetch` deduplicates concurrent refreshes per refresh-token (hash-keyed in-process promise map): one network refresh serves the whole burst on a warm server instance.
- One automatic retry after 250 ms on network failure; persistent failure returns **502** (not 401), so BFF routes do not clear session cookies for transient backend outages. Definitive 401s (invalid/expired/revoked refresh) keep existing semantics.

**Security posture:** rotation remains mandatory; grace is 60s, family-scoped, single-chain, and only for ROTATED tokens — a stolen token replayed after grace (or after logout) still triggers family revocation; cross-device sessions (other families) are no longer collateral damage. Tokens remain httpOnly cookies; no token material exposed to browser JS; no lifetimes changed.

## Tests executed (exact results)

- **Unit (auth):** `auth.service.unit.spec` + `auth.unit.spec` — **15/15 pass**, including new cases: rotation records successor/grace metadata; concurrent refreshes both succeed converging to one active token; replay after grace revokes only the compromised family (second family untouched); logout-revoked token gets no grace; (pre-existing) invalid/access-token/expired/revoked rejections.
- **Integration (new):** `apps/api/tests/auth-refresh-race.integration.test.mjs` — **7/7 pass** (register/login families, single rotation, 5× concurrent HTTP refreshes all 200 with exactly one active family token, post-grace replay 401 + family-only revocation, logout-then-refresh 401, invalid/access-token rejection, expired record rejection). The suite caught and fixed a real design flaw during development (5-hop bound too small for 5-way storms → raised to 25, exhaustion made non-destructive).
- **Full integration regression:** `run-integration.mjs` — **26/26 suites pass** (includes http-authorization + authorization-idor role/ownership checks).
- **All API unit specs:** **142/142 pass** (includes a test-only repair of the pre-existing orders-spec fake, which lacked the `payment` model the fulfillment gate now queries; no production code changed for that).
- **Typecheck:** API pass, web pass. **ESLint** (changed files): pass. **Builds:** API pass, web pass. **Prisma validate:** pass.

## Staging evidence (real environment, 2026-12-10)

- Deployed `2bccf6b` to staging only: Render staging API branch → `feat/phase1-auth-refresh` (its build command already includes `migrate deploy`, so the additive migration applied to the **staging** database during the chained build); Vercel 6sal preview Ready.
- **Live API probe (staging):** login → 5 simultaneous refreshes with one token: **200,200,200,200,200**, 5 distinct successor pairs; immediate grace reuse of the original token: **200**; `/auth/me` with rotated access token: **200**; logout: **204**; refresh after logout: **401** (expected).
- **Browser (staging preview):** normal login → dashboard; **12 simultaneous protected BFF calls: 12×200**, session intact; second browser tab shared the session normally and was redirected to login after tab-1 logout; offline emulation made fetches fail, and on reconnect `/api/auth/me` returned **200** with the session preserved (no spurious logout).
- Production untouched: prod API still serves the pre-fix build (`362c771` lineage), prod database/config unchanged by this phase. Staging provider-status unchanged: `{"provider":"stripe","configured":true,"testMode":true,"platformFeeBps":200}`.

## Files changed

`apps/api/src/auth/auth.service.ts` · `apps/api/src/auth/auth.service.unit.spec.ts` · `apps/api/src/orders/orders.service.unit.spec.ts` (test fake only) · `apps/api/tests/auth-refresh-race.integration.test.mjs` (new) · `apps/web/src/lib/auth/server.ts` · `prisma/schema.prisma` · `prisma/migrations/20261210150000_refresh_token_family_grace/migration.sql` · roadmap/gap-matrix status updates + this report.

## Security considerations & remaining limitations

- Grace window trade-off (accepted, documented): a stolen just-rotated token replayed within 60s yields one fresh pair and rotates the legitimate successor (forcing it into grace on next use, not logout). After 60s the same replay revokes the family. This matches industry reuse-interval practice; window is intentionally short.
- Single-flight is per server instance (warm containers); cross-instance/tab races are covered by the backend grace, which is the authoritative mechanism.
- BFF routes still clear cookies on *definitive* 401 responses (correct for expired/revoked sessions); transient network failures no longer masquerade as 401.
- Legacy pre-migration rotated tokens have no `replacedByHash`, so they receive no grace (previous strict behavior) — only sessions crossing the deploy boundary can hit one final forced re-login.
- Access-token lifetime (15m) and refresh lifetime (7d) unchanged; no policy changes.

## Production deployment recommendation (awaiting separate approval — NOT deployed)

1. Merge `feat/phase1-auth-refresh` → `main` (fast-forward) and push.
2. Production migration via the established temporary build-append on the prod API service (additive columns only; retry once on transient DB-connect failure per prior lessons), revert append, restore branch.
3. Verify on prod: provider-status unchanged, login + dashboard burst + two-tab check with owner accounts, reconciliation still 0 findings.
4. Rollback: platform rollback to previous deploy; added columns are nullable and ignored by old code.
