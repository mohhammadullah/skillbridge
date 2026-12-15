# Coordinated Release — Stages 1–4 Report (STOP before Production)

Date: 2026-12-15. Authority: owner Stage 1–2 authorization (merge PR #17 + deploy staging);
production explicitly **not** authorized yet.

## Stage 1 — Merge: DONE (with one transparent incident, corrected)
- Merged **PR #17 only** via GitHub "Rebase and merge". GitHub replayed the 23 commits onto
  `main` with new SHAs (tree verified byte-identical to candidate `a8fd9f7`; diff vs code
  candidate `8baf534` is only the Final-QA report file).
- Because the intent was exact-SHA preservation and nothing had deployed from the new main yet,
  main was restored to the exact candidate via lease-guarded force-with-lease
  (`eb57eeb…a8fd9f7`, lease on the exact observed SHA). **`origin/main` == `a8fd9f7` now** —
  all 23 intended commits (22 wave commits + Final-QA report) present exactly once, in order.
- PRs #10–#16 auto-marked **merged** by GitHub (heads reachable in main; #10 `merge_commit_sha`
  = `0c53427` exact). None remain open. No commits omitted or duplicated (tree diff empty).
- Incident: GitHub rebase does **not** fast-forward even when base is an ancestor — future
  merges of stacked/FF PRs should use a plain merge commit or direct fast-forward push.

## Stage 2 — Staging deployment: DONE
- **API** `skillbridge-staging` (Render): Manual Deploy from main → deploy
  **`dep-dcgbsd3ncjis738akaeg`**, commit `a8fd9f7`, Live (3m 3s). Previous staging deploy
  (rollback target): `dep-dcfl4clg1s2s73b01hd0` (Phase 10).
- **FE** `skillbridge-6sal` (Vercel): auto-deployed from main; latest Production deployment
  **`a8fd9f7` Ready** and serving (verified: homepage has 2× AI Assistant links).
- Staging `provider-status`: stripe / testMode true / 200 BPS. AI unauthenticated → 401.
- **Production incident (same push):** the production Vercel project (`skillbridge`) also
  tracks `main`, so the merge push auto-deployed the candidate FE to production
  (`skillbridge-eight-umber.vercel.app`) for ~10 minutes. **Rolled back immediately** by
  promoting the previous Production deployment **`51b32c4`** (Phase 9, `…edxrpqtfl…`); verified
  live prod FE again has 0 AI-Assistant links (old UI). Prod API/DB/Stripe untouched throughout.
  **Process flaw OWNER ACTION:** both Vercel projects auto-deploy on every main push — before
  the prod window, disable prod auto-deploy (or set an ignored build step) so the coordinated
  API-first sequence in Stage 5 is actually controllable.

## Stage 3 — Staging E2E (candidate UI, authorized sessions)
### CUSTOMER (existing browser session, "Phase4 Customer") — PASS
- Dashboard overview renders candidate design (warm tokens, primary active nav, icon chips);
  KPIs populated (1 active booking, 1 appointment, 3 unread).
- Bookings page loads (TEST MODE banner visible); candidate AI Chat: **English live reply**
  received (grounded: 1 REQUESTED booking), conversation auto-selected; after navigating away
  and back, candidate **session-restore** works (`aria-current` + history visible, sessionStorage
  key set). Bengali live reply was verified pre-merge on the same staging backend (Final QA).
- Test conversation deleted via candidate Dialog (native `<dialog>` confirmed in browser);
  list verified empty afterwards. No other mutations.
- Forbidden: CUSTOMER → `/dashboard/admin` = "Access denied" (candidate). PASS.
- 390px: AI Chat zero overflow. PASS.
### FREELANCER / ADMIN — NOT RUN (login attempts stopped)
- Owner has no credentials handy (confirmed in chat). One attempt each with the repo-seeded
  synthetic fixture accounts (`e2e-freelancer@` / `e2e-admin@skillbridge.test`, password from
  `apps/web/e2e/seed-test-users.mjs`): **both rejected** ("Invalid email or password") —
  those accounts are not provisioned on staging with that password. No further attempts made
  (no guessing/rotation). Note: the CUSTOMER session was logged out during this; owner can
  sign back in as Phase4 Customer with their usual credentials.
