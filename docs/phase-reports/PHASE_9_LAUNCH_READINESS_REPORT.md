# Phase 9 — Final Regression & Launch Readiness Report

**Status:** Audit complete on branch `feat/phase9-launch-readiness` (from production `c36c7b0`). **Nothing merged or deployed by this work; production untouched** (verified `main` still `c36c7b0…`, provider-status unchanged). AI remains disabled; Stripe remains test mode at 200 BPS.

## Commits

| Commit | Scope |
|---|---|
| `88308a0` | API auth throttling: failed-login limiter per (IP,email) + register per-IP limiter (`auth-rate-limit.ts`, service/controller wiring, env docs) + unit tests |
| `b978be0` | Security headers (API `SecurityHeadersMiddleware` + web `next.config` headers), Phase 9 integration suite (throttle + headers) |
| `1430eff` | Customer dashboard/disputes axe fixes (heading order, dispute form labels) + jsdom axe regression for both pages |
| this commit | This report + roadmap status |

## Gates G1–G5 verdicts

| Gate | Verdict | Evidence |
|---|---|---|
| **G1 Auth/session (AUTH-01)** | **PASS** | Refresh-rotation grace + family revocation suites green (`auth-refresh-race`, phase2 workflows); suspension enforcement (login/refresh/`getAuthenticatedUser`) integration-proven; **new:** API-layer failed-login/register throttling (below) closes the direct-API brute-force gap the web BFF limiter never covered |
| **G2 Finance regression (FIN-01 + separation)** | **PASS** | Full integration **34/34** locally incl. payment/payment-appointment/payment-product-order/webhook-hardening/callback-ipn/payout/reconciliation/refund-earning/finance-summary/chargeback/dispute suites; prod+staging provider-status probes: Stripe test mode, 200 BPS; real/test separation unchanged (no payment code touched this phase) |
| **G3 Browser E2E checklist** | **PARTIAL** | Staging browser (real interactions): public pages (home/services/detail/login/products) axe **0** + overflow 0 desktop & 390px; authenticated customer dashboard/bookings/payments/messages/favorites render correctly, overflow 0; **2 axe defects found and fixed** (below). NOT RUN: freelancer-admin browser sessions (no authorized staging credentials available this phase — not guessed), Stripe test-payment browser flow (integration-covered; prior-phase browser evidence stands), served-browser recheck of the two fixed pages (fixes are branch-only until next staging deploy; jsdom axe is zero) |
| **G4 Performance/SEO/a11y** | **PASS (limits noted)** | Prod SEO probes: sitemap 200 (44 URLs), robots OK (`/dashboard/` disallowed), service-detail **canonical + OG correct** on production URL; builds green with unchanged shared First Load JS baseline (~103 kB class, config-only header changes); axe: public 0/5, customer 4/6 clean pre-fix → **6/6 clean after fixes** (jsdom regression), admin pages 0/4 from Phase 7/8. Lighthouse field/lab scores NOT RUN (no Lighthouse harness in repo) |
| **G5 Ops readiness** | **PARTIAL (operator-held)** | SEC-03: isolated restore drill executed Phase 8 (16s restore, counts match, cleaned up) + pre-release drill plan in runbook; production dumps verified for Phase 7/8 releases with private off-site copies. SEC-02: **still not wired** — no `SENTRY_DSN` in any environment (re-verified key names), code inert-safe; account/DSN/UptimeRobot setup remains an operator action (`docs/ops/ERROR_MONITORING_AND_UPTIME.md`). No paid services created |

## Defects found & fixed (verified, with regression tests)

1. **API auth endpoints had no rate limiting** (only the web BFF throttled; the public API URL bypassed it). Fix: `AuthAttemptLimiter` — failed logins counted per (IP,email) (10/15min default, success clears, correct password still blocked while throttled), register attempts per IP (20/h default), env-tunable (`AUTH_*`), 429s. Tests: 4 unit + new integration suite (4/4: throttle, clear-on-success, register cap, headers).
2. **No security headers** on API or web responses. Fix: `SecurityHeadersMiddleware` (API: nosniff/DENY/referrer) + `next.config` headers (both apps; web adds conservative `Permissions-Policy`). Verified at runtime against the local production build (all headers present) and in integration (API headers asserted).
3. **Customer dashboard heading-order** (`h1 → h3` skip) and **customer disputes heading-order + unlabelled select/inputs**. Fix: section titles to `h2`; visible `htmlFor`/`id` labels on all dispute controls. Tests: new jsdom axe regression (both pages zero violations) — note the defects were first found by served-browser axe on staging, then fixed and re-proven in jsdom.

