# Feature Catalog

**Status:** Evidence-based inventory  
**Date:** 2026-12-09  
**Legend:** Implemented = code+UI/API exists; Partial = exists but gaps; Missing = not found; Risk = security/quality concern.

## 1. Authentication & account security
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Register/login/logout/refresh/me | `/login`, `/register`; `/api/auth/*` | User, RefreshToken | Implemented | Partial (no full auth E2E run) | Argon2 password hashing, JWT/refresh tokens. |
| Role-based access | guards/decorators | UserRole | Implemented | Integration suites + manual checks | Server-side guards authoritative. |
| Password reset | none found | User | Missing | N/A | No forgot/reset endpoints/UI found. |
| Email verification/MFA | none found | N/A | Missing | N/A | Not evidenced. |

## 2. User profiles
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Dashboard profile page | `/dashboard/profile` | User | Partial | Not run | Basic profile UI exists; full edit capabilities need review. |
| Account settings | `/dashboard/*` | User | Partial | Not run | Settings UX distributed. |

## 3. Freelancer profiles/portfolio
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Freelancer workspace | `/dashboard/freelancer*` | User, Service, Availability | Partial | Not run | Core pages exist. |
| Portfolio/rich profile | N/A | N/A | Missing/Partial | N/A | No dedicated portfolio model found. |

## 4. Services & categories
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Public service listing/detail | `/services`, `/services/[slug]`, `/categories/[slug]` | Service, ServiceCategory, ServiceImage | Implemented | UI smoke | Real data; no fake catalog added. |
| Freelancer service CRUD | `/dashboard/freelancer/services*`; `/api/marketplace/services*` | Service | Implemented | Partial | Create/edit/list pages exist. |
| Admin moderation | `/dashboard/admin/services`; `/api/marketplace/admin/services*` | ServiceStatus | Implemented | Partial | Approve/reject pending. |
| Category admin | `/dashboard/admin/categories`; `/api/admin/categories*` | ServiceCategory | Implemented | Partial | Safe-delete behavior noted in prior fixes. |

## 5. Service booking
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Availability/slots | `/api/booking/availability*`, `/api/booking/services/:id/slots` | FreelancerAvailability* , Booking | Implemented | `booking.integration.test.mjs` PASS | Slot/overlap checks covered. |
| Booking lifecycle | `/dashboard/customer/bookings`, `/dashboard/freelancer/bookings`; `/api/booking/bookings*` | Booking, BookingStatus | Implemented | PASS | Accept/reject/cancel/complete/conflict/ownership tests. |

## 6. Projects & proposals
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Project CRUD/publish | `/projects*`, `/dashboard/client/projects*`; `/api/projects*` | Project | Implemented | `project-proposal.integration.test.mjs` PASS | Owner flows present. |
| Proposal submit/manage | `/dashboard/freelancer/proposals*`; `/api/projects/:id/proposals`, `/api/proposals*` | ProjectProposal | Implemented | PASS | Accept/reject/withdraw/shortlist. |

## 7. Product catalog & seller
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Seller registration/profile | `/dashboard/seller`; `/api/sellers/*` | SellerProfile | Implemented | Partial | Role-gated registration. |
| Product CRUD/publish/archive | `/dashboard/seller/products*`; `/api/seller/products*` | Product, ProductImage | Implemented | `product-commerce.integration.test.mjs` PASS | Ownership in service. |
| Public product browse/detail | `/products*`; `/api/products*` | Product | Implemented | UI smoke |  |

## 8. Cart & product orders
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Cart | `/dashboard/customer/cart`; `/api/cart*` | Cart, CartItem | Implemented | Partial | |
| Checkout/product orders | `/dashboard/customer/product-orders*`; `/api/product-orders*` | ProductOrder, ProductOrderItem | Implemented | PASS | |
| Seller order management | `/dashboard/seller/orders*`; `/api/seller/orders*` | ProductOrder | Implemented | Partial | |

