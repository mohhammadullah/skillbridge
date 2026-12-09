# Payment Architecture & SSLCommerz Sandbox Readiness Audit (Phase 15B.1)

**Date:** 2026-12-09
**Phase:** 15B.1 — READ-ONLY audit. No payment was created, no gateway was contacted, no database was mutated, and no configuration was changed in this phase.
**Overall verdict:** **NOT READY for a sandbox transaction.** The core payment engine (initiation, signature/IPN validation, idempotency, settlement, ledger/earnings, manual refunds/payouts, reconciliation) is substantially implemented and fail-closed in most paths. However, sandbox testing is blocked by (1) callback/IPN URLs in the local environment pointing at **remote https hosts** (isolation cannot be proven), (2) **no isolated staging environment** exists or is accessible, and (3) several product decisions (platform fee value, pay-timing rules, hold/refund/payout policy) are currently undefined or defaulted. Two frontend eligibility gates also make payment unreachable via UI for contract orders and appointments.

Evidence levels used below: **CODE** = inspected source this phase · **UNIT-RUN** = executed this phase · **TEST-INV** = existing test inventoried (not run) · **ENV** = presence-only environment check (values never printed) · **PRIOR** = earlier committed report.

---

## 1. Payment architecture map (from code)

### 1.1 Schema (`prisma/schema.prisma`)
- `Payment` — exactly one source FK (`orderId` | `productOrderId` | `appointmentBookingId`, each `@unique`), `customerId`, `freelancerId` (= payee user for every source), `amountCents`, `currency` (default BDT), `status` (`PENDING|PROCESSING|SUCCEEDED|FAILED|CANCELLED|EXPIRED`), `provider` (free string), `providerReference`, unique `idempotencyKey`, `paidAt`, `failureReason`. **No `bookingId` source exists** — service bookings cannot be paid directly (see §3).
- `PaymentAttempt` — per-initiation rows (session id, checkout URL, raw provider response JSON).
- `WebhookEvent` — `@@unique([provider, eventId])`, `signatureValid`, `processedAt`, full payload stored.
- `Refund` — `REQUESTED|PROCESSING|SUCCEEDED|FAILED|REJECTED`, unique `idempotencyKey`, manual evidence fields.
- `Payout` — recipient types `FREELANCER|SELLER|APPOINTMENT_PROVIDER`, statuses `REQUESTED|APPROVED|REJECTED|PENDING|PROCESSING|PAID|FAILED|CANCELLED`, unique `reference`/`idempotencyKey`.
- Money side-effects: `LedgerEntry` (immutable PAYMENT_CAPTURED / PLATFORM_FEE / *_EARNING / REFUND_DEBIT / EARNING_REVERSAL_* / PAYOUT_DEBIT), `FreelancerEarning` / `SellerEarning` / `AppointmentProviderEarning` (unique per payment, gross/fee/net + `platformFeeBps` snapshot), `ReconciliationRun/Finding`, `AdminAuditLog`.

### 1.2 Provider abstraction (`apps/api/src/payments/providers/`)
- `PaymentProvider` interface: `initiatePayment`, `verifyWebhook`, `validateTransaction`, `refund`.
- `createPaymentProvider(env)`: `PAYMENT_PROVIDER=sslcommerz` → SSLCommerz; anything else → `NoopPaymentProvider` (name `none`, `isConfigured()=false`, initiation/refund throw 503 — fail-closed).
- `SslCommerzPaymentProvider`: sandbox `https://sandbox.sslcommerz.com` vs live `https://securepay.sslcommerz.com` selected by `SSLCOMMERZ_IS_LIVE`; initiation POSTs form to `/gwprocess/v4/api.php`; validation GETs `/validator/api/validationserverAPI.php`. `refund()` **always throws** ("not enabled… mark as manual review") — gateway refunds are intentionally not automated.

