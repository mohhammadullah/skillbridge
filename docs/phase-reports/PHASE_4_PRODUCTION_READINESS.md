# Phase 4 — Production Readiness Audit

**Scope:** read-only audit of `feat/phase4-trust-location` vs `main` (`1d1e26d`), all three migrations, and the two outstanding browser limitations. Safe staging-only verification was performed (one synthetic appointment-coverage fixture, detailed in §7). **No merge, no production deployment, no production migration, no production env/data change was made.** Production was probed with public read-only GETs only.

**Companion evidence:** `PHASE_4_TRUST_LOCATION_REPORT.md` (implementation + staging verification record). Test totals cited below are from that executed record (unit 189/189, integration 29/29 suites, typecheck/lint/builds green) and were not re-run in this audit except where stated.

## 1. Diff reviewed — PASS

8 commits (`fe38dbb` REV-01/02 → `c4546f5` docs), 58 files, +2727/−165. Categories: reviews backend+DTO+BFF/UI, favorites module (new) + BFF + UI, location util/DTOs (new), marketplace areas CRUD/search/mapper, booking + appointment coverage, appointment-service areas/search, public-provider review sourceKind, verification **frontend only** (no `provider-verification` backend file changed — backend rules pre-exist on `main`), integration suite, docs. **No payment, auth, storage, payout, or fee-policy file is touched.** Destructive-op scan of the diff: no `DROP TABLE`/`TRUNCATE`/`DELETE FROM`/`DROP COLUMN` anywhere; the only `deleteMany` calls are owner-scoped area replacement (`serviceId`/`appointmentServiceId` of the caller's own record) and per-user favorite removal. Secrets scan: only the standard test-file JWT fallbacks present in every integration suite.

## 2. Migrations — PASS (locking notes below)

| Migration | Change | Locking / duration | Data safety |
|---|---|---|---|
| `…120000` product reviews | Nullable `productOrderId` column; unique index `(productOrderId, reviewerId)`; FK RESTRICT; CHECK dropped+re-added as exactly-one-of-three | Non-concurrent unique index + CHECK validation take SHARE/ACCESS EXCLUSIVE locks on `reviews` until commit. Duration scales with `reviews` size (small in prod); writes block briefly. No table rewrite (nullable add-column is metadata-only on PG ≥ 11). | Existing rows all have `productOrderId NULL`; Postgres treats NULLs as distinct in the unique index, and the new CHECK still sums to 1 for every legacy order/booking review. Zero-value-loss. |
| `…130000` favorites | New enum + new empty `favorites` table + indexes + FK to users | Locks only the new table. Instant. | No existing data touched. Polymorphic `targetId` deliberately has no FK (visibility enforced in service layer, §6). |
| `…140000` service areas | Two nullable snapshot columns on `bookings`/`appointment_bookings`; new empty `service_areas` table + indexes + FKs; backfill INSERT | Add-columns are brief ACCESS EXCLUSIVE (metadata-only). Indexes/FKs on the new empty table are instant. Backfill scans `services` once. | INSERT-only backfill (§3). Legacy columns untouched. |

Residual observations (LOW, not blockers): (a) indexes are built non-concurrently inside Prisma's transactional migration — acceptable at current table sizes; revisit if `reviews` grows large. (b) `service_areas` has no DB CHECK enforcing exactly-one of `serviceId`/`appointmentServiceId` — every API path sets exactly one; a both-null/both-set row could only arise from direct DB writes and would simply never match coverage/search. (c) Backfill uses `gen_random_uuid()` (core since PG 13); executed successfully on the staging Postgres in the scratch-schema and staging deploys.

## 3. Backfill idempotence — PASS

`20261211140000…/migration.sql:42-46`: `INSERT … SELECT … WHERE locationCity IS NOT NULL AND TRIM(locationCity) <> '' AND NOT EXISTS (SELECT 1 FROM service_areas a WHERE a."serviceId" = s."id")`. It never UPDATEs `services`, never modifies or deletes existing `service_areas` rows, and skips any service that already has areas — re-execution (manual or otherwise) cannot duplicate or overwrite user data. Prisma's migration ledger additionally prevents normal re-runs. Staging evidence: both pre-migration TEST15F services (legacy city “Dhaka”) gained exactly one area each; services created after migration with their own areas are unaffected. Future edits use replace-semantics only when `areas` is explicitly sent (`marketplace.service.ts` update: delete+create inside the transaction, and only if `dto.areas !== undefined`).

## 4. Production compatibility — PASS (one documented behavior tightening)

Read-only production probes (public API, this audit): `/health` 200, `/api/health/ready` 200, provider-status unchanged (`stripe`, `testMode=true`, `platformFeeBps=200`), **23** public services total, **3** ONSITE services — all `locationCity="Dhaka"`, `locationCountry="Bangladesh"`, type PHYSICAL. Appointment services: the single public service is ONLINE; `mode=IN_PERSON` and `mode=BOTH` filters (ignored by current prod code) return that same ONLINE record, proving **zero** prod IN_PERSON/BOTH appointment services.

Consequences at release:
- Search: legacy city contains-match is preserved **and** OR-ed with area-city match; all existing prod listings remain findable exactly as today.
- Booking (the one tightening): after backfill those 3 ONSITE services have a structured area (`city="Dhaka"`, no district/coords), so booking will now require a customer location matching city “Dhaka” (case-insensitive equals) instead of requiring none. District-only or coordinates-only entries will be told they are outside coverage until the owners refine areas in the new editor. The booking panel prompts City first. Impact is confined to 3 listings and is recoverable per-booking by entering the city; no record is altered.
- Appointments: zero prod impact (no in-person services; legacy label path is fail-open when no label exists).
- API responses gain fields only (`areas[]` on services; `sourceKind`/`verifiedTransaction` on reviews incl. public provider recent reviews). Old clients ignore them.

## 5. Deployment ordering, health, rollback — PASS

- **Ordering:** merge to `main` auto-deploys both services (established in the Phase 3 release record: Render prod Auto-Deploy on commit, Vercel production on `main`). API build command (verified verbatim on the staging Render service settings this audit): `pnpm install --frozen-lockfile && pnpm run build && pnpm --filter @skillbridge/prisma exec prisma migrate deploy`, start command runs afterwards — migrations execute at build time, before the new instance serves. The new schema is additive and backward-compatible during any old/new overlap window: old code never writes `productOrderId`, so its inserts still satisfy the new exactly-one CHECK; all new columns are nullable. If manual sequencing is preferred, deploy API first — the old frontend works unchanged against the new API (additive responses), whereas new-frontend-first would degrade gracefully (favorite toggles fail quietly, no crashes).
- **Health:** liveness `/health`; readiness `/api/health/ready` (`SELECT 1`, 503 when DB down — `readiness.controller.ts:24`). Both probed 200 on staging and production at audit close. Post-release check: `/health`, `/api/health/ready`, provider-status, `/api/services?deliveryMode=ONSITE`, and one favorites toggle as a synthetic user.
- **Rollback:** Render rollback to the previous deploy + Vercel instant rollback; **no down-migration is needed** because every change is additive — old code runs correctly on the new schema and ignores the new tables/columns. Data written by new code (favorites, product reviews, areas, location snapshots) is preserved and mostly still visible to old code (old provider review lists aggregate by reviewee regardless of source). Rollback-forward is preferred; a code rollback does not lose Phase 4 data.

## 6. Authorization / visibility / ownership / coverage — PASS

- **Reviews** (`reviews.service.ts:39-116`): CUSTOMER/ADMIN only (controller guard + service re-check), exactly-one source, participant-only (reviewer/reviewee **trusted from the source record, never the client**), COMPLETED order/booking or DELIVERED product order required (409 otherwise), self-review rejected, duplicate → 409 via unique index. Public lists expose PUBLISHED only; moderation remains admin-only with audit log.
- **Favorites** (`favorites.controller.ts:16` JWT guard on all routes; DTO `IsEnum`+`IsUUID`): toggle asserts target visibility first — APPROVED+active service, ACTIVE/OUT_OF_STOCK product, ACTIVE appointment service with active profile, ACTIVE local business (`favorites.service.ts:14-47`) — and rejects self-favorites per type (400); invisible targets 404. List re-filters by current visibility, so unpublishing a target removes it from saved lists; `remove` is scoped `WHERE userId = caller` and idempotent. No IDOR surface: `userId` always comes from the authenticated user.
- **Coverage** (`service-area.util.ts:65-106`, enforced `booking.service.ts:164-173` and `appointments.service.ts:247-256`): ONSITE/IN_PERSON only; structured areas → location required, exact city/district (case-insensitive) or within-radius coordinates; legacy-only → contains-match with coords-only pass-through; nothing declared → fail-open (protects legacy notes-only listings). Partial coordinates rejected before evaluation. Customer latitude/longitude are matched in memory and **never persisted**; only city/district snapshots are stored.
- **Search/geo:** radius SQL uses `Prisma.sql` bound parameters (no string interpolation of user input), clamps radius 1–100 km, requires the lat/lng pair (400), and restricts to APPROVED+active services.
- **Owners:** service create forces ownership from the authenticated user; update/delete remain owner-or-admin checked (pre-existing guards unchanged); appointment-service area replacement is inside the owner-checked transaction.

## 7. Browser limitations rechecked

### 7a. On-site booking coverage block path — PASS (appointment path, browser-proven this audit); marketplace-ONSITE browser sub-item BLOCKED (no fixture)

A self-serve staging fixture was built and exercised **in the browser** (all records synthetic/tagged “Phase4”, left in place):
1. As the synthetic freelancer: registered appointment provider profile via UI; created “Phase4 In Person Visit” (IN_PERSON) with a Dhaka/Mirpur coordinate area via the area repeater; activated it (owner activation, no admin needed); saved Monday 09:00–17:00 UTC weekly availability via UI. One disclosed setup exception: the profile’s `acceptsInPerson` flag has **no UI anywhere in the web app** (pre-existing gap, unrelated to Phase 4), so it was set with one authenticated BFF PATCH on the synthetic account’s own profile.
2. As the synthetic customer on the service detail (coverage card + “Your location” inputs render for IN_PERSON): loaded slots for Mon 2026-12-14, then — (i) clicked a slot with **no location** → blocked with the location-required message; (ii) city **Sylhet** → blocked with the backend “Outside the service area for this in-person appointment” (400 rendered in UI); (iii) city **Dhaka** + district **Mirpur** → “Appointment requested.” Persisted booking verified: `customerCity=Dhaka`, `customerDistrict=Mirpur`, `mode=IN_PERSON`, `locationSnapshot="Mirpur studio"`, status PENDING.

The **marketplace ONSITE** variant was not browser-clicked: staging has zero APPROVED on-site marketplace services, and the Phase-4-created one awaits admin approval (§7b). Its allow/block matrix (no-location, outside city, partial coords, far coords, coords-in-radius, legacy fallback, remote untouched) is integration-proven over real HTTP+DB in `phase4-workflows` (29/29 suites). The marketplace booking panel’s client gating was code-reviewed (`booking-panel.tsx:42-43,80,177`).

### 7b. Admin verification / NEEDS_INFORMATION browser loop — BLOCKED (browser criterion)

No staging admin credentials are available (previously reset password was clipboard-only and cleared; no credential was guessed or brute-forced during this audit). Therefore the admin queue → NEEDS_INFORMATION (note required) → applicant resubmit → APPROVED → badge loop was **not** browser-verified. Safe alternative evidence: the full loop is integration-proven (`phase4-workflows` VER-01 test: submit, duplicate-active 409, note-less NEEDS_INFORMATION 400, noted NEEDS_INFORMATION, outsider-read 403, resubmit same-row→PENDING with note cleared), and the applicant side was browser-proven in the Phase 4 staging pass (submit → PENDING stepper). The admin UI changes are a thin wrapper over that proven PATCH endpoint. **Smallest unblock:** one staging admin login (or an approved temporary reset per the Phase-15F pattern) → action the tagged synthetic records in §9.

### Addendum — final staging browser verification attempt (2026-12-11)

Both remaining gaps were re-attempted staging-only, read-only. Prerequisites re-verified in-browser as the synthetic freelancer (own session, GETs only): “Phase4 Onsite Repair Service” is still `PENDING_APPROVAL` (PHYSICAL/ONSITE, Dhaka/Mirpur coordinate area intact), and the FREELANCER verification application is still `PENDING` with no admin note. Both workflows therefore converge on one missing prerequisite: an authorized staging **ADMIN** session to (a) approve the on-site service and (b) review the verification.

That access is unavailable and was **not** improvised:
- The staging admin account `staging-admin@skillbridge.test` exists (created in Phase 15F via the documented bootstrap pattern; see `docs/production/PHASE_15F_STAGING_E2E_REPORT.md`), but its password was clipboard-transferred at creation and is not recorded anywhere. No credential was guessed.
- The repo bootstrap script cannot be used to regain access: `apps/api/src/scripts/bootstrap-admin.ts:38-40` aborts with “An ADMIN account already exists” whenever any admin exists — verified by code inspection this session. The only remaining technical route (a temporary password-reset script appended to the staging build command, the Phase-15F/Phase-3 pattern) is a privileged-credential operation and was **not** executed without explicit authorization; no undocumented privileged account was created and nothing about production was touched.

**Access requested (either suffices):** (1) an authorized staging admin login session for `staging-admin@skillbridge.test` (e.g. sign in in the shared browser, or provide the synthetic staging credentials through the operator’s secure channel), after which both loops will be clicked end-to-end (service approve → customer no-location/outside/inside booking with snapshot check; NEEDS_INFORMATION with note → applicant resubmit → approve → badge + audit-log check); or (2) explicit authorization to run the documented temporary reset pattern on **staging only**, fully reverted afterwards (build command restored, env vars deleted, clean redeploy — exactly as recorded in the Phase 15F report). Until one is granted, verdicts 7a.ii and 7b remain **BLOCKED** (browser criterion), with the integration evidence of §7 as the safe alternative. No new records were created in this attempt.

## 8. Browser completion attempt — PASS

Both limitations were rechecked; the coverage-block path was completed in-browser via a safe synthetic fixture (§7a). The admin loop is blocked solely by missing admin credentials, documented exactly above with its integration alternative. “Use my location” geolocation remains harness-limited (emulation timeout, Phase 4 report); the radius-match path itself is integration-proven.

## 9. Synthetic records & production hygiene — PASS

Staging synthetic records (all tagged “Phase4”, none deleted in this audit): accounts `phase4-customer@skillbridge.test`, `phase4-freelancer@skillbridge.test`; 1 verification application (PENDING, public status correctly `verified:false/verification:null`); 1 marketplace service “Phase4 Onsite Repair Service” (PENDING_APPROVAL, 1 structured area confirmed via API read-back); 1 appointment provider profile; 1 ACTIVE appointment service “Phase4 In Person Visit” (IN_PERSON, 1 area — public profile lists it); 1 Monday availability rule; 1 PENDING appointment booking (Dhaka/Mirpur snapshot). Production at audit close: health/ready/provider-status 200 with unchanged policies, 23 public services / 3 ONSITE — identical to the pre-audit probe. This audit made **no production writes of any kind**.

## Verdicts

| # | Criterion | Verdict |
|---|---|---|
| 1 | Complete diff vs `main` reviewed | **PASS** |
| 2 | Migrations production-safe (locking/data/compat) | **PASS** |
| 3 | Backfill idempotent, cannot overwrite user data | **PASS** |
| 4 | Production records & legacy workflows compatible | **PASS** (booking-location tightening on the 3 prod ONSITE services noted in §4) |
| 5 | Deployment ordering, health checks, rollback | **PASS** |
| 6 | Authorization, visibility, ownership, coverage checks | **PASS** |
| 7a.i | Browser: on-site/in-person booking block path | **PASS** (appointment path browser-proven this audit) |
| 7a.ii | Browser: marketplace ONSITE block path | **BLOCKED** (no approved fixture; integration-proven) |
| 7b | Browser: admin verification NEEDS_INFORMATION loop | **BLOCKED** (no staging admin credentials; integration-proven) |
| 8 | Browser workflows completed where possible; exact blockers documented | **PASS** |
| 9 | Synthetic staging records identified; production untouched | **PASS** |

No criterion is **FAIL**.

## Recommendation

**GO — approve the production release, conditional on explicitly accepting the two BLOCKED browser sub-items (7a.ii, 7b) on their integration evidence.** Rationale: every backend rule in those paths is proven over real HTTP+DB (29/29 suites); the applicant-side and appointment-coverage UIs are browser-proven; the remaining unclicked surfaces are a thin admin wrapper and a marketplace panel sharing the proven coverage engine. If the approver requires browser evidence for those two surfaces instead, hold the release for the single smallest unblock in §7b (one admin login → approve the tagged Phase4 records → click both loops), then release unchanged. Post-release watch items either way: (1) the 3 production ONSITE services — owners should refine structured areas in the new editor; (2) monitor for “Outside the service area” booking rejections in the first days; (3) verify `/api/health/ready` + provider-status immediately after the auto-deploy.
