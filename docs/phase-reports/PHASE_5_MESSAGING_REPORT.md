# Phase 5 — Messaging, Notifications & Communication Report

**Status:** Implemented and verified on **staging only**. **No production deployment, merge, migration, or config change.** Branch `feat/phase5-messaging` from production `main` `136d84b`; PR #1 open for CI verification (not merged).
**Staging:** API Render `skillbridge-staging` (specific-commit deploys `220758c`, then `9cbb54f` attachment-read fix); frontend Vercel `skillbridge-6sal` (deployments `skillbridge-6sal-ih0ggecu9…`, then `…-gehbv6572…` for the captures BFF).

## Commits

| Commit | Scope |
|---|---|
| `220758c` | COMM-02/03/04/05 + SEC-01/FIN-01 CI + provider evaluation (37 files) |
| `9cbb54f` | Fix: S3 attachment reads via public base URL (unsigned S3 GET returned 403 on Supabase) |
| `8b8557d` | BFF proxy for admin mail captures endpoint |
| `a8d27f4` | CI: build `@skillbridge/prisma` dist (first CI run failed on ungenerated-client types) |
| `ed7987b` | CI: also build constants/shared-types/validation dists (second run failure cause) |
| `5b952d1` | Fix: future-relative booking spec dates (time-bombed hard-coded Mondays) + finance CI job runs from repo root |

## COMM-02 — Inbox completion + appointment conversations

- Additive migrations (split for PostgreSQL enum rules): `20261212115000` adds `ConversationType.APPOINTMENT` + `MessageType.ATTACHMENT` in their own transaction (PG forbids using new enum values in the defining transaction — discovered and fixed during staging verification); `20261212120000` adds nullable-unique `conversations.appointmentBookingId` (FK Cascade, mirroring order/booking), extends the DB-level `conversations_context_check` to the three-branch form, relaxes `messages_content_not_empty_check` to allow NULL content (attachment-only), and creates `message_attachments`, `email_deliveries`, `notification_preferences`.
- Backend: `POST /api/conversations/appointment/:appointmentBookingId` get-or-create mirroring the booking pattern (participant = appointment customer + provider; outsider 403; race-safe via unique index); conversation payloads now carry `sourceKind` (ORDER/BOOKING/APPOINTMENT) alongside the existing relations.
- Frontend: inbox source filter chips (All/Orders/Bookings/Appointments) with empty-per-filter states, human source badges + source status pills, appointment titles (`Appointment <bookingNumber>` + service title); “Message provider” button on customer appointment detail and “Message” on provider appointment rows (same BFF pattern as booking chat). Existing booking-chat BFF/authorization untouched.

## COMM-03 — Secure attachments

- Policy: JPEG/PNG/WebP/PDF only, magic-byte sniffing (client MIME never trusted), 10 MB cap, executables/archives/GIF rejected (400). Attachment-only messages supported (`content` nullable, `messageType=ATTACHMENT`, optional caption).
- Privacy: participant verified **before** storage is touched; objects stored under server-generated `chat/<uuid>.<ext>` keys; `storageKey` is never serialized in any response; downloads stream bytes through the participant-checked API (`GET …/attachments/:id/download`, `private, no-store`, `nosniff`) — no object URLs reach clients.
- Storage read fix (`9cbb54f`): unsigned S3-endpoint GETs are denied by Supabase buckets; reads now use the configured public base URL server-side (same construction as saves) while bytes still only flow through the authorized API.
- Frontend: Attach button + file picker (accept list mirrors policy), pending-file chip with remove, 10 MB client pre-check, upload failure keeps the file selected for one-tap retry, image previews via the download endpoint, PDF download chips with filename/size.

## COMM-04 — Transactional email (captured-first)

- Provider-independent `MailService`: default transport **captured** (persists `email_deliveries` rows, sends nothing); real sending only with explicit `MAIL_PROVIDER=resend` + server-side `MAIL_API_KEY`/`MAIL_FROM` (Resend HTTPS API, `Idempotency-Key` = notification id, sanitized failure summaries, no secrets/bodies in rows or logs). Dispatch is fire-and-forget from notification creation and idempotent per notification (unique `notificationId`).
- Provider evaluation: `PHASE_5_EMAIL_PROVIDER_EVALUATION.md` — Resend recommended primary (free tier, no card), Brevo fallback; SES excluded (AWS payment-method overhead), SendGrid/Postmark not shortlisted. No account/domain/purchase was made; no real email can be sent from any environment today.
- Admin verification surface: `GET /api/admin/mail/captures` (ADMIN-only) + BFF proxy.

## COMM-05 — Email preferences

- `NotificationPreference` (email master toggle + per-type disabled list, 38 types). Opt-out suppresses email only (`suppressed` delivery rows with reason `preference-opt-out`); in-app notifications are always recorded. UI card on the notifications page (master toggle + per-type checkboxes), persisted and reload-verified in browser.

