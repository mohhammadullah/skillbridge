# Seller Product, Cart & Order E2E Report (Phase 15A.2)

**Date:** 2026-12-09
**Phase:** 15A.2
**Status:** PASS (browser-verified seller → cart → order lifecycle, stopped at unpaid `PENDING_PAYMENT`)

## Objective

Complete a real-browser end-to-end test: Seller creates/publishes a product → Customer discovers it → adds to cart → creates an order → Seller sees the order; ownership and DB persistence verified. No payment operation of any kind.

## 1. Schema and lifecycle findings (from `prisma/schema.prisma`, `apps/api/src/commerce/*`, web UI)

- `SellerProfile`: unique `userId`, unique `slug`, `status` enum `PENDING|ACTIVE|SUSPENDED` (default ACTIVE on creation). Seller capability = role `FREELANCER` (guard) **and** an `ACTIVE` profile (`requireSeller`); registration via API creates an ACTIVE profile immediately — there is **no admin approval** for sellers.
- `Product`: FKs `sellerId`→User, `sellerProfileId`→SellerProfile (both Restrict); unique `slug` (server-generated from title); `category` is a free-text `String?` (**no product-category table** — category is just a label); `priceCents`, `stockQuantity`; `status` enum `DRAFT|ACTIVE|OUT_OF_STOCK|ARCHIVED` (default DRAFT); unique `(sellerProfileId, sku)` when sku set. `ProductImage` rows cascade on product delete.
- Publication: `createProduct` always creates `DRAFT`. `publishProduct` (owning seller, stock > 0, not archived) → `ACTIVE`. **Seller self-publish; no admin approval exists for products.** Public list requires `ACTIVE`; public detail allows `ACTIVE|OUT_OF_STOCK`; `DRAFT` detail → 404. Archiving is seller-only.
- `Cart`: unique `userId`; `CartItem` unique `(cartId, productId)`. Add requires `ACTIVE` product + stock; one seller per cart; re-adding a product merges quantity (≤100 and ≤stock).
- `ProductOrder`: unique `orderNumber` (`PO-YYYYMMDD-XXXXXX`), `customerId`, `sellerId`, `sellerProfileId`, `status` enum default **`PENDING_PAYMENT`**, money fields (`subtotal/shipping/discount/totalCents`, shipping+discount = 0 in current implementation), required shipping fields, optional unique `idempotencyKey`. **Checkout creates no `Payment` record** — payment initiation is a separate endpoint/UI action. Checkout decrements stock, clears cart items, notifies seller. Seller transitions from `PENDING_PAYMENT` allow only `CANCELLED`; unpaid orders cannot be shipped/processed (409).
- UI: seller new-product form (`/dashboard/seller/products/new`) fields Title/Description/Category/Currency/Price(minor units)/Stock/Image URL (https, optional; no file upload exists); products list has Publish/Archive buttons. Public `/products` search + detail with quantity input and Add to cart. Cart page (`/dashboard/customer/cart`) lists items/subtotal and a checkout form posting directly (no idempotencyKey sent by the UI); it has **no quantity-edit or remove controls** (genuine UI gap — API/BFF support PATCH/DELETE cart items, UI does not expose them). Customer orders at `/dashboard/customer/product-orders` (+detail with a "Pay now" SSLCommerz-initiate button). Seller orders list at `/dashboard/seller/orders`; seller order *detail* page is a stub ("not available in this version") — seller visibility is verified on the list.
- Existing API integration test (`product-commerce.integration.test.mjs`) is a raw-Prisma simulation on an isolated schema, not HTTP/UI — hence this browser phase.

## 2. Fixture safety and cleanup (`apps/web/e2e/seller-order-fixture.mjs`)

