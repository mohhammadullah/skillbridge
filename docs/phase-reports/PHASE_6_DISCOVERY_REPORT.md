# Phase 6 — Discovery, SEO, Accessibility & Performance Report

**Status:** Implemented and verified on **staging only**. **No production deployment, merge, or config change.** Branch `feat/phase6-discovery` from production `main` `bddffc4`; PR #2 open (not merged).
**Staging:** API Render `skillbridge-staging` (specific-commit `d8c2aa6`); frontend Vercel `skillbridge-6sal` (deployments `…-gjfj6zgh8…`, then `…-2vks4hs9w…` for a11y fixes).

## Commits

| Commit | Scope |
|---|---|
| `d8c2aa6` | DSC-01 saved searches+alerts, DSC-02 SEO, DSC-04 dashboard scoping, DSC-05 related rails, SEC-02 guarded Sentry wiring, SEC-03 runbook, sentry deps |
| `24c1023` | DSC-03 a11y fixes from axe sweep (heading order, loading placeholders) |
| `597ca01` | Fix: import-type lint in saved-searches (CI verify gate) |
| `64c1c3f` | Fix: site-header test asserts aria-hidden placeholders (a11y change fallout) |

## DSC-01 — Saved searches & alerts

- `SavedSearch` model (owner FK cascade, `filters` JSON, `alertEnabled`, `alertedServiceIds[]` dedupe ledger, `lastAlertedAt`) + migration `20261213120000` (new table + `SEARCH_ALERT` enum value; additive, no backfill, no locks on existing tables).
- API: `POST/GET /api/saved-searches`, `PATCH/DELETE /api/saved-searches/:id` — JwtAuth + owner-scoped queries (cross-user patch/delete → 404, verified in integration + browser-adjacent API checks). Filters validated server-side (enums, price range min≤max, lat/lng pairing) and normalized (empty fields dropped).
- Alerts: on marketplace service **approval**, enabled saved searches matching the service (q/category/type/mode/price/city/district/radius semantics mirror public search) produce one `SEARCH_ALERT` in-app notification + captured email row each; each (search, service) pair alerts at most once via `alertedServiceIds`; failures never break approval (best-effort catch). Email copies respect COMM-05 preferences via the mail layer — and remain **captured-only** (no real sending anywhere).
- UI: “Saved searches” card on `/services` (save current filters with optional name, apply, alert toggle, delete) for signed-in users.

## DSC-02 — SEO

- Root metadata: `metadataBase` (env `NEXT_PUBLIC_SITE_URL`, prod default), title template, description, OpenGraph/Twitter defaults, robots index/follow.
- `app/sitemap.ts`: static routes + approved services, active products, active local businesses, categories from the real API (graceful static-only fallback).
- `app/robots.ts`: allow `/`, disallow `/dashboard/` + `/api/`, sitemap reference.
- Per-detail `generateMetadata` segment layouts (services/products/local/categories): title, 160-char description, canonical, OG/Twitter with first image when present.
- Verified on staging: `/sitemap.xml` 200 with real URLs, `/robots.txt` 200, service detail SSR HTML carries `<title>TEST15F Service Echo | SkillBridge</title>`, meta description, canonical, og/twitter tags. Note: staging sitemap URLs use the prod canonical base (env default) — set `NEXT_PUBLIC_SITE_URL` per environment for env-perfect canonicals.

## DSC-03 — Accessibility

- Skip-link (“Skip to main content”) + `#main-content` landmark target in the root layout.
- Axe-core (4.10.2, real Chrome on staging) sweep: found 1 serious (`aria-prohibited-attr` — `aria-label` on role-less loading-skeleton divs in header/homepage) and 1 moderate (`heading-order` — H1→H3 skip on services results). Fixed: placeholders are now `aria-hidden`, results section gained a visually-hidden H2 (`aria-label` on the section). **Re-sweep: 0 violations** on `/services`, service detail, home, and `/dashboard/messages`.

## DSC-04 — Performance

- Dashboard home no longer fires every endpoint for every role: product-orders/appointments scoped to CUSTOMER, proposals/balance/earnings to FREELANCER, admin overview to ADMIN, bookings to CUSTOMER/FREELANCER — eliminating the guaranteed-403 noise. The never-rendered `projects` count fetch was removed entirely.
- Bundle measurements (`next build`): First Load JS shared **103 kB** (unchanged from Phase 4 baseline after making Sentry client init lazy — a static import had inflated it to 186 kB); Middleware **35.1 kB** (edge Sentry init intentionally omitted — server/client capture only — after measuring the edge SDK at +48 kB). Route sizes are per-page small (services 7.29 kB, detail 6.72 kB).
- Remaining perf debt (documented, not in this phase): `next/image` adoption for user-uploaded imagery (currently plain `<img>`), dashboard further reduction (notification list + unread-count double fetch), image thumbnail generation in the storage layer.

