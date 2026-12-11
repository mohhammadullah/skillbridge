# Phase 3 — Freelancer Business Depth: Implementation Report

**Branch:** `feat/phase3-freelancer-business-depth` (from `main` `60ca457`)
**Commits:** `01289a4` (implementation) · `816fe7a` (upload BFF fix) · this docs commit
**Status:** Implemented and verified on **staging only**. **No production deployment** — production database/configuration untouched, pending separate approval.
**Scope:** FREE-02, FREE-03, FREE-04, FREE-05, FREE-06, SELL-03. No Phase 4/AI work. No schema migration. Financial policies unchanged (2% payee-only fee, BDT-only, 7-day hold, BDT 500 payout minimum, 30-min expiry, manual finance; Stripe test mode only, `STRIPE_ALLOW_LIVE=false`).

## Read-only audit (done first, no guessing)

Three parallel audits inspected controllers/services/DTOs/schema/FE/BFF/tests per task. Headline findings:

- **FREE-02/03:** backend complete (`PATCH appointment-services/:id`, overrides/blocked CRUD, snapshot-priced bookings, DB exclusion constraint). Missing: BFF PATCH/DELETE routes + edit/override UI. Risks: duplicate same-date overrides with nondeterministic `findFirst`; reschedule-accept skipped availability revalidation; overlapping weekly rules duplicated slots; invalid calendar dates rolled over.
- **FREE-04:** backend essentially complete; missing 4 BFF proxies + hours/inquiry UI; hours/inquiries resolved the owner's *first* business only; inquiry status had no transition guard.
- **FREE-05:** greenfield — zero upload code, deps, env vars, or storage configuration anywhere (URL-string fields only). Staging Render env confirmed to have no storage vars.
- **FREE-06:** no public provider page/aggregate; rich data exists only inside `ProviderVerification` (bio/skills/portfolio, APPROVED-gated badge precedent) plus public services/reviews. Privacy trap identified: verification include leaks applicant email — public aggregate uses explicit safe selects.
- **SELL-03:** no analytics endpoint/page. `SellerEarning` has no `isTestMode` column (join via `Payment`); earnings totals must subtract `EARNING_REVERSAL_SELLER` adjustments (mirroring payout balance) and never sum test+real.

Implementation order followed dependencies: FREE-05 storage foundation → FREE-02/FREE-03 → FREE-04 → FREE-06 → SELL-03.

## Task-by-task implementation

### FREE-05 — Real image upload/storage (foundation, built first)
- New API module `apps/api/src/storage/`: `POST /api/uploads/images` (JWT + `FREELANCER|ADMIN`), multer memory + 5 MB limit with `MulterError` filter → clean 400s; **magic-byte sniffing** (PNG/JPEG/WEBP/GIF signatures — client MIME never trusted); returns `{url,key,mimeType,sizeBytes}` only.
- Providers via `STORAGE_PROVIDER`:
  - `local`: writes under `UPLOAD_DIR`, served read-only at `/uploads/*` (static assets wired in `main.ts` only for this provider).
  - `s3`: S3-compatible SigV4 PUT implemented with `node:crypto` + fetch (no new SDK dep): `S3_ENDPOINT/S3_BUCKET/S3_REGION/S3_ACCESS_KEY_ID/S3_SECRET_ACCESS_KEY/S3_KEY_PREFIX/S3_PUBLIC_BASE_URL`. **Not exercised against a real bucket** (none configured) — code-complete, unit-covered for config errors.
  - unset/unknown: fail-closed `503 "Image storage is not configured on this server"`.
- Credentials server-side only; nothing secret in frontend/logs. Env documented in `apps/api/.env.example`.
- Web: BFF `POST /api/uploads/images` (FormData passthrough; `backendFetch` no longer forces JSON content-type for FormData), `uploadImage()` helper, shared `ImageUploadField` (URL input + upload button + preview). Wired into marketplace service form (append-to-list, replaces stale "not configured" copy), seller product create/edit, appointment-service create/edit, business logo/cover. Public product page now renders product images.
- New direct dep: `multer@2.5.0` (+ `@types/multer` dev) — already transitive via `@nestjs/platform-express`.

