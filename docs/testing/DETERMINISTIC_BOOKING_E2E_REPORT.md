# Deterministic Booking E2E Report (Phase 15A.1)

**Date:** 2026-12-09
**Phase:** 15A.1
**Status:** PASS (browser-verified booking lifecycle; see Regression for exact counts)

## Objective

Resolve the Phase 15A browser-E2E blocker ("no available slot for chosen date" skip) by building schema-accurate deterministic local fixtures and completing one full service-booking lifecycle in the real Playwright browser, without hiding or weakening the availability condition.

## Root cause of the Phase 15A skip

The Phase 15A attempt left the synthetic freelancer (`e2e-freelancer@skillbridge.test`) with availability of timezone `UTC`, Sunday-only (`dayOfWeek=0`), `09:00–11:00`. The attempted test picked a non-Sunday date, so the real slots API correctly returned zero slots and the test skipped. The application logic was never wrong; the fixture was weekday-dependent.

## 1. Schema findings (from `prisma/schema.prisma` + booking implementation)

- `User`: `id` uuid, unique `email`, `role` enum `CUSTOMER|FREELANCER|ADMIN`. No separate freelancer-profile model gates booking; capabilities are profile-based elsewhere (seller/appointment), irrelevant here.
- `Service`: required `title`, unique `slug`, `description`, FK `categoryId` → `ServiceCategory`, FK `ownerId` → `User`, `type` enum `DIGITAL|PHYSICAL`, `deliveryMode` enum `REMOTE|ONSITE|HYBRID`, `status` enum `DRAFT|PENDING_APPROVAL|APPROVED|REJECTED` (default `DRAFT`), `isActive`, `priceCents`, `currency` (default `BDT`), `deliveryTimeDays`.
- `Booking`: FKs `customerId`, `freelancerId`, `serviceId`, `startAt`/`endAt` (UTC instants), `timezone` string, `status` enum `REQUESTED|ACCEPTED|REJECTED|CANCELLED|COMPLETED` (default `REQUESTED`), optional notes. DB exclusion constraint blocks overlapping active bookings (23P01 surfaced as conflict).
- `FreelancerAvailability`: unique `freelancerId`, `timezone` (default `Asia/Dhaka`), `slotDurationMinutes` (default 60), `bufferMinutes`; `FreelancerWeeklyAvailability` rows: `dayOfWeek` 0–6 (0=Sunday), `startTime`/`endTime` `HH:MM`, `isEnabled`. `FreelancerAvailabilityException` supports whole-day/partial unavailable windows and available-date overrides.
- API (`apps/api/src/booking/booking.service.ts`): `GET /api/services/:serviceId/available-slots?date&timezone` (public) requires service `APPROVED` + `isActive`; computes slots from weekly rules of the service owner in the availability timezone, excludes past slots and `REQUESTED`/`ACCEPTED` overlaps. `POST /api/bookings` requires role `CUSTOMER`, service `APPROVED`+active, not own service, availability configured, slot future and inside a working window, no conflict (row-lock + exclusion constraint). Transitions: accept `REQUESTED→ACCEPTED` (owning freelancer), reject `REQUESTED→REJECTED` (owning freelancer), complete `ACCEPTED→COMPLETED` (owning freelancer), cancel `REQUESTED|ACCEPTED→CANCELLED` (customer or freelancer party). Invalid transitions → HTTP 400; non-party/role violations → HTTP 403. Public service page likewise requires `APPROVED`+`isActive` (`getPublicServiceBySlug`).
- UI: service detail (`/services/[slug]`) renders `BookingPanel` for `CUSTOMER` only: date input `#booking-date`, "Check availability" (same API via BFF `/api/booking/services/:id/slots`), slot buttons labelled in the availability timezone, notes `#notes`, "Submit booking request". Customer dashboard `/dashboard/customer/bookings` shows status badges + Cancel. Freelancer dashboard `/dashboard/freelancer/bookings` shows Accept/Reject for `REQUESTED`, Complete/Cancel for `ACCEPTED`. The UI renders only valid actions, so invalid transitions are not clickable (tested via authenticated same-context API request, documented as such below).

## 2. Fixture setup and local-only protection

Helper: `apps/web/e2e/booking-fixture.mjs` (modes `setup|verify|cleanup`), spec: `apps/web/e2e/workflow-booking.spec.ts`.