## DSC-05 — Related discovery rails

- Deterministic, DB-backed only: `GET /api/services/:slug/related` (same category, approved+active, ranked by published booking-review average then recency) and `GET /api/products/:id/related` (same seller first, then same category; excludes self and drafts). “Similar services” / “More like this” rails render only when results exist. Verified in integration and on staging (Echo detail → Phase4 Onsite rail card).

## SEC-02 — Error monitoring (code-ready, operator-gated)

- API: `@sentry/node` guarded init + scrubbing `beforeSend` + 5xx-only global filter preserving Nest error shapes (inert without `SENTRY_DSN`).
- Web: `@sentry/nextjs` server/edge/client instrumentation, lazy client SDK import, all DSN-guarded.
- Operator doc `docs/ops/ERROR_MONITORING_AND_UPTIME.md`: free-tier Sentry + UptimeRobot setup steps, env vars per environment, synthetic-error verification, scrubbing guarantees. **No account, DSN, domain, or billing was created or entered; nothing sends anywhere until the operator sets DSNs.**

## SEC-03 — Backup/restore drill (executed, staging-equivalent only)

- Local PostgreSQL 19 was stopped at drill time (session gap); started via `pg_ctl`, then: `pg_dump -Fc` of the `skillbridge` DB (7.45 MB, 1.9s) → restored into a new isolated database `sec03_restore_<ts>` (14.7s) → row counts identical for users/services/categories/bookings/conversations/payments → restored DB dropped, dump deleted (0 leftovers verified). Production credentials/data were never involved.
- Runbook with operator procedure, RPO/RTO targets, retention, and limitations: `docs/ops/BACKUP_RESTORE_RUNBOOK.md`.

## Migration analysis

One additive migration (`20261213120000_phase6_saved_searches`): enum addition (value unused inside the migration → transaction-safe), new empty table, two indexes, one FK — no locks on populated tables, no backfill, fully backward-compatible (old code ignores the table; old clients ignore `SEARCH_ALERT` notifications). Rollback = code rollback only; table drop is unnecessary.

## Test evidence (executed)

- **Unit:** **207/207** across 32 specs locally (incl. route-inventory, mail, attachment-sniff, saved-search matcher/normalizer suites); web vitest 3/3.
- **Integration:** full runner **31/31 suites** locally, including new `phase6-workflows` (5 tests: owner-private CRUD + validation, approve→alert-once with captured row, disable/delete, related services/products rules).
- **CI (PR #2):** runs #1–#11 failed legitimately and were fixed at the root (missing workspace dist builds ×3 rounds — prisma, then constants/shared-types/validation; time-bombed booking spec dates → future-relative; finance job working directory; saved-searches import-type lint; site-header test assertion updated for the a11y placeholder change). **Final: run #12 (`49066661249`) Success** — verify 1m7s ✓, integration 2m25s ✓, finance-regression 1m18s ✓ on code tip `64c1c3f`. No gate was weakened to get green.
- **Staging browser E2E:** saved-search save/apply/alert-toggle/delete cycle (freelancer session; customer API path integration-proven), related rail on service detail, preferences/captures behavior carried from Phase 5, axe zero-violations on four key pages, 390px zero overflow.
- **SEO checks:** sitemap/robots/title/meta verified via curl + SSR HTML on staging (above).

## Limitations / remaining

- Real email sending remains disabled everywhere (captured-only) pending the COMM-04 provider/domain decision; saved-search alerts currently deliver in-app + captured rows only.
- Admin captures *success* view in browser remains credential-gated (staging admin password cleared by design after the authorized Phase 4 reset); endpoint + 403 denial are evidenced (integration + browser), success view is integration-proven.
- SEC-02 live effect needs the operator’s free Sentry/UptimeRobot setup (doc provided); SEC-03 production-sized drill still to be run against managed staging/production dumps when scheduled (mechanism proven locally).
- `next/image` adoption and thumbnail generation remain open perf debt (DSC-04 follow-ups).

**Stopped before merge/production, per instructions.** Exact next phase after Phase 6: **Phase 7 — Admin Depth & Financial Operations** (ADM-01…04, FIN-02), with SEC-02 operator setup as its zeroth step.
