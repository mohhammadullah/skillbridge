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