- Strict local gate before any write: `DATABASE_URL` from `prisma/.env` must parse as postgres with hostname exactly `localhost`, `127.0.0.1`, or `::1`, and `current_database()` must match the URL database (`skillbridge`). Remote/ambiguous/unparseable targets are refused. The URL and credentials are never printed (only `dbHost`/`dbName` classification).
- Read-only preflight first: synthetic users must have expected roles; the deterministic service slug must not exist under a different owner (collision → refuse before mutation).
- Reuses existing synthetic accounts: `e2e-customer@skillbridge.test` (CUSTOMER), `e2e-freelancer@skillbridge.test` (FREELANCER, service owner), `e2e-seller@skillbridge.test` (FREELANCER, cross-user outsider). Passwords set only for these synthetic `.test` accounts per the existing seeder convention (`E2E_TEST_PASSWORD` env or local default; never printed).
- Reuses/creates deterministic records: category `e2e-wf-category`, service slug `e2e-wf-booking-service` (`APPROVED`, active, `DIGITAL`/`REMOTE`, 1500 BDT cents, 2-day delivery) owned by the fixture freelancer — satisfying the real publication/approval requirements instead of bypassing them.
- Snapshots the freelancer's pre-existing availability into the manifest (gitignored runtime file `apps/web/e2e/.booking-fixture-manifest.json`) and **restores it exactly on cleanup**; a second setup run reuses the original snapshot rather than capturing fixture state.
- Cleanup deletes only fixture-owned records: bookings where customer = fixture customer AND service = fixture service, plus their booking notifications (`resourceType=BOOKING`). The service/category are deleted only if the fixture created them and no bookings remain. Shared synthetic users are never deleted. No destructive DB cleanup; no application business rules bypassed.

Run evidence (2026-12-09): all users/category/service **reused** (`created=false`, leftovers of the Phase 15A attempt identified and adopted); prior availability snapshot = `UTC`, Sunday `09:00–11:00` — the exact root-cause configuration.

## 3. Deterministic availability evidence

Strategy (weekday-independent, no sleeps/retries): weekly rules for **all 7 days**, `09:00–17:00`, timezone `Asia/Dhaka`, slot 60 min, buffer 0; test date = Asia/Dhaka today + 7 days, computed at fixture time and handed to the spec via the manifest.

Verified before/without browser mutation, and re-verified in the spec's first test against the real API:

- `GET /api/services/7543f99a-e0dd-4cbc-8b3a-3b754c70d41e/available-slots?date=2026-12-16&timezone=Asia/Dhaka` → HTTP 200, `timezone=Asia/Dhaka`, **8 slots**.
- First slot `2026-12-16T03:00:00.000Z` → renders `2026-12-16 09:00` in Asia/Dhaka (date matches; UTC+6 conversion correct); slot is in the future; DB overlap count for `REQUESTED`/`ACCEPTED` at that window = 0.
- Test date weekday: Wednesday (a weekday with zero availability under the old Sunday-only config — proving weekday independence).
- UI discoverability: the booking panel rendered the same first slot as a `09:00 AM` button for that date and submission produced `startAt` identical to the API's first slot.

## 4. Booking lifecycle actually completed in the real browser

Single serial Playwright spec, real login UI, real API requests, Chromium (`apps/web/e2e/workflow-booking.spec.ts`):

| Step | Actor/UI | HTTP | Result |
|---|---|---|---|
| Login CUSTOMER → open `/services/e2e-wf-booking-service` | customer UI | — | "Request a booking" panel visible |
| Fill date `2026-12-16`, "Check availability" | customer UI | slots 200 (pre-verified) | first slot button `09:00 AM` visible; selected |
| Fill notes marker, "Submit booking request" | customer UI | `POST /api/booking/bookings` **201** | success alert; booking ref `2d8cdfee-1dfd-4979-b5d3-0754b03847ce`, status `REQUESTED` |
| Customer dashboard `/dashboard/customer/bookings` | customer UI | — | card shows service title, notes marker, `REQUESTED` |
| Login FREELANCER → `/dashboard/freelancer/bookings` | freelancer UI | — | same booking, customer `E2E Customer`, `REQUESTED` |
| Click "Accept" | freelancer UI | `PATCH .../accept` **200** | badge `ACCEPTED` |
| Invalid transition attempt: reject an `ACCEPTED` booking | authenticated same-context API (UI renders no Reject for `ACCEPTED`) | **400** `Cannot transition booking from ACCEPTED to REJECTED` | UI + DB unchanged (`ACCEPTED`) |
| Click "Complete" | freelancer UI | `PATCH .../complete` **200** | badge `COMPLETED` |
| Cross-user: seller freelancer views dashboard | outsider UI | — | booking absent ("No bookings yet", marker count 0) |
| Cross-user: GET booking / PATCH complete / PATCH accept | outsider same-context API | **403 / 403 / 403** | DB unchanged (`COMPLETED`) |
| Customer dashboard re-check | customer UI | — | final badge `COMPLETED` |

Screenshots captured at runtime to the gitignored Playwright output dir (`booking-requested-customer.png`, `booking-accepted-freelancer.png`, `booking-completed-freelancer.png`, `booking-completed-customer.png`); not committed.