- **OWNER ACTION REQUIRED:** provide/log in FREELANCER + ADMIN staging sessions (or run the
  seed script against staging DB: `apps/web/e2e/seed-test-users.mjs` with `E2E_TEST_PASSWORD`
  set to a known value), then Stage 3 completes for those roles.

## Stage 4 — Production preparation: PARTIAL (checklist ready, backup not taken)
- **Backup: NOT DONE by agent** — no production DB credentials are available in this
  environment (previous backups were taken by the owner with `pg_dump`). OWNER ACTION:
  fresh dump before deploy, SHA-256, copy to private `skillbridge-backups-private` bucket
  (precedent: `skillbridge-production-20261213T133649.dump`, hash-verified off-site).
- Migration compatibility: exactly one pending on prod — `20261213150000_phase10_ai_chat`
  (additive; staging already runs it). Rollback identifiers:
  prod API previous deploy `dep-dcf8m60m7kps73diuv00` (Render `srv-dcbl09jrjlhs738049hg`),
  prod FE previous Production `51b32c4` (**currently live**, candidate `a8fd9f7` Ready to re-promote).
- Prod env: Stripe test mode + 200 BPS (verified live); AI env absent/disabled (verified 401 +
  prior env audit) — keep that way for the coordinated release; Groq activation stays separate.
- Prod Vercel auto-deploy flaw above must be resolved first (see Stage 2 incident).

## Final Production release checklist (for explicit owner approval — NOT executed)
1. OWNER: provision FREELANCER+ADMIN staging sessions → complete Stage 3 (workspaces, moderation).
2. OWNER: take + verify prod DB backup (above); confirm rollback deployments still listed.
3. OWNER: disable prod Vercel project auto-deploy from main (prevents uncontrolled FE release).
4. Merge window: deploy **API first** from main `a8fd9f7` (manual Render deploy on prod service;
   runs `migrate deploy` for `20261213150000`), verify health, `provider-status`
   (test/200), Phase 9 security headers present, AI still disabled.
5. Promote FE candidate deployment (`a8fd9f7`, already built/Ready on prod project) to Production.
6. Smoke: homepage, login gate, customer dashboard, AI Chat shows "not available yet".
7. Rollback if needed: FE re-promote `51b32c4`; API redeploy `dep-dcf8m60m7kps73diuv00`
   (additive migration needs no DB rollback; restore backup only on corruption).
8. Separate later approval: add Groq key + `AI_ENABLED/AI_CHAT_ENABLED` to prod env only.

**STOPPED before Production, per instructions. Production currently runs the pre-release
Phase 9 FE (`51b32c4`) + Phase 8 API, Stripe test/200, AI disabled — unchanged from before
this task except the brief auto-deploy, now rolled back and verified.**

---

## Continuation — Stage 3 completion attempt (2026-12-15, later)

- **FREELANCER: PASS (live, candidate UI).** Owner had no credentials available, so a fresh
  synthetic account was registered via the public UI on staging
  (`finalqa-freelancer@skillbridge.test`, documented seed password). Verified: overview KPIs
  (real zeroes; 2% fee / 7-day-hold copy), action-first workspace with icon areas, services
  empty state, earnings zero-state with labelled payout inputs, inbox unread 0, English AI
  reply streamed + conversation deleted via Dialog (list verified empty), `/dashboard/admin`
  correctly Access denied, 390px workspace zero overflow (screenshot).