### 1.3 Backend endpoints (all under `/api`, global prefix in `main.ts`; `rawBody:true` enabled)
| Route | Auth | Purpose |
|---|---|---|
| `GET /payments/provider-status` | public | `{provider, configured, platformFeeBps}` — no secrets |
| `POST /payments/orders/:orderId/initiate` | CUSTOMER/ADMIN | contract-order payment |
| `POST /payments/product-orders/:id/initiate` | CUSTOMER/ADMIN | product-order payment |
| `POST /payments/appointments/:id/initiate` | CUSTOMER/ADMIN | appointment payment |
| `GET /payments/me`, `GET /payments/:id` | JWT (party-scoped) | list/detail |
| `GET /payments/earnings/me` · `seller-earnings/me` · `provider-earnings/me` | JWT (+service role check) | earning history |
| `POST /payments/:id/refunds` | CUSTOMER/ADMIN | refund request |
| `GET /payments/refunds/me` | JWT | my refunds |
| `GET /payments/admin/*`, `POST /payments/admin/refunds/:id/reject|complete-manual` | ADMIN | admin finance |
| `POST /payments/webhooks/:provider` | none (signature-verified) | IPN/webhook |
| `POST /payments/sslcommerz/success|fail|cancel` | none (non-authoritative) | browser callbacks |
| `/payouts/*` (balance/request/me/cancel; admin approve/reject/processing/paid/failed) | JWT; admin actions ADMIN | payouts |
| `/admin/reconciliation/*` (run/runs/findings/review) | ADMIN (class-level) | internal consistency reconciliation |

### 1.4 State transitions (actual)
- **Payment:** `PENDING → PROCESSING` (provider session created) → `SUCCEEDED` (verified callback/IPN only) / `FAILED` / `CANCELLED` (verified); `EXPIRED` is never assigned anywhere (no expiry sweep). `FAILED/CANCELLED → SUCCEEDED` is rejected (409) in settlement; re-initiation reuses the same Payment row and creates a new attempt.
- **ProductOrder:** `PENDING_PAYMENT → PAID` on verified settlement only (cancel/refund states block settlement).
- **AppointmentBooking:** payment does **not** change booking status; verified-captured payment against an ineligible (cancelled/rejected/no-show/completed) booking is diverted to `PROCESSING` + "Manual review required" hold instead of settling.
- **Contract Order:** payment settlement does **not** update `Order.status` at all (see Finding F-07); order lifecycle (`CREATED→IN_PROGRESS→SUBMITTED→COMPLETED`, revisions, cancel) has **no payment-state checks**.
- **Refund:** `REQUESTED → SUCCEEDED` only via admin manual completion (evidence + reference required, off-platform money movement recorded), or `→ FAILED` via admin reject (stored as FAILED, there is no `REJECTED` transition despite the enum value existing). Completion writes `REFUND_DEBIT` + prorated earning-reversal ledger entries and guards payout balances.
- **Payout:** `REQUESTED → APPROVED → PROCESSING → PAID` (manual evidence+reference required for PAID; `APPROVED→PAID` shortcut also allowed), reject/fail/cancel release reservations. All admin transitions audit-logged.
- **Risk hold:** `risk_level=1` from validation → payment stays `PROCESSING` with `failureReason="Risk hold: …"` and later callbacks cannot auto-finalize it ("manual review flow is required (not implemented in this slice)" — code comment).

### 1.5 Frontend (`apps/web`)
BFF pass-through routes under `/api/payments/*`, `/api/payouts/*`, `/api/admin/reconciliation/*`. Pay entry points: customer product-order detail ("Pay now", gated `PENDING_PAYMENT` ✓), customer appointment list (gated `status==='ACCEPTED'` ✗ never renders — backend is `CONFIRMED`), customer contract-order detail (gated `Order.status==="ACCEPTED"` ✗ not an `OrderStatus` value — never renders), customer payments page (history + refund requests, gated on `SUCCEEDED` ✓), seller/provider/freelancer earnings pages (payout requests), admin payments/refunds/payouts/reconciliation pages.

---

## 2. SSLCommerz security audit