### FREE-02 — Appointment service editing
- BFF `PATCH /api/appointment-services/[id]`; provider page rewritten: full edit form per service (title/description/category/mode/duration/price/currency/location/preparation/image upload) prefilled from `/me`, create form gained the same fields, provider-profile button now calls the real `PATCH /api/appointment-providers/me` (previously a silent no-op via register).
- Backend unchanged except DTO `imageUrl` now `@IsUrl(http/https)`. Ownership: existing profile-404 semantics verified. Snapshot pricing: edits affect only future bookings (integration-asserted).

### FREE-03 — Availability overrides + blocked periods
- Availability page rewritten: weekly rules editor (day names) + **Date overrides** card (list/add/remove; available-custom-hours or unavailable) + **Blocked periods** card (list/add/remove). Blocked datetimes are entered as provider-timezone wall clock and converted with an Intl-based zoned-conversion (profile timezone from API, displayed in UI).
- BFF DELETE routes for overrides/blocked periods.
- Backend hardening: same-date override **replaces** previous (tx delete+create); slot list deduped by `startAt`; invalid calendar dates (e.g. Feb 31) → 400; **`acceptReschedule` revalidates** against current slots (block added after request → 409; unblocking restores acceptance).

### FREE-04 — Local business hours + inquiry management
- Backend: business-id-scoped `GET/PUT /local-businesses/:id/hours`, `POST/DELETE /local-businesses/:id/hours/overrides[/:overrideId]`, `GET /local-businesses/:id/inquiries` (owner-only hours via `requireOwnedBusiness`; inquiries via existing `manageInquiries` permission — owner/manager/staff-with-flag). Legacy `/me` routes keep working (delegate to same code). Hours PUT validates one-rule-per-day + open<close; overrides replace-per-date. Inquiry status PATCH now uses a DTO + transition guard `OPEN↔RESPONDED→CLOSED/SPAM`, `CLOSED→OPEN`, SPAM terminal (same-status note updates allowed).
- FE: business profile page gains edit (incl. logo/cover upload), archive, submit; new manage page `/dashboard/business/[businessId]` (weekly hours editor, overrides, inquiry inbox with transition-aware buttons + team note) + nav entry + inquiries landing page. Public `/local/[slug]` renders cover, logo, weekly hours, upcoming overrides, timezone.
- No schema change (`LocalBusinessHour/Override/Inquiry` existed).

### FREE-06 — Public freelancer profiles + portfolio
- New providers module: `GET /api/providers/:providerId` (public) — explicit safe selects only: user `{id,name,role,createdAt}` (404 if unknown), APPROVED verifications `{professionalTitle,bio,experienceSummary,skills,serviceCategories,portfolioUrl,profileUrl,reviewedAt}`, APPROVED+active services (+images/category), ACTIVE appointment services (+safe provider profile subset — never contactEmail/phone), ACTIVE seller profile display subset + its ACTIVE products, published review aggregate + recent 5 (reviewer name only). `verified=true` iff an APPROVED verification exists.
- FE: `/providers/[id]` page (bio, skills, experience, portfolio/external links, portfolio gallery from approved-service images, services/products/appointment listings, recent reviews) + "View public profile" link on service detail. **Portfolio management** = owner-managed service images (FREE-05 upload on service forms) — no new portfolio model; bio/portfolio URL remain verification-sourced (immutable post-approval; VER-01 territory, documented limitation).

### SELL-03 — Seller analytics
- `GET /seller/analytics/me` (`requireSeller`-scoped; never the ADMIN `{}` pattern): orders-by-status, awaiting-fulfillment split real/test (PAID), processing count, low-stock (ACTIVE/OUT_OF_STOCK ≤ 5), active product count, top products (units + revenue, settled statuses, real/test split), earnings per mode from `SellerEarning` aggregates joined on `Payment.isTestMode`, minus completed `EARNING_REVERSAL_SELLER` ledger adjustments (same filter as payout balance). Counts/sums only — no customer PII.
- FE widgets on seller home: awaiting fulfillment (real + test chip), processing, active/low-stock, real net earnings (gross/fee/reversals) with TEST excluded callout, low-stock list (links to edit), best sellers (real only, test units noted as excluded).

