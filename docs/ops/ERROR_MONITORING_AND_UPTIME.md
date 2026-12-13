# SEC-02 — Error Monitoring & Uptime Alerting (operator setup)

## Implemented in code (this phase, inert by default)

- **API:** `@sentry/node` initialized only when `SENTRY_DSN` is set
  (`apps/api/src/observability/sentry.ts`, called from `main.ts`). A global
  filter reports only 5xx/unhandled failures while preserving Nest’s default
  JSON error shapes. `beforeSend` scrubs credential-shaped keys
  (password/token/secret/authorization/cookie/api-key) from headers, request
  data, query string, and extras. No DSN → zero behavior change.
- **Web:** `@sentry/nextjs` via `src/instrumentation.ts` (server+edge) and
  `src/instrumentation-client.ts` (browser), likewise guarded by
  `SENTRY_DSN` / `NEXT_PUBLIC_SENTRY_DSN` and scrubbed. No `withSentryConfig`
  wrapper is used, so builds never need Sentry auth or network access.
- Env surface documented in `apps/api/.env.example` and `apps/web/.env.example`.

## Operator setup (free tiers; nothing purchased or enabled by this phase)

### Sentry (error tracking)
1. Create a free Sentry account + project (Next.js for web, Node/NestJS for API).
2. Staging API env: `SENTRY_DSN=<dsn>`, `SENTRY_ENVIRONMENT=staging`.
   Production API env: same DSN project (or a prod project), `SENTRY_ENVIRONMENT=production`.
3. Staging/prod web env: `SENTRY_DSN=<same server DSN>` (server components)
   and `NEXT_PUBLIC_SENTRY_DSN=<same DSN>` (browser; DSNs are public
   identifiers, not secrets — still treat account credentials as secrets).
4. Verify: trigger a synthetic 500 on staging (e.g. temporary throw behind a
   staging-only route) and confirm the event arrives **scrubbed** (no
   Authorization/Cookie/password fields). Remove the synthetic throw.
5. Free tier is roughly 5k events/month — alert at 50% quota in Sentry settings.

Alternatives considered: Highlight/Better Stack/Self-hosted GlitchTip —
Sentry chosen for zero-cost tier adequacy + Nest/Next SDK maturity.

### Uptime monitoring (free)
1. Create a free UptimeRobot account (50 monitors free).
2. HTTP monitors (60s–5m interval):
   - `https://skillbridge-staging.onrender.com/health`
   - `https://skillbridge-staging.onrender.com/api/health/ready`
   - `https://skillbridge-p06d.onrender.com/health`
   - `https://skillbridge-p06d.onrender.com/api/health/ready`
   - `https://skillbridge-6sal.vercel.app/` and `https://skillbridge-eight-umber.vercel.app/`
3. Alert contact: operator email + (optional) webhook to the team channel;
   alert after 2 consecutive failures to avoid free-instance spin-down noise
   (Render free instances sleep — expect occasional slow first responses;
   use keyword monitoring on `"status":"ok"` for health checks).

### Notes
- No account, domain, subscription, or payment method was created or entered
  during Phase 6; the steps above are the exact remaining operator actions.
- Error/DSN values must never be committed, logged, or pasted into reports;
  rotation = regenerate in Sentry and update env.
