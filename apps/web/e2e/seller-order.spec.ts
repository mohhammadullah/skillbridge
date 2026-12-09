import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { test, expect, type Page } from "@playwright/test";

const PASSWORD = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";
const API_BASE = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:4000";

function findRepoRoot(): string {
  const candidates = [process.cwd(), path.resolve(process.cwd(), "..", "..")];
  for (const c of candidates) {
    if (fs.existsSync(path.join(c, "apps", "web", "e2e", "seller-order-fixture.mjs"))) return c;
  }
  return candidates[1];
}

const repoRoot = findRepoRoot();
const fixturePath = path.join(repoRoot, "apps", "web", "e2e", "seller-order-fixture.mjs");

interface FixtureManifest {
  ok: boolean;
  dbHost: string;
  dbName: string;
  customerEmail: string;
  customerId: string;
  sellerEmail: string;
  sellerId: string;
  sellerProfileId: string;
  sellerProfileSlug: string;
  sellerProfileCreated: boolean;
  otherSellerEmail: string;
  otherSellerId: string;
  noProfileFreelancerEmail: string;
  unrelatedEmail: string;
  productTitle: string;
  productDescription: string;
  category: string;
  priceCents: number;
  stockQuantity: number;
  currency: string;
  baselineSellerProducts: number;
  baselineFixtureOrders: number;
}

function runFixture(tag: string, args: string[]): Record<string, unknown> {
  let stdout = "";
  try {
    stdout = execFileSync("node", [fixturePath, ...args], { cwd: repoRoot, encoding: "utf8", timeout: 120_000 });
  } catch (e) {
    const err = e as { stderr?: Buffer | string; stdout?: Buffer | string; message?: string };
    throw new Error(`seller-order fixture ${args.join(" ")} failed: ${String(err.stderr ?? err.stdout ?? err.message ?? e)}`);
  }
  const line = stdout.split(/\r?\n/).find((l) => l.startsWith(`${tag}:`));
  if (!line) throw new Error(`seller-order fixture ${args.join(" ")} produced no ${tag} line. stdout: ${stdout}`);
  return JSON.parse(line.slice(tag.length + 1)) as Record<string, unknown>;
}

function verifyDb(args: string[]): Record<string, unknown> {
  const evidence = runFixture("VERIFY_JSON", ["verify", ...args]);
  console.log(`DB_EVIDENCE ${args.join(" ")} ${JSON.stringify(evidence)}`);
  return evidence;
}

async function login(page: Page, email: string) {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle");
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20000 });
}

async function logout(page: Page) {
  try {
    const menuBtn = page.locator("button", { hasText: /Customer|Freelancer|Admin/ }).first();
    await menuBtn.click({ timeout: 5000 });
    await page.getByRole("menuitem", { name: "Logout" }).click({ timeout: 5000 });
    await page.waitForURL(/\/login/, { timeout: 15000 });
  } catch {
    await page.context().clearCookies();
    await page.goto("/login", { waitUntil: "domcontentloaded" });
  }
}

/** Seller new-product form labels have no htmlFor association; locate the input
 *  inside the field container that holds the given label text. */
function fieldByLabel(page: Page, label: string) {
  return page.locator(`xpath=//div[contains(@class,'space-y-2')][.//label[normalize-space()='${label}']]//input`);
}

function cardContaining(page: Page, text: string) {
  // Nearest ancestor card that also contains action buttons (the title row
  // itself has no buttons; CardContent does).
  return page.locator(`xpath=//p[contains(normalize-space(.),"${text}")]/ancestor::div[.//button][1]`);
}

