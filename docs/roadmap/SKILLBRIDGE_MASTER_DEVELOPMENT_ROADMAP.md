# SkillBridge — Master Development Roadmap

**Status:** Single source of truth for future development (supersedes `docs/agent-progress/MASTER-PRODUCTION-ROADMAP.md` and `docs/product/GAP_ANALYSIS_AND_ROADMAP.md`, which predate the production E2E audit and are retained as history).
**Baseline evidence:** `docs/final/MAIN_WEBSITE_COMPLETE_USER_WORKFLOW_E2E_REPORT.md` (main-website browser audit, 2026-12-10), production fix commit `46ce760`, audit-report commit `362c771`, plus the payment/finance reports in `docs/final/`, `docs/payments/`, and `docs/product/PAYMENT_AND_FINANCE_SPEC.md`.
**Platform today:** main `362c771` · 79 frontend pages · 181 BFF routes · 59 Prisma models · 19 API unit-spec files + 25 integration suites in `apps/api/tests/`.

---

## Executive summary

SkillBridge is a working full-stack marketplace (services/bookings, products/cart/orders, appointments, projects/proposals/contracts/orders, chat/notifications, reviews/reports/disputes, Stripe payments in test mode, payouts/reconciliation, admin moderation) that has now been exercised end-to-end in a real browser on the production website with the owner's Customer, Freelancer and Admin accounts. Every core revenue-adjacent loop works: discover → book/order → communicate → pay (Stripe test) → fulfill → complete → review, for both owner-account chains and synthetic demo chains.

What remains is **depth and polish, not foundations**: one P0 reliability defect (session refresh race), three placeholder detail pages with working backends behind them, a few backend-only capabilities with no UI (booking chat, product-order cancel, reschedule, local-business hours/inquiries, provider overrides), missing profile editing and product reviews, and the entire trust/discovery layer (public freelancer profiles, favorites, location coverage, image uploads, SEO). AI features are planned last, on top of grounded marketplace data, behind cost/safety controls.

**Recommended first implementation phase: Phase 1 — Authentication, Security & Reliability** (session race fix first). It is the only P0, it blocks trustworthy long-session testing of everything else, and its fix (grace-window rotation + client single-flight) is small and well-understood.

Approved business policies preserved throughout this roadmap (do not change without a separate decision record): **2% fee on the earning party only · BDT-only payments/payouts · 7-calendar-day earnings hold · BDT 500 payout minimum · 30-minute payment expiry · manual payout/refund handling · live payments disabled until a separate approval gate · test-mode records (`isTestMode`) never enter real balances/reporting.**

## Current verified platform status (baseline, 2026-12-10)

### Customer — verified on main website
Registration, login/logout, session persistence (modulo B9/Auth-01), read-only profile, service search/detail/slots, booking create/duplicate-block/cancel/reject-tracking, payment (Pay Now → Stripe test → PAID/decline), product browse/cart/checkout/pay, appointments book/cancel/pay, project publish, proposal accept, contract accept, order start/submit/revision/accept-complete, messaging, notifications mark-read, reviews (+duplicate block), reports, disputes (create + eligibility rejection), refund requests, payments history with TEST badges.

### Freelancer — verified on main website
Service create/edit/resubmit + moderation cycle, bookings accept/reject/complete, weekly availability + exceptions (add; delete UI added & verified), seller activation state, product create/publish, order fulfillment Processing→Shipped→Delivered, appointment service activation + provider availability, appointment confirm/pay/complete, proposals submit/list, contracts (manual draft/send/accept), orders start/submit/revision, earnings separation + payout guardrails, provider verification submit, two-way messaging.

### Admin — verified on main website
Overview (real counts), service moderation, category counts/create/guarded-delete, dispute queue transitions, refund queue reject, report dismiss, review hide/restore, local-business approval, payments summary with test separation, reconciliation run (0 findings), audit-log attribution, access-denied for non-admins, logged-out redirect.

### Automated baseline
53/53 API unit tests in the payment/payout/marketplace suites run during the audit (19 spec files exist repo-wide), 25 integration suites in `apps/api/tests/`, API+web typecheck/lint/builds green at `46ce760`. Responsive: no horizontal overflow at 1440/1366/768/390/360; mobile drawer verified.

## Completed capabilities (do not rebuild)

Auth (register/login/refresh rotation with theft detection, logout), RBAC + ownership checks, marketplace services with moderation lifecycle, availability/slots with conflict prevention, bookings lifecycle, cart/checkout/product orders with stock restore on expiry, appointment providers/services/availability/bookings, projects/proposals/contracts/orders with revision loop, chat (REST + socket.io ticket flow) + notifications, reviews (order/booking sources) with duplicate prevention, reports, disputes with guarded transitions, refunds (request + manual admin completion), chargebacks (manual record/resolve), payouts with hold/freeze/minimum rules, Stripe + SSLCommerz provider abstraction (BDT-only, webhook-signature settlement, idempotency, expiry sweep endpoint), test/real money separation (`isTestMode`), reconciliation with findings workflow, admin audit logging (transactional with mutations), local businesses + inquiries + team invites.

## Remaining issues — classification of the 8 audited gaps (re-checked in code 2026-12-10)

