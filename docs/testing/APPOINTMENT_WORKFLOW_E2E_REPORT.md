# Appointment Workflow E2E Report (Phase 15A.3)

**Date:** 2026-12-09
**Phase:** 15A.3
**Status:** PASS (browser-verified provider → booking → confirm → complete lifecycle; no payment initiated)

## 1. Schema and lifecycle findings

- `AppointmentProviderProfile`: unique `userId`/`slug`, `timezone` (default `UTC` in schema; seeded test profile is `Asia/Dhaka`), `bookingNoticeMins` (60), `maxAdvanceDays` (60), `bufferMin`, `acceptsOnline/InPerson`, `isActive`. Capability = `FREELANCER` role + active profile.
- `AppointmentService`: FKs to provider user/profile, unique `slug` (server-generated), `durationMin`, `priceMinor`, `mode` (`ONLINE|IN_PERSON|BOTH`, default ONLINE), `status` `DRAFT|ACTIVE|INACTIVE` (create → DRAFT; provider self-activate → ACTIVE; no approval step exists).
- Availability: `AppointmentAvailabilityRule` per weekday (`dayOfWeek` 0–6, `HH:MM` window, `isActive`), plus per-date overrides and blocked periods. Slots API (`GET /api/appointment-services/:id/availability?date=YYYY-MM-DD`) computes in the **profile timezone**: weekday from date components, windows from rules (or a single override), excluding past+notice slots, existing `PENDING/CONFIRMED/RESCHEDULE_REQUESTED` bookings, and blocked periods; respects `maxAdvanceDays`. Booking creation re-validates the exact slot, mode support, non-own-service, future time, and conflicts (transaction + DB exclusion error mapping).
- `AppointmentBooking`: unique `bookingNumber`, snapshots (timezone/mode/price/duration), status `PENDING|CONFIRMED|REJECTED|CANCELLED|RESCHEDULE_REQUESTED|COMPLETED|NO_SHOW`. Transitions: confirm/reject (provider; PENDING, reject also RESCHEDULE_REQUESTED), complete/no-show (provider, from CONFIRMED), cancel (either party), reschedule (+other-party accept). **No `Payment` is created by booking** — payment initiation is a separate customer action (not exercised here).

### UI defects found by this E2E and fixed (product code, minimal)
1. **Provider appointments page gated actions on `status==="REQUESTED"`** — the backend status is `PENDING`, so Confirm/Reject buttons could never render. Fixed to `PENDING` (`apps/web/src/app/dashboard/provider/appointments/page.tsx`).
2. **Customer appointments cancel used `PATCH`** while the BFF route (and backend) is `POST`-only → 405. Fixed to POST with JSON body (`apps/web/src/app/dashboard/customer/appointments/page.tsx`).
Without these fixes the confirm/complete/cancel transitions are unreachable through the UI; fixes align the UI with the existing backend/BFF contracts and were re-verified end-to-end below. No backend changes.

## 2. Fixture safety and cleanup (`apps/web/e2e/appointment-fixture.mjs`)

- Strict local gate identical to Phase 15A.1/15A.2 (parse + hostname allowlist + `current_database()` match; no secrets printed). Verified `host=localhost`, `db=skillbridge`.
- Existing synthetic accounts only: customer `e2e-customer@`, provider `e2e-provider@` (profile verified ACTIVE + `Asia/Dhaka`), other provider `e2e-both@`, unrelated `e2e-freelancer@`.
- Snapshots provider weekly rules before the run (was `[]`) and restores them **exactly** on cleanup (verified by fixture); overrides/blocked periods are counted before/after and must be unchanged. Fixture refuses to start if an override/blocked period already overlaps the deterministic test date (Dhaka today + 7 = `2026-12-16`, a Wednesday).
- Service/availability/bookings are created through the real UI/API by the spec. Cleanup removes only fixture-owned residue (fixture-title service owned by fixture provider + fixture customer bookings + their notifications) and refuses if a residue booking has a payment record or non-fixture bookings remain.

## 3. Actual browser steps completed

Spec: `apps/web/e2e/appointment.spec.ts`. Evidence run: service `9dd581ac-b38d-4f56-9edf-88870009f8ff`, booking `2a7a86b3-8105-4126-ab48-d527801efa31` / `APT-1796795746830-2YEGB` (full-suite run bookings `APT-1796795954621-VAFQ2`, `APT-1796795966643-UOJMS`).