test.describe.serial("workflow seller product/cart/order (deterministic fixture, real browser)", () => {
  let manifest: FixtureManifest;
  let productId = "";
  let orderId = "";
  let orderNumber = "";

  test.beforeAll(async () => {
    const m = runFixture("FIXTURE_JSON", ["setup"]);
    manifest = m as unknown as FixtureManifest;
    console.log(`FIXTURE_EVIDENCE ${JSON.stringify(manifest)}`);
    expect(manifest.ok).toBeTruthy();
    expect(manifest.dbHost).toMatch(/localhost|127\.0\.0\.1/);
    expect(manifest.sellerProfileSlug).toBe("e2e-seller");
    expect(manifest.baselineFixtureOrders).toBe(0);
  });

  test.afterAll(async () => {
    if (orderId) {
      try {
        const ev = verifyDb(["order", orderId]);
        console.log(`FINAL_DB_ORDER_STATUS ${String(ev.status)} paymentCount=${String(ev.paymentCount)}`);
        expect(ev.paymentCount).toBe(0);
      } catch (e) {
        console.log(`FINAL_DB_VERIFY_FAILED ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    const cleanup = runFixture("CLEANUP_JSON", ["cleanup"]);
    console.log(`CLEANUP_EVIDENCE ${JSON.stringify(cleanup)}`);
    expect(cleanup.ok).toBeTruthy();
    expect(cleanup.remainingFixtureProducts).toBe(0);
  });

  test("prerequisites: fixture product is not publicly visible before creation", async ({ request }) => {
    const res = await request.get(`${API_BASE}/api/products?q=${encodeURIComponent(manifest.productTitle)}`);
    expect(res.status()).toBe(200);
    const data = (await res.json()) as { items: unknown[] };
    expect(data.items).toHaveLength(0);
  });

  test("seller creates and publishes product, customer carts and orders, seller sees order (real browser)", async ({ page, request }, testInfo) => {
    test.setTimeout(300_000);
    const totalForTwo = manifest.priceCents * 2;

    // ---- Seller: create product draft through the real form ----
    await login(page, manifest.sellerEmail);
    await page.goto("/dashboard/seller/products/new", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "New product" })).toBeVisible({ timeout: 15000 });

    await fieldByLabel(page, "Title").fill(manifest.productTitle);
    await fieldByLabel(page, "Description").fill(manifest.productDescription);
    await fieldByLabel(page, "Category").fill(manifest.category);
    await fieldByLabel(page, "Price (minor units)").fill(String(manifest.priceCents));
    await fieldByLabel(page, "Stock quantity").fill(String(manifest.stockQuantity));

    const createPromise = page.waitForResponse(
      (r) => r.url().includes("/api/seller/products") && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Create draft" }).click();
    const createRes = await createPromise;
    console.log(`PRODUCT_CREATE_HTTP status=${createRes.status()}`);
    expect(createRes.status()).toBe(201);
    const created = (await createRes.json()) as { id: string; status: string; title: string };
    productId = created.id;
    expect(productId).toBeTruthy();
    expect(created.status).toBe("DRAFT");

    await page.waitForURL(/\/dashboard\/seller\/products$/, { timeout: 20000 });
    const sellerCard = cardContaining(page, manifest.productTitle);
    await expect(sellerCard).toBeVisible({ timeout: 15000 });
    await expect(sellerCard).toContainText("DRAFT");

    // DRAFT is not publicly visible (real publication rule, no bypass).
    const draftPublic = await request.get(`${API_BASE}/api/products/${productId}`);
    console.log(`PRODUCT_DRAFT_PUBLIC_HTTP status=${draftPublic.status()}`);
    expect(draftPublic.status()).toBe(404);
    expect(String(verifyDb(["product", productId]).status)).toBe("DRAFT");

    // ---- Seller: publish through the real UI (seller self-publish, no admin approval) ----
    const publishPromise = page.waitForResponse(
      (r) => r.url().includes(`/seller/products/${productId}/publish`) && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await sellerCard.getByRole("button", { name: "Publish" }).click();
    const publishRes = await publishPromise;
    console.log(`PRODUCT_PUBLISH_HTTP status=${publishRes.status()}`);
    // BFF publish route normalizes success to 200 (Nest upstream POST is 201).
    expect(publishRes.status()).toBe(200);
    await expect(sellerCard).toContainText("ACTIVE", { timeout: 15000 });
    const afterPublish = verifyDb(["product", productId]);
    expect(afterPublish.status).toBe("ACTIVE");
    expect(afterPublish.stockQuantity).toBe(manifest.stockQuantity);
    expect(afterPublish.sellerProductCount).toBe(manifest.baselineSellerProducts + 1);
    await page.screenshot({ path: path.join(testInfo.outputDir, "seller-product-published.png"), fullPage: true });

    // ---- Customer: discover via public listing search, open detail ----
    await logout(page);
    await login(page, manifest.customerEmail);
    await page.goto("/products", { waitUntil: "domcontentloaded" });
    await page.getByPlaceholder("Search products").fill(manifest.productTitle);
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page.getByText(manifest.productTitle).first()).toBeVisible({ timeout: 15000 });
    const viewLinks = page.getByRole("link", { name: "View product" });
    await expect(viewLinks).toHaveCount(1);
    await viewLinks.first().click();
    await page.waitForURL(new RegExp(`/products/${productId}$`), { timeout: 15000 });
    await expect(page.getByRole("heading", { name: manifest.productTitle })).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Stock available:/)).toBeVisible();
    await expect(page.getByText(/Stock available:/)).toContainText(String(manifest.stockQuantity));

    // ---- Customer: add to cart (qty 1), verify cart; re-add to change qty to 2 (merge) ----
    const addOnce = async () => {
      const p = page.waitForResponse(
        (r) => r.url().includes("/api/cart/items") && r.request().method() === "POST",
        { timeout: 20000 },
      );
      await page.getByLabel("Quantity").fill("1");
      await page.getByRole("button", { name: "Add to cart" }).click();
      const r = await p;
      console.log(`CART_ADD_HTTP status=${r.status()}`);
      expect(r.ok()).toBeTruthy();
      await expect(page.getByText("Added to cart.")).toBeVisible({ timeout: 15000 });
    };
    await addOnce();

    await page.goto("/dashboard/customer/cart", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText(`${manifest.productTitle}`);
    await expect(page.locator("body")).toContainText("× 1");
    await expect(page.getByText(/25\.00/).first()).toBeVisible({ timeout: 15000 });
    let cart = verifyDb(["cart"]);
    expect((cart.fixtureItems as unknown[]).length).toBe(1);
    expect(((cart.fixtureItems as Array<Record<string, unknown>>)[0]).quantity).toBe(1);

    await page.goto(`/products/${productId}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: manifest.productTitle })).toBeVisible({ timeout: 15000 });
    await addOnce();

    await page.goto("/dashboard/customer/cart", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("× 2");
    await expect(page.getByText(/50\.00/).first()).toBeVisible({ timeout: 15000 });
    cart = verifyDb(["cart"]);
    const cartItem = (cart.fixtureItems as Array<Record<string, unknown>>)[0];
    expect(cartItem.quantity).toBe(2);
    expect(cartItem.lineTotalCents).toBe(totalForTwo);
    expect(cart.subtotalCents).toBe(totalForTwo);
    await page.screenshot({ path: path.join(testInfo.outputDir, "customer-cart-two-items.png"), fullPage: true });

    // ---- Negative: invalid quantity via UI (0) is rejected, cart unchanged ----
    await page.goto(`/products/${productId}`, { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: manifest.productTitle })).toBeVisible({ timeout: 15000 });
    await page.getByLabel("Quantity").fill("0");
    await page.getByRole("button", { name: "Add to cart" }).click();
    await expect(page.getByText(/quantity|invalid|failed|must/i).first()).toBeVisible({ timeout: 15000 });
    cart = verifyDb(["cart"]);
    expect(((cart.fixtureItems as Array<Record<string, unknown>>)[0]).quantity).toBe(2);

    // ---- Customer: checkout through real UI (stops at PENDING_PAYMENT; no payment initiation) ----
    await page.goto("/dashboard/customer/cart", { waitUntil: "domcontentloaded" });
    await expect(page.locator("body")).toContainText("× 2");
    const ship = {
      shippingName: "E2E Customer",
      shippingPhone: "0123456789",
      shippingAddressLine1: "House 1, Road 2, Test City",
      shippingCity: "Dhaka",
      shippingCountry: "BD",
    };
    await page.getByPlaceholder("Recipient name").fill(ship.shippingName);
    await page.getByPlaceholder("Phone number").fill(ship.shippingPhone);
    await page.getByPlaceholder("Street address").fill(ship.shippingAddressLine1);
    await page.getByPlaceholder("City").fill(ship.shippingCity);

    const checkoutPromise = page.waitForResponse(
      (r) => r.url().includes("/api/product-orders/checkout") && r.request().method() === "POST",
      { timeout: 20000 },
    );
    await page.getByRole("button", { name: "Place order" }).click();
    const checkoutRes = await checkoutPromise;
    console.log(`ORDER_CHECKOUT_HTTP status=${checkoutRes.status()}`);
    expect(checkoutRes.status()).toBe(201);
    const order = (await checkoutRes.json()) as { id: string; orderNumber: string; status: string; totalCents: number };
    orderId = order.id;
    orderNumber = order.orderNumber;
    expect(orderId).toBeTruthy();
    expect(order.status).toBe("PENDING_PAYMENT");
    expect(order.totalCents).toBe(totalForTwo);
    await expect(page.getByText(/Order created:/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Order created:/)).toContainText(orderNumber);
    await expect(page.getByText("Your cart is empty")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Place order" })).toBeDisabled();

    // DB persistence: order snapshot, stock decremented, NO payment record.
    const orderEv = verifyDb(["order", orderId]);
    expect(orderEv.status).toBe("PENDING_PAYMENT");
    expect(orderEv.totalCents).toBe(totalForTwo);
    expect(orderEv.subtotalCents).toBe(totalForTwo);
    expect(orderEv.paymentCount).toBe(0);
    expect(orderEv.paidAt).toBeNull();
    expect(orderEv.customerIsFixtureCustomer).toBeTruthy();
    expect(orderEv.sellerIsFixtureSeller).toBeTruthy();
    expect(orderEv.fixturePairingOrderCount).toBe(1);
    expect(orderEv.productStockAfter).toBe(manifest.stockQuantity - 2);
    const orderItem = (orderEv.items as Array<Record<string, unknown>>)[0];
    expect(orderItem.productTitle).toBe(manifest.productTitle);
    expect(orderItem.quantity).toBe(2);
    expect(orderItem.unitPriceCents).toBe(manifest.priceCents);
    expect(orderItem.lineTotalCents).toBe(totalForTwo);

    // ---- Duplicate submission: repeat checkout with empty cart creates nothing ----
    const dupRes = await page.request.post("/api/product-orders/checkout", { data: ship });
    console.log(`ORDER_DUPLICATE_CHECKOUT_HTTP status=${dupRes.status()}`);
    expect(dupRes.status()).toBe(400);
    expect(verifyDb(["order", orderId]).fixturePairingOrderCount).toBe(1);

    // ---- Customer orders: list, refresh persistence, detail (Pay button visible, NOT clicked) ----
    await page.goto("/dashboard/customer/product-orders", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("PENDING PAYMENT")).toBeVisible();
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 15000 });
    await page.locator(`a[href$="${orderId}"]`).click();
    await page.waitForURL(new RegExp(`/product-orders/${orderId}$`), { timeout: 15000 });
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 15000 });
    await expect(page.locator("body")).toContainText(`${manifest.productTitle}`);
    await expect(page.locator("body")).toContainText("× 2");
    await expect(page.getByRole("button", { name: "Pay now" })).toBeVisible();
    console.log("PAYMENT_BOUNDARY Pay now button present and intentionally NOT clicked (no payment initiation).");
    await page.screenshot({ path: path.join(testInfo.outputDir, "customer-order-detail-pending-payment.png"), fullPage: true });

    // ID substitution: unknown order id as the owning customer -> 404.
    const unknownRes = await page.request.get("/api/product-orders/00000000-0000-0000-0000-000000000000");
    console.log(`ORDER_UNKNOWN_ID_HTTP status=${unknownRes.status()}`);
    expect(unknownRes.status()).toBe(404);

    // Customer cannot create seller products (role guard).
    const custCreate = await page.request.post("/api/seller/products", {
      data: { title: "Customer Should Fail", description: "This payload must be rejected by role guard.", priceCents: 100, stockQuantity: 1 },
    });
    console.log(`CUSTOMER_CREATE_PRODUCT_HTTP status=${custCreate.status()}`);
    expect(custCreate.status()).toBe(403);

    // ---- Seller: sees same order; stock reflected; seller-side negatives ----
    await logout(page);
    await login(page, manifest.sellerEmail);
    await page.goto("/dashboard/seller/orders", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("PENDING PAYMENT")).toBeVisible();
    await page.screenshot({ path: path.join(testInfo.outputDir, "seller-orders-pending-payment.png"), fullPage: true });

    await page.goto("/dashboard/seller/products", { waitUntil: "domcontentloaded" });
    const sellerCard2 = cardContaining(page, manifest.productTitle);
    await expect(sellerCard2).toContainText("Stock 8", { timeout: 15000 });

    const invalidProduct = await page.request.post("/api/seller/products", {
      data: { title: "ab", description: "short", priceCents: -5, stockQuantity: 1 },
    });
    console.log(`SELLER_INVALID_PRODUCT_HTTP status=${invalidProduct.status()}`);
    expect(invalidProduct.status()).toBe(400);
    expect(verifyDb(["product", productId]).sellerProductCount).toBe(manifest.baselineSellerProducts + 1);

    const badTransition = await page.request.post(`/api/seller/orders/${orderId}/status`, { data: { status: "SHIPPED" } });
    console.log(`SELLER_INVALID_TRANSITION_HTTP status=${badTransition.status()}`);
    expect(badTransition.status()).toBe(409);
    expect(verifyDb(["order", orderId]).status).toBe("PENDING_PAYMENT");

    // ---- Other seller (e2e-both): cannot see or mutate the order/product ----
    await logout(page);
    await login(page, manifest.otherSellerEmail);
    await page.goto("/dashboard/seller/orders", { waitUntil: "domcontentloaded" });
    await expect(page.getByText("No orders yet")).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(orderNumber)).toHaveCount(0);
    const otherGet = await page.request.get(`/api/product-orders/${orderId}`);
    console.log(`OTHER_SELLER_GET_ORDER_HTTP status=${otherGet.status()}`);
    expect(otherGet.status()).toBe(403);
    const otherPatch = await page.request.patch(`/api/seller/products/${productId}`, { data: { priceCents: 1 } });
    console.log(`OTHER_SELLER_PATCH_PRODUCT_HTTP status=${otherPatch.status()}`);
    expect(otherPatch.status()).toBe(404);
    const otherStatus = await page.request.post(`/api/seller/orders/${orderId}/status`, { data: { status: "CANCELLED" } });
    console.log(`OTHER_SELLER_SET_STATUS_HTTP status=${otherStatus.status()}`);
    expect(otherStatus.status()).toBe(404);
    const prodAfterOther = verifyDb(["product", productId]);
    expect(prodAfterOther.priceCents).toBe(manifest.priceCents);
    expect(prodAfterOther.stockQuantity).toBe(manifest.stockQuantity - 2);
    expect(verifyDb(["order", orderId]).status).toBe("PENDING_PAYMENT");

    // ---- Freelancer without seller capability: UI alert + API 403 ----
    await logout(page);
    await login(page, manifest.noProfileFreelancerEmail);
    await page.goto("/dashboard/seller/products", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(/Seller profile required/)).toBeVisible({ timeout: 15000 });
    const noProfileCreate = await page.request.post("/api/seller/products", {
      data: { title: "No Profile Product", description: "Must be rejected without a seller profile.", priceCents: 100, stockQuantity: 1 },
    });
    console.log(`NO_PROFILE_CREATE_PRODUCT_HTTP status=${noProfileCreate.status()}`);
    expect(noProfileCreate.status()).toBe(403);

    // ---- Unrelated synthetic user: order access denied ----
    await logout(page);
    await login(page, manifest.unrelatedEmail);
    const unrelatedGet = await page.request.get(`/api/product-orders/${orderId}`);
    console.log(`UNRELATED_GET_ORDER_HTTP status=${unrelatedGet.status()}`);
    expect(unrelatedGet.status()).toBe(403);
    const unrelatedSellerOrders = await page.request.get("/api/seller/orders");
    console.log(`UNRELATED_SELLER_ORDERS_HTTP status=${unrelatedSellerOrders.status()}`);
    expect(unrelatedSellerOrders.status()).toBe(403);

    // ---- Unauthenticated: denied ----
    await page.context().clearCookies();
    const anonOrders = await page.request.get("/api/product-orders/me");
    console.log(`ANON_MY_ORDERS_HTTP status=${anonOrders.status()}`);
    expect(anonOrders.status()).toBe(401);
    const anonCreate = await page.request.post("/api/seller/products", {
      data: { title: "Anon Product", description: "Must be rejected unauthenticated.", priceCents: 100, stockQuantity: 1 },
    });
    console.log(`ANON_CREATE_PRODUCT_HTTP status=${anonCreate.status()}`);
    expect(anonCreate.status()).toBe(401);

    // ---- Final: owning customer still sees the unchanged PENDING_PAYMENT order ----
    await login(page, manifest.customerEmail);
    await page.goto("/dashboard/customer/product-orders", { waitUntil: "domcontentloaded" });
    await expect(page.getByText(orderNumber)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText("PENDING PAYMENT")).toBeVisible();
    const finalEv = verifyDb(["order", orderId]);
    expect(finalEv.status).toBe("PENDING_PAYMENT");
    expect(finalEv.paymentCount).toBe(0);
    await page.screenshot({ path: path.join(testInfo.outputDir, "customer-order-final.png"), fullPage: true });
  });
});
