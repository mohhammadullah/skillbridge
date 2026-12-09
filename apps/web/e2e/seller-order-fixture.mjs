/* eslint-env node */
/* global process, console, URL */
/**
 * Deterministic local-only fixture for the Phase 15A.2 seller product/cart/order browser E2E.
 *
 * Modes:
 *   node seller-order-fixture.mjs setup                     -> verify prerequisites, clean prior fixture residue, print FIXTURE_JSON:<manifest>
 *   node seller-order-fixture.mjs verify cart               -> customer cart evidence for the fixture product (read-only)
 *   node seller-order-fixture.mjs verify product <id>       -> product evidence (read-only)
 *   node seller-order-fixture.mjs verify order <id>         -> order/payment evidence (read-only)
 *   node seller-order-fixture.mjs cleanup                   -> delete only fixture-owned residue, print CLEANUP_JSON:<summary>
 *
 * Safety: refuses to run unless DATABASE_URL (from prisma/.env) parses to a
 * localhost/127.0.0.1/::1 Postgres target whose current_database() matches.
 * Never prints the URL or credentials. Only existing synthetic @skillbridge.test
 * accounts are used. The product itself is created through the real seller UI by
 * the spec (never via direct DB writes); this helper only prepares prerequisites
 * and cleans up tracked residue from prior aborted fixture runs.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..", "..", "..");
const manifestPath = path.join(scriptDir, ".seller-order-fixture-manifest.json");

const FIXTURE = {
  customerEmail: "e2e-customer@skillbridge.test",
  sellerEmail: "e2e-seller@skillbridge.test",
  otherSellerEmail: "e2e-both@skillbridge.test",
  noProfileFreelancerEmail: "e2e-freelancer@skillbridge.test",
  unrelatedEmail: "e2e-provider@skillbridge.test",
  productTitle: "E2E Seller Cart Product",
  productDescription: "Deterministic synthetic product for the Phase 15A.2 seller cart order browser E2E.",
  category: "e2e-seller-test",
  priceCents: 2500,
  stockQuantity: 10,
  currency: "BDT",
};

function loadEnv(file) {
  const env = {};
  try {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m) {
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        env[m[1]] = v;
      }
    }
  } catch { /* handled by caller */ }
  return env;
}

function assertLocalDb(rawUrl) {
  if (!rawUrl) throw new Error("Refusing to run: DATABASE_URL is missing (cannot verify local-only target)");
  let u;
  try { u = new URL(rawUrl); } catch { throw new Error("Refusing to run: DATABASE_URL is unparseable (ambiguous target)"); }
  if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") {
    throw new Error("Refusing to run: DATABASE_URL scheme is not postgres (ambiguous target)");
  }
  const host = (u.hostname || "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("Refusing to run: DATABASE_URL host is not a verified local host (remote/ambiguous target refused)");
  }
  const db = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!db) throw new Error("Refusing to run: DATABASE_URL has no database name (ambiguous target)");
  return { host, db };
}

async function openPrisma() {
  const env = loadEnv(path.resolve(repoRoot, "prisma/.env"));
  const dbUrl = env.DATABASE_URL || process.env.DATABASE_URL;
  const identity = assertLocalDb(dbUrl);
  const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve(repoRoot, "prisma")] }));
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const rows = await prisma.$queryRawUnsafe(`SELECT current_database() AS db`);
  const serverDb = String(rows[0]?.db ?? "");
  if (serverDb !== identity.db) {
    await prisma.$disconnect().catch(() => {});
    throw new Error("Refusing to run: server current_database() does not match the verified local target (ambiguous target)");
  }
  return { prisma, identity };
}

async function loadUsers(prisma) {
  const wanted = [
    ["customer", FIXTURE.customerEmail, "CUSTOMER"],
    ["seller", FIXTURE.sellerEmail, "FREELANCER"],
    ["otherSeller", FIXTURE.otherSellerEmail, "FREELANCER"],
    ["noProfileFreelancer", FIXTURE.noProfileFreelancerEmail, "FREELANCER"],
    ["unrelated", FIXTURE.unrelatedEmail, "FREELANCER"],
  ];
  const users = {};
  for (const [key, email, role] of wanted) {
    const u = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, role: true } });
    if (!u) throw new Error(`Refusing to run: required existing synthetic user ${email} not found (run the existing e2e seeder first)`);
    if (u.role !== role) throw new Error(`Refusing to run: synthetic user ${email} has unexpected role ${u.role} (collision with non-fixture record)`);
    users[key] = u;
  }
  return users;
}

