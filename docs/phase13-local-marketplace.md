# Phase 13 — Local Marketplace

## 1. Audit findings
- Existing entities: `SellerProfile`, `Service/ServiceCategory`, `AppointmentProviderProfile/AppointmentService`, `ProviderVerification`, `Review` (order-only), `Report` (USER/SERVICE/REVIEW only), notifications, admin audit, BFF cookie auth.
- No `LocalBusiness`/location/address/business-hours/inquiry models existed.
- `SellerProfile` and `AppointmentProviderProfile` could be linked safely via optional unique FKs (one business per profile).
- Existing `ReportTargetType` does not include business; review model is tightly coupled to completed orders. I did not weaken them.

## 2. Reused existing systems
- Auth/JWT/RBAC, Prisma, Nest module patterns, BFF HttpOnly cookie auth, AdminAuditService, Notifications DB records, dashboard shell patterns.
- Reused appointment/seller profile linkage by reference (no duplication of products/services/availability).

## 3. New schema models/enums
- Enums: `LocalBusinessStatus` (DRAFT/PENDING_REVIEW/ACTIVE/SUSPENDED/REJECTED/ARCHIVED), `LocalBusinessInquiryStatus` (OPEN/RESPONDED/CLOSED/SPAM).
- Notification enum additions: `LOCAL_BUSINESS_INQUIRY_CREATED`, `LOCAL_BUSINESS_APPROVED/REJECTED/SUSPENDED`.
- Models: `LocalBusinessCategory` (DB-backed, active/sort/parent), `LocalBusiness`, `LocalBusinessHour`, `LocalBusinessHourOverride`, `LocalBusinessInquiry`.
- `LocalBusiness` has optional unique links to `SellerProfile` and `AppointmentProviderProfile` (owner-validated).

## 4. Migrations
- `20261207120000_phase13_local_marketplace` — applied.
- `20261207121000_phase13_local_business_notifications` — applied.
- Additive only. No reset/truncate/delete.

## 5. Business lifecycle and verification
- Owner creates draft business; can submit DRAFT/REJECTED -> PENDING_REVIEW; owner can archive.
- Admin approve/reject/suspend (server-authorized, audited). Approve sets ACTIVE + verified badge; reject/suspend do not auto-grant verification.
- Public discovery/detail returns only ACTIVE businesses.

## 6. Location/geospatial implementation
- Bangladesh-first fields: country/division/district/upazila/area/postalCode; lat/lng optional.
- Search filters: q/category slug/division/district/upazila/area; pagination.
- Optional proximity: lat/lng/radiusKm (max 100km) validated; DB-side bounding box + Haversine SQL filter (no PostGIS dependency). No exact customer location exposed.

## 7. Business-hours/timezone strategy
- DB-backed weekly hours and date overrides (holiday/closure). IANA timezone stored/validated.
- Minimal API for upsert/list/override; public detail includes hours/overrides.
- Open-now/next-opening computation not claimed as fully reliable (overnight/DST edge cases documented).

## 8. Product/service/appointment integration
- Business can link owner’s `SellerProfile` and/or `AppointmentProviderProfile` (ownership checked).
- Public business detail includes active products (from linked seller profile) and active appointment services (from linked appointment provider profile).
- No duplicated product/service records; no appointment availability duplication.

## 9. Inquiry lifecycle and privacy
- Authenticated inquiry create for ACTIVE businesses only; owner cannot inquire own business.
- Simple abuse control: max 3 inquiries per sender/business/hour.
- Owner inbox list + status update (OPEN/RESPONDED/CLOSED/SPAM). Customer contact phone stored only on inquiry (not public listing).
- Notifications persisted for inquiry and moderation actions.

## 10. Admin moderation/audit
- Admin endpoints for list/approve/reject/suspend.
- AdminAuditService records moderation action in transaction (`local_business.approve/reject/suspend`).

## 11. API and BFF endpoints
- API: `GET /api/local-business-categories`, `GET /api/local-businesses`, `GET /api/local-businesses/slug/:slug`, `POST/PATCH /api/local-businesses`, `GET /api/local-businesses/me`, `POST /api/local-businesses/:id/submit|archive`, `PUT /api/local-businesses/me/hours`, `POST/DELETE /api/local-businesses/me/hours/overrides/:id`, `POST /api/local-businesses/:id/inquiries`, `GET /api/local-businesses/me/inquiries`, `PATCH /api/local-business-inquiries/:id/status`, `GET/POST /api/admin/local-businesses*`.
- BFF: public categories/list/slug; protected me/create/submit/archive/inquiry/my inquiries/admin list/moderation.

## 12. Pages implemented
- Public: `/local`, `/local/[slug]`.
- Dashboard: `/dashboard/business/profile`, `/dashboard/admin/local-businesses`.
- Nav links added.

## 13. Security checks
- Owner identity from JWT DB user; ownership enforced for update/submit/archive/hours/inquiries.
- Admin moderation role-gated and audited.
- Only ACTIVE businesses public; verified badge only by admin approval action.
- Linked seller/appointment profiles must belong to owner.
- Lat/lng/radius validated/bounded.
- No tokens in localStorage/sessionStorage.

## 14. Test evidence
- New PG integration (real Postgres isolated schema): `apps/api/tests/local-marketplace.integration.test.mjs` — **3/3 pass** (draft hidden/active public, moderation fields/ownership, inquiry creation/linkage).
- Full API unit specs: **84 pass, 0 fail** (dist suite; includes prior suites) after rebuild.
- Full PG integration suite including local marketplace: **53 pass, 0 fail**.

## 15. Known limitations
- Minimal UI; no full business editor/hours UI/inquiry inbox UI/category admin UI.
- No map UI/provider; geospatial is optional backend filter only.
- Open-now/next-opening not computed.
- Report/Review not extended to businesses (would weaken existing order-tied integrity constraints); documented as future work.
- No rate-limit middleware beyond simple per-sender/business/hour inquiry count.
- No image upload/storage validation beyond URL fields.
- No browser/Chrome E2E verification.