Genuine UI note (not a gap): because the freelancer UI only renders state-valid actions, the invalid-transition denial cannot be triggered by clicking; it was exercised through the authenticated browser-context API and the absence of the Reject button was asserted. Reject-from-`REQUESTED` and cancel paths remain covered by API integration tests and were not part of this browser lifecycle.

## 5. Database persistence evidence

Direct local-DB reads (`booking-fixture.mjs verify <id>`, read-only) after every transition, all with `customerIsFixtureCustomer=true`, `freelancerIsFixtureFreelancer=true`, `startAt=2026-12-16T03:00:00.000Z`, `endAt=2026-12-16T04:00:00.000Z`, `timezone=Asia/Dhaka`:

- after create: `REQUESTED` → after accept: `ACCEPTED` → after invalid attempt: still `ACCEPTED` → after complete: `COMPLETED` → after cross-user attempts: still `COMPLETED`.

Post-run cleanup evidence (independently re-queried): `deletedBookings=1`, `deletedNotifications=2`, `serviceDeleted=false` (pre-existing record preserved), availability restored exactly to the prior snapshot (`UTC`, Sunday `09:00–11:00`), zero bookings remain for the fixture pairing. The run's booking id/status evidence above is the persistence record; the row itself is removed by the safe cleanup as designed.

## 6. Authorization and invalid-transition results

- Invalid transition (`REJECTED` from `ACCEPTED`, owning freelancer): HTTP 400, DB status unchanged.
- Cross-user (different freelancer, `e2e-seller@skillbridge.test`): dashboard shows no booking; `GET /api/bookings/:id` 403, `PATCH complete` 403, `PATCH accept` 403; DB status unchanged.
- Ownership as customer/freelancer verified in UI lists and by DB email checks at each step.

## 7. Regression

All runs local, 2026-12-09. No skipped test is reported as passed.

- **New booking spec standalone:** 2 passed, 0 failed, 0 skipped (36.4s).
- **Full Playwright suite, first attempt (default parallel workers):** 25 passed, **3 failed**, 0 skipped, 2.0m, exit 1. All 3 failures had the identical signature — customer login UI navigation timeout (20s) at t=0 when `auth.spec.ts`, `dashboard-qa.spec.ts`, and `workflow-booking.spec.ts` logged in as the same synthetic customer concurrently against cold dev servers (4 workers). Later same-account logins in the same run passed (e.g. accessibility smoke). The booking fixture's `afterAll` cleanup still restored availability (`deletedBookings=0`), so isolation held. Classified as a **test-isolation/contention issue**, not an application regression; a pairwise concurrent repro (auth + workflow customer logins, 2 workers) passed 2/2.
- **Fix:** `workers: 1` in `apps/web/playwright.config.ts` (shared seeded synthetic accounts + fixture availability mutation/restore + dev-server cold-start contention), documented in the config.
- **Full Playwright suite, serial rerun:** **28 passed, 0 failed, 0 skipped (3.7m), exit 0** — includes the new deterministic-availability test and full booking-lifecycle test (final full-suite run booking `a5ceb06a-1c9c-4995-b8da-d8510f670997`, verified `COMPLETED` in DB before safe cleanup).
- **Vitest (web):** 3 passed, 0 failed (1 file).
- **Web typecheck:** PASS (`tsc --noEmit`, exit 0).
- **Web production build:** PASS (`next build`, exit 0).
- **ESLint (changed files):** PASS (exit 0; `playwright.config.ts` is covered by the repo's pre-existing ESLint ignore pattern).

Backend code was not changed (test fixture/spec + docs + `.gitignore` only), so the API integration suite was not required to be re-run for this phase; booking lifecycle behavior at API level remains covered by `apps/api/tests/booking.integration.test.mjs`.

## 8. Safety compliance

- Local DB verified before mutation (`host=localhost`, `db=skillbridge`); no credentials/URLs/tokens printed or committed.
- Only synthetic `.test` users and the deterministic fixture service/category touched; unrelated local records (e.g. `Phase 5 Manual Test Service`) untouched.
- No real payment/checkout/refund/payout/gateway callback. No destructive cleanup (only tracked fixture bookings/notifications; availability snapshot-restored).
- Unrelated dirty/untracked files preserved (`apps/api/src/booking/booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt`).

## 9. Remaining blockers / not covered here

- Browser lifecycle for reject-from-REQUESTED and customer-cancel (UI actions exist; not exercised in this spec — API-integration covered).
- Seller/product, appointment, project/proposal, and contract browser flows from Phase 15A remain NOT RUN (unchanged).
- Other Phase 15A scope (staging, payments) unchanged.