| Check | Observed behavior | Evidence |
|---|---|---|
| Sandbox vs live selection | `SSLCOMMERZ_IS_LIVE=true` → live host, else sandbox host. Local env is `false` (sandbox). | CODE + ENV |
| Credential handling | Store ID/password read from env at construction; never logged (no logger/console in payments service or provider). `GET /payments/provider-status` exposes only name/configured/fee. | CODE |
| Configured gate | `isConfigured()` requires store ID + password + success/fail/cancel URLs (IPN URL optional at initiation — if absent, `ipn_url` param omitted). | CODE + UNIT-RUN |
| Checkout initiation | Server-side only; amount/currency taken from DB resource, never client (DTO accepts only optional `description`). `tran_id` = first 30 chars of sha256 idempotency key; `value_a`=paymentId, `value_b`=source id. | CODE |
| Callback URL trust | Success/fail/cancel/IPN URLs are fixed env values per deployment (not user-influenced per request) → no open-redirect surface in code. **But local values point to remote https hosts (see Blocker B-1).** | CODE + ENV |
| Browser callbacks | success/fail/cancel endpoints never trust browser status: fail/cancel are no-ops; success requires server-to-server `validateTransaction` before any transition. | CODE + TEST-INV |
| IPN authentication | `verifyWebhook` requires present+valid `verify_sign` (MD5 over `verify_key` fields + `store_passwd=MD5(password)`, timing-safe compare, malformed keys rejected), then exact `store_id` match, then mandatory server-to-server validation. | CODE + UNIT-RUN |
| Validation cross-checks | Validation response must be `VALID/VALIDATED` with matching `tran_id`, `val_id`, parsed-exact amount (decimal parser rejects >2dp), and currency; callback amount/currency also compared. Any failure → not valid. | CODE + UNIT-RUN |
| Amount/currency authority | Initiation amount from DB resource; callback re-checked against DB payment amount/currency; settlement re-checks party + amount + currency per source. Client-supplied amounts/currencies are ignored (DTOs carry none) and non-whitelisted fields are rejected globally (`forbidNonWhitelisted`). | CODE |
| Duplicate/replay protection | Deterministic idempotency keys (`sha256(source:payment:v1)`) + unique FK per source (one Payment per resource) with race handling; `WebhookEvent(provider,eventId)` upsert + `processedAt` dedupe; SUCCEEDED replays return duplicate without effects; earning upserts are no-op on conflict; row locks + advisory locks. | CODE + TEST-INV |
| Risk handling | `risk_level=1` → durable PROCESSING hold; later callbacks blocked from finalizing. Manual-review release flow does not exist yet. | CODE |
| Failure handling | Gateway HTTP/JSON errors map to invalid (webhook) or 503 (initiation); no fake success anywhere; noop provider throws. | CODE |
| Timeout/retry | **None**: gateway `fetch` has no timeout/abort or retry policy (hang risk on initiation/validation calls). | CODE |
| Expiry | `EXPIRED` status exists but is never assigned; stale PENDING/PROCESSING payments never expire or get flagged (reconciliation has no staleness check). | CODE |
| Logging/redaction | No payment logs found in payments service/provider. Raw gateway response is persisted on `PaymentAttempt.providerResponse` and full webhook payload on `WebhookEvent.payload` (contains session/transaction fields, not the store password). Admin audit metadata is structured and secret-free. | CODE |

Findings F-01…F-12 with impact/recommendations: see §5.

---

## 3. Authorization and data integrity (summary)
- Initiation: CUSTOMER/ADMIN role + resource ownership (403 non-owner; ADMIN bypass exists on all three sources) — `payments.service.ts` `initiate*Payment`. Payee is **derived from the resource** (`order.freelancerId`, `productOrder.sellerId`, `appointment.providerUserId`), never client-supplied; payment rows cannot be reassigned (no update path for parties exists).
- Detail/list: party-or-admin (403 otherwise); earnings endpoints check role in service (FREELANCER/ADMIN) even where the controller `@Roles` is absent (`seller-earnings/me`, `provider-earnings/me`).
- Refunds: requester must be the paying customer (or ADMIN); amount >0, ≤ refundable balance (REQUESTED+PROCESSING+SUCCEEDED counted); idempotency key = sha256(payment:amount:reason-lowercased) — note the same amount with a different reason text creates a distinct additional request (bounded by the balance check).
- Payouts: own-balance only, advisory-locked balance computation (earnings − reversals − reservations), admin transitions role-checked twice (controller + service), PAID requires evidence+reference, all transitions audit-logged.
- Platform fee is computed at **settlement** time from current `PLATFORM_FEE_BPS` (default `0`, invalid values fail closed with 503) and snapshotted onto the earning row, so later config changes don't rewrite history. Rounding: integer round-half-up (`calculatePlatformFee`).
- Appointment endpoints (`createService`, `me`, `updateMe`, `myServices`, `updateService`, status setters) lack `@Roles` metadata (only `register` has it) — authorization rests on the service-layer provider-profile requirement. Effective denial observed (404 profile-not-found for customers in 15A.3), but inconsistent with the rest of the codebase. **Finding F-10.**

---

## 4. Staging isolation readiness