| Step | Actor/UI | HTTP | DB/result |
|---|---|---|---|
| Provider creates draft service via form (30 min, 1500 minor) | provider UI | POST **201**, `DRAFT`; public GET **404** | not publicly visible |
| Provider sets availability in UI (7 weekday rules 09:00–17:00) | provider UI | PUT **200** "Availability saved." | rules replaced via real UI (initial-load race handled by waiting for settle) |
| Provider activates service | provider UI | POST **200** | `ACTIVE` |
| Slots precheck (real API) | public API | **200**, 16 slots, tz `Asia/Dhaka` | first `2026-12-16T03:00:00Z` = 09:00 Dhaka, label `09:00 - 09:30`, future |
| Customer discovers via `/appointments` search → detail → date → Load slots → click slot | customer UI | POST `/api/appointments` **201** | `PENDING`, snapshots correct; slot button disappears after reload |
| Duplicate same-slot booking (API, customer ctx) | API | **409** | still 1 pairing booking |
| Past slot / outside-window (08:00 Dhaka) / invalid payload | API | **400 / 409 / 400** | unchanged |
| Provider own-service booking attempt | API provider ctx | **400** | unchanged |
| Customer creates appointment service | API customer ctx | **404** (`Appointment provider profile not found`) | denied at capability layer; no service created |
| Customer dashboard shows booking | customer UI | — | `PENDING` + booking number |
| Provider dashboard → Confirm (fixed UI gate) | provider UI | POST **200** | `CONFIRMED` + `confirmedAt` |
| Reject from CONFIRMED (invalid transition) | API provider ctx (UI renders no Reject then) | **409** | still `CONFIRMED` |
| Provider Complete | provider UI | POST **200** | `COMPLETED` + `completedAt`, paymentCount 0 |
| Second booking (09:30 slot) → customer Cancel via UI (fixed POST; dialog accepted) | customer UI | POST **200** | `CANCELLED` + `cancelledAt`; customer confirm attempt **403** before cancel |
| Other provider GET/confirm; unrelated GET; unauthenticated GET | API | **403 / 403 / 403 / 401** | unchanged (`COMPLETED`/`CANCELLED`) |

## 4. Persistence and cleanup evidence

DB reads after every transition (status, timestamps, ownership emails, `timezoneSnapshot=Asia/Dhaka`, price snapshot, `paymentCount=0` at all times). Fixture cleanup evidence: removed 1 service, 2 bookings, 7 notifications; availability rules restored to the exact prior snapshot (`[]`); overrides/blocked counts unchanged; 0 fixture services/bookings remain. Independent re-query after the full suite: provider rules `[]`, 0 appointment services/bookings for all synthetic users.

## 5. Regression counts (2026-12-09)

- Appointment spec standalone: **2 passed, 0 failed, 0 skipped** (initial failures were test-side: availability load race, Activate/Deactivate accessible-name collision, BFF path for the negative create check — all fixed in the spec and rerun green).
- Full Playwright suite: **34 passed, 0 failed, 0 skipped (5.6m)**.
- Vitest 3/3 · web typecheck PASS · web production build PASS · ESLint changed files PASS. API integration not run (no backend files changed; fixes are web UI).

## 6. Payment boundary

No payment initiation, checkout, gateway call, callback, or paid record: booking creation creates no `Payment` (verified `paymentCount=0` at every DB check), the customer appointments page's pay action was never invoked (and its `ACCEPTED` gate never matches backend `CONFIRMED`, so no pay button renders — noted, not relied upon).

## 7. Remaining gaps

- Customer appointment page gates its Pay button on `ACCEPTED` (backend: `CONFIRMED`) — pay button never renders; payment flow itself is out of scope.
- Reschedule / reschedule-accept / reject / no-show UI paths were not exercised in this spec (provider Reject button exists post-fix for PENDING; reschedule has no customer/provider dashboard UI discovered). Backend transitions remain covered by API integration tests.
- Provider availability page initial-load overwrite race (stale default row) is worked around in-test by waiting for settle; no product fix made there.
