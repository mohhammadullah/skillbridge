# Phase 12 — Appointment Marketplace

## 1. Audit findings (actual code/schema)
- Existing Phase 5 booking exists (`Booking`, `FreelancerAvailability`, `FreelancerAvailabilityException`, `BookingService/Controller`, BFF routes, web booking pages). It is service/freelancer booking specific and tied to existing booking lifecycle; it was **not rebuilt**.
- Existing roles: `CUSTOMER|FREELANCER|ADMIN`. No appointment/seller-specific global role required.
- Existing contract Order payment (Phase 8) is coupled to `Order.orderId` (unique). ProductOrder is separate. No safe appointment-payment relation exists.
- Existing notifications are persisted DB records + realtime hint; booking notification types exist but no appointment-specific types existed.
- BFF uses HttpOnly cookie auth via `authorizedBackendFetch`/`withMaybeRefreshedCookies`.
- DB supports PostgreSQL extensions/migrations (btree_gist already used by booking overlap constraint).

## 2. Reused functionality
- Reused auth/JWT/RBAC guards, Prisma, Nest module patterns, Notifications DB model, BFF cookie auth, dashboard shell patterns, existing booking/project/product/contract/payment flows untouched.
- Did not modify Phase 5 booking logic except a date-sensitive unit test fixture update (future dates) to keep existing suite green on current date.

## 3. New DB models/enums
- Enums: `AppointmentMode`, `AppointmentServiceStatus`, `AppointmentBookingStatus`; added notification enum values `APPOINTMENT_BOOKED/CONFIRMED/REJECTED/CANCELLED/RESCHEDULE_REQUESTED/RESCHEDULE_ACCEPTED/COMPLETED/NO_SHOW`.
- Models: `AppointmentProviderProfile`, `AppointmentService`, `AppointmentAvailabilityRule`, `AppointmentAvailabilityOverride`, `AppointmentBlockedPeriod`, `AppointmentBooking`.
- AppointmentBooking stores snapshots: start/end UTC, timezone, mode, location/meeting instructions, price minor units, currency, duration.

## 4. Migrations
- `20261207110000_phase12_appointment_marketplace` — applied. Creates appointment tables/enums and adds DB overlap guard:
  - `CREATE EXTENSION IF NOT EXISTS btree_gist;`
  - exclusion constraint `appointment_bookings_no_overlap` on `providerUserId` + `tstzrange(startAt,endAt,'[)')` for statuses `PENDING/CONFIRMED/RESCHEDULE_REQUESTED`.
- `20261207111000_phase12_appointment_notifications` — applied. Adds appointment notification enum values.
- Additive only. No reset/truncate/delete.

## 5. Availability and timezone strategy
- Provider timezone stored as IANA name (`Intl` validated). Weekly rules + date overrides + blocked periods.
- Slots generated per service date from provider rules/override, service duration, provider buffer, booking notice, max advance window, blocked periods, and existing active appointments.
- Local provider day/time converted to UTC via `Intl.DateTimeFormat` parts + iterative UTC adjustment (no external tz dependency). Timestamps stored as UTC (`timestamptz`).
- Public availability endpoint returns only slot times (no customer data).

## 6. Concurrency protection and evidence
- DB exclusion constraint prevents overlapping active provider appointments (`PENDING/CONFIRMED/RESCHEDULE_REQUESTED`).
- Booking service also revalidates availability and checks conflicts in transaction; DB constraint is final guard.
- Evidence: `apps/api/tests/appointment-booking.integration.test.mjs` (real PostgreSQL isolated schema) proves overlapping insert is rejected and cancelled slot frees range. **3/3 pass**.

## 7. Appointment lifecycle and policies
- Lifecycle: `PENDING -> CONFIRMED/REJECTED/CANCELLED/RESCHEDULE_REQUESTED`; `CONFIRMED -> COMPLETED/NO_SHOW/CANCELLED/RESCHEDULE_REQUESTED`; `RESCHEDULE_REQUESTED -> CONFIRMED (accept)/REJECTED/CANCELLED`.
- Server-side role/participant checks: provider confirms/rejects/completes/no-show; participants can cancel; reschedule requires availability revalidation and conflict check; requester cannot accept own reschedule.
- No fake payment. No PAID state. Payment remains unavailable until safe Phase 8+ appointment payment integration.

## 8. API endpoints
- Provider: `POST /api/appointment-providers/register`, `GET/PATCH /api/appointment-providers/me`.
- Services: `POST /api/appointment-services`, `GET /api/appointment-services/me`, `GET /api/appointment-services`, `GET /api/appointment-services/:id`, `PATCH /api/appointment-services/:id`, `POST /api/appointment-services/:id/activate|deactivate`.
- Availability: `GET /api/appointment-services/:id/availability?date=YYYY-MM-DD`, `GET/PUT /api/appointment-providers/me/availability`, `POST /api/appointment-providers/me/availability/overrides`, `POST /api/appointment-providers/me/blocked-periods` (delete endpoints also implemented in service/controller; minimal BFF not added for deletes).
- Appointments: `POST /api/appointments`, `GET /api/appointments/me?role=customer|provider`, `GET /api/appointment-providers/me/appointments`, `GET /api/appointments/:id`, `POST /api/appointments/:id/confirm|reject|cancel|reschedule|reschedule/accept|complete|no-show`.

## 9. BFF routes and pages
- BFF routes under `apps/web/src/app/api/appointment-*` and `appointments/*` using HttpOnly cookie auth.
- Public pages: `/appointments`, `/appointments/[serviceId]` (slot selection + booking).
- Dashboard pages: `/dashboard/customer/appointments`, `/dashboard/provider/appointment-services`, `/dashboard/provider/availability`, `/dashboard/provider/appointments`.
- Dashboard nav updated.

## 10. Security checks
- Identity from JWT DB user; no client provider/customer/price/duration trust.
- Provider ownership checks for profile/services/availability/blocked periods/overrides.
- Appointment detail access limited to customer/provider participants.
- Booking recalculates duration/price snapshot from DB and validates slot availability.
- DB exclusion constraint prevents double booking race.
- No tokens stored in browser storage by new code.

## 11. Test evidence
- New PG integration (real Postgres isolated schema): `apps/api/tests/appointment-booking.integration.test.mjs` — **3/3 pass**.
- Full API unit suite: **87 pass, 0 fail** (dist unit specs). One existing date-sensitive booking unit test fixture updated to future dates.
- Full PG integration suite (booking, contract-order, chat-notifications, payment, review, report, dispute, provider-verification, admin-audit, project-proposal, product-commerce, appointment-booking): **50 pass, 0 fail**.

## 12. Known limitations
- Minimal functional UI (no Phase 15 redesign). No dedicated reschedule-accept UI, no override/blocked-period management UI, no provider profile edit page.
- Slot generation uses iterative timezone conversion (adequate for common cases) but not a full timezone library; DST edge cases should get dedicated tests before production.
- No appointment reminders (no scheduler/worker).
- No appointment payments/refunds; Phase 8 payment remains contract-order only.
- No admin moderation for appointment providers/services.
- Delete BFF routes for overrides/blocked periods not added (API supports).
- No browser/Chrome E2E verification performed.

## 13. Manual browser verification checklist
- Register provider profile (timezone Asia/Dhaka) and create/activate appointment service.
- Set weekly availability; load slots for a date.
- As customer, book available slot; verify provider sees pending appointment.
- Provider confirms/completes; customer cancels flow on separate booking.
- Attempt double-book same slot (expect conflict).
- Verify no tokens in localStorage/sessionStorage.
- Not performed in this environment.