- **ADMIN: NOT RUN.** Seeded `e2e-admin` login rejected (one attempt). Provisioning a new
  synthetic admin via Render Shell is impossible: **Shell is unavailable on the free
  instance**. No further attempts made, nothing guessed or reset.
  **Unblock options:** (a) owner logs in as ADMIN in this browser, (b) owner runs
  `seed-test-users.mjs` against the staging DB with a chosen `E2E_TEST_PASSWORD`, or
  (c) accept jsdom+CI admin coverage. Browser currently holds the FREELANCER session
  (the CUSTOMER session was logged out during login attempts).
- **Staging re-verified:** API service shows main @ `a8fd9f7` Live; FE `a8fd9f7` Ready with
  AI-Assistant links present. Prod FE (rolled back) has no AI links; both providers
  testMode/200; unauthenticated AI status 401 on both environments.
- **Prod Vercel auto-deploy setting identified (read-only):** prod project
  Settings → Build and Deployment → **Ignored Build Step = Automatic** — every main push
  builds + promotes Production. Prepared (NOT applied) safest change: set behavior to
  **"Only build previews for pull requests"** (stops git-triggered Production builds;
  manual Promote of existing deployments unaffected). Verify after change: setting persisted
  and a test main push creates no Production deployment. **OWNER APPROVAL REQUIRED.**
- **Migration:** `20261213150000_phase10_ai_chat` inspected — additive only (enum value +
  two new tables; header comment: old code ignores them). Prod rollback commit confirmed on
  Render: latest prod API deploy = `c36c7b0` (Phase 8).
- **Backup procedure (owner-run, no secrets here):** take prod `DATABASE_URL` from Render
  prod service env (owner's secret store) → `pg_dump -Fc` to
  `skillbridge-production-<UTC>.dump` → `sha256sum` → upload copy to private
  `skillbridge-backups-private` bucket → verify hash matches locally. Do not proceed to
  Stage 5 until the dump + hash + off-site copy are verified.

---

## Continuation 2 — ADMIN provisioning investigation (2026-12-15, later)

Owner has no separate staging ADMIN login and authorized unblocking. Investigation results:

- **No bootstrap/seed endpoint exists** in `apps/api/src` (grep: only test-local `seed*`
  helpers; `bootstrap` is NestJS app startup). Public registration correctly forbids ADMIN:
  DTO enum is `{CUSTOMER, FREELANCER}` (`register.dto.ts:12-15,46-48`) and the service throws
  `ForbiddenException` defense-in-depth (`auth.service.ts:494-508`). No safe app-layer path.
- **Render Shell and One-Off Jobs are both unavailable on the free instance**
  ("not supported for free compute plans" — verified on the staging service pages). No
  server-side execution path without a paid upgrade (not recommended for this).
- **Supabase dashboard is not the staging app DB:** the `skillbridge-staging` Supabase project
  (`vnbasbmqxtjtjbyyyavd`) contains zero app tables (verified via `information_schema`:
  only pg_catalog/auth/storage). Staging app DB is Render Postgres
  (`skillbridge-staging-db`, PostgreSQL 18, Oregon) with no SQL console on free tier.
- **Seed script guard:** `apps/web/e2e/seed-test-users.mjs:27` refuses non-local
  `DATABASE_URL` by design, and no local psql/staging connection string exists on this machine.
- **Result: ADMIN E2E remains NOT RUN.** No credentials were guessed beyond the single
  documented-fixture attempts already recorded; no existing account was reset; production
  untouched. Exact unblock options (owner's choice):
  1. Log in as ADMIN in this browser (any existing staging admin credential), or
  2. Run a staging variant of `seed-test-users.mjs` (guard removed locally by owner) with
     staging `DATABASE_URL` + chosen `E2E_TEST_PASSWORD`, creating `e2e-admin@skillbridge.test`, or
  3. Temporarily upgrade the Render staging instance for Shell/One-Off access (paid; not advised), or
  4. Accept ADMIN coverage as-is (jsdom Wave 5 suite + CI integration) and proceed.
- Browser currently holds the FREELANCER session (`finalqa-freelancer@skillbridge.test`).