| Requirement | Status | Evidence |
|---|---|---|
| Separate staging frontend/API/DB | **NOT CONFIGURED / NOT ACCESSIBLE** | PRIOR (`STAGING_ENVIRONMENT_SETUP_REPORT.md`: blocked — no authorized Vercel/Render/DB dashboard session; no resources created). Repo contains no `vercel.json`/`render.yaml`/Dockerfile for apps (only local `infrastructure/docker-compose.yml` Postgres). |
| Staging DB isolated from production | **UNPROVEN** | No staging DB exists per prior report; local DB is loopback Postgres (verified `hostClass=loopback`). |
| Sandbox credentials separate | **UNPROVEN** | Local env has store credentials present + `SSLCOMMERZ_IS_LIVE=false` (presence-only check). Whether these are sandbox credentials distinct from production cannot be verified without accessing values/dashboards (deliberately not done). |
| Callbacks point exclusively to staging | **FAIL (blocker B-1)** | All four local callback/IPN URLs are remote `https` hosts (hostnames not printed in this audit). They cannot be assumed to be staging; if they routing to the production deployment, a sandbox IPN would hit production systems sharing the production DB. |
| Environment mode explicitly sandbox | Local: YES (`IS_LIVE=false`). Target remote host's mode: unknown. Production deploy per prior report: `provider=none` (from `provider-status` smoke, PRIOR). | ENV + PRIOR |
| Logs/audit isolated | Local only (loopback DB). Remote callback target's logs unknown. | ENV |
| Synthetic test accounts | Local seed users `@skillbridge.test` exist. No synthetic-account provisioning exists on any remote/staging target known to this audit. | CODE/DB (prior phases) |

**Conclusion:** staging isolation is not established. Any sandbox transaction with the current local configuration would send IPN/success callbacks to a non-local https endpoint whose environment identity is unverified — this must be resolved (repoint to an isolated staging deployment or a controlled tunnel to the local API, with proof of DB separation) before Phase 15B.2.

---

## 5. Findings register

### Blockers for sandbox testing
- **B-1 Callback/IPN targets are remote and unverified.** Local `SSLCOMMERZ_*_URL` values are non-loopback https. Impact: sandbox IPN could finalize payments inside a non-isolated (possibly production) deployment/DB. Evidence: ENV (host-class check) + PRIOR sandbox report (same conclusion 2026-12-09). Recommendation: point all four URLs at the isolated staging API (or a controlled local tunnel), verify the receiving DB is staging-only, then re-audit. **Requires explicit authorization + dashboard access. Product/ops decision: yes.**
- **B-2 No isolated staging environment exists.** No staging frontend/API/DB, no deploy configs in repo, prior dashboard-access blocker still stands. Recommendation: create staging (Vercel+Render+isolated Postgres) under approval, or formally accept a tunnel-to-local design with written isolation proof. **Decision/approval required.**

### High
- **F-01 Contract-order payment is unreachable via UI and lifecycle-independent.** Pay button gated on `Order.status==="ACCEPTED"` (not an `OrderStatus` value) in `dashboard/customer/orders/[id]/page.tsx`; backend initiation allows payment in any non-cancelled order status (including COMPLETED), settlement doesn't change Order status, and order transitions ignore payment state (`orders.service.ts` has no payment checks). Impact: customers cannot pay contract orders from the UI; work can start/submit/complete unpaid; "paid" is only knowable via the Payment row. Evidence: CODE. Recommendation: decide the pay-timing rule (before start? before completion?) then fix gate + enforce server-side. **Product decision required.**
- **F-02 Appointment payment unreachable via UI.** Customer appointments page gates Pay on `ACCEPTED` while backend uses `CONFIRMED` (and initiation allows PENDING or CONFIRMED). Backend times differ from UI in both directions. Evidence: CODE (also exercised 15A.3). Recommendation: fix gate to match decided rule (see matrix). **Product decision required** on pay-before-confirm vs after.
- **F-03 No escrow/hold period.** Earnings are payout-available immediately at settlement (`availableForPayout` defaults true; seller/provider earnings have no hold concept). Refund-after-payout is guarded only by balance checks (manual refund completion can be blocked by outstanding payouts). Impact: chargeback/refund-after-payout risk sits with the platform. Evidence: CODE. Recommendation: decide hold policy (e.g. N days) before real money. **Product decision required.**
- **F-04 Gateway refunds not implemented.** `SslCommerzPaymentProvider.refund()` always throws; refunds complete only as manual off-platform movements with evidence. Impact: refund SLA/ops burden; no double-refund risk. Evidence: CODE. Recommendation: confirm manual-refund SOP is acceptable for sandbox, implement gateway refund only with verified merchant refund API access. **Decision required.**