## SEC-01 / FIN-01 — CI gates

- `.github/workflows/ci.yml` on pull requests to `main` (+ pushes to main): **verify** (install → build `@skillbridge/prisma` → typecheck API+web → ESLint `src` → API unit (all specs incl. new route-inventory) → web vitest), **integration** (ephemeral Postgres 16 service, full 30-suite runner), **finance-regression** (FIN-01 pack: payments ×5, payout, reconciliation, refund-earning, finance-summary, chargeback, dispute). No secrets required (ephemeral DB, test credentials are suite-local), nothing production-bound.
- SEC-01 route-inventory spec: every mutating route must be class/method-guarded or `@Public`, with only the four signature-verified payment webhooks allowlisted by name+reason.
- CI failure/fix history on PR #1 (no gate was weakened at any point): run #1–#2 failed because the workflow generated the Prisma client but never built `@skillbridge/prisma` dist (ungenerated-stub types: `Property 'booking' does not exist on type 'PrismaService'`) — fixed by `a8d27f4`. Run #5 exposed the same class of issue for `@skillbridge/constants`/`@skillbridge/shared-types` (fixed by `ed7987b` building all workspace dependency packages) plus two real defects: the booking unit spec’s hard-coded Mondays had become past dates (its earlier manual date bump was never committed — replaced with a future-relative Monday derived at runtime in `5b952d1`, preserving intent), and the finance job ran suites from `apps/api` where the harness’s `path.resolve("prisma")` missed (now runs from repo root like the full runner). Three pre-existing lint errors (auth/notifications import-type, products img-disable comment referencing an unconfigured rule, test-file `any`) were fixed minimally so the lint gate is real.
- **Final CI evidence: run #6 (`49060181676`) Success** — verify (typecheck, lint, unit) 53s ✓, integration (full suite) 1m56s ✓, finance-regression 1m8s ✓, triggered by `pull_request` on PR #1. The workflow demonstrably runs on pull requests and gates on these jobs.
- Also fixed during bring-up: missing `@@map` on `NotificationPreference` (table-name mismatch broke prefs/mail at runtime — caught by the new phase5 suite), the conversation/message DB CHECK extensions above, and the S3 attachment read path.

## Test evidence (executed, this branch)

- **Unit:** 200/200 across 31 specs (new: route-inventory 2, mail 6, attachment-sniff 3; chat/notifications updated for new constructors).
- **Integration:** full runner **30/30 suites pass**, including new `phase5-workflows` (6 tests: appointment conversation + participant rules + sourceKinds; captured mail row + admin captures endpoint + customer 403; opt-out suppression with in-app record intact; PNG attachment-only round-trip with no key exposure; non-participant upload/download denial; executable/GIF rejection; PDF+caption).
- **Typecheck/lint/builds:** API + web `tsc` clean; ESLint `src` clean in both apps; API `nest build` + web `next build` green (web build via Vercel staging deploy).
- **Staging browser E2E:** customer↔provider appointment conversation created from the appointment detail “Message provider” entry; text + PNG attachment sent (caption preserved, image renders via API download, fetch 200 `image/png` 68-byte round-trip), provider downloads the same attachment and replies; inbox filters (Appointments shows it, Orders shows its empty state); preferences uncheck NEW_MESSAGE → save → reload persisted → restored; captures endpoint as customer → 403; mobile 390px zero overflow on inbox. (Admin-side captures *success* view: the staging admin password was cleared after the authorized Phase 4 reset by design, so that one read is integration-proven only — endpoint + role denial are browser/integration evidenced respectively.)

## Migration analysis (production preview)

- `…115000` enums-only: metadata-only, instant, no table locks beyond the enum type catalog.
- `…120000`: nullable column add (metadata), unique index on the empty new column, FK validation over existing rows (all NULL → passes), two CHECK replacements (ACCESS EXCLUSIVE briefly; `conversations`/`messages` are small), three new empty tables + indexes. No backfill, no data rewrite, no destructive statements. Rollback = code rollback (schema additions are inert for old code; message `content` nullability narrowing would be the only forward-only concern and old code always writes non-null content).

## Remaining / not in this phase

- COMM-04 real sending: blocked on the operator decisions in the evaluation doc (domain + provider account). Until then every environment is captured-only by default.
- Admin captures *success-path* browser view (credential-gated; see above).
- “Use my location” geolocation timeout in this browser harness (carried limitation; radius matching itself is integration-proven).
- SEC-02 (Sentry/uptime) and SEC-03 (restore drill) remain open Phase-1 ops items; DSC-01 saved-search alerts depend on COMM-04 real sending.
- Production release requires its own approval (and the prod build-command now already includes `migrate deploy` from the Phase 4 recovery, so this phase’s two migrations would apply on deploy).

**Stopped before merge/production, per instructions.** PR #1 carries the CI evidence; merge only on separate approval.
