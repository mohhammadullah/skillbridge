# Blockers

Updated: 2026-12-08 (local)

- **SSLCommerz sandbox/live end-to-end verification BLOCKED (external).** Missing real merchant credentials and deployed public HTTPS callback/IPN URLs. Do not invent credentials. No real payment/refund/payout transaction performed. Required externally: real store credentials, deployed API public HTTPS URLs, configured SSLCOMMERZ_SUCCESS_URL/FAIL_URL/CANCEL_URL/IPN_URL to /api/payments/sslcommerz/success|fail|cancel and /api/payments/webhooks/sslcommerz, then controlled sandbox transaction + evidence.
- **Browser visual QA NOT PERFORMED (environment limitation).** No browser automation/tooling available; validation was code-level + typecheck/lint/build + API integration tests. Manual browser checklist documented in docs/agent-reports/phase16-release-readiness-2026-12-08.md.
- **Rate limiting not observed in API (ops hardening).** No Throttler/rate-limit middleware found in apps/api/src/main.ts; recommend edge/app rate limits for auth/payment/webhook endpoints before production.
- **Dirty worktree contains pre-existing uncommitted changes** (Phase 14.5/15 UI + docs + one test lint fix + modified booking.service.unit.spec.ts). Preserve; review/commit in approved small batches (no git add .).

- **Render backend deployment/health unverified (2026-12-08).** `GET https://skillbridge-p06d.onrender.com/api/health` timed out (60s). No Render CLI/dashboard access from this environment. Backend pushed (83470f8 + prior commits) but deploy status not confirmed. Frontend Vercel deploy blocked by backend health gate.
- **Vercel production deploy not executed (2026-12-08).** Vercel CLI present/authenticated but deployment not triggered because backend health/readiness unverified. Manual steps in docs/agent-reports/production-deployment-2026-12-08.md.

- **Render startup root cause fixed locally (uncommitted):** `apps/api/package.json` lacked `start:prod`; added it and bound API to `0.0.0.0`. Render still needs redeploy with correct build/start commands and env vars; health unverified from this environment.