### Medium
- **F-05 Stale payments never expire.** `EXPIRED` unused; no sweeper; reconciliation has no age check. Impact: indefinite PROCESSING rows; retry semantics rely on re-initiation. Evidence: CODE. Recommendation: add expiry window + reconciliation staleness finding. Decision: expiry duration.
- **F-06 No gateway timeout/retry.** Initiation/validation `fetch` has no abort timeout. Impact: hung gateway hangs request/response and (for webhook) delays IPN processing. Evidence: CODE. Recommendation: add timeouts + bounded retry for validation GET.
- **F-07 Payment settlement doesn't advance Contract Order.** Order stays `CREATED` after SUCCEEDED (no status write in order-source settlement branch). Impact: divergent states confuse ops/UI ("Order created" banner persists). Evidence: CODE. Recommendation: decide whether payment should gate/advance order lifecycle (links F-01). **Product decision.**
- **F-08 Seller fulfillment controls on unpaid orders.** Seller orders page renders Processing/Shipped/Delivered unconditionally; backend rejects from `PENDING_PAYMENT` with 409 (verified 15A.2). Impact: misleading UI, no financial risk. Evidence: CODE + prior E2E. Recommendation: gate buttons by status.
- **F-09 Reconciliation is internal-only and unbounded.** Checks internal ledger/earning/reference consistency over full-table loads; no gateway settlement-file/report ingestion, no pagination. Impact: doesn't prove gateway-side completeness; memory risk at scale. Evidence: CODE. Recommendation: add settlement-report ingestion + streaming/pagination before scale.
- **F-10 Appointment endpoints missing `@Roles`.** `createService`, `me`, `updateMe`, `myServices`, `updateService`, activate/deactivate lack role metadata; authorization rests on service-layer profile checks (observed effective 404 denial). Impact: inconsistent defense-in-depth; fragile if profile logic changes. Evidence: CODE + 15A.3 runtime observation. Recommendation: add `@Roles(FREELANCER, ADMIN)` for consistency.
- **F-11 Dead config key.** `SSLCOMMERZ_SANDBOX` exists in local env but is never read (code uses `SSLCOMMERZ_IS_LIVE`). Impact: operator confusion (setting SANDBOX does nothing). Evidence: ENV + CODE grep. Recommendation: remove or wire it.

### Low / informational
- **F-12 Fee defaults to zero and is unset locally.** `PLATFORM_FEE_BPS` absent in `prisma/.env` → 0 bps (platform keeps nothing) locally; .env.example documents the variable. Fee value is a **product decision** (no percentage is asserted by this audit). Rounding is integer half-up; snapshot per earning. Evidence: ENV + CODE + UNIT-RUN.
- **F-13 `provider-status` is public.** Returns provider name, configured boolean, fee bps — by design, no secrets. Acceptable; noted for surface awareness.
- **F-14 Webhook provider fallback.** `handleWebhook`/`handleBrowserCallback` construct an SSLCommerz provider from env even when `PAYMENT_PROVIDER=none`, gated by `isConfigured()` (fail-closed). Acceptable but subtle; note for ops clarity.
- **F-15 Raw provider payloads persisted** (`PaymentAttempt.providerResponse`, `WebhookEvent.payload`). No credentials are expected in SSLCommerz payloads; session keys are present. Retention/redaction policy undefined. Evidence: CODE.

Positives worth recording: mandatory signature+store+server-validation chain; DB-authoritative amounts at initiation, callback, and settlement; deterministic idempotency + unique constraints + dedupe + locks at every money path; browser callbacks non-authoritative; risk-hold durability; manual refund/payout evidence + audit logs mandatory; reconciliation run/review with audit; noop provider fail-closed; no secret logging found.

---

## 6. Staging isolation status (summary)
Not established — see §4. Local sandbox configuration is present (`sslcommerz`, `IS_LIVE=false`, all vars set) but callback targets are remote and unverified, and no staging deployment/DB exists in repo or prior reports. **Do not initiate a sandbox transaction with the current configuration.**

## 7. Tests executed in this phase (read-only)
- **UNIT-RUN:** `node --test` on compiled `payments.service.unit.spec.js` + `sslcommerz-payment.provider.unit.spec.js` (dist built 2026-12-09, newer than sources): **12 passed, 0 failed** — fee calculation/rounding/validation (2) and SSLCommerz signature/store/validation/amount-parse behavior with mocked fetch (10). No gateway contact, no DB access.
- **Not run (by design):** all DB-backed integration suites (they create/drop isolated schemas and write financial rows) — inventoried in the companion matrix doc from their test titles and prior phase evidence. No Playwright run (payment UI click-paths would initiate payments).

## 8. Readiness verdict
**Not ready for sandbox transaction.** Code-level controls are strong, but B-1/B-2 (isolation) are hard blockers, and F-01…F-04 need product decisions. Recommended sequence: (1) create/verify isolated staging + repoint callbacks, (2) decide fee/hold/refund/pay-timing rules, (3) fix UI pay gates (F-01/F-02/F-08), (4) add expiry/timeout hardening (F-05/F-06), then run a single synthetic sandbox E2E under explicit authorization.
