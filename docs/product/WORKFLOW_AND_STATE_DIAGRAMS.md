# Workflow & State Diagrams

**Status:** Evidence-based (schema + tests + controllers)  
**Date:** 2026-12-09

## 1. Service booking
```mermaid
stateDiagram-v2
  [*] --> REQUESTED
  REQUESTED --> ACCEPTED: freelancer accepts
  REQUESTED --> REJECTED: freelancer rejects
  REQUESTED --> CANCELLED: customer/freelancer cancels (rule-based)
  ACCEPTED --> COMPLETED: freelancer completes
  ACCEPTED --> CANCELLED: cancel (rule-based)
  REJECTED --> [*]
  CANCELLED --> [*]
  COMPLETED --> [*]
```
**Notes:** Actual transitions enforced in booking service/controller/tests (`booking.integration.test.mjs` includes invalid transition + conflict/overlap cases). Payment eligibility is order/payment-flow specific; do not assume advance payment unless policy/code confirms.

## 2. Product order
```mermaid
flowchart TD
  A[Customer adds product to cart] --> B[Cart validation]
  B --> C[Create ProductOrder + items]
  C --> D[Initiate payment]
  D --> E{Gateway verified}
  E -->|success| F[Payment succeeded + order paid/confirmed path]
  E -->|fail/cancel| G[Payment failed/cancelled]
  F --> H[Seller fulfills/updates status]
  H --> I[Delivered/Completed]
  F --> J[Refund/dispute path if applicable]
```
**Models:** `ProductOrder`, `ProductOrderItem`, `Payment`, `SellerEarning`.

## 3. Appointment
```mermaid
stateDiagram-v2
  [*] --> PENDING
  PENDING --> CONFIRMED: provider confirms
  PENDING --> REJECTED: provider rejects
  PENDING --> CANCELLED: cancel
  CONFIRMED --> COMPLETED: complete
  CONFIRMED --> CANCELLED: cancel
  CONFIRMED --> RESCHEDULE_REQUESTED: reschedule request
  RESCHEDULE_REQUESTED --> CONFIRMED: accept reschedule
  RESCHEDULE_REQUESTED --> CANCELLED: cancel
  REJECTED --> [*]
  CANCELLED --> [*]
  COMPLETED --> [*]
```
**Notes:** Based on `AppointmentBookingStatus` enum; confirm exact transition guards in `appointments.service.ts` before changes.

## 4. Project/proposal
```mermaid
flowchart LR
  C[Customer creates Project] --> P[Project published/open]
  F[Freelancer submits Proposal] --> R[Proposal review]
  R -->|accept| A[Accepted]
  R -->|reject| X[Rejected]
  R -->|shortlist| S[Shortlisted]
  F2[Freelancer withdraws] --> W[Withdrawn]
```
**Notes:** Project/proposal statuses exist (`ProjectStatus`, `ProposalStatus`). No milestone escrow flow evidenced.

## 5. Messaging
```mermaid
flowchart TD
  A[User opens/creates conversation] --> B[Participant auth check]
  B --> C[Send message]
  C --> D[Persist Message]
  D --> E[Realtime delivery/socket ticket]
  D --> F[Notification/unread update]
  F --> G[Recipient reads]
  G --> H[Read state updated]
```

## 6. Refund/dispute
```mermaid
flowchart TD
  A[Customer opens report/dispute] --> B[Admin/support reviews]
  B --> C{Decision}
  C -->|approve refund| D[Refund requested/processed/manual review]
  C -->|reject| E[Rejected/closed]
  D --> F[Payment/refund/ledger state updated]
  F --> G[User notified]
```
**Notes:** Refund processing depends on provider capability (SSLCommerz refund API may be unavailable => manual review). Dispute/report status enums exist.

## 7. Acceptance criteria (minimum)
- Invalid status transitions return conflict/validation errors.
- Ownership violations return 401/403/not found per policy (no data leak).
- Duplicate payment/webhook events do not double-credit.
- Notifications/messages visible to participants only.
- Admin-only moderation/finance actions require ADMIN role.