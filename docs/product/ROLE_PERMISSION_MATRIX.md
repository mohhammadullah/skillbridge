# Role & Permission Matrix

**Status:** Evidence-based  
**Date:** 2026-12-09

## 1. Roles and capabilities

| Identity | Type | Source of truth | Notes |
|---|---|---|---|
| CUSTOMER | `UserRole` | `prisma/schema.prisma` enum `UserRole` | Default role. |
| FREELANCER | `UserRole` | `UserRole` | Can own services/proposals/bookings; may register capabilities. |
| ADMIN | `UserRole` | `UserRole` | Privileged moderation/finance/admin ops. |
| Seller capability | `SellerProfile` (1:1 user) | `SellerProfile` model | Not a role. Registration endpoint: `POST /sellers/register` (`FREELANCER|ADMIN`). |
| Appointment Provider capability | `AppointmentProviderProfile` (1:1 user) | `AppointmentProviderProfile` model | Not a role. Registration endpoint: `POST /appointment-providers/register` (`FREELANCER|ADMIN`). |

## 2. Permission matrix (summary)

| Area | CUSTOMER | FREELANCER | Seller capability | Provider capability | ADMIN |
|---|---|---|---|---|---|
| Public browse (services/products/projects/appointments/local/categories) | Allow | Allow | Allow | Allow | Allow |
| Auth/profile/settings | Own only | Own only | Own only | Own only | Own/admin as designed |
| Service booking as customer | Yes | No (unless also customer flow not supported by role) | N/A | N/A | Yes (admin override paths exist in some services) |
| Manage freelancer services/availability/bookings | No | Own | N/A | N/A | Oversight/admin endpoints |
| Project creation (owner) | Yes (project owner flows) | Limited by API | N/A | N/A | Admin where supported |
| Proposal submission/management | No | Own freelancer proposals | N/A | N/A | View/oversight as implemented |
| Cart/product orders (customer) | Yes | No typical | N/A | N/A | Admin where supported |
| Seller registration | No (403) | Yes | N/A | N/A | Yes |
| Seller product/order management | No | Only with SellerProfile | Yes (own) | N/A | Admin |
| Provider registration | No (403) | Yes | N/A | N/A | Yes |
| Appointment provider services/availability/bookings mgmt | No | Only with ProviderProfile | N/A | Yes (own) | Admin |
| Messaging/notifications | Own conversations | Own conversations | Own | Own | Own/admin support where implemented |
| Reviews/reports/disputes | Create/view own per rules | View/respond per rules | Related | Related | Moderate/manage |
| Payments/refunds/payouts/reconciliation admin | No | No | No | No | Yes |
| Admin categories/services/local-business moderation/verifications/audit | No | No | No | No | Yes |

## 3. Backend authorization evidence

- Global/route guards: `JwtAuthGuard`, `RolesGuard` (`apps/api/src/auth/guards/*`).
- Role decorator: `@Roles(...)` on controllers.
- Admin examples: `admin-categories`, `admin-services`, `admin-audit`, `reconciliation`, `local-marketplace` admin actions, `payments` admin refund/summary endpoints.
- Capability registration: `commerce.controller.ts` and `appointments.controller.ts` register endpoints require `FREELANCER|ADMIN`.
- Ownership checks: enforced in services (e.g., bookings/orders/payments/product orders/appointments/messages) and validated by integration tests (booking/report/review/payment/product-commerce/project-proposal/etc.).

## 4. Frontend access-control evidence

- Dashboard shell filters nav by role + capability (`dashboard-shell.tsx`, `capabilities.tsx`).
- Dashboard shortcuts role/capability-aware (`dashboard/page.tsx`).
- Seller/provider pages show onboarding/Access denied states as appropriate.
- **Rule:** frontend hiding is not security boundary; backend guards/ownership checks are authoritative.

## 5. Known authorization gaps / risks (evidence-based)
- Runtime 403 for CUSTOMER POST to seller/provider register endpoints: **not runtime-executed** in this session (guard code is present).
- `provider-status` endpoint is public by design (returns non-secret config status); acceptable only if response remains non-sensitive (currently non-sensitive).
- Full endpoint-by-endpoint IDOR audit: **NOT COMPLETED** (needs systematic review/tests per resource).
- Some admin UI pages exist; backend authorization appears present on inspected controllers, but full coverage audit still required.

## 6. Required policy (preserve)
- Keep `UserRole` limited to CUSTOMER/FREELANCER/ADMIN.
- Keep Seller/Provider as profile capabilities.
- Do not add hidden auth bypasses or frontend-only protection.