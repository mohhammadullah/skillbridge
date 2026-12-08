# Blockers

Updated: 2026-12-08 (production recovery)

## Active

- **SSLCommerz sandbox/live end-to-end verification BLOCKED (external).** Missing real merchant credentials and deployed public HTTPS callback/IPN URLs for a controlled end-to-end test. Do not invent credentials. No real payment/refund/payout transaction performed. Required externally: real sandbox/live store credentials, configured `SSLCOMMERZ_SUCCESS_URL`/`FAIL_URL`/`CANCEL_URL`/`IPN_URL` to public HTTPS API routes, then controlled sandbox transaction + evidence.
- **Full browser visual QA NOT COMPLETED.** Production was verified via BFF/API checks (health/readiness up, register/login/refresh/me/logout flow). No full manual browser checklist across all redesigned routes/roles was performed in this session. Checklist remains in `docs/agent-reports/phase16-release-readiness-2026-12-08.md`.
- **Render pre-deploy migration command not configured (ops hardening).** Migrations were applied manually once to the new Neon production DB (`prisma migrate deploy`, all 27 applied). Render settings still have no pre-deploy command; future schema migrations may not apply automatically on deploy. Recommended safe command: `pnpm --filter @skillbridge/prisma exec prisma migrate deploy` (add in Render Build/Pre-Deploy settings with care).
- **Rate limiting partially addressed (BFF auth).** Added in-memory per-instance rate limits on BFF auth routes (`/api/auth/login` 10/10min, `/api/auth/register` 5/10min, `/api/auth/refresh` 30/10min per client IP). Limitation: in-memory only (not shared across serverless instances) and API-level global throttling not added because BFF does not forward client IP to Render API (would risk throttling the BFF). Recommend edge/WAF rate limits for broader coverage.
- **Dirty worktree contains pre-existing uncommitted/untracked items (preserve).** `apps/api/src/booking/booking.service.unit.spec.ts` (modified, pre-existing) and `docs/deployment/` (untracked). Do not commit without review.

## Resolved (2026-12-08)

- **Render production DB misconfiguration (resolved).** Root cause: Render `DATABASE_URL` pointed to `localhost:5432` (no SSL), making `/api/health/ready` report DB down and registration fail. With explicit user approval, a free Neon PostgreSQL project was created (no paid resource). Render `DATABASE_URL` was updated to the Neon connection string (secret not exposed). Prisma migrations were applied safely (`prisma migrate deploy`, 27 migrations). Render redeploy succeeded.
- **Production registration/auth verified after fix.** `GET /health` 200, `GET /api/health/ready` 200 DB up. BFF register 201, login 200, me 200, refresh 200, me-after-refresh 200, logout 200, me-after-logout 401 (Vercel frontend -> Render API).
- **Render startup failure (resolved earlier).** Fixed by `c91e04a` (`start:prod`, bind `0.0.0.0`, TS ignoreDeprecations).
- **Homepage local-businesses route link 404 (resolved).** Header/footer/home links pointed to `/local-businesses` but route is `/local`; fixed in `872826c`.