## 9. Appointments
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Provider registration/profile | `/dashboard/provider/appointment-services`; `/api/appointment-providers/*` | AppointmentProviderProfile | Implemented | Partial | |
| Appointment services | `/dashboard/provider/appointment-services`; `/api/appointment-services*` | AppointmentService | Implemented | PASS | |
| Availability/overrides/blocked periods | `/dashboard/provider/availability`; `/api/appointment-providers/me/*` | AvailabilityRule/Override/BlockedPeriod | Implemented | PASS | |
| Booking lifecycle | `/appointments*`, `/dashboard/customer/appointments`, `/dashboard/provider/appointments`; `/api/appointments*` | AppointmentBooking | Implemented | PASS | |
| Public provider reviews | `/providers/[providerId]/reviews` | Review | Implemented | Partial | |

## 10. Messaging & notifications
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Conversations/messages | `/dashboard/messages*`; `/api/conversations*` | Conversation, Participant, Message | Implemented | `chat-notifications.integration.test.mjs` PASS | |
| Realtime | `/api/realtime/socket-ticket`, websocket gateway | SocketTicket | Implemented | Partial | Manual realtime E2E not fully run. |
| Notifications | `/dashboard/notifications`; `/api/notifications*` | Notification | Implemented | PASS | |

## 11. Reviews/reports/disputes
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Reviews | `/dashboard/customer/reviews`; `/api/reviews*` | Review | Implemented | `review.integration.test.mjs` PASS | Moderation/admin endpoints exist. |
| Reports | `/dashboard/customer/reports`; `/api/reports*` | Report | Implemented | `report.integration.test.mjs` PASS | |
| Disputes | `/dashboard/customer/disputes*`; `/api/disputes*` | Dispute, DisputeMessage | Implemented | `dispute.integration.test.mjs` PASS | |

## 12. Verification/moderation
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Provider verification | `/dashboard/provider/verification`; `/api/provider-verification*` | ProviderVerification | Implemented | `provider-verification.integration.test.mjs` PASS | |
| Admin moderation | admin pages/APIs | various | Implemented | Partial | |

## 13. Payments/refunds/earnings/payouts
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Payment initiation/status | `/api/payments/*` | Payment, PaymentAttempt | Implemented (code) | payment suites PASS | Production provider not configured. |
| SSLCommerz adapter | provider module | Payment/WebhookEvent | Implemented (code) | callback/webhook tests PASS | Sandbox/live by env. |
| Refunds | admin/customer APIs | Refund | Implemented | refund-earning PASS | |
| Earnings | freelancer/seller/provider earnings APIs | *Earning models | Implemented | PASS | |
| Payouts | `/api/payouts*` | Payout | Implemented | `payout.integration.test.mjs` PASS | |
| Reconciliation | `/api/admin/reconciliation/*` | ReconciliationRun/Finding | Implemented | `reconciliation.integration.test.mjs` PASS | |

## 14. Local business
| Feature | Routes/API | Models | Status | Tests | Notes |
|---|---|---|---|---|---|
| Public local business | `/local*`; `/api/local-businesses*` | LocalBusiness* | Implemented | `local-marketplace.integration.test.mjs` PASS | |
| Admin/business management | `/dashboard/admin/local-businesses`, `/dashboard/business/*` | LocalBusiness, Member, Invitation | Implemented | PASS/partial | |

## 15. Cross-cutting
| Feature | Status | Tests | Notes |
|---|---|---|---|
| SEO/metadata/OG/sitemap/robots | Partial | Not run | Public pages exist; full SEO audit not completed. |
| Error/empty/loading states | Implemented (broad) | UI smoke | Shared components used. |
| Mobile responsiveness | Partial | Partial | No full 360/390/768/1280/1440 automated sweep this pass. |
| Accessibility | Partial | Not run | Needs formal audit. |
| Audit logs | Implemented | `admin-audit.integration.test.mjs` PASS | |
| Security hardening | Partial | Partial | Guards/tests present; full endpoint IDOR/rate-limit/CORS audit pending. |