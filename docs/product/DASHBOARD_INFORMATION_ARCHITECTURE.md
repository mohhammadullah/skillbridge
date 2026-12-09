# Dashboard Information Architecture

**Status:** Evidence-based + recommendations (labeled)  
**Date:** 2026-12-09  
**Source:** `apps/web/src/app/dashboard/dashboard-shell.tsx`, route folders under `apps/web/src/app/dashboard/**`

## 1. Global dashboard shell (implemented)
- **Route root:** `/dashboard` (role-aware overview).
- **Shell:** `DashboardShell.tsx` provides top nav, account menu, role/capability-filtered nav, mobile menu.
- **Capability gating:** Seller/Provider management links shown only when profile present (or admin management). Onboarding links shown for FREELANCER when missing/unknown.
- **Common nav (all roles):** Overview, Messages, Notifications, Profile/Account menu.
- **States:** loading/auth checks in pages, access denied on protected pages, empty states via dashboard UI components.

## 2. Customer dashboard (target IA)

| Group | Page | Route | Purpose | Key data/actions | Status |
|---|---|---|---|---|---|
| Overview | Overview | `/dashboard`, `/dashboard/customer` | Customer summary/next actions | shortcuts, role summary | Implemented (basic) |
| Services/Bookings | My bookings | `/dashboard/customer/bookings` | Track service bookings | list, status, detail links | Implemented |
| Services/Bookings | Booking detail | `/dashboard/customer/orders/[id]` / booking-related pages | Booking/order detail | status, payment, actions | Implemented (mixed naming) |
| Shopping | Cart | `/dashboard/customer/cart` | Manage cart | qty/update/remove/checkout | Implemented |
| Shopping | Product orders | `/dashboard/customer/product-orders` | Track product orders | list/detail/status | Implemented |
| Shopping | Order detail | `/dashboard/customer/product-orders/[orderId]` | Product order detail | status, items, payment | Implemented |
| Appointments | My appointments | `/dashboard/customer/appointments` | Track appointments | list/status/cancel/reschedule as allowed | Implemented |
| Projects | My projects | `/dashboard/client/projects` | Project management | list/create/detail/proposals | Implemented |
| Projects | New project | `/dashboard/client/projects/new` | Create project | form | Implemented |
| Projects | Project detail | `/dashboard/client/projects/[projectId]` | Manage project/proposals | status/actions | Implemented |
| Communication | Messages | `/dashboard/messages` | Conversations | list, unread | Implemented |
| Communication | Conversation | `/dashboard/messages/[conversationId]` | Chat | send/read realtime | Implemented |
| Communication | Notifications | `/dashboard/notifications` | Notifications | read/read-all | Implemented |
| Account/Trust | Profile | `/dashboard/profile` | Account profile | view/edit (as supported) | Implemented |
| Account/Trust | Payments | `/dashboard/customer/payments` | Payment history | status/reference | Implemented |
| Account/Trust | Reviews | `/dashboard/customer/reviews` | Reviews given/eligible | list/create where eligible | Implemented |
| Account/Trust | Reports | `/dashboard/customer/reports` | Reports | submit/list | Implemented |
| Account/Trust | Disputes | `/dashboard/customer/disputes` | Disputes | list/detail/messages | Implemented |
| Account/Trust | Contracts | `/dashboard/customer/contracts` | Contracts | list/detail/accept/reject/cancel | Implemented (exists in nav/routes area) |

**Recommendations (MOVE/MERGE):** normalize naming ("Orders" vs "Product Orders" vs booking orders), group nav by sections (Overview/Services/Shopping/Appointments/Projects/Communication/Account), avoid duplicate "Customer" landing if overview suffices.

## 3. Freelancer dashboard

| Group | Page | Route | Purpose | Status |
|---|---|---|---|---|
| Overview | Overview | `/dashboard`, `/dashboard/freelancer` | Workspace summary | Implemented |
| Services | My services | `/dashboard/freelancer/services` | CRUD/list services | Implemented |
| Services | New/Edit service | `/dashboard/freelancer/services/new`, `[id]/edit` | Service form | Implemented |
| Services | Bookings | `/dashboard/freelancer/bookings` | Incoming bookings | Implemented |
| Services | Availability | `/dashboard/freelancer/availability` | Availability rules/exceptions | Implemented |
| Projects | Proposals | `/dashboard/freelancer/proposals` | Proposal list/detail | Implemented |
| Projects | Proposal detail | `/dashboard/freelancer/proposals/[proposalId]` | Manage proposal | Implemented |
| Contracts/Orders | Contracts | `/dashboard/freelancer/contracts*` | Contract lifecycle | Implemented |
| Contracts/Orders | Orders | `/dashboard/freelancer/orders*` | Service orders | Implemented |
| Finance | Earnings | `/dashboard/freelancer/earnings` | Earnings summary | Implemented |
| Capability | Seller onboarding | `/dashboard/seller` | Register seller profile / seller dashboard | Implemented |
| Capability | Provider onboarding | `/dashboard/provider/appointment-services` | Register provider / services | Implemented |
| Business | My Business | `/dashboard/business/profile` | Local business profile | Implemented |
| Business | Business Team | `/dashboard/business/team` | Team/invitations | Implemented |
| Trust | Verification | `/dashboard/provider/verification` | Provider verification | Implemented (naming broad) |
| Trust | Disputes | `/dashboard/customer/disputes` | Dispute access (shared route) | Implemented (shared) |
| Communication | Messages/Notifications | `/dashboard/messages`, `/dashboard/notifications` | Communication | Implemented |

**Recommendations:** separate "Capabilities" group; rename "Verification" to "Provider Verification"; move disputes to shared "Trust & Support" label; hide seller/provider management until profile exists (already done).

## 4. Seller dashboard (capability)

| Page | Route | Purpose | Status |
|---|---|---|---|
| Seller home/setup | `/dashboard/seller` | Setup/profile/summary | Implemented |
| Products | `/dashboard/seller/products` | Product list | Implemented |
| New product | `/dashboard/seller/products/new` | Create product | Implemented |
| Edit product | `/dashboard/seller/products/[productId]` | Edit product | Implemented |
| Orders | `/dashboard/seller/orders` | Seller order list | Implemented |
| Order detail | `/dashboard/seller/orders/[orderId]` | Order status/detail | Implemented |
| Earnings | `/dashboard/seller/earnings` | Seller earnings | Implemented |

**Missing/REVIEW:** inventory low-stock view, store settings page, refund management UI, payout request/history UI for sellers (payout API exists).

## 5. Appointment Provider dashboard (capability)

| Page | Route | Purpose | Status |
|---|---|---|---|
| Setup/services | `/dashboard/provider/appointment-services` | Register profile + manage services | Implemented |
| Availability | `/dashboard/provider/availability` | Rules/overrides/blocked periods | Implemented |
| Appointments | `/dashboard/provider/appointments` | Booking management | Implemented |
| Earnings | `/dashboard/provider/earnings` | Provider earnings | Implemented |
| Verification | `/dashboard/provider/verification` | Verification submission/status | Implemented |

**Missing/REVIEW:** calendar view, dedicated upcoming/completed filters, provider settings/profile edit page, cancellation/reschedule policy UI.

## 6. Admin dashboard

| Page | Route | Purpose | Status |
|---|---|---|---|
| Overview | `/dashboard/admin` | Admin workspace | Implemented |
| Services moderation | `/dashboard/admin/services` | Approve/reject pending services | Implemented |
| Categories | `/dashboard/admin/categories` | Category CRUD/cleanup | Implemented |
| Payments/finance | `/dashboard/admin/payments` | Payments/refunds/summary | Implemented |
| Reconciliation | `/dashboard/admin/reconciliation` | Runs/findings/review | Implemented |
| Reviews | `/dashboard/admin/reviews` | Review moderation | Implemented |
| Reports | `/dashboard/admin/reports` | Report moderation | Implemented |
| Disputes | `/dashboard/admin/disputes` | Dispute queue/detail | Implemented |
| Verifications | `/dashboard/admin/verifications` | Provider verification review | Implemented |
| Audit logs | `/dashboard/admin/audit-logs` | Audit trail | Implemented |
| Local businesses | `/dashboard/admin/local-businesses` | Local business moderation | Implemented |

**Missing/REVIEW:** users/roles management UI, projects/proposals oversight UI, payouts admin UI, platform settings UI, announcements, dedicated sellers/providers lists (API/model support partial).

## 7. Mobile/responsive behavior
- Shell has mobile menu toggle (`Menu`/`Close`) and collapsible nav.
- Pages use responsive Tailwind layouts; production smoke showed no horizontal overflow on sampled default viewport.
- Multi-viewport automated QA (1440/768/390/360): **NOT TESTED** in this pass.