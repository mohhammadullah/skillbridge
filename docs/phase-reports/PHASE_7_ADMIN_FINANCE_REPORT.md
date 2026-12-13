# Phase 7 — Admin Depth & Financial Operations Report

**Status:** Implemented and verified on **staging only**. **No production deployment, merge, or config change.** Branch `feat/phase7-admin-finance` from production `main` `71c981e`; PR #3 open (not merged).
**Staging:** API Render `skillbridge-staging` specific-commit `55983a3` (migration applied via staging build command); frontend Vercel `skillbridge-6sal` deployment `skillbridge-6sal-iixc4i3zl…`.

## Commits

| Commit | Scope |
|---|---|
| `55983a3` | ADM-01 users+suspension, ADM-02 analytics, ADM-03 sweep UI + invoices, ADM-04 dispute/overview, FIN-02 audit surface, migration |
| `51d70fd` | Fix: Prisma type-only import (CI lint gate) |

## ADM-01 — Admin user management

- Additive migration `20261213130000`: `UserStatus` enum + `users.status` (default ACTIVE, indexed with role). No backfill risk (default), old code unaffected.
- API (`/api/admin/users`, ADMIN-only class guards + service asserts): list with search (email/name), role/status filters, pagination, activity counts; detail with recent payments; `PATCH /:id/status` suspend/reactivate — **audited** (`USER_SUSPENDED`/`USER_REACTIVATED`), self-suspension blocked, last-active-admin suspension blocked, suspension revokes all refresh tokens immediately.
- Enforcement (AuthService): login rejects suspended accounts **after** password verification (no enumeration), refresh revokes + rejects suspended users, `getAuthenticatedUser` rejects suspended users on every BFF-served call (existing access tokens stop working immediately despite stateless JWTs).
- UI: `/dashboard/admin/users` (search/filter/pagination, suspend/reactivate with confirm, self-action disabled) + nav entry. Loading/empty/error/retry states included.

## ADM-02 — Financial analytics

- `GET /api/payments/admin/analytics?days=7|30|90` (ADMIN-only): daily UTC series (real vs test always split) of payment counts/gross by status, platform fees by day from all three earning tables, window totals with documented decline/expiry rate definitions, payout aging buckets (<1d/1–3d/3–7d/>7d), and stuck-PROCESSING visibility (FIN-02 surface, below).
- UI: “Financial analytics” card on `/dashboard/admin/payments` (window selector, totals, aging, stuck counts, daily table). All figures DB-backed; definitions rendered next to the numbers.

## ADM-03 — Operational UI

- **Expiry sweep:** button (confirm dialog) driving the existing idempotent `POST /api/payments/admin/expire-stale` via BFF, with result summary (expired / stock-restored / scanned) and analytics refresh.
- **Invoices:** `GET /api/payments/:id/invoice` (buyer, payee, or admin only; captured payments only → 409 otherwise; fee/net from the settled earning row; deterministic `INV-<id8>` number). Printable invoice page at `/dashboard/invoices/[paymentId]` with prominent **TEST MODE watermark** for test payments; links from admin payment rows + detail panel.

## ADM-04 — Dispute UX + overview transparency

- Dispute actions now mirror the backend transition table exactly (only legal transitions render; `CLOSED` shows none), and Resolve/Reject are disabled until a resolution note is entered (backend requirement surfaced in UI).
- Admin overview renders the previously-hidden test-payments breakdown (count + amount, explicitly excluded from real totals).

## FIN-02 — Risk-hold audit (Stripe-only architecture)

- The risk-hold path (`risk_level=1` PROCESSING retention) exists only in the dormant SSLCommerz provider; the live Stripe path has no risk-hold state and cannot strand a payment that way.
- The actual Stripe-era stranding risk — PROCESSING checkouts whose webhook never arrives — is now **visible** (analytics `stuckProcessing` counts/amounts split real/test) and **actionable** via the existing idempotent expire-stale sweep (330-min boundary enforced independently at initiation/settlement).
- Deliberately **not** built: release/reject actions for Stripe payments (no such state exists to release; inventing one would be a new financial surface requiring dual-control design — documented here as the deferred decision, per roadmap risk notes).

## SEC-01/02/03 status carried into this phase

- SEC-01: route-inventory spec + CI gates live (Phase 5/6); this phase added guarded admin surfaces only (`admin/users` class `@Roles(ADMIN)` + service asserts + audit). Route-inventory scan passes over the new controllers.
- SEC-02: unchanged from Phase 6 — guarded Sentry wiring inert without DSN; operator setup documented in `docs/ops/ERROR_MONITORING_AND_UPTIME.md`. No accounts created, no secrets touched.
- SEC-03: no production drill (per restrictions); staging mechanism drill evidence stands from Phase 6 (`docs/ops/BACKUP_RESTORE_RUNBOOK.md`).

## Migration analysis

`20261213130000`: creates enum type, adds `status` column with `DEFAULT 'ACTIVE'` (metadata + default backfill of existing rows), one index. ACCESS EXCLUSIVE briefly on `users` (small table); no data rewrite beyond the default; fully backward-compatible (old code ignores the column). Rollback = code rollback; column is inert.

## Test evidence (executed)

- **Unit:** 207/207 (32 specs) locally; web vitest 3/3.
- **Integration:** full runner **31/31 suites** locally, including new `phase7-workflows` (7 tests: admin-only list/detail without passwordHash leakage; suspension blocks login + existing token + refresh, reactivation restores, audit rows; self-suspend/other-admin guards; analytics tie-out to seeded fixtures with real/test separation and rate definitions; invoice buyer/payee/admin/outsider/non-captured outcomes with fee/net verification; sweep transitions once and is idempotent, customer 403).
- **Typecheck/lint/builds:** API + web `tsc` clean; ESLint `src` clean both apps; API `nest build` + web `next build` green.
- **CI (PR #3):** first run failed one real lint error (type-only Prisma import in the new service — fixed in `51d70fd` without disabling any rule; integration + finance jobs were already green in that run). Final tip re-verified green before merge decision.
- **Staging browser E2E:** freelancer denied on `/dashboard/admin/users`; dashboard home makes **zero** out-of-role calls (performance-resource inspection: no `admin/overview`, payouts, product-orders, or projects requests); invoice page renders its error state for an unknown payment as an outsider; 390px zero overflow. **Admin-session browser pass not executed:** the staging admin password was cleared after the authorized Phase 4 reset by design, so admin-only pages (users list actions, analytics card, sweep button, dispute transitions) are evidenced by integration + API checks on staging (401/403 route proofs) rather than logged-in clicks — stated plainly, not claimed.
- **Secure defaults verified:** analytics/sweep/invoice/users endpoints return 401 unauthenticated and 403 for customer FREELANCER tokens (integration); Stripe remains test-mode (no payment config touched); mail remains captured-only (no provider env set anywhere in this phase).

## Remaining limitations

- Admin browser E2E (users suspend/reactivate clicks, analytics visual, sweep button, dispute transitions as admin) pending an authorized staging admin session — re-run is a five-minute pass once credentials are available again; all of it is integration-proven today.
- SEC-02 live effect and SEC-03 production drill await operator actions (`docs/ops/`).
- FIN-02 release/reject actions deliberately not built for Stripe (see audit above); revisit only if a second provider with risk-hold semantics is ever enabled.
- Invoice PDF is browser print (no server PDF generation dependency added).

**Stopped before merge/production, per instructions.** Exact next phase: **Phase 8 — AI Integration (gated)**, after Phase 6 groundwork (done) and SEC-02 operator setup; Phase 9 launch gates thereafter.

## Addendum — admin browser E2E attempt (2026-12-13)

A dedicated follow-up attempted the remaining admin-session browser pass (users suspend/reactivate cycle, analytics views, sweep, invoice open, dispute transitions, axe/responsive on admin pages). Pre-checks passed (branch `feat/phase7-admin-finance` @ `500bcb6`, staging API/FE healthy). The operator provided an admin email + password for this purpose; a single sign-in attempt on **staging** was rejected by the API (“Invalid email or password”), and `/api/auth/me` confirms no session exists. Per the task’s no-guessing/no-reset rules, no further credential attempts, resets, or account changes were made, and the credentials were not tried against production.

**Result: all admin-session browser items NOT RUN** (users lifecycle, analytics views, sweep execution, invoice open, dispute transitions as admin). The non-admin evidence stands: freelancer denial on admin routes, dashboard fetch-scoping network proof, integration coverage of every admin endpoint including audit rows.

**Exact unblock (any one):** (1) the correct password for that admin account **as it exists on staging** (the staging database’s only documented admin is `staging-admin@skillbridge.test`; the provided Gmail identity appears to be a production-side admin with no staging counterpart), (2) the `staging-admin@skillbridge.test` password via the operator’s secure channel, (3) the operator signing in as admin in this browser on the staging origin (session persists for the E2E), or (4) renewed explicit authorization for the documented temporary-reset pattern on staging only. On any of these, the full A–F browser pass is a short re-run; no code changes are expected to be needed.
