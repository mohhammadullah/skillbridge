# Product Decisions Required

**Status:** Owner decisions needed (evidence-based)  
**Date:** 2026-12-09

## 1. Payment policy
- **Service booking payment timing:** Is payment due before acceptance, after acceptance, after completion, or milestone-based? (Current code supports order/appointment/payment flows; booking-payment business policy must be explicitly confirmed.)
- **Appointment payment timing:** Pay at booking, after confirmation, or after completion?
- **Product payment timing:** Pay at checkout only? (typical, but confirm.)
- **Platform fee (PLATFORM_FEE_BPS):** What is the production fee? Current default is 0.
- **Gateway fee display:** Show gateway fee to users or absorb internally?

## 2. SSLCommerz / gateway
- Confirm sandbox credentials and callback/IPN URLs for test environment.
- Confirm production credentials and live mode only after sandbox E2E passes.
- Confirm who operates manual refunds when SSLCommerz refund API is unavailable.

## 3. Refund/cancellation
- Customer cancellation windows for bookings/appointments/orders.
- Freelancer/seller/provider cancellation penalties or rules.
- Refund eligibility by status (requested/accepted/completed/delivered).
- Partial refunds support needed?
- Dispute SLA and escalation path.

## 4. Payouts
- Payout eligibility (after completion, after hold period, after dispute window).
- Minimum payout amount/currency.
- Payout method (bank/manual/other) and operational owner.
- Payout schedule (manual approval/automatic).

## 5. Projects model
- Are projects paid through existing order/contract flow only, or do you need milestones/escrow?
- Who can create projects (customer only?) and who can view them?
- Proposal acceptance: does it auto-create contract/order?

## 6. Seller/Provider onboarding
- Can any FREELANCER self-register as seller/provider (current behavior) or require admin verification first?
- Should provider verification be mandatory before public listing/booking?
- Should seller verification/KYC be required before payouts?

## 7. Account/security
- Add password reset flow now? (missing)
- Add email verification / MFA?
- Account deletion/deactivation policy.

## 8. Marketplace policy/content
- Final Terms/Privacy legal content (current pages are draft-labeled).
- Which categories/services/products are allowed.
- Public listing moderation rules (pre/post moderation).

## 9. Analytics/admin operations
- Do admins need user/role management UI?
- Do admins need manual payout/refund action UI beyond existing endpoints?
- Audit log retention/export requirements.

## 10. Go-live acceptance
- Required sandbox payment pass criteria.
- Required role E2E pass criteria.
- Required deployment confirmation process (Vercel/Render commit SHA + health/readiness).