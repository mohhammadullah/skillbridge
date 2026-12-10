# Phase 15F — Isolated Staging Deployment & Real Browser E2E Report

**Date:** 2026-12-09/10
**Code deployed to staging:** `f992996` on branch `fix/f1-f2-f5-staging` (F-1/F-2/F-5 implementation + migration `20261209120000_f1_f2_f5_service_archive_review_booking`)
**Production:** untouched (evidence §2). No payment operations of any kind.

## 1. Deployment isolation proof (preflight → outcome)

**Preflight findings (dashboards, read-only):** both Vercel projects (`skillbridge` prod, `skillbridge-6sal` staging) are Git-connected to `mohhammadullah/skillbridge`; both Render services (`skillbridge` prod, `skillbridge-staging`) track branch `main` with auto-deploy; every prior `main` push observably auto-deployed **both** environments. Conclusion: pushing `main` **would** deploy production → **main was not pushed** (still at local `ac4f268`, ahead 4 of origin).

**Safe path executed:**
1. Implementation committed on new branch `fix/f1-f2-f5-staging` (`f992996`, 16 files; unrelated dirty `booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt` excluded) and **only that branch pushed**. It carries the 4 prior local commits (15E.0 Stripe-code dormant/env-gated, two audit docs, investigation doc) plus the fix commit.
2. Production verification immediately after push: Vercel prod received only a **Preview** deployment of `f992996` (production domain/listing unchanged — latest Production remained `1ca38e6`); Render prod remained **Live at `1ca38e6`** (branch mismatch = no deploy).
3. Staging-only config changes: Render staging service **Branch → `fix/f1-f2-f5-staging`** (saved + re-verified persisted); Vercel staging received **Preview env vars** (`NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SOCKET_URL`, `API_INTERNAL_URL` scoped Preview-only, same staging API values as Production scope).
4. Deployments: Render staging manual deploy of `f992996` → **Live** (build chain includes `prisma migrate deploy` → migration applied to staging DB; health/provider probes pass, provider unchanged `sslcommerz/configured/200`). Vercel staging: fresh **Preview deployment of `f992996` Ready** (2m36s) — used for all browser E2E below.

**Honest deployment incident (caught + corrected):** the first Render branch edit (15F start) was made in the settings form but the save was missed (button label case mismatch; unconfirmed), so several interim staging deploys kept building `1ca38e6` from `main`. This was detected from the deploys list (all sources `1ca38e6`, no audit events from category creation) and corrected by re-saving the branch (verified persisted on reload) + manual deploy of `f992996`. All E2E evidence below was produced **after** the corrected deploy, verified functionally (audit writes + archive behavior on staging API). No production exposure occurred at any point (prod source remained `1ca38e6` throughout).

**Vercel promotion limitation:** two “Promote to Production” attempts on the Ready preview (menu + confirmation dialog, correct deployment + domain shown) did **not** produce a new Production deployment within >10 min observation (Production listing still `1ca38e6`). Canonical `skillbridge-6sal.vercel.app` therefore still serves pre-fix frontend code; E2E ran on the preview URL of the **exact fix commit** with correct env wiring. Render staging API (backend) serves fix code on the canonical staging API URL — all API-backed behavior verified there. Promotion/canonical-domain parity remains an open item (§7).

## 2. Production untouched confirmation

- Probed before push and after E2E: prod `/health` 200; prod `provider-status` `{"provider":"none","configured":false,"platformFeeBps":0}` (baseline); prod Vercel latest **Production** deployment stayed `1ca38e6` (only a Preview of the fix branch appeared); Render prod stayed Live at `1ca38e6`, no `f992996` deploy.
- Prod TEST service `test-15e2r-service-booking` probed at the end: **HTTP 200, APPROVED, isActive=true** — still public, untouched (its archive/delete remains a separate approval item).
- No prod env/config/settings were edited (only staging project/service settings were changed, listed in §1).

## 3. Staging migration & admin bootstrap

- **Migration:** applied by the staging Render build (`prisma migrate deploy` chained) from `f992996`; deploy succeeded → migration exit 0 ⇒ `20261209120000_…` applied to the staging Postgres (identity per 15D.2: distinct Render DB, staging-user connections; no fallback to prod). SQL was pre-reviewed + isolated-tested in the implementation phase (29-migration fresh-schema deploy + constraint probes). Staging DB is free-tier: **expires ~2027-01-08**, no PITR/backup — accepted per instructions (synthetic data only).
- **Staging ADMIN creation:** no admin existed (registration cannot create one). Created `staging-admin@skillbridge.test` via the repo `admin:bootstrap` script appended one-time to the staging build command with bootstrap env vars set only on the staging service; verified by successful admin sign-in (Admin workspace, role Admin in-app). Afterwards the build command was **reverted** to the standard chain and the three `ADMIN_BOOTSTRAP_*` env vars **deleted** (verified absent; final clean build Live). Synthetic credentials were clipboard-transferred, never printed/committed.

## 4. F-1 E2E — verdict: PASS (browser-verified on staging)