| # | Gap | Classification | Evidence |
|---|---|---|---|
| 1 | Session refresh-token race | **Still present (P0)** | `apps/web/src/lib/auth/server.ts:184-233` — no single-flight; every BFF 401 clears cookies. `apps/api/src/auth/auth.service.ts:99-131` — presenting a revoked (rotated) refresh token revokes **all** user tokens (theft detection). Concurrent calls after 15-min access expiry → first rotates, rest present revoked token → mass revoke → forced logout. Reproduced twice in audit. |
| 2 | Seller product detail/edit | **Still missing (UI placeholder)** | `apps/web/src/app/dashboard/seller/products/[productId]/page.tsx` (7-line placeholder). Backend `PATCH seller/products/:id` + BFF exist; list page has Publish/Archive only. |
| 3 | Seller order detail | **Still missing (UI placeholder)** | `apps/web/src/app/dashboard/seller/orders/[orderId]/page.tsx` placeholder; list-page status buttons work (verified). |
| 4 | Freelancer proposal detail | **Still missing (UI placeholder)** | `apps/web/src/app/dashboard/freelancer/proposals/[proposalId]/page.tsx` placeholder; list works. |
| 5 | Booking-start chat | **Partially implemented** | Backend `POST conversations/booking/:bookingId` exists (`apps/api/src/chat/chat.controller.ts:42`); no web BFF route and no button on booking cards (verified by search). Order-chat works. |
| 6 | Product-order cancellation (customer UI) | **Partially implemented** | Backend `POST product-orders/:id/cancel` exists (commerce controller, inventory-verified); customer list/detail pages have no cancel button. |
| 7 | Product reviews | **Missing** | `apps/api/src/reviews` has no product-order source (grep: no `productOrder`); Review model sources are order/booking only; no product-review UI. |
| 8 | Profile editing | **Missing** | `apps/web/src/app/dashboard/profile` is read-only by design; `auth.controller.ts` has no PATCH/profile endpoint. |

Additional documented gaps from the audit (all re-confirmed by inventory searches): appointment reschedule UI absent (backend exists), local-business hours + inquiry-status management UI absent, provider availability overrides/blocked-periods UI absent, appointment-service edit UI absent (create/activate/deactivate only), admin expire-stale sweep has no UI, risk-held (SSLCommerz) payments have no release path, dispute queue offers invalid transitions (backend guards correctly), admin overview doesn't render the test breakdown yet, image upload/storage not configured anywhere (URL-only), no email channel (in-app notifications only), no error-tracking/monitoring integration found in API source.

## Critical risks

1. **Session race (AUTH-01)** — long-session users get logged out mid-task; also destroys in-flight form state. Highest user-impact defect remaining.
2. **Live-payment enablement drift** — production runs Stripe *test* mode by configuration (env keys). Enabling live later is one env change away; the gate must be procedural (separate approval + key rotation + `STRIPE_ALLOW_LIVE` decision), never incidental. `isTestMode` separation exists and must be regression-tested at that gate.
3. **Placeholder pages reachable from lists** — seller product/order and proposal detail routes render "not available" dead ends; users following links (or bookmarks) hit walls mid-workflow.
4. **Silent-failure surface** — backend-only capabilities (booking chat, product cancel, reschedule) fail by absence: users cannot discover them, support cannot explain them.
5. **No monitoring/backup evidence in repo** — no error-tracking integration, no documented restore drill (see `docs/deployment/` untracked guide + `PRODUCTION_RELEASE_READINESS.md` for launch-era notes; operational verification still owed).
6. **Catalog thinness on prod** — public products/projects/appointments/local catalogs were empty at audit time; discovery/SEO value depends on seeded-real supply, which is an operations/content problem, not just code.

## Prioritized phases

Task fields per item: **Status** · **Evidence** · **Problem** → **Solution (FE:** frontend / **BE:** backend / **DB:** database) · **Deps** · **Risk** · **Test/Acceptance** · **Size** (S ≤1d, M 2–4d, L 1–2w, XL ≥3w, single-dev estimates).

### Phase 1 — Authentication, Session Reliability & Security Hardening (do first)

**AUTH-01 · P0 · Fixed and deployed to production 2026-12-10** — Refresh-token rotation grace + client single-flight. Implemented in `2bccf6b`: family-scoped rotation with 60s previous-token grace (`replacedByHash` chain, bounded hops, family-only theft revocation), frontend single-flight refresh + one network retry returning 502 instead of clearing the session. Deployed via Neon-snapshot-first build-append migration sequence (`docs/phase-reports/PHASE_1_PRODUCTION_READINESS_REVIEW.md`); prod auth burst/two-tab/logout/re-login verified, reconciliation 0 findings. Evidence: `docs/phase-reports/PHASE_1_AUTH_SECURITY_RELIABILITY_REPORT.md`.
Evidence: `auth.service.ts:99-131` (reuse→revoke-all), `lib/auth/server.ts:184-233` (no dedupe; BFF routes clear cookies on 401).
Problem: parallel BFF calls after access expiry race rotation; losers present revoked tokens → mass revoke → forced logout mid-task (hit twice in audit, incl. losing a proposal submission).
Solution — BE: token families (`familyId` on RefreshToken), retain previous-token hash + `rotatedAt`; presenting the *previous* token within a 60s grace (and same family, not logout-revoked) issues a fresh pair without theft-revoke; presenting older/replayed tokens still triggers theft response. FE: module-level single-flight refresh promise in `authorizedBackendFetch`; stop clearing cookies on transient refresh failures (clear only on definitive invalid-refresh from a non-raced call). DB: additive columns `familyId`, `previousTokenHash`, `rotatedAt` (+index), backfill existing rows as their own families.
Deps: none. Risk: auth-sensitive — grace window must not weaken theft detection (family-scoped, short, single-use previous token). Test: unit (grace accept, replay-after-grace revoke-all, logout-revoked never graced), integration (10 concurrent expired-access BFF calls → exactly one rotation, all succeed), browser E2E (idle >15min → next action succeeds without re-login). Acceptance: concurrent-refresh storm test passes; two browser tabs don't log each other out. **Size: M.**

**SEC-01 · P1 · Partially implemented** — Authorization/IDOR regression pack.
Evidence: 25 integration suites exist (`apps/api/tests/authorization-idor`, `http-authorization`, per-domain suites) but were not re-run in the final audit; several endpoints rely on service-layer checks (no `@Roles`).
Problem: guard coverage is broad but unevenly evidenced; new endpoints (booking chat BFF, cart controls) must not regress ownership.
Solution — BE: add a route-inventory test asserting every mutating endpoint has explicit role/ownership. FE: none. DB: none. Deps: AUTH-01 (touching auth fetch). Risk: low. Test: full integration suite green in CI; new-route checklist in PR template. Acceptance: suite runs in CI on every PR to main. **Size: S–M.**

**SEC-02 · P1 · Missing (ops)** — Structured logging, error tracking, uptime alerting.
Evidence: `WIN` grep found no Sentry/monitoring in API; platform logs only.
Problem: production incidents (like B1 crash) are discovered by users, not alerts.
Solution — BE: integrate Sentry (or equivalent) server+web with secret-scrubbing; health/ready probes already exist (`/health`, `/health/ready`) — wire external uptime checks + alert thresholds. DB: none. Deps: none. Risk: PII scrubbing in breadcrumbs. Test: forced test error appears in tracker with scrubbed payload. Acceptance: tracker receiving events on staging+prod; alert fires on synthetic failure. **Size: M.**

**SEC-03 · P1 · Missing (ops)** — Backup/restore drill + runbook.
Evidence: `PRODUCTION_RELEASE_READINESS.md` covers deploy/rollback; no restore-drill record found.
Problem: additive migrations append-only; a bad deploy/migration has no rehearsed recovery beyond platform rollback.
Solution: documented pg_dump/restore drill on staging (restore into scratch DB, run reconciliation + smoke), RPO/RTO statement, quarterly cadence. DB: none (process). Deps: none. Risk: low (staging). Acceptance: drill report with timings committed to `docs/roadmap/` follow-ups. **Size: S.**

**SEC-04 · P2 · Partially implemented** — Rate-limit + input-validation audit.
Evidence: web BFF auth routes rate-limit login/register (`lib/rate-limit`); API-wide limits not inventoried.
Problem: inconsistent throttling (chat sends, proposal submits, searches) risks abuse/cost on free tiers.
Solution — BE: per-route throttle inventory + limits on expensive/public endpoints (search, slots, inquiries, chat send); FE: surface 429s with retry guidance (many pages already show API messages). DB: none. Deps: SEC-01 inventory. Risk: over-throttling harming legit use — start in observe/log mode. Test: load-ish script on staging; 429 behavior browser-verified. Acceptance: documented limit table + tests. **Size: M.**

**FIN-01 · P1 · Partially implemented** — Financial regression pack + live-enablement gate checklist.
Evidence: payment suites 36/36 in audit batch; `isTestMode` separation verified live; policies in `docs/product/PAYMENT_AND_FINANCE_SPEC.md`.
Problem: separation and fee/hold/expiry rules are correct today but only protected by unit tests + audits, not a gate.
Solution — BE: a single `finance-regression` CI job (payments+payouts+reconciliation+marketplace suites) required on main; a written Live Enablement Gate (key rotation, allow-live decision, dual-control approval, full E2E repeat). FE: none. DB: none. Deps: SEC-01. Risk: none (process). Acceptance: CI gate on; gate checklist signed in a decision record before any live key exists. **Size: S.**

### Phase 2 — Complete the Core Marketplace Loops (placeholders & backend-only gaps)

**SELL-01 · P1 · Implemented (deployed to production 2026-12-10)** — Seller product detail/edit page.
Evidence: placeholder at `dashboard/seller/products/[productId]/page.tsx`; backend `PATCH seller/products/:id` + publish/archive exist; list verified.
Problem: sellers cannot correct price/stock/title/images after creation except by luck (list buttons only).
Solution — FE: real detail/edit page (load via BFF GET seller product — add if missing; form mirrors create; stock/price editing with validation; image URL list). BE: verify PATCH ownership + audit. DB: none. Deps: none. Risk: low. Test: browser create→edit price/stock→public detail reflects; IDOR check (other seller 403/404). Acceptance: edit persists and appears on public product page. **Size: M.**

**SELL-02 · P1 · Implemented (deployed to production 2026-12-10)** — Seller order detail page.
Evidence: placeholder at `dashboard/seller/orders/[orderId]/page.tsx`; list fulfillment verified.
Problem: sellers can't see line items/addresses/tracking context for an order.
Solution — FE: detail page (items, buyer, shipping address, status actions with confirm for cancel). BE: GET seller order detail endpoint if BFF missing (list endpoint exists). DB: none. Deps: SELL-01 page patterns. Risk: PII (address) — owner-only. Test: browser fulfill from detail; other-seller IDOR negative. Acceptance: detail matches list actions; address visible only to seller+buyer+admin. **Size: M.**

**CUST-01 · P1 · Implemented (deployed to production 2026-12-10)** — Product-order cancellation (customer UI).
Evidence: backend cancel endpoint exists; customer list/detail have no cancel button (verified).
Problem: customers who placed an order (paid or pending) cannot cancel from UI; paid-order cancel/refund interplay undefined in UI.
Solution — FE: Cancel button on list+detail gated by backend-eligible states with confirm dialog + resulting status refresh. BE: verify state machine (PENDING_PAYMENT cancel restores stock; PAID cancel → refund-request guidance, not silent reversal). DB: none expected. Deps: none. Risk: stock double-restore — rely on existing transactional guards + tests. Test: browser cancel pending order (stock restored), cancel attempt on delivered order rejected with message. Acceptance: both paths behave per backend rules. **Size: S–M.**

**COMM-01 · P1 · Implemented (deployed to production 2026-12-10)** — Booking-start chat (BFF + buttons).
Evidence: `POST /api/chat/conversations/booking/:bookingId` (`chat.controller.ts:42`); zero web references (grep-verified).
Problem: parties to a service booking cannot message from the booking UI (only order conversations exist), despite messaging copy promising booking conversations.
Solution — FE: "Message" button on customer + freelancer booking cards/detail → POST BFF → navigate to conversation. BE: BFF route `/api/chat/conversations/booking/[bookingId]` mirroring order route; verify participant-only creation. DB: none (ConversationParticipant exists). Deps: none. Risk: low. Test: browser both roles open/send; non-party 403. Acceptance: conversation appears in both inboxes. **Size: S.**

**FREE-01 · P1 · Implemented (deployed to production 2026-12-10)** — Freelancer proposal detail page.
Evidence: placeholder at `dashboard/freelancer/proposals/[proposalId]/page.tsx`; list + withdraw exist.
Problem: freelancers cannot see full proposal/project context or withdraw from a detail view.
Solution — FE: detail page (project summary, own proposal terms, withdraw with confirm). BE: GET proposal-by-id BFF if missing (check `proposals/me` shape first). DB: none. Deps: none. Risk: low. Test: browser open from list, withdraw a test proposal, status updates. Acceptance: no placeholder route remains. **Size: S–M.**

**CUST-02 · P1 · Implemented (deployed to production 2026-12-10)** — Profile editing.
Evidence: read-only `/dashboard/profile`; no PATCH endpoint in auth controller.
Problem: users cannot fix name (or future avatar/contact fields); wrong names persist (audit account shows "ali").
Solution — BE: `PATCH /api/auth/me` (name only first; email change = separate verified flow, defer). FE: editable name field on profile page + success/error states. DB: none (User.name exists). Deps: AUTH-01 (session work touches same area). Risk: low (name-only). Test: browser edit→dashboard greeting updates; empty-name validation. Acceptance: name change persists across re-login. **Size: S.**

**APPT-01 · P2 · Implemented (deployed to production 2026-12-10)** — Customer appointment reschedule UI.
Evidence: backend reschedule/reschedule-accept endpoints exist; zero web references (grep-verified).
Problem: customers must cancel+rebook to move a session, losing the slot/thread.
Solution — FE: Reschedule button on confirmed appointments → date/slot picker → request; provider accept/reject in provider appointments. BE: BFF routes if missing; verify slot-conflict handling. DB: none expected. Deps: COMM-01 patterns. Risk: double-booking race — backend slot checks must hold. Test: browser both roles; conflict slot rejected. Acceptance: rescheduled appointment shows new time on both sides. **Size: M.**

**CUST-03 · P2 · Implemented (deployed to production 2026-12-10)** — Booking/order detail depth.
Evidence: customer bookings are list-only cards (no detail route); order detail exists; appointment list has no detail link.
Problem: long bookings/proposals lack a single contextual page (timeline, parties, actions, links to chat/payment).
Solution — FE: `/dashboard/customer/bookings/[id]` + appointment detail (reuse order-detail patterns). BE: none (GET endpoints exist). DB: none. Deps: COMM-01 (chat button lands here too). Risk: low. Test: browser open from list, actions present per state. Acceptance: every list item links to a working detail. **Size: M.**

### Phase 3 — Freelancer Business Depth

**FREE-02 · P1 · Implemented on staging (prod pending approval)** — Appointment-service edit page. Implemented in `01289a4`: BFF `PATCH /api/appointment-services/[id]` + full edit form (title/description/category/mode/duration/price/currency/location/preparation/image upload); provider-profile update button now calls the real PATCH endpoint. Snapshot pricing verified unchanged on existing bookings (integration + browser).
Evidence: provider page supports create/activate/deactivate only; backend `PATCH appointment-services/:id` exists, no BFF PATCH.
Problem: providers cannot fix price/duration/description without recreating services.
Solution — FE: edit form mirroring create (BFF PATCH add). BE: ownership check verify. DB: none. Deps: SELL-01 patterns. Risk: price change effects on future bookings only (snapshot pricing protects existing). Test: browser edit→public page reflects; other-provider edit denied. Acceptance: edited fields live. **Size: S–M.**

**FREE-03 · P2 · Implemented on staging (prod pending approval)** — Provider availability overrides + blocked periods UI. Implemented in `01289a4`: overrides/blocked sections on the provider availability page (timezone-aware blocked datetimes, BFF DELETE routes); backend now replaces same-date overrides (no nondeterministic duplicates), dedupes slots from overlapping rules, rejects invalid calendar dates, and revalidates availability on reschedule-accept (blocked-after-request → 409). Browser-verified: override date 0 slots vs normal Monday 8.
Evidence: backend endpoints exist; provider availability page is weekly-rules only (grep-verified no override/blocked UI).
Problem: providers cannot block holidays or one-off windows without editing weekly rules.
Solution — FE: overrides list (add/remove date windows) + blocked-periods CRUD on provider availability page. BE: BFF exists per inventory — verify. DB: none (models exist). Deps: FREE-02. Risk: slot-generation correctness. Test: block a date → public slots exclude it; remove → restored. Acceptance: mirrors freelancer exception behavior. **Size: M.**

