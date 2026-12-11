# Phase 4 — Reviews, Trust, Verification & Location Report

**Status:** Implemented and verified on **staging only**. **No production deployment** — production database/configuration/code untouched, pending separate approval.
**Branch:** `feat/phase4-trust-location` (from production `main` `1d1e26d`). **Staging API:** Render `skillbridge-staging` deploy of `406ca6c`. **Staging frontend:** Vercel `skillbridge-6sal` deployments (final: `skillbridge-6sal-cjwz9obrm-rafat-dots-projects.vercel.app` → https://skillbridge-6sal.vercel.app).

## What shipped (commits)

| Commit | Scope |
|---|---|
| `fe38dbb` | REV-01 product-order review source + REV-02 verified-transaction badges/source kinds (migration `20261211120000_phase4_product_order_reviews`) |
| `78251fd` | VER-01 applicant stepper, per-type status, NEEDS_INFORMATION prefill/resubmit, locked pending/approved states, richer history, admin transition-aware buttons |
| `e4325c3` | LOC-02 favorites (migration `20261211130000_phase4_favorites`): toggle/list/remove, visibility-gated targets, saved-items page, card/detail hearts, dashboard nav |
| `bd6cd23` | LOC-01 service coverage areas (migration `20261211140000_phase4_service_areas`): `ServiceArea` model for marketplace + appointment services, backfill from legacy `locationCity`, area search filters (city/district/radius), booking coverage validation with legacy fail-open fallback, customer location snapshots, editors + booking inputs |
| `13a36b0` | Phase 4 integration suite (8 tests) + expose `areas` in marketplace API responses (mapper/DTO — frontend detail/editor depend on it) |
| `406ca6c` | Lint-clean test/DTO/schema type imports |
| `dd540b3` | Coverage cards only render for on-site/in-person services (found in staging browser pass) |

## Task evidence

### REV-01 — Product reviews
- Order-level `productOrderId` source mirroring booking/order precedent; migration extends the exactly-one-source CHECK to three sources.
- Eligibility: DELIVERED product order, participant-only, duplicate prevention (409), seller aggregate includes product reviews; product-page list joins through order items and is labelled by order number.
- Integration: create OK (`sourceKind=PRODUCT_ORDER`, reviewer/reviewee trusted from order), duplicate 409, non-owner 403, PAID-only 409, two-source 400, seller-role 403, `/reviews/product/:id` contains it with order number.

### REV-02 — Verified-transaction badges
- Badge means eligibility-gated completed/delivered transaction (source presence), **not** paid status — copy/code do not claim payment state.
- Every review payload carries `sourceKind` (`ORDER`/`BOOKING`/`PRODUCT_ORDER`) + `verifiedTransaction: true`; provider aggregate includes all kinds (integration: 2 reviews, avg 4.5, kinds BOOKING+PRODUCT_ORDER).

### VER-01 — Verification workflow completion
- Applicant: stepper (Submitted → Under review → Decision), per-type status, NEEDS_INFORMATION prefill + resubmit (same row, back to PENDING, note/reason cleared), locked while PENDING/APPROVED.
- Backend rules pre-existed and were integration-proven end-to-end: note/reason required for REJECTED/NEEDS_INFORMATION (400 without), duplicate-active 409, outsider read 403.
- Browser (staging): submitted application via UI → "Application submitted" + Current status PENDING + stepper + locked guidance rendered.

### LOC-02 — Favorites / saved items
- Polymorphic `Favorite` (SERVICE/PRODUCT/APPOINTMENT_SERVICE/PROVIDER/LOCAL_BUSINESS), unique per user+type+target; service-layer visibility checks (only currently-public targets listed/reachable: APPROVED+active service, ACTIVE/OUT_OF_STOCK product, ACTIVE appointment service, ACTIVE business); self-favoriting rejected (400).
- Shared `FavoriteButton` (icon on cards, labelled on details) with per-type page-load cache; 401 → login redirect with `next`; saved-items page grouped by type with remove; dashboard nav "Saved Items" (all roles).
- Integration covers all five types, toggle on/off, self/invisible rejections, per-user isolation, unpublish filtering, DELETE remove, unauthenticated 401.
- Browser (staging): fresh customer saved TEST15F Service Echo from detail (`aria-pressed=true`, "Saved") → listed on Saved Items → Remove → empty state returned; logged-out visit redirects to `/login?next=/dashboard/customer/favorites`; dashboard nav contains Saved Items.

### LOC-01 — Location coverage & service areas
- `ServiceArea` rows (city/district/division/country/label/lat/lng/radiusKm) attached to marketplace `Service` and `AppointmentService`; migration backfills one area per service with a legacy `locationCity` (city+country only; prose notes deliberately not parsed — verified on staging: both TEST15F fixtures gained 1 backfilled area).
- Search: city matches legacy text **or** area city; district equals area district (case-insensitive); lat/lng/radiusKm radius search over coordinate areas (bounding-box + haversine SQL, radius clamped 1–100 km, pair required → 400). Frontend: District input + "Near me" (browser geolocation, radius select, coordinates matched only — never stored, not sent to booking persistence).
- Booking coverage (`evaluateCoverage`): structured areas → customer location required, any area match (city/district equals or within radius, default 25 km) allows; legacy city only → contains-match decides, coords-only customers pass; no areas/no legacy label → fail-open (notes-only legacy listings keep working). Enforced for ONSITE marketplace bookings and IN_PERSON appointment bookings; customer city/district snapshotted on both booking models.
- Editors: service form area repeater (add/remove up to 20, paired-coordinate/radius validation mirror in Zod) and appointment-service form repeater (same validation client-side). Booking panels show customer city/district + "Use my location" only when relevant (on-site / in-person), with client-side guard only where the backend would require location (structured areas or legacy city/label).
- Integration covers: search match/exclusion/pairing, API create with areas-only on-site service + approve + public detail, marketplace booking allow/block (no-location, outside city, partial coords, far coords, coords-in-radius, legacy fallback, remote untouched), appointment in-person allow/block + snapshot + online untouched.
- Browser (staging): freelancer created "Phase4 Onsite Repair Service" (PHYSICAL/ONSITE) with a Dhaka/Mirpur coordinate area through the form repeater → PENDING APPROVAL; API read-back shows the exact persisted area. City filter (Dhaka → 2 results) and district filter (Mirpur → empty state) work from URL-synced state; 390px: zero horizontal overflow on services, detail, favorites, and new-service pages.

## Verification (executed evidence)

- **Unit:** 189/189 (`node --test` over all 28 `*.unit.spec.ts`, incl. new favorites 6, location util 8, reviews additions).
- **Integration:** full runner **29/29 suites pass**, including new `phase4-workflows` (8 tests) — isolated scratch schemas, built `dist`.
- **Typecheck/lint/build:** API + web `tsc` clean; ESLint clean on all Phase 4 files (pre-existing integration-test lint errors in older suites unchanged); web vitest 3/3; API `nest build` + web `next build` succeed.
- **Staging probes:** API `/health` 200; provider-status unchanged (`stripe`, `testMode=true`, `platformFeeBps=200`); `/api/services?district=…` 200; `/api/favorites` unauthenticated 401. Production `/health` 200 — **production untouched** (no deploy, config, or DB change by this phase).

## Browser limitations (honest gaps)

1. **On-site booking blocked-path not clicked in browser:** staging has no APPROVED on-site service (only two REMOTE TEST15F fixtures), and the newly created on-site service awaits admin approval (see 3). The allow/block matrix is integration-proven over real HTTP+DB.
2. **"Use my location" not click-proven:** browser geolocation emulation times out in this harness (CDP extension driver); the radius-match path is integration-proven and the button/permission-denied error path is code-reviewed. URL-param wiring (city/district) was browser-proven.
3. **Admin verification/service approval not clicked:** the previously reset staging-admin password was clipboard-only and cleared; repeating the temporary staging reset (Phase-15F pattern) would be required for an admin click-through. Admin transitions are integration-proven with a scratch-schema admin token. The stray PENDING synthetic records on staging (one verification application, one on-site service) are tagged `Phase4 …` and can be actioned in that future pass.
4. **REV-01 buy→deliver→review not clicked end-to-end in browser:** no delivered synthetic product order exists for the fresh accounts; the full lifecycle is integration-proven. The review-create UI on delivered orders shipped in `fe38dbb` (prior phase work).

## Policy preservation

- No payment policy changed: 2%/200 BPS payee fee, BDT-only, 7-day hold, BDT 500 payout minimum, 30-min expiry, manual payouts/refunds, no live payments. TEST/real separation untouched.
- No secrets in code or docs; staging synthetic account passwords were session-only synthetic values.
- Pre-existing dirty file `apps/api/src/booking/booking.service.unit.spec.ts` (test-date bump) and untracked `docs/demo-video/`, `docs/deployment/`, `tmp-routes.txt` preserved untouched (the demo-video tree is why Vercel deploys used a temporary `.vercelignore`).

**Stopped before merge/production approval, per instructions.** Next step on approval: merge `feat/phase4-trust-location` to `main` (merge commit required — main has not advanced during this phase, so fast-forward may apply; verify at merge time), which auto-deploys production API (migrations `…120000`, `…130000`, `…140000` apply on deploy; backfill is idempotent) and frontend. No production env changes are needed for Phase 4.