/** Delete only residue of prior aborted fixture runs: products with the exact fixture
 *  title owned by the fixture seller, their orders (fixture customer+seller pairing),
 *  related notifications, and cart items referencing them. Refuses if any such order
 *  has a payment record (payment boundary: never delete paid history blindly). */
async function deleteFixtureResidue(prisma, users) {
  const products = await prisma.product.findMany({
    where: { sellerId: users.seller.id, title: FIXTURE.productTitle },
    select: { id: true },
  });
  const productIds = products.map((p) => p.id);
  const summary = { products: 0, orders: 0, notifications: 0, cartItems: 0 };
  if (productIds.length === 0) return summary;

  const orders = await prisma.productOrder.findMany({
    where: { customerId: users.customer.id, sellerId: users.seller.id, items: { some: { productId: { in: productIds } } } },
    select: { id: true },
  });
  const orderIds = orders.map((o) => o.id);
  if (orderIds.length > 0) {
    const payments = await prisma.payment.count({ where: { productOrderId: { in: orderIds } } });
    if (payments > 0) throw new Error("Refusing cleanup: fixture residue order has a payment record (payment boundary); manual inspection required");
    const n = await prisma.notification.deleteMany({ where: { resourceType: "PRODUCT_ORDER", resourceId: { in: orderIds } } });
    summary.notifications = n.count;
    const d = await prisma.productOrder.deleteMany({ where: { id: { in: orderIds } } });
    summary.orders = d.count;
  }
  const ci = await prisma.cartItem.deleteMany({ where: { productId: { in: productIds } } });
  summary.cartItems = ci.count;
  await prisma.productImage.deleteMany({ where: { productId: { in: productIds } } });
  const dp = await prisma.product.deleteMany({ where: { id: { in: productIds } } });
  summary.products = dp.count;
  return summary;
}