**FREE-04 · P2 · Implemented on staging (prod pending approval)** — Local-business hours + inquiry management UI. Implemented in `01289a4`: business-id-scoped hours/overrides/inquiries endpoints (fixes first-business-only flaw; legacy `/me` routes kept), inquiry status transition guard (SPAM terminal) + DTO, hours editor + overrides + inquiry inbox (`/dashboard/business/[businessId]`, nav link), business profile edit/archive/logo-cover upload, public `/local/[slug]` renders logo/cover/hours/overrides. Browser-verified create/hours/override/submit; approve→public-hours loop integration-verified (no ACTIVE business existed on staging for a browser pass).
Evidence: `business/profile` = create+submit only; `business/team` exists; backend hours/inquiry-status endpoints exist; no dashboard page calls inquiry list/status or hours endpoints (grep-verified).
Problem: approved businesses show no hours and owners cannot work inquiries in-browser (inquiries are write-only from public page).
Solution — FE: hours editor (weekly + overrides) on business profile; inquiries inbox with status transitions. BE: BFF routes for hours/status if missing. DB: none (LocalBusinessHour/Inquiry exist). Deps: SELL-02 patterns. Risk: PII in inquiries — team-role gated (`canManageInquiries`). Test: browser set hours→public page shows; inquiry NEW→REPLIED. Acceptance: full loop in browser. **Size: L.**

**FREE-05 · P2 · Implemented on staging (prod pending approval)** — Image upload/storage for services/products/profiles. Implemented in `01289a4`: new storage module — `POST /api/uploads/images` (FREELANCER/ADMIN, magic-byte PNG/JPEG/WEBP/GIF sniffing, 5 MB cap, multer size filter→400), providers `local` (disk + `/uploads` static serving) and `s3` (S3-compatible SigV4 PUT, no SDK dep), fail-closed 503 when unconfigured; BFF + shared upload field wired into service form, product create/edit, appointment-service forms, business logo/cover; product public page now renders images. Staging runs S3 against a free Supabase bucket (lifecycle upload→GET→delete proven 2026-12-11); a separate free production bucket+key are provisioned and prod Render vars saved (Save-only, no deploy) — documented in `apps/api/.env.example`. Credentials stay server-side only.
Evidence: UI states "File upload/storage is not configured"; URL-only fields everywhere.
Problem: sellers/freelancers cannot add real photos; URL-only suppresses supply quality (relevant to empty prod catalogs).
Solution — BE: upload endpoint (auth + type/size validation) to object storage (S3/R2-compatible) with signed/public URLs; FE: file inputs with preview on service/product forms; AV scan/size limits. DB: store URLs in existing image tables. Deps: storage procurement decision. Risk: abuse (hosting malicious files) — validate content-type, cap sizes, strip metadata. Test: upload png/jpg ok, exe/oversize rejected, broken-image fallback. Acceptance: uploaded image renders on public pages. **Size: L.**

**FREE-06 · P2 · Implemented on staging (prod pending approval)** — Public profile/portfolio depth. Implemented in `01289a4` (uses FREE-05): public `GET /api/providers/:providerId` aggregate with explicit safe selects (approved verification bio/skills/portfolio, APPROVED services + images, active appointment services, active seller products, review summary; never email/phone/passwordHash/adminNote), `/providers/[id]` page linked from service detail. Portfolio gallery = owner's approved-service images (owner-managed via service image upload) + verification portfolio URL; verified badge only when an APPROVED verification exists. Bio/portfolio remain sourced from verification (immutable post-approval — VER-01 territory).
Evidence: provider reviews page exists; verification exists; no rich public freelancer profile (portfolio items, credentials, service areas).
Problem: buyers cannot evaluate freelancers beyond service cards.
Solution — FE: `/providers/[id]` public profile (bio, verification badge, reviews, services, areas, portfolio gallery). BE: public profile aggregate endpoint. DB: profile fields may exist on verification/user — extend minimally if needed. Deps: FREE-05 (portfolio images), REV-02 (verified badges). Risk: low. Test: browser public profile for approved+verified vs unverified. Acceptance: badge only when APPROVED verification. **Size: L.**

**SELL-03 · P2 · Implemented on staging (prod pending approval)** — Seller analytics-lite (orders-at-a-glance already on lists). Implemented in `01289a4`: seller-scoped `GET /seller/analytics/me` (orders by status, awaiting-fulfillment split real/test, low-stock ≤5, top products by units with real/test split, earnings gross/fee/net minus completed reversals — always via `Payment.isTestMode` separation, no new fee policy) + seller-home widgets. Browser-verified with a real Stripe-test purchase: real earnings BDT 0.00, test settlement BDT 245.00 excluded and labelled.
Evidence: seller dashboard lists exist; no conversion/stock alerts.
Problem: sellers can't spot low stock or pending fulfillment quickly.
Solution — FE: dashboard widgets (pending fulfillment count, low-stock list, recent earnings) reusing existing endpoints. BE: aggregate endpoint if needed. DB: none. Deps: SELL-01/02 data exposure. Risk: low. Test: widget values match lists. Acceptance: counts accurate vs lists. **Size: S–M.**

### Phase 4 — Reviews, Trust, Verification & Location

**REV-01 · P1 · Implemented on staging (prod pending approval)** — Product reviews (source + UI). Implemented in `fe38dbb`: order-level `productOrderId` source (exactly-one-of-three CHECK, migration `20261211120000`), DELIVERED+participant eligibility, duplicate 409, product-page list via order items labelled by order number, seller aggregate inclusion. Integration-proven; browser buy→deliver→review loop not clicked (no delivered synthetic order on staging — see Phase 4 report).
Evidence: `apps/api/src/reviews` has no product-order source; Review model = order/booking.
Problem: delivered products cannot be rated; marketplace trust loop incomplete for commerce.
Solution — DB: add `productOrderId` to Review + extend exactly-one-source CHECK (additive migration, mirroring booking source work). BE: create/list eligibility (DELIVERED product order, participant-only, duplicate prevention). FE: "Review" on delivered product orders + product-detail review list + seller aggregate. Deps: none (pattern proven by F-5 booking reviews). Risk: fake-review abuse — DELIVERED + ownership gates. Test: browser buy→deliver→review→appears; duplicate blocked; non-buyer blocked. Acceptance: review lifecycle mirrors booking reviews. **Size: M.**