## Files changed (54 files in `01289a4` + 1-file fix `816fe7a`, +3092/−97)

Key additions: `apps/api/src/storage/*`, `apps/api/src/providers/*`, 4 new unit specs, `apps/api/tests/phase3-workflows.integration.test.mjs`, 9 BFF routes (`uploads/images`, appointment-services PATCH, overrides/blocked DELETEs, local-businesses `[id]` PATCH + hours/overrides/inquiries, inquiry-status, seller analytics, providers public), FE pages (appointment-services, availability, business profile/manage/inquiries, providers/[providerId], seller home widgets), `ImageUploadField`, `lib/upload-image.ts`, public product/local image+hours rendering. No Prisma schema/migration changes. `apps/api/package.json` (+multer), `pnpm-lock.yaml`, `apps/api/.env.example`.

## Tests executed (exact results)

- **New unit tests (17):** storage sniffing/local-save/fail-closed/S3-missing-vars (5), inquiry transitions (3), public-provider safe-selects/badge/seller-gating (4), seller analytics real/test separation + non-seller 403 (2), override replace/validation + blocked validation (3) — **17/17 pass**.
- **All API unit specs: 166/166 pass** (149 baseline + 17 new; pre-existing dirty `booking.service.unit.spec.ts` untouched and included as-is).
- **New integration suite** `phase3-workflows.integration.test.mjs` (real HTTP + Postgres scratch schema, built dist): **9/9 pass** — FREE-02 edit own/other/customer/invalid + snapshot preservation; FREE-03 baseline/override-closed/replace/delete-restore/blocked-exclusion/invalid-date; reschedule-accept revalidation (409 blocked → accept after unblock); FREE-04 hours id-scoping (second business doesn't overwrite first), duplicate-day 400, non-owner 404, admin approve → public hours+logo, inquiry lifecycle + SPAM-terminal 409 + staff-without-permission 403 + manager 200; FREE-05 PNG stored+served (bytes round-trip), text 400, customer 403, empty 400; FREE-06 aggregate/badge/no-leak/404; SELL-03 real/test separation with seeded real+test earnings, reversal subtraction (24500−500=24000), awaiting split, low-stock, top-products split, customer 403.
- **Full integration regression: 28/28 suites pass** (`run-integration.mjs`).
- **Typecheck:** API ✓, web ✓. **Builds:** API ✓, web ✓.
- **ESLint:** no new errors. Two **pre-existing** errors remain on untouched `main` files: `apps/api/src/auth/auth.controller.ts:39` (consistent-type-imports) and `apps/web/src/components/site-header.test.tsx:13` (no-explicit-any) — verified unmodified by this branch; not fixed here (out of scope).

## Staging deployment evidence

- **API (Render `skillbridge-staging`):** deployed exact commit `01289a4` via Manual Deploy → "Deploy a specific commit" (branch-switch modal did not persist; specific-commit deploy used instead — tracked branch remains `main`, Auto-Deploy was auto-disabled by that flow and has been **restored to On Commit**). Build command retains its pre-existing `prisma migrate deploy` append (no new migrations in this release; all applied previously).
- **Storage env (staging API, set before final deploy):** `STORAGE_PROVIDER=local`, `UPLOAD_DIR=uploads`, `STORAGE_PUBLIC_BASE_URL=https://skillbridge-staging.onrender.com`. (First deploy predated the env save → upload correctly failed closed in browser; redeployed same commit → uploads work. Note: local-disk files are ephemeral across staging redeploys.)
- **Frontend (Vercel project `skillbridge-6sal`):** `vercel deploy --prod` from repo root → production deployment **`816fe7a`** at https://skillbridge-6sal.vercel.app (includes the BFF stream fix). The main project's branch Preview for `01289a4` also built Ready but lacks Preview env vars — not used.
- Health/provider probes: staging `/health` ok; `provider-status` = `{"provider":"stripe","configured":true,"testMode":true,"platformFeeBps":200}` (unchanged policies). **Production untouched:** prod `/health` ok, same provider-status, no prod deploy/config/DB changes made by this phase.

## Browser E2E evidence (staging, real interactions, tagged synthetic accounts)

Accounts created on staging for this phase: `phase3-freelancer@skillbridge.test`, `phase3-customer@skillbridge.test` (records tagged "Phase3 …" in staging DB only; no owner records modified).

- **FREE-02:** provider profile registered → service created → activated → edited price 150000→200000 minor via edit form → list shows `200000 BDT`; public appointment page shows **BDT 2,000.00**.
- **FREE-03:** weekly rule saved (Mon 09–17 Asia/Dhaka); override 2026-12-14 unavailable added in UI; blocked period 2026-12-11 10:00–12:00 added (rendered back in Dhaka time). Public slots: 2026-12-14 → "No slots available"; 2026-12-21 → 8 slots starting 09:00–10:00. (API-level slot counts also asserted: 0 vs 8, first slot 03:00Z = 09:00 Dhaka.)
- **FREE-05:** real PNG upload through appointment-service edit form → stored URL `https://skillbridge-staging.onrender.com/uploads/<uuid>.png` filled + preview rendered; product create with uploaded image → published → public product page renders the uploaded image (loaded, `naturalWidth=1` for the 1×1 test PNG). Pre-env-deploy attempt correctly showed the fail-closed 503 message. Non-image rejection proven in integration (400).
- **FREE-04:** business "Phase3 Test Bakery" created (draft) → hours rule added+saved ("Business hours saved") → override saved → submitted → status **PENDING_REVIEW**; manage page inquiries empty-state renders. Public hours rendering + customer inquiry loop: integration-verified (approve→ACTIVE→public hours/logo; inquiry create→respond→reopen→spam→terminal-409; permission 403s). Browser limitation: no ACTIVE business exists on staging and no staging admin credentials were available to approve in-browser.
- **FREE-06:** `/providers/<freelancerId>` renders name/seller/appointment service (BDT 2,000)/product, **no email anywhere in page**, no verified badge (no APPROVED verification — correct). Mobile 390px: no horizontal overflow (`scrollWidth == innerWidth`), screenshot clean.
- **SELL-03:** customer ordered the Phase3 product (PO-20261210-7QBFE6) and paid BDT 250.00 with Stripe test card 4242… (sandbox checkout → webhook settled, payment history shows Paid). Seller "At a glance": awaiting fulfillment **real 0 · +1 test-mode**; **Real earnings BDT 0.00**; "TEST-mode settlements excluded: BDT 245.00 (1)" (250 − 2% fee 5 = 245 ✓); low-stock lists the product (2 left); best sellers: no real sales, 1 test unit excluded.
- **Authorization spot-check:** freelancer opening customer cart → access denied.

## Security & ownership verification

- Upload: auth + role-gated (customer 403 in integration), content-sniffed types only, 5 MB cap, fail-closed when unconfigured, no secrets in FE code (storage keys server-side env only; staging values are non-secret `local` config).
- Public profile: unit test asserts Prisma selects never include email/phone/passwordHash/adminNote/rejectionReason; browser page contains no email.
- Analytics: seller-scoped by `requireSeller` (customer 403); real/test aggregates always separated via `payment.isTestMode`; reversals subtracted only within their own mode block; no PII fields returned.
- Appointments/business: ownership (profile-404 / owner-only hours / manageInquiries permission) covered in integration incl. cross-user negatives.

## Remaining limitations

1. **Production storage not configured:** prod must set `STORAGE_PROVIDER=s3` + bucket credentials (or accept ephemeral local disk — not recommended) before this release ships; uploads fail closed (503) until then. S3 provider path is code-complete but not exercised against a real bucket.
2. **Local-disk staging uploads are ephemeral** (lost on instance redeploy) — acceptable for staging verification only.
3. **FREE-04 browser gap:** approve→public-hours/inquiry loop not browser-clicked (no staging admin credentials; no ACTIVE business on staging). API/integration evidence covers the full loop; recommend one browser pass after an admin login is available (or approve the Phase3 bakery via admin UI if credentials are provided).
4. **FREE-06 editability:** public bio/portfolio come from the (immutable post-approval) verification record; freelancers cannot edit them without re-verification (VER-01). Portfolio management = service-image management (by design MVP).
5. **FREE-03 semantics:** blocking/overriding does not cancel/notify existing bookings (pre-existing behavior, unchanged); reschedule-accept now revalidates but a request can still be *created* only into currently-available slots.
6. **Analytics scope:** aggregates are lifetime totals (no date-range param); low-stock threshold is a constant (5), not per-product.
7. Pre-existing lint errors (2, listed above) untouched.
8. Render staging Auto-Deploy was restored to On Commit; tracked branch remains `main` (Phase 3 code reached staging via specific-commit deploy + 6sal CLI prod deploy). For the production release, merge this branch FF to `main` per the usual staged procedure; the post-merge Vercel/Render prod deployments will pick `main` up normally. Staging API should then be re-pointed/redeployed to `main` tip if continued staging use is desired.

**Stopped before production deployment, per instructions.**

---

## Final acceptance gate (2026-12-11, no merge / no production deployment)

Re-audit of the branch as it stands (`feat/phase3-freelancer-business-depth`, origin HEAD `70406f4` + local acceptance commit `197bdd4` not pushed). Homepage release has since merged to `main` independently (`92b7c8e`); this branch was **not** merged or deployed to production by this gate.

### Task 1 — S3 storage readiness: NOT production-tested (blocker)

Code review of `apps/api/src/storage/storage.service.ts` found the SigV4 core correct (canonical request, sorted signed headers, payload hash, credential scope/key derivation all standard), and two concrete defects, both fixed in local commit `197bdd4` with unit tests (7/7 storage specs pass):

1. **Path-style endpoints dropped the bucket**: with a custom `S3_ENDPOINT` (R2/MinIO-style host), the PUT URL was `endpoint/key` with no bucket segment → guaranteed failure against real path-style buckets. Fixed via exported `buildS3ObjectUrl` (virtual-hosted hosts keep bucket-in-host; others get `/<bucket>/<key>`), unit-tested both ways.
2. **Network errors leaked raw fetch failures**: wrapped → opaque `BadGatewayException("Image storage upload failed")`; HTTP error responses still surface status only.

Verified properties: credentials server-side only (no FE exposure; missing-var errors name variables, never values); magic-byte sniffing + 5 MB cap enforced before provider dispatch; keys are server-generated `<prefix><uuid>.<sniffed-ext>` (no client filename influence); no DB record is written by the upload endpoint (failed uploads leave nothing behind — the caller only stores the returned URL on success); **no silent local fallback** — unset/unknown provider or incomplete S3 config fails closed with 503; local provider documented as ephemeral on Render in `apps/api/.env.example` (staging-only).

**Not exercised against any real bucket.** No staging/production bucket exists (staging Render env inspected: only `STORAGE_PROVIDER=local`, `UPLOAD_DIR`, `STORAGE_PUBLIC_BASE_URL`; zero `S3_*` vars; production likewise has no storage vars). A local MinIO lifecycle test was attempted but the Docker daemon was unavailable in this environment (CLI present, daemon down, startup timed out). Required production configuration (names only, values to be provisioned by the operator): `STORAGE_PROVIDER=s3`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, and as applicable `S3_ENDPOINT`, `S3_REGION`, `S3_KEY_PREFIX`, `S3_PUBLIC_BASE_URL` (must include the bucket for path-style providers; bucket/CDN must allow public read since stored URLs are public by design).

### Task 2 — FREE-04 admin browser verification: NOT completed (blocker)

No authorized staging admin session or credentials were available in this environment (browser probe: unauthenticated → login redirect; the bootstrap script refuses to create another admin because one already exists on staging). Steps **not** browser-verified, therefore not claimed: admin opens pending queue → approves synthetic business → public visibility → public hours/overrides render in browser → inquiry transitions in browser → SPAM terminal in browser. What *was* browser-verified this round: a logged-in freelancer opening `/dashboard/admin/local-businesses` receives **Access denied** (unauthorized-role denial), and logged-out admin URLs redirect to login. The full approve→public-hours→inquiry→SPAM-terminal loop remains proven by the integration suite (real HTTP + DB, admin token created in scratch schema) — see Task 3. Smallest unblock: provide the existing staging admin login (or an approved admin session), then click through the seven steps against the tagged `Phase3 Test Bakery` record (currently `PENDING_REVIEW` on staging, hours + override already set).

### Task 3 — Regression & security (all re-executed this gate)

- API typecheck ✓ · web typecheck ✓ · API lint: only pre-existing `auth.controller.ts` error (untouched file) · web lint: only pre-existing `site-header.test.tsx` error · API build ✓ · web build ✓.
- Unit: **168/168** (incl. 2 new S3 URL-builder tests). Integration: **28/28 suites** on scratch schemas — includes Phase 1 `auth-refresh-race`, Phase 2 `phase2-workflows`, and Phase 3 `phase3-workflows` (upload authorization 401/403 + content rejection, public-profile safe-selects, analytics real/test separation with reversal math 24500−500=24000, FREE-04 id-scoped hours + permission 403s + SPAM-terminal 409).
- Live staging spot-checks this gate: public profile for the synthetic freelancer resolved with **0 sensitive-field matches** (no email/passwordHash/adminNote/contactEmail in payload); provider availability page at **390px**: zero horizontal overflow, overrides/blocked sections rendered (screenshot), freelancer denied from admin businesses page.
- No financial-policy or production-configuration changes made by this gate (read-only curl probes only; prod `provider-status` unchanged: stripe, testMode, 200 bps).

### Task 4 — Git & deployment safety

- Branch `feat/phase3-freelancer-business-depth`; origin HEAD `70406f4`; local HEAD `197bdd4` (acceptance fix, **not pushed** per gate restrictions) + this report commit (local).
- Phase 3 commits: `01289a4`, `816fe7a`, `70406f4`, `197bdd4` (local). Merge-base with current `main` (`92b7c8e`, homepage release) is `60ca457`.
- **Not a clean fast-forward anymore**: `main` advanced with the homepage release. Read-only `git merge-tree` preview of `main` × HEAD: **clean, zero conflicts** (zero overlapping files with the homepage branch) — a normal merge commit will be required.
- Merging to `main` **will automatically trigger production deployments** (Render prod Auto-Deploy = On Commit; Vercel main project deploys Production on `main` pushes — both observed live during the homepage release). Staging Render likewise On Commit on tracked branch `main`.
- Required for production (and only these): the S3 env vars listed in Task 1. No database migration. No other env/config changes.

### Verdict: BLOCKED — STORAGE

Blockers, in order:
1. **Storage (BLOCKED — STORAGE):** no S3-compatible bucket is configured on staging or production, and the S3 provider has not passed an upload→retrieval→deletion lifecycle test against a real bucket. Smallest safe next action: provision a staging bucket, set the eight env names above on the **staging** API only, run the lifecycle check with a synthetic PNG, then set production values at deploy time.
2. **Admin workflow (also blocking):** FREE-04 admin browser loop unverified for lack of staging admin access (integration-proven). Smallest safe next action: supply the existing staging admin login, approve `Phase3 Test Bakery`, and click through public hours + inquiry transitions + SPAM-terminal check.
3. Non-blocking notes: merge will need a merge commit (clean preview); local commits `197bdd4` + this report need pushing when you approve; pre-existing lint errors on untouched files remain.

Everything else in the gate passed with executed evidence. Stopping here — no merge, no production deployment, no pushes beyond what preceded this gate.

---

## Acceptance addendum (2026-12-11, second gate — supersedes the verdict above)

Under expanded authorization (free-tier-only storage; staging env configuration permitted; production read-only), both blockers were closed with executed evidence:

**Storage — PROVEN on real S3-compatible infrastructure.** Provisioned a genuinely free Supabase project (Free plan, $0; no payment details entered) `skillbridge-staging` (ap-southeast-1), public bucket `skillbridge-staging` with MIME restriction (png/jpeg/webp/gif). Staging API env set to `STORAGE_PROVIDER=s3` with `S3_BUCKET`, `S3_ENDPOINT` (Supabase storage S3 endpoint), `S3_REGION=ap-southeast-1`, `S3_PUBLIC_BASE_URL` (public object base incl. bucket), `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` (values transferred via clipboard only, never printed/committed; the first generated key whose secret was lost in an earlier unsaved env edit was revoked in the dashboard, leaving one active key). Deployed staging API at `1faafb5`. **Lifecycle executed through the real API:** upload PNG → `201` with Supabase public URL (`.../storage/v1/object/public/skillbridge-staging/images/<uuid>.png`); anonymous GET → `200`, bytes identical; delete via dashboard → GET `404 NoSuchKey`. Negatives: non-image content → `400`, unauthenticated → `401`. Docker/MinIO was unavailable (daemon down, binaries discontinued) and was not needed. Production still has **no** storage env vars — uploads there remain fail-closed (503) until the same eight names are provisioned on prod at release time (a new prod bucket + key, or reuse of this bucket by explicit decision; staging bucket is free-plan and may pause after inactivity — treat as staging-only).

**FREE-04 admin browser loop — COMPLETE.** The synthetic staging admin's password was reset via a one-off build-time script (Phase-15F pattern: temporary script + build-command append + env password on staging only; verified `RESET_OK` by successful admin login with role ADMIN; script file, build-command append, and env var all removed afterwards and staging redeployed clean at `ee7faf5`). Browser E2E on staging Phase 3 build: admin queue showed `Phase3 Test Bakery PENDING_REVIEW` → **Approve** → status `ACTIVE` + Verified; public `/local/phase3-test-bakery` renders weekly hours (Monday 09:00–17:00), upcoming exception (2026-12-25), Asia/Dhaka note; customer sent two inquiries from the public page; owner (freelancer) inbox shows both, **Mark responded** saved status + team note, **Mark spam** → SPAM pill with "Spam is terminal." and no further transitions; freelancer opening the admin area → Access denied (also verified in the prior gate). All records synthetic/tagged on staging only.

**Regression (re-executed after the storage fix):** unit **168/168** (incl. 2 new URL-builder tests), integration **28/28 suites** (Phase 1 refresh-race, Phase 2 workflows, Phase 3 workflows), API+web typecheck ✓, builds ✓, lint only the two pre-existing untouched-file errors. No financial-policy changes; production untouched (read-only probes only, provider-status unchanged).

**Git state:** branch `feat/phase3-freelancer-business-depth`; commits `01289a4`, `816fe7a`, `70406f4`, `197bdd4`, temp-script add/remove (`79092ad`/`ee7faf5`, net-zero), plus this addendum (local). `main` has since advanced to `92b7c8e` (homepage release) — merge preview (`git merge-tree`) is **clean with zero conflicts**, but a merge commit (not fast-forward) will be required. Merging still triggers automatic production deployment of both services; at that point set the eight S3 env vars on the **production** API (new bucket/key recommended) or uploads remain fail-closed by design.

**Revised verdict: ACCEPTED FOR MERGE** — storage and admin-workflow blockers closed with executed evidence; the only remaining production step is provisioning production S3 env values at release time (names listed above), which does not affect merge safety because the provider fails closed when unconfigured.

---

## Production storage provisioning (2026-12-11, approved — vars saved, NOT deployed)

Separate genuinely-free production storage was provisioned so the release step above is already done: a second **Supabase Free ($0)** project (`skillbridge-production`, ap-northeast-1; separate from staging, no payment details, no charges), bucket `skillbridge-production` (public read, image MIME restriction), S3 protocol enabled, and a **fresh production access key** (staging credentials/bucket not reused; the throwaway connectivity key created for testing was revoked, leaving one active prod key).

Production Render API env now contains (names only): `STORAGE_PROVIDER=s3`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_ENDPOINT`, `S3_REGION`, `S3_KEY_PREFIX=images/`, `S3_PUBLIC_BASE_URL`. Values were transferred clipboard-only and never printed/committed.

**Deploy-trigger inspection (performed before saving):** the prod env editor's primary button is "Save, rebuild, and deploy", but its dropdown offers **"Save only"** — vars were saved with that option. Verified afterwards: no deployment was triggered (prod still Live on `92b7c8e`, homepage release), no restart occurred, production code/DB untouched (current prod code does not yet contain the storage module, so the vars are inert until Phase 3 merges).

**Connectivity lifecycle executed with the production credentials** (temp script, synthetic key `acceptance-probe/prod-connectivity-<uuid>.png`, deleted after): signed PUT → `200`; anonymous public GET → `200` with byte-identical content; signed DELETE → `204`; post-delete public GET returned cached `200` for ~50s (edge propagation), then `400` (gone); bucket listing empty. No staging object/credential involved. Temp secret files/scripts removed locally.

Net effect on the verdict: none blocking remains for merge. At release, merging this branch auto-deploys prod API+FE with storage already configured; no further env work is required (values take effect on that deploy). Production application code and database were not changed by this provisioning step.

---

## Production release (2026-12-11, approved)

**Merge commit:** `b61a38270267811ca40ce6b9552466916cef275c` (parents: homepage release `92b7c8e` + Phase 3 tip `4f3e174`). Included Phase 3 commits, none squashed/omitted: `01289a4`, `816fe7a`, `70406f4`, `197bdd4`, `1faafb5`, `79092ad`, `ee7faf5`, `d09c167`, `4f3e174` (the `79092ad`/`ee7faf5` pair is the temporary staging-only admin-reset script, added and removed — net zero code). Pre-merge checks: `origin/main` unchanged at `92b7c8e`, merge-tree preview clean (0 conflicts), zero Prisma/schema files in the release diff (**no migration**), secret scan of the diff clean (`.env.example` contains empty placeholders only).

**Deployments:** Vercel production deployment `dpl_EWFRo4VnFNKVn1UFDBoPzwpBUf9x` → **Ready**; Render production API deploy `dep-dcdp3b3bc2fs73bdtf3g` → **Deploy succeeded** (3m33s). Production URLs: https://skillbridge-eight-umber.vercel.app · https://skillbridge-p06d.onrender.com (`/health` ok, `/api/health/ready` 200 database up).

**Storage smoke (production, through the real API):** saved prod env activated on deploy (`STORAGE_PROVIDER=s3`, separate free production bucket/key); uploaded a synthetic 68-byte PNG via `POST /api/uploads/images` with the synthetic demo-freelancer token → `201` with prod Supabase public URL; anonymous GET → `200`, bytes identical; object deleted (dashboard) → GET `404 NoSuchKey`. Only the tagged synthetic object was created/deleted; no existing images touched, no staging credentials used.

**Phase 3 browser verification on production:**
- Homepage redesign intact (plain hero, link list, sentence-case headings; screenshot + DOM markers); mobile 390px zero overflow.
- Public provider profile renders for the demo freelancer (approved service listed, BDT pricing) with **no email/sensitive fields** in page or payload.
- Provider availability page renders the new overrides + blocked-periods sections (demo account has no provider profile yet, so slots/edit-save flows were not exercised on prod — proven on staging + integration).
- Appointment-services page loads with the new edit copy; demo account has no provider profile on prod, so no prod service was created/edited (edit flow proven on staging).
- Seller home: demo account has no seller profile on prod (setup form shown); analytics widgets verified on staging incl. a settled Stripe-test purchase with real/test separation.
- Local businesses: prod list shows the pre-existing verified audit fixture; it has no hours configured, so the hours section correctly does not render (rendering with data proven on staging). Inquiry loop proven on staging; not exercised against the prod fixture.
- Cross-role: freelancer → admin local-businesses = Access denied; logged-out admin URL → login redirect.

**Financial safety:** `provider-status` = `{"provider":"stripe","configured":true,"testMode":true,"platformFeeBps":200}` before and after release. No payments, refunds, payouts, or chargebacks were run; no financial policy changes. **Database safety:** no migration in the release, no schema change; production DB writes during verification were limited to normal auth sessions for the synthetic demo account — no user records modified, no data deleted.

**Remaining limitations:** prod uploads use the free Supabase bucket (1 GB free tier; project may pause after inactivity — monitor/upgrade decision is operational, storage fails closed if unavailable rather than falling back); prod-specific service-edit/seller-widget/inquiry click-throughs listed above remain staging-evidenced only because the prod demo account lacks provider/seller profiles (creating them on prod was deliberately avoided).