- Same strict local gate as Phase 15A.1: DATABASE_URL must parse to hostname exactly `localhost|127.0.0.1|::1` and `current_database()` must match; remote/ambiguous refused; URL/credentials never printed. Verified locally: `host=localhost`, `db=skillbridge`.
- Uses **only existing** synthetic accounts: seller `e2e-seller@`, customer `e2e-customer@`, other seller `e2e-both@`, no-profile freelancer `e2e-freelancer@`, unrelated `e2e-provider@` (all `@skillbridge.test`, roles preflight-checked). No new users created.
- Prerequisites: seller profile verified `ACTIVE`/slug `e2e-seller` (pre-existing; fixture creates it only if absent and tracks that); no category table to seed (free-text category string `e2e-seller-test` used in the UI form). Product itself is created **through the real seller UI** — no direct DB writes for tested business actions.
- Read-only collision preflight: fixture slug under a different seller → refuse; no-profile freelancer unexpectedly having a profile → refuse. Prior aborted-run residue (fixture-title products owned by the fixture seller, their fixture-pairing orders/notifications/cart items) is removed at setup; residue cleanup **refuses if any such order has a payment record**.
- Cleanup deletes only fixture-owned product/orders/notifications/cart items; deletes the customer cart row only if the fixture created it and it is empty; deletes the seller profile only if fixture-created and unreferenced. Pre-existing users/profiles/records untouched. Deterministic product: title `E2E Seller Cart Product`, price 2500 minor units (BDT), stock 10 — all filled via the real form. Image is optional in the real flow (URL text field, no upload) and was omitted, per "upload only if required".

## 3. Actual browser steps completed

Spec: `apps/web/e2e/seller-order.spec.ts` (serial, real login UI, real API). Evidence run product `a3fcc447-06f0-4231-a12b-f5c1a076be6c`, order `a72c942c-6a87-42b8-8eb5-c9beb9c47e50` / `PO-20261209-L4BMSQ` (full-suite run: product `84bfdf5e-d74c-47f9-a2b7-a72a053c74e0`, order `PO-20261209-Z9N99E`; both cleaned up).

| Step | Actor/UI | HTTP | Result |
|---|---|---|---|
| Seller login → New product form → fill all fields → "Create draft" | seller UI | POST `/api/seller/products` **201** | product ref captured, status `DRAFT`, slug `e2e-seller-cart-product` |
| Public detail while DRAFT | public API | GET **404** | draft correctly not publicly visible (real publication rule) |
| Seller list → "Publish" | seller UI | POST `.../publish` **200** (BFF-normalized) | badge `ACTIVE`; DB: ACTIVE, stock 10 (self-publish; no admin approval exists) |
| Customer login → `/products` search by title → card → "View product" | customer UI | — | detail shows title, `Stock available: 10` |
| Quantity 1 → "Add to cart" | customer UI | POST `/api/cart/items` **201** | "Added to cart."; cart page `× 1`, subtotal 2500 |
| Re-add from detail (quantity change via merge — cart page has no qty controls) | customer UI | **201** | cart `× 2`, subtotal 5000; DB cart qty=2, lineTotal=5000 |
| Invalid quantity 0 via UI | customer UI | rejected (alert) | error shown; DB cart still qty=2 |
| Checkout form (name/phone/address/city) → "Place order" | customer UI | POST `/api/product-orders/checkout` **201** | `PENDING_PAYMENT`, total 5000; success alert with order number; cart empty, button disabled |
| Customer product orders list (+reload) → detail | customer UI | — | order `PO-…` + `PENDING PAYMENT` persists across refresh; detail shows item `× 2`, total; **"Pay now" visible and intentionally NOT clicked** |
| Seller login → Seller orders | seller UI | — | same order number + `PENDING PAYMENT` + total; seller products list shows `Stock 8` |

## 4. Cart and order persistence evidence (direct local-DB reads at each step)

- Product: `DRAFT` (stock 10) → `ACTIVE` (stock 10) → after checkout `ACTIVE`, stock **8**; seller ownership = fixture seller at every read.
- Cart (DB): qty 1 → lineTotal 2500 → qty 2 → lineTotal/subtotal 5000 → after invalid-qty attempt still 2 → after checkout empty.
- Order (DB): `PENDING_PAYMENT`, subtotal/shipping/discount/total = 5000/0/0/5000 BDT, `paidAt=null`, **paymentCount=0**, customer = fixture customer, seller = fixture seller, item snapshot {title, qty 2, unit 2500, line 5000}, pairing order count = 1. Stock decremented exactly by ordered quantity; seller notification created (resourceType `PRODUCT_ORDER`).