Fixtures (staging freelancer): Alpha (booked), Bravo (unbooked), plus Echo/Foxtrot/Delta for §5/§6. Admin approved Alpha/Bravo (old-code interim deploy had already approved them; functionally APPROVED in DB), customer booked Alpha.
- Freelancer accepted → completed Alpha booking (customer verified COMPLETED).
- **Archive:** freelancer Delete on Alpha → new confirm copy (“…archived (hidden…)…history preserved”) → accepted → row remains in My Services with **ARCHIVED** badge (Total 5 after Bravo removal); public API slug → **404**; staging search `TEST15F` excludes Alpha; detail page → “Service not found”; customer bookings still lists Alpha **COMPLETED** with history intact; review still listed (see §6).
- **Hard delete:** Delete on Bravo (zero bookings) → gone from freelancer list after reload; public slug → **404**.
- **Authorization:** customer DELETE service via BFF → **403**; second-customer DELETE → **403**; customer approve attempt → **403** (§5). Cross-owner freelancer-vs-freelancer delete not tested (single staging freelancer fixture; service-layer ownership check unit-proven).
- Direct booking against archived service: impossible via UI (detail 404; booking/slot APIs already guard APPROVED+isActive — code-verified; no slot widget exists to submit from).

## 5. F-2 E2E — verdict: PASS (browser + API verified)

- Category create via admin BFF (no create UI exists — noted): 201 → audit `SERVICE_CATEGORY_CREATED`.
- Category delete (empty): 200 → `SERVICE_CATEGORY_DELETED`. Guarded delete (non-empty TEST15F Category): **409** “…has 4 service(s)…”, audit unchanged.
- Fresh fixtures under fix code: Admin **Approved** Echo → exactly one `SERVICE_APPROVED`; **Rejected** Foxtrot → exactly one `SERVICE_REJECTED`.
- Final audit recount via API: **total 4** — [CREATED, DELETED, APPROVED, REJECTED], each `actor = Staging Admin 15F`, metadata keys only `{fromStatus,toStatus,ownerId}` / `{name,slug,serviceCount}` (no secrets/PII beyond owner id).
- Unauthorized attempts (customer approve ×2 accounts, customer delete, guarded category delete) created **no** audit rows and **no** mutations (counts unchanged).
- Rollback-on-audit-failure: **unit-proven** in implementation phase (fake-tx rollback test PASS); not re-enacted destructively on staging (per instructions).
- Note: approvals/categories made during the interim wrong-branch window (§1) wrote no audit rows (old code) — historical, expected; all post-fix actions audited correctly.

## 6. F-5 E2E — verdict: PASS (browser-verified on staging)

- Customer booked Alpha → freelancer accepted/completed → customer bookings row shows **Review** button (deep link `?bookingId=…`).
- Submitted 5★ synthetic review → success alert; appears in Submitted reviews as **“Service booking”**, PUBLISHED, rating 5.
- Parties derived from booking (reviewer=customer1, reviewee=freelancer — verified via API: myReviews=1 {bookingId=Alpha, orderId=null, rating=5}).
- Duplicate submission → rejected (“already reviewed” error surfaced; still exactly 1 review); bookings row flips to **Reviewed** badge.
- Aggregation: provider reviews API → **totalReviews=1, averageRating=5** (booking source included).
- Pre-completion probe: Delta booking (REQUESTED) review attempt → rejected (“Only completed bookings can be reviewed”), nothing created.
- IDOR probe: second registered customer (`staging-customer2@skillbridge.test`) submitting review on Alpha’s booking → **403-style rejection** (“You can only review your own completed bookings”), zero reviews under that account.
- Order-source regression: unit suite order-path tests PASS (implementation phase); live completed-order review not exercised (order completion is payment-gated; no payment operations permitted). Admin reviews list rendering for booking reviews: **not re-opened post-submission** on staging (null-safe code + customer/provider views verified; moderation of this row NOT TESTED).

## 7. Unresolved items / limitations

1. **Vercel staging canonical domain promotion did not take effect** (two attempts; Production listing unchanged). E2E frontend ran on the Ready preview deployment of `f992996` (`skillbridge-6sal-6gc4ddhb4-…`) with Preview-scoped env vars; backend E2E ran against canonical staging API. Fix when `main` receives the merge (normal production-branch deploy) or via Vercel support investigation.
2. **Staging services now track `fix/f1-f2-f5-staging`** (Render branch setting + Preview env vars on Vercel staging). Until merge, `main` pushes will not update staging API; do not “restore” the Render branch to `main` before merge (would redeploy pre-fix code).
3. **Admin reviews moderation of the booking review** not eyeballed post-submission (API aggregation verified instead).
4. Staging DB free-tier expiry ~2027-01-08; fixtures/accounts will vanish then (accepted).
5. Cross-owner (freelancer-vs-freelancer) delete not browser-tested (single freelancer fixture; unit ownership tests PASS).

## 8. Regression results (executed)

- Implementation-phase full verification on identical code (`f992996` content): **59/59** unit tests (marketplace 13, reviews 14, payments providers 19, payments service 6, booking 7), API+web typecheck PASS, API+web builds PASS, changed-file ESLint PASS, `prisma validate/generate` PASS, isolated-schema migration (29) + 7 probes PASS, local boot smoke PASS.
- This phase re-run: marketplace + reviews suites **27/27 PASS** on the fix branch.

## 9. Production deployment recommendation

Staff-safe path: merge `fix/f1-f2-f5-staging` → `main` **only on explicit approval** (that push will deploy production frontend+API from `main` by design, apply the additive migration to prod DB via Render build, and make the F-1/F-2/F-5 fixes live; then archive the prod TEST service via owner Delete → ARCHIVED, verify slug 404). Until that approval: production remains exactly as before this phase (pre-fix code `1ca38e6`, TEST service public, provider none).

## 10. Git

- Branch `fix/f1-f2-f5-staging`: `f992996` (implementation) + this report commit (pushed to same branch only). `main` **not pushed** (local ahead 4 at `ac4f268`).
- Working tree: only preserved unrelated items dirty/untracked (`booking.service.unit.spec.ts` modified — preserved, unstaged; `docs/deployment/`, `tmp-routes.txt` untracked).
- No force-push, no history rewrite, no amend.