No other defects were verified in scope: integration harness exit codes are honest (all suites natural-exit, grep-verified), route-inventory spec green, marketplace/payment flows unchanged by this branch (diff limited to auth/headers/a11y/docs).

## Regression evidence (executed on this branch)

- Typecheck API+web clean · ESLint `src` clean (both apps)
- **API unit 229/229** (36 files; +4 limiter tests) · **Web 11/11** (4 files; +2 customer axe tests)
- **Full integration 34/34** (`node tests/run-integration.mjs`, exit 0) incl. new `phase9-auth-throttle` (4/4)
- API `nest build` + web `next build` green (162 static pages generated)
- Runtime header probe against locally started production web build: all four headers present; server stopped cleanly after
- PR CI: recorded below at merge-review time (branch PR opened for CI evidence; not merged by this work)

## Remaining limitations / operator requirements

1. **SEC-02 not wired** (Sentry/UptimeRobot) — operator accounts/DSNs; only remaining launch-gate item that is not code-complete.
2. **Served-browser recheck of fixed pages** after next staging deploy (dashboard heading order, disputes labels, new headers/throttle on staging).
3. **Freelancer/admin browser E2E** on staging needs authorized synthetic sessions (admin staging password remains cleared by design).
4. **Lighthouse scores** not measured (no harness); bundle budgets unchanged from Phase 6 baselines.
5. **Live payments** remain a separate owner gate (FIN-01 checklist) — Stripe stays test mode; nothing in Phase 9 depends on live mode. **AI enablement** likewise remains separate (disabled; no key).

## Verdict

**READY WITH LIMITATIONS.** G1/G2/G4 pass; G3 is partially evidenced at browser level (customer+public executed, freelancer/admin/Stripe-browser carried from prior phases + integration); G5 is operator-held (SEC-02). The three fixes on this branch close the only verified code defects found. **Recommendation:** merge this branch after CI, deploy API→frontend to staging for the served-browser recheck, then production under the established backup/build-command gates. No production merge/deploy was performed by this audit.

## Staging validation addendum (2026-12-13)

PR #6 was merged to main (`48832ae`, merge commit; prod servers untouched at merge time via pre-set controls: Render Auto-Deploy already Off, Vercel prod+staging Ignored Build Step temporarily “Don’t build anything”, restored after). Staging API deployed by specific commit `48832ae` (deployment `dep-dcfbegutlv9c73d13k8g`, Live); staging frontend promoted from the branch preview (runtime tree = merged tree + one additive BFF route commit).

Served-browser rechecks on staging (Phase 9 code): customer dashboard axe **0** (was 1), customer disputes axe **0** (was 2), bookings 0; overflow 0 desktop + 390px; AI status disabled/unconfigured, draft 503, admin-usage as customer **403** via new BFF route; console entries only from those deliberate probes. Freelancer/admin browser sessions **NOT RUN** (no authorized staging credentials available; not guessed) — integration suites cover those workflows.

Live throttle validation on staging found counters splitting across client-IP forms (429s engaged unevenly): first IPv4/IPv6 form variance, then — after normalization — Cloudflare→Render edge-egress rotation in the last XFF hop. Final keying: `CF-Connecting-IP` (Cloudflare-set, spoof-proof) → `X-Real-IP` → last XFF hop, normalized (mapped-v4 strip + IPv6 /64 collapse); re-verified on staging after redeploy (clean 10×401 → 429, spoofed first hops share the counter). Register-cap flood (20 accounts) was **not** exercised on staging to avoid data pollution — integration-proven with cap=3 instead. Security headers verified live on staging API + web responses.