async function setup() {
  const { prisma, identity } = await openPrisma();
  try {
    // Phase 1: read-only preflight.
    const users = await loadUsers(prisma);
    const baseSlug = "e2e-seller-cart-product";
    const slugCollision = await prisma.product.findFirst({
      where: { slug: { startsWith: baseSlug }, sellerId: { not: users.seller.id } },
      select: { id: true, slug: true },
    });
    if (slugCollision) throw new Error("Refusing to run: fixture product slug exists under a different seller (collision with existing record)");
    const otherSellerProfile = await prisma.sellerProfile.findUnique({ where: { userId: users.otherSeller.id }, select: { id: true, status: true } });
    if (!otherSellerProfile || otherSellerProfile.status !== "ACTIVE") {
      throw new Error("Refusing to run: other-seller synthetic account lacks an ACTIVE seller profile (run the existing e2e seeder first)");
    }
    const noProfile = await prisma.sellerProfile.findUnique({ where: { userId: users.noProfileFreelancer.id }, select: { id: true } });
    if (noProfile) throw new Error("Refusing to run: no-profile freelancer unexpectedly has a seller profile (negative-test precondition broken)");

    // Phase 2: remove only prior fixture residue, then ensure seller profile prerequisite.
    const residueRemoved = await deleteFixtureResidue(prisma, users);

    let sellerProfile = await prisma.sellerProfile.findUnique({ where: { userId: users.seller.id } });
    const sellerProfileCreated = !sellerProfile;
    if (!sellerProfile) {
      sellerProfile = await prisma.sellerProfile.create({
        data: { userId: users.seller.id, displayName: "E2E Seller", slug: "e2e-seller", status: "ACTIVE" },
      });
    }
    if (sellerProfile.status !== "ACTIVE") throw new Error("Refusing to run: fixture seller profile is not ACTIVE");
    if (sellerProfile.slug !== "e2e-seller") throw new Error("Refusing to run: fixture seller profile slug mismatch (collision with existing record)");

    const cartBefore = await prisma.cart.findUnique({ where: { userId: users.customer.id }, select: { id: true } });
    const baselineSellerProducts = await prisma.product.count({ where: { sellerId: users.seller.id } });
    const baselineFixtureOrders = await prisma.productOrder.count({ where: { customerId: users.customer.id, sellerId: users.seller.id } });

    const manifest = {
      ok: true,
      dbHost: identity.host,
      dbName: identity.db,
      customerEmail: users.customer.email,
      customerId: users.customer.id,
      sellerEmail: users.seller.email,
      sellerId: users.seller.id,
      sellerProfileId: sellerProfile.id,
      sellerProfileSlug: sellerProfile.slug,
      sellerProfileCreated,
      otherSellerEmail: users.otherSeller.email,
      otherSellerId: users.otherSeller.id,
      noProfileFreelancerEmail: users.noProfileFreelancer.email,
      unrelatedEmail: users.unrelated.email,
      productTitle: FIXTURE.productTitle,
      productDescription: FIXTURE.productDescription,
      category: FIXTURE.category,
      priceCents: FIXTURE.priceCents,
      stockQuantity: FIXTURE.stockQuantity,
      currency: FIXTURE.currency,
      customerCartExistedBefore: Boolean(cartBefore),
      baselineSellerProducts,
      baselineFixtureOrders,
      residueRemoved,
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`FIXTURE_JSON:${JSON.stringify(manifest)}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyCart() {
  const { prisma } = await openPrisma();
  try {
    const customer = await prisma.user.findUnique({ where: { email: FIXTURE.customerEmail }, select: { id: true } });
    const cart = await prisma.cart.findUnique({ where: { userId: customer.id }, include: { items: { include: { product: true } } } });
    const items = (cart?.items ?? []).map((i) => ({
      productTitle: i.product.title,
      quantity: i.quantity,
      unitPriceCents: i.product.priceCents,
      lineTotalCents: i.product.priceCents * i.quantity,
    }));
    const fixtureItems = items.filter((i) => i.productTitle === FIXTURE.productTitle);
    const evidence = {
      ok: true,
      cartId: cart?.id ?? null,
      itemCount: items.length,
      fixtureItems,
      subtotalCents: items.reduce((s, i) => s + i.lineTotalCents, 0),
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyProduct(productId) {
  if (!productId) throw new Error("verify product requires a productId argument");
  const { prisma } = await openPrisma();
  try {
    const p = await prisma.product.findUnique({
      where: { id: productId },
      include: { seller: { select: { email: true } } },
    });
    if (!p) throw new Error(`Product ${productId} not found in local DB`);
    const sellerProductCount = await prisma.product.count({ where: { sellerId: p.sellerId } });
    const evidence = {
      ok: true,
      productId: p.id,
      title: p.title,
      slug: p.slug,
      status: p.status,
      priceCents: p.priceCents,
      stockQuantity: p.stockQuantity,
      category: p.category,
      sellerEmail: p.seller.email,
      sellerIsFixtureSeller: p.seller.email === FIXTURE.sellerEmail,
      sellerProductCount,
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
    return evidence;
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyOrder(orderId) {
  if (!orderId) throw new Error("verify order requires an orderId argument");
  const { prisma } = await openPrisma();
  try {
    const o = await prisma.productOrder.findUnique({
      where: { id: orderId },
      include: { customer: { select: { email: true } }, seller: { select: { email: true } }, items: true },
    });
    if (!o) throw new Error(`Product order ${orderId} not found in local DB`);
    const paymentCount = await prisma.payment.count({ where: { productOrderId: o.id } });
    const fixturePairingOrderCount = await prisma.productOrder.count({ where: { customerId: o.customerId, sellerId: o.sellerId } });
    const product = o.items[0] ? await prisma.product.findUnique({ where: { id: o.items[0].productId }, select: { stockQuantity: true, status: true } }) : null;
    const evidence = {
      ok: true,
      orderId: o.id,
      orderNumber: o.orderNumber,
      status: o.status,
      subtotalCents: o.subtotalCents,
      shippingCents: o.shippingCents,
      discountCents: o.discountCents,
      totalCents: o.totalCents,
      currency: o.currency,
      paidAt: o.paidAt ? o.paidAt.toISOString() : null,
      customerEmail: o.customer.email,
      sellerEmail: o.seller.email,
      customerIsFixtureCustomer: o.customer.email === FIXTURE.customerEmail,
      sellerIsFixtureSeller: o.seller.email === FIXTURE.sellerEmail,
      items: o.items.map((i) => ({ productTitle: i.productTitle, quantity: i.quantity, unitPriceCents: i.unitPriceCents, lineTotalCents: i.lineTotalCents })),
      paymentCount,
      fixturePairingOrderCount,
      productStockAfter: product?.stockQuantity ?? null,
      productStatusAfter: product?.status ?? null,
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
    return evidence;
  } finally {
    await prisma.$disconnect();
  }
}

async function cleanup() {
  if (!fs.existsSync(manifestPath)) throw new Error("No fixture manifest found; nothing to clean up (refusing blind cleanup)");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const { prisma } = await openPrisma();
  try {
    const users = await loadUsers(prisma);
    const removed = await deleteFixtureResidue(prisma, users);

    // Remove the customer cart row only if the fixture created it and it is now empty.
    let cartDeleted = false;
    if (!manifest.customerCartExistedBefore) {
      const cart = await prisma.cart.findUnique({ where: { userId: users.customer.id }, include: { items: true } });
      if (cart && cart.items.length === 0) {
        await prisma.cart.delete({ where: { id: cart.id } });
        cartDeleted = true;
      }
    }

    // Remove the seller profile only if this fixture created it and nothing references it.
    let sellerProfileDeleted = false;
    if (manifest.sellerProfileCreated) {
      const remainingProducts = await prisma.product.count({ where: { sellerProfileId: manifest.sellerProfileId } });
      const remainingOrders = await prisma.productOrder.count({ where: { sellerProfileId: manifest.sellerProfileId } });
      if (remainingProducts === 0 && remainingOrders === 0) {
        await prisma.sellerProfile.delete({ where: { id: manifest.sellerProfileId } });
        sellerProfileDeleted = true;
      }
    }

    const remainingFixtureProducts = await prisma.product.count({ where: { sellerId: users.seller.id, title: FIXTURE.productTitle } });
    const remainingFixtureOrders = await prisma.productOrder.count({ where: { customerId: users.customer.id, sellerId: users.seller.id } });
    const summary = {
      ok: true,
      removed,
      cartDeleted,
      sellerProfileDeleted,
      remainingFixtureProducts,
      remainingFixtureOrders,
      baselineSellerProducts: manifest.baselineSellerProducts,
      sellerProductsNow: await prisma.product.count({ where: { sellerId: users.seller.id } }),
      customerOrdersNow: await prisma.productOrder.count({ where: { customerId: users.customer.id } }),
    };
    if (summary.remainingFixtureProducts !== 0 || summary.remainingFixtureOrders !== manifest.baselineFixtureOrders) {
      throw new Error(`Cleanup verification failed: residue remains (products=${summary.remainingFixtureProducts}, fixtureOrders=${summary.remainingFixtureOrders}, baseline=${manifest.baselineFixtureOrders})`);
    }
    console.log(`CLEANUP_JSON:${JSON.stringify(summary)}`);
    return summary;
  } finally {
    await prisma.$disconnect();
  }
}

const mode = process.argv[2] || "setup";
if (mode === "setup") await setup();
else if (mode === "verify" && process.argv[3] === "cart") await verifyCart();
else if (mode === "verify" && process.argv[3] === "product") await verifyProduct(process.argv[4]);
else if (mode === "verify" && process.argv[3] === "order") await verifyOrder(process.argv[4]);
else if (mode === "cleanup") await cleanup();
else throw new Error(`Unknown mode/args: ${process.argv.slice(2).join(" ")} (expected setup|verify cart|verify product <id>|verify order <id>|cleanup)`);