**REV-02 · P1 · Implemented on staging (prod pending approval)** — Verified indicators + review quality. Implemented in `fe38dbb`: every review payload carries `sourceKind` (ORDER/BOOKING/PRODUCT_ORDER) + `verifiedTransaction` (eligibility-gated completed/delivered source — not a payment claim); badge + source-kind labels in provider/product review UI. Integration-proven (kinds + aggregate).
Evidence: reviews list PUBLISHED/HIDDEN only; no "Verified booking/order" badge differentiation in public provider reviews (check current rendering in FREE-06 work).
Problem: buyers can't tell verified transaction reviews from unverified claims at a glance.
Solution — FE: verified-transaction badge from source linkage (booking/order completed+paid). BE: include source kind in review DTOs. DB: none. Deps: REV-01 (unified sources). Risk: low. Test: verified vs legacy reviews render correctly. Acceptance: badge shown iff source transaction completed. **Size: S.**

**VER-01 · P2 · Implemented on staging (prod pending approval)** — Verification workflow completion. Implemented in `78251fd`: applicant stepper + per-type status, NEEDS_INFORMATION prefill/resubmit (same row → PENDING, note cleared), locked pending/approved states, admin transition-aware buttons; backend note-required/resubmit rules pre-existed. Browser-proven submit→PENDING stepper on staging; admin NEEDS_INFORMATION→resubmit→approve loop integration-proven (staging admin browser login unavailable).
Evidence: submit + admin queue verified; approval effects (badge) exist per code.
Problem: applicants can't see review outcome details (NEEDS_INFORMATION loop untested in browser).
Solution — FE: status timeline + resubmit-with-note on provider verification page. BE: review action note required for NEEDS_INFORMATION (verify). DB: none. Deps: FREE-06 badge rendering. Risk: low. Test: admin NEEDS_INFORMATION → applicant resubmits → APPROVED → badge. Acceptance: full loop in browser. **Size: M.**

**LOC-01 · P2 · Implemented on staging (prod pending approval)** — Location coverage & service areas. Implemented in `bd6cd23` (+`13a36b0` mapper exposure, `dd540b3` card gating): `ServiceArea` model (marketplace + appointment services), migration `20261211140000` backfills areas from legacy `locationCity` (idempotent, staging-verified), city/district/radius search, booking coverage validation (structured → required+match; legacy text → contains-match; none → fail-open) for ONSITE marketplace + IN_PERSON appointment bookings with customer-location snapshots, service/appointment area editors, district + near-me search filters, booking location inputs. Integration-proven allow/block matrix; browser-proven editor create + filters + 390px.
Evidence: services carry city/country + delivery mode; local businesses carry district/area; no structured service-area model or radius matching (schema scan: no ServiceArea; location fields are text).
Problem: "near me" discovery is text-filter only; on-site services can't declare coverage.
Solution — DB: `ServiceArea` (serviceId, city/district, radiusKm?) or structured fields on Service; BE: area-aware search/filter + coverage validation at booking for on-site; FE: area editor on service form + filters. Deps: FREE-05 (same form work), Phase 6 search. Risk: data migration for existing text locations (backfill best-effort). Test: booking outside area blocked with message; inside succeeds. Acceptance: area filter narrows results correctly. **Size: L.**

**LOC-02 · P2 · Implemented on staging (prod pending approval)** — Favorites / saved items. Implemented in `e4325c3`: polymorphic `Favorite` (migration `20261211130000`), toggle/list/remove with visibility-gated targets + self-favorite rejection, shared heart button (cards + details, all five types), grouped Saved Items page + dashboard nav. Integration-proven (all types, isolation, unpublish filtering); browser-proven save→list→remove + logged-out redirect on staging.
Evidence: no favorite/saved model or UI (grep-verified absence).
Problem: repeat buyers can't bookmark services/freelancers/products.
Solution — DB: `Favorite` (userId, targetType, targetId, unique). BE: toggle/list endpoints + ownership. FE: heart/bookmark on cards/details + Saved page. Deps: none. Risk: low. Test: browser save/unsave from two roles; IDOR negative. Acceptance: saved list persists across sessions. **Size: M.**

### Phase 5 — Messaging, Notifications & Communication

**COMM-02 · P1 · Partially implemented** — Booking chat completion (see COMM-01) + conversation list grouping (order vs booking vs appointment).
Evidence: order conversations work; booking endpoint exists unused; no appointment conversation concept in inventory.
Problem: conversation inbox mixes contexts; booking parties still can't talk (COMM-01 fixes entry; this fixes organization).
Solution — FE: grouped/filtered inbox with source badges. BE: conversation list source fields if missing from DTO. DB: none expected. Deps: COMM-01. Risk: low. Test: three source types render with badges/filters. Acceptance: filter by source works. **Size: M.**

**COMM-03 · P2 · Partially implemented** — Attachments in chat (images/files).
Evidence: Message model is text-only per inventory; no upload path (FREE-05 dependency).
Problem: delivery discussions (files/screenshots) spill off-platform.
Solution — DB: `MessageAttachment` or metadata json. BE: upload via FREE-05 storage + signed access checks (participants only). FE: attach button + previews. Deps: FREE-05 (hard). Risk: malware/privacy — type/size limits, participant-only serving. Test: allowed/blocked types; non-participant access denied. Acceptance: attachment visible only to participants. **Size: L.**