## 5. Authorization / negative test results (DB unchanged verified after each)

Browser-UI-expressed: invalid quantity 0 (alert + cart unchanged); other-seller dashboard shows "No orders yet" (order number absent); no-profile freelancer products page shows "Seller profile required" alert.

Authenticated same-context API (cases the UI cannot express — role/capability/ownership denials happen before any UI action exists):

| Case | HTTP | DB after |
|---|---|---|
| Customer creates seller product | 403 | no product created |
| No-profile freelancer creates product | 403 | no product created |
| Invalid product payload (owning seller: short title/desc, negative price) | 400 | seller product count unchanged |
| Seller invalid transition `PENDING_PAYMENT→SHIPPED` | 409 | order still `PENDING_PAYMENT` |
| Other seller GET order | 403 | unchanged |
| Other seller PATCH product price | 404 | price/stock unchanged |
| Other seller set order status CANCELLED | 404 | order unchanged |
| Unrelated synthetic user GET order / list seller orders | 403 / 403 | unchanged |
| Unauthenticated GET my orders / POST product | 401 / 401 | unchanged |
| Unknown order UUID (owning customer) | 404 | unchanged |
| Duplicate checkout submission (empty cart; UI button also disabled, UI sends no idempotencyKey) | 400 | exactly 1 fixture order |

Note on "another customer's order": the seed has a single synthetic CUSTOMER, and §1 restricts this phase to existing accounts, so cross-customer denial was proven with existing non-party accounts (other seller, unrelated freelancer) plus unauthenticated requests — the same `getProductOrder` party check (403 for non-customer/non-seller). Creating a second synthetic customer was deliberately avoided.

## 6. Payment boundary — explicit confirmation

**No payment operation was performed.** No SSLCommerz checkout was initiated (the detail page's "Pay now" button was asserted visible and never clicked), no gateway transaction/callback/IPN was created or fabricated, no `Payment` record exists for the order (`paymentCount=0`, `paidAt=null` at every DB check), nothing was marked paid/fulfilled/shipped/delivered, and no refund/payout was created. The order stops at the earliest legitimate unpaid state, `PENDING_PAYMENT`, exactly as the real checkout flow produces it. Checkout does not require payment before order creation (verified in service code), so no blocker arose at this boundary.

## 7. Regression (exact counts, 2026-12-09)

- Seller/order spec standalone: **2 passed, 0 failed, 0 skipped** (57.3s). One initial standalone failure was a locator issue (title-row vs card ancestor) plus a BFF status expectation (publish is BFF-normalized 200); second failure was an alert-text expectation ("Seller profile required" is the real message). Both were test-side, fixed, and rerun green — no application defects found.
- Full Playwright suite: **30 passed, 0 failed, 0 skipped (3.7m), exit 0** (serial `workers: 1` per Phase 15A.1).
- Vitest: **3 passed, 0 failed** (1 file).
- Web typecheck: **PASS**. Web production build: **PASS**. ESLint (changed files): **PASS**.
- API integration suite: not run — no backend files changed in this phase.

## 8. Cleanup verification (independent re-query after runs)

Fixture cleanup evidence: removed 1 product, 1 order, 1 notification; fixture-created cart row deleted; seller profile preserved (pre-existing). Independent DB read afterwards: **0 products, 0 product orders, no carts** for all synthetic users; pre-existing seller profiles intact; baseline counts restored exactly.

## 9. Remaining gaps (documented, not hidden)

- Cart page UI exposes no quantity-edit/remove controls (API/BFF support them); quantity change was exercised via detail-page re-add merge, removal via UI is a genuine UI gap.
- UI checkout sends no `idempotencyKey`; duplicate protection at UI level relies on cart clearing + disabled button (repeat submit → 400, no duplicate order). API-level key idempotency exists in the service but is not wired in the UI.
- Seller order detail page is a stub; seller-side item detail is list-only (persistence verified via DB/API instead).
- Seller orders list renders Processing/Shipped buttons even for `PENDING_PAYMENT` orders (backend correctly rejects with 409) — pre-existing UI/backend mismatch, not tested via UI clicks in this phase.
- Appointment, project/proposal, and contract browser workflows remain NOT RUN (out of scope here).
