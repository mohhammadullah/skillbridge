# Render Startup Failure Diagnosis (2026-12-08)

## Failing command (reported)
- `pnpm --filter @skillbridge/api start:prod`

## Observed Render error
- `Error: ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL`
- `"pnpm recursive exec" failed in /opt/render/project/src/apps/api`
- `No open ports detected`

## Root cause (confirmed)
1. **Missing script**: `apps/api/package.json` had scripts `start`, `build`, `dev`, `lint`, `typecheck` but **no `start:prod`** script. Reproduced locally: `pnpm --filter @skillbridge/api start:prod` => ERR_PNPM_RECURSIVE_EXEC_FIRST_FAIL (script not found).
2. **Bind host not explicit** (hardening): `apps/api/src/main.ts` called `app.listen(port)` with no host. Render requires binding to `0.0.0.0` on provided PORT. Nest default is usually fine, but made explicit.

## Minimal fix applied (local only, not committed)
- `apps/api/package.json`: added `"start:prod": "node dist/main.js"`.
- `apps/api/src/main.ts`: changed `app.listen(port)` to `app.listen(port, "0.0.0.0")`.
- Also fixed pre-existing broken local `apps/api/tsconfig.json` value `ignoreDeprecations: "6.0"` -> `"5.0"` to unblock build/typecheck under installed TypeScript 5.9.3 (this file was already modified in dirty worktree; change documented).

## Validation (actual)
- `pnpm --filter @skillbridge/api typecheck` => PASS (exit 0)
- `pnpm --filter @skillbridge/api lint` => PASS (exit 0)
- `pnpm --filter @skillbridge/api build` => PASS (exit 0)
- Exact production startup command: `pnpm --filter @skillbridge/api start:prod` with safe local test env (PORT/JWT secrets/NODE_ENV/CORS_ORIGIN set; DB config loaded via existing prisma/.env) => **process started, Nest application successfully started, bound 0.0.0.0:4011, GET /health returned 200 {"status":"ok"...}**. Process then stopped manually.

## Correct Render commands (recommended)
- **Build Command:** `pnpm install --frozen-lockfile && pnpm --filter @skillbridge/prisma generate && pnpm --filter @skillbridge/api build`
- **Start Command:** `pnpm --filter @skillbridge/api start:prod`
- Ensure Render uses Node >=20 and pnpm (packageManager pnpm@12.26.0; Render may need corepack enable / PNPM_VERSION).
- Do not hardcode PORT. Set required env vars (DATABASE_URL, JWT secrets, CORS_ORIGIN, NODE_ENV=production etc.). Run `prisma migrate deploy` as controlled release step (never reset).

## Remaining blockers
- Render deploy/health still unverified from this environment (previous /api/health timed out).
- Production DB migration/connectivity depends on Render env DATABASE_URL.
- Pre-existing dirty files remain uncommitted (including this fix) - do not git add ./commit/push without explicit instruction.