**COMM-04 · P1 · Missing** — Email notifications (transactional).
Evidence: in-app notifications only; no mailer in API source (grep-verified).
Problem: users miss bookings/disputes/payouts events when offline; password-reset flows typically need email (verify current reset flow before assuming).
Solution — BE: transactional mailer (provider TBD) for booking status, payment, dispute, payout, verification events; template + queue/retry; update authenticated-email requirement. FE: notification preferences (defer to COMM-05). DB: `Notification` channel column or separate delivery log. Deps: SEC-02 (sending infra has alerting needs too). Risk: deliverability/spam — verified domain, opt-outs. Test: staging sends captured (no real recipients), bounce handling noted. Acceptance: seeded events email the right parties exactly once (idempotent sends). **Size: L.**

**COMM-05 · P2 · Missing** — Notification preferences + digest.
Evidence: mark read/all-read only.
Problem: notification fatigue / missed critical alerts trade-off unmanaged.
Solution — FE: per-type channel preferences (in-app/email). BE: preference checks at emit points. DB: `NotificationPreference`. Deps: COMM-04. Risk: low. Test: opt-out suppresses email, in-app still records per policy. Acceptance: preferences persist and apply. **Size: M.**

### Phase 6 — Discovery, SEO, Accessibility & Performance

**DSC-01 · P2 · Partially implemented** — Advanced search (facets, relevance, saved searches/alerts).
Evidence: filters exist (category/type/delivery/location/price/sort) — CODE-VERIFIED in audit; no saved-search or alert features found.
Problem: buyers re-filter manually; sellers don't surface for intent queries.
Solution — FE: facet counts, clear-all, URL-synced filter state, saved searches + alerts (email via COMM-04). BE: query tuning/indexes (check current indexes on Service/Product). DB: `SavedSearch`. Deps: LOC-01 (location facets), COMM-04 (alerts). Risk: performance on unindexed scans. Test: filter combos browser-verified; perf measured. Acceptance: saved search replays + alerts once per match. **Size: L.**

**DSC-02 · P1 · Partially implemented** — SEO/public discoverability.
Evidence: server-rendered public pages exist; metadata/sitemap audit owed (not inventoried in audit).
Problem: marketplace supply is undiscoverable via search engines if metadata/sitemap/structured data are absent.
Solution — FE: metadataBase, per-page metadata, sitemap.xml, robots, OG/Twitter cards, JSON-LD for services/products/local businesses; canonical URLs. BE: sitemap data endpoints if needed. DB: none. Deps: none. Risk: low. Test: view-source/validator checks; sitemap URLs return 200. Acceptance: rich-result eligibility on staging. **Size: M.**

**DSC-03 · P2 · Missing (audit)** — Accessibility pass.
Evidence: smoke report exists (`docs/testing/ACCESSIBILITY_SMOKE_REPORT.md`, pre-redesign); redesign changed shell/focus patterns since.
Problem: keyboard/contrast/screen-reader regressions possible in new shell/drawer/modals.
Solution — FE: focus-visible audit, aria labels on icon buttons (several icon-only controls found), contrast checks, skip-link, modal focus traps (confirm dialogs are native — acceptable). BE: none. Deps: none. Risk: low. Test: axe-core sweep on key pages + keyboard-only booking flow. Acceptance: zero critical axe violations on audited pages. **Size: M.**

**DSC-04 · P2 · Partially implemented** — Performance budgets.
Evidence: builds pass; no budgets/perf regression gate found.
Problem: 79-page app with dashboards firing many BFF calls (dashboard home tolerates per-role endpoint spam — inventory noted 403 noise).
Solution — FE: dashboard fetch scoping by role (stop firing admin/freelancer endpoints for customers), image optimization (FREE-05 pipeline), bundle budget in CI. BE: pagination defaults audit (evaluate N+1 on list endpoints). DB: index review. Deps: FREE-05. Risk: low. Test: Lighthouse/Web-Vitals spot checks; bundle size tracked. Acceptance: budgets recorded + dashboard network clean of guaranteed-403 calls. **Size: M–L.**

**DSC-05 · P2 · Missing** — Non-AI recommendations ("Similar services", "More like this").
Evidence: no recommendation surfaces found.
Problem: detail pages dead-end; buyers must restart search.
Solution — BE: deterministic similarity (same category/tags, price proximity, rating, recency) from real data. FE: rails on detail pages. DB: none (query-time). Deps: DSC-01 indexing. Risk: low. Test: rails only return existing approved/active items. Acceptance: no dead/empty rails when data exists. **Size: M.**

### Phase 7 — Admin Depth & Financial Operations

**ADM-01 · P1 · Missing** — User management (admin).
Evidence: no `dashboard/admin/users` page (route glob verified); overview shows counts only.
Problem: admins cannot inspect/suspend abusive accounts or reset access issues.
Solution — FE: users list/search/detail (roles, status, activity links). BE: admin user endpoints (list/detail, suspend/unsuspend with audit; password reset via existing flows only). DB: `User.status` if absent (check schema — currently role-only; suspension flag needed). Deps: SEC-01. Risk: high-privilege surface — strict ADMIN guard + audit on every action. Test: suspend→login blocked; unsuspend→login ok; non-admin denied. Acceptance: full loop browser-verified staging+prod. **Size: L.**

**ADM-02 · P2 · Partially implemented** — Financial analytics.
Evidence: payments summary + reconciliation verified; overview aggregates real counts; no trend/fee/conversion analytics.
Problem: operators can't see fee income, payout load, expiry/decline rates, or test-vs-real trends (test breakdown exists in API, not rendered — B12).
Solution — FE: finance dashboard (real vs test split, fee income, payout liabilities aging, decline/expiry rates) reusing summary/reconciliation data. BE: time-series aggregates endpoint. DB: indexes only. Deps: FIN-01. Risk: misreporting — definitions documented next to charts. Test: figures tie out to summary endpoint on staging. Acceptance: dashboard numbers reconcile. **Size: L.**

