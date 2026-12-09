# SkillBridge Product Blueprint

**Status:** Evidence-based draft (repository inspection)  
**Date:** 2026-12-09  
**Sources:** `prisma/schema.prisma`, `apps/web/src/app/**`, `apps/api/src/**`, `docs/agent-progress/*`

## 1. Product vision
SkillBridge is a Bangladesh-first multi-service marketplace that connects customers with freelancers, local service providers, product sellers, and appointment providers. The platform combines:
- Service marketplace (browse, book, track, review)
- Project/proposal workflow
- Product commerce (seller storefronts, cart, product orders)
- Appointment booking (provider services, availability, booking lifecycle)
- Local business directory/inquiries
- Messaging/notifications
- Admin moderation, finance, verification, and audit

## 2. Business model (as implemented)
- **Core roles:** `CUSTOMER`, `FREELANCER`, `ADMIN` (`UserRole` enum).
- **Capabilities (profile-based, not roles):** `SellerProfile` and `AppointmentProviderProfile` (both linked 1:1 to `User`). A freelancer may have neither, seller only, provider only, or both.
- **Revenue/finance primitives present:** `Payment`, `PaymentAttempt`, `Refund`, `LedgerEntry`, `FreelancerEarning`, `SellerEarning`, `AppointmentProviderEarning`, `Payout`, `ReconciliationRun/Finding`, `WebhookEvent`.
- **Platform fee:** configured via `PLATFORM_FEE_BPS` (default 0). Fee calculation exists server-side (`calculatePlatformFee`).
- **Payment provider:** SSLCommerz adapter exists (`sslcommerz-payment.provider.ts`) with sandbox/live URL selection (`SSLCOMMERZ_IS_LIVE`). Production provider status endpoint currently reports `provider=none, configured=false` (read-only check, 2026-12-08).

## 3. User types
### Customer (`CUSTOMER`)
Uses marketplace: browse/search services/products/projects/appointments/local businesses, book/pay/track, message, review/report/dispute, manage account.

### Freelancer (`FREELANCER`)
Provides services/projects; can also register Seller and/or Appointment Provider capabilities independently; manages bookings, proposals, earnings, profile, verification.

### Seller capability (`SellerProfile`)
Product catalog/store operations, product orders, seller earnings. Access controlled by authenticated user + seller profile ownership; registration guarded to `FREELANCER|ADMIN`.

### Appointment Provider capability (`AppointmentProviderProfile`)
Appointment services, availability/overrides/blocked periods, appointment bookings, provider earnings. Registration guarded to `FREELANCER|ADMIN`.

### Admin (`ADMIN`)
Moderation/oversight: services/categories, local businesses, payments/refunds/reconciliation, reviews/reports/disputes, verifications, audit logs. Admin endpoints use `JwtAuthGuard + RolesGuard + @Roles(UserRole.ADMIN)`.

## 4. Core workflows (implemented/partially implemented)
- **Service booking:** Customer requests booking (`Booking` REQUESTED) → freelancer accepts/rejects → completes/cancels per status rules → payment can be initiated for eligible order/booking contexts (`/payments/orders/:orderId/initiate` etc.). Integration tests: `booking.integration.test.mjs` PASS.
- **Product order:** Cart (`Cart/CartItem`) → product order (`ProductOrder/ProductOrderItem`) → payment initiation (`/payments/product-orders/:id/initiate`) → seller order status updates → earnings. Integration: `product-commerce.integration.test.mjs`, `payment-product-order.integration.test.mjs` PASS.
- **Appointment:** Provider service + availability/rules/overrides/blocked periods → booking request/confirm/reject/complete/cancel/reschedule → payment initiation (`/payments/appointments/:id/initiate`) → provider earnings. Integration: `appointment-booking.integration.test.mjs`, `payment-appointment.integration.test.mjs` PASS.
- **Project/proposal:** Customer creates project → freelancers submit proposals → accept/reject/withdraw/shortlist. Integration: `project-proposal.integration.test.mjs` PASS.
- **Messaging:** Conversations/participants/messages with realtime socket tickets and notifications. Integration: `chat-notifications.integration.test.mjs` PASS.
- **Reviews/reports/disputes:** Customer/freelancer/admin flows with moderation/status. Integration: `review/report/dispute.integration.test.mjs` PASS.
- **Verification:** Provider verification submissions/review. Integration: `provider-verification.integration.test.mjs` PASS.
- **Finance/reconciliation/payout/refund:** Payment/refund/webhook/payout/reconciliation modules and tests exist. Integration: `payment*.mjs`, `refund-earning`, `payout`, `reconciliation`, `finance-summary` PASS.

## 5. Product boundaries (verified)
- No separate `SELLER`/`PROVIDER` user role; capabilities are profiles.
- Frontend role/capability gating is UX only; backend enforces auth/role/ownership.
- Payment provider currently not configured on production (read-only provider-status evidence).
- No wallet/escrow ledger product surfaced as user wallet; finance is represented by payments/refunds/earnings/payouts/ledger entries.
- Projects/proposals exist; no milestone-escrow product flow was evidenced in schema/controllers beyond current contract/order/payment models.

## 6. Evidence map (high-level)
- Web routes: 79 `page.tsx` files under `apps/web/src/app`.
- API controllers: 25 controller files under `apps/api/src`.
- Prisma: 70 models, 44 enums (`prisma/schema.prisma`).
- Integration tests: 22 files under `apps/api/tests`, 22/22 PASS (isolated schemas).
- Key UI shells: `apps/web/src/app/dashboard/dashboard-shell.tsx`, `dashboard/capabilities.tsx`, `dashboard/page.tsx`.
- Key finance: `apps/api/src/payments/*`, `payouts/*`, `reconciliation/*`.