**ADM-03 · P2 · Missing (UI)** — Operational sweeps/actions UI.
Evidence: `POST payments/admin/expire-stale` exists with no BFF/UI; invoice generation absent (grep: no invoice features).
Problem: expiry housekeeping and buyer invoicing are manual/API-only.
Solution — FE: admin "Run expiry sweep" button (confirm + result toast) on payments page; invoice view/download (PDF or printable HTML) on customer payments + admin payment detail. BE: invoice rendering from Payment/Ledger data (server-side, stable numbering). DB: `Invoice` only if numbering must persist (prefer derived). Deps: none. Risk: financial documents must never show test payments as real invoices — watermark TEST MODE on test invoices. Test: sweep idempotent (second run transitions 0); invoice totals match payment. Acceptance: both in browser. **Size: M.**

**ADM-04 · P2 · Partially implemented** — Dispute transition-aware UI (B11) + overview test breakdown rendering (B12).
Evidence: backend rejects invalid dispute transitions with clear alerts; UI offers all buttons in all states; overview API returns `testPayments` (B10) but page doesn't render it.
Problem: admins hit avoidable error alerts; test volume invisible on overview.
Solution — FE: per-status button filtering mirroring backend transition table; overview test-payments mini-card. BE: none. DB: none. Deps: none. Risk: low. Test: invalid buttons absent per state; overview shows test count. Acceptance: no invalid-transition alerts in golden path. **Size: S.**

**FIN-02 · P1 · Partially implemented** — Risk-hold payment release flow.
Evidence: `payments.service.ts` risk-hold comment — SSLCommerz risk_level=1 payments stay PROCESSING with no manual-review resolution path (inventory #5).
Problem: held payments are stranded (relevant when/if SSLCommerz is ever enabled; Stripe path unaffected).
Solution — BE: admin release/reject actions with audit + ledger correctness (release → settle path reuse; reject → fail path). FE: risk-hold queue in admin payments. DB: none expected. Deps: ADM-02 (queue patterns). Risk: financial — dual-control/evidence required like manual refunds. Test: staging sandbox risk-held fixture settles only via release. Acceptance: no held payment without a visible queue entry + terminal action. **Size: M.**

### Phase 8 — AI Integration (see AI plan doc; gated)

**AI-01…05** — planned in `SKILLBRIDGE_AI_IMPLEMENTATION_PLAN.md`: grounded recommendations (P2), natural-language search (P2), description/proposal assistant (P3), support assistant (P3), all behind feature flags with cost controls. Do not start before Phase 6 analytics/index groundwork and SEC-02 (observability) exist. **Size: L–XL total.**
**Status (2026-12-13): implemented, disabled by default** — backend-only `AiModule` (official OpenAI SDK Responses adapter + production-blocked mock, grounded validators, PII scrub, usage ledger + daily/monthly caps, admin usage endpoint), BFF routes, flag-gated NL search box; unit 225/225, web 9/9, integration 33/33 incl. new Phase 8 suite (10/10, mock only). Main branch not merged/deployed by this work; `AI_ENABLED=false` and no key exists anywhere. Evidence: `docs/phase-reports/PHASE_8_AI_INTEGRATION_REPORT.md`. Next: Phase 9.

### Phase 9 — Final Regression & Launch Readiness

**LAUNCH-01 · P1 · Missing (process)** — Full regression repeat + release gates.
Problem: fixes land incrementally; only a full repeat proves no regressions.
Solution: rerun the complete workflow audit checklist (this roadmap's PASS list) on staging then prod; unit/integration suites; responsive sweep; reconciliation run; provider-status + separation probes. Release gates (all must pass): G1 auth/session (AUTH-01 acceptance), G2 finance regression (FIN-01 + separation probes), G3 browser E2E checklist green, G4 performance/SEO/a11y spot gates (DSC-02/03), G5 ops readiness (SEC-02 alerts wired, SEC-03 restore drill recorded). Live-payment enablement is a **separate gate** (FIN-01 checklist) requiring explicit owner approval — never bundled into a feature release.
**Status (2026-12-13): executed — READY WITH LIMITATIONS.** G1/G2/G4 PASS (integration 34/34 incl. finance pack; prod SEO/separation probes), G3 PARTIAL (staging browser customer+public executed; freelancer/admin/Stripe-browser carried from prior phases), G5 PARTIAL (SEC-02 still operator-held, no DSN anywhere). Fixes on `feat/phase9-launch-readiness`: API auth throttling (failed-login + register limits), security headers (API+web), customer dashboard/disputes axe fixes — all regression-tested (unit 229, web 11, integration 34/34). Evidence: `docs/phase-reports/PHASE_9_LAUNCH_READINESS_REPORT.md`. Not merged/deployed by this work.
**Size: M per cycle.**

## Testing strategy (all phases)

Unit (per-service, node:test as today) → integration (`apps/api/tests/*.integration.test.mjs` against isolated schema) → staging browser E2E (role accounts, Stripe test cards, dashboard resends for webhooks) → prod verification on the exact deployed commit (owner accounts, tagged test records only) → responsive spot-checks. Every financial change additionally runs the FIN-01 regression pack. No feature ships on code inspection alone: each task above lists its browser acceptance path.

## Definition of Done (per task)

Code + tests merged; staging verified in browser; prod verified on the deployed commit; docs updated (this roadmap's status column + gap matrix); no policy drift (fee/BDT/hold/minimum/expiry/manual-finance/test-separation intact); unrelated dirty files untouched.

## First recommended implementation phase

**Phase 1**, starting with **AUTH-01** (refresh-token grace + single-flight). Rationale: documented P0 reproduced twice in production audit; blocks reliable long-session testing for every subsequent phase; solution is well-scoped (one backend grace mechanism + one frontend dedupe) with clear acceptance tests. Run SEC-01/FIN-01 CI gates in the same phase so the fix lands under regression protection.
