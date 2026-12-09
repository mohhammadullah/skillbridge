/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
function loadEnv(file) { try { const txt = fs.readFileSync(file, "utf8"); for (const line of txt.split(/\r?\n/)) { const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if (m && !process.env[m[1]]) { let v = m[2].trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1); process.env[m[1]] = v; } } } catch { /* ignore */ } }
loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase1453a_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const customer = await p.user.create({ data: { email: `poc_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const other = await p.user.create({ data: { email: `poo_${Date.now()}@test.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });
  const seller = await p.user.create({ data: { email: `pos_${Date.now()}@test.local`, name: "S", passwordHash: "hash", role: "FREELANCER" } });
  const sellerProfile = await p.sellerProfile.create({ data: { userId: seller.id, displayName: "Seller", slug: `seller-${Date.now()}`, status: "ACTIVE" } });
  const product = await p.product.create({ data: { sellerId: seller.id, sellerProfileId: sellerProfile.id, title: "P", slug: `p-${Date.now()}`, description: "Desc", priceCents: 2500, currency: "BDT", stockQuantity: 10, status: "ACTIVE" } });
  async function makeProductOrder(label, status = "PENDING_PAYMENT", amountCents = 5000) {
    return p.productOrder.create({ data: { orderNumber: `PO-${label}-${Date.now()}`, customerId: customer.id, sellerId: seller.id, sellerProfileId: sellerProfile.id, status, currency: "BDT", subtotalCents: amountCents, shippingCents: 0, discountCents: 0, totalCents: amountCents, shippingName: "N", shippingPhone: "1", shippingAddressLine1: "A", shippingCity: "Dhaka", items: { create: [{ productId: product.id, sellerProfileId: sellerProfile.id, productTitle: "P", unitPriceCents: amountCents, quantity: 1, lineTotalCents: amountCents, currency: "BDT" }] } } });
  }
  return { p, customer, other, seller, makeProductOrder };
}

function loadService() { const mod = require(path.resolve("apps/api/dist/payments/payments.service.js")); return mod.PaymentsService; }
function makeSvc(PaymentsService, prismaClient, verification) {
  const svc = new PaymentsService(prismaClient);
  svc.provider = { name: "sslcommerz", isConfigured: () => true, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => verification, validateTransaction: async () => verification };
  return svc;
}

async function main() {
  const { p, customer, other, seller, makeProductOrder } = await bootstrap();
  const PaymentsService = loadService();

  await test("ProductOrder payment initiation enforces ownership and eligible status", async () => {
    const po = await makeProductOrder(1, "PENDING_PAYMENT", 5000);
    const svc = new PaymentsService(p);
    svc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid:false,eventId:"",eventType:"x" }), validateTransaction: async () => ({ valid:false,eventId:"",eventType:"x" }) };
    await assert.rejects(() => svc.initiateProductOrderPayment({ id: other.id, role: "CUSTOMER", email: "o@t.local", name: "O" }, po.id), /access/);
    const cancelled = await makeProductOrder(2, "CANCELLED", 5000);
    await assert.rejects(() => svc.initiateProductOrderPayment({ id: customer.id, role: "CUSTOMER", email: customer.email, name: "C" }, cancelled.id), /pending unpaid/i);
  });

  await test("verified ProductOrder settlement marks paid once and creates seller earning/ledger (mocked)", async () => {
    const po = await makeProductOrder(3, "PENDING_PAYMENT", 5000);
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: seller.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_po_3_${Date.now()}`, idempotencyKey: `idem_po_3_${Date.now()}` } });
    const svc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_po_3", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const res = await svc.handleWebhook("sslcommerz", "{}", {}, { val_id: "val_po_3", tran_id: payment.providerReference });
    assert.equal(res.ok, true);
    const updatedPo = await p.productOrder.findUnique({ where: { id: po.id } });
    const updatedPay = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updatedPo.status, "PAID");
    assert.equal(updatedPay.status, "SUCCEEDED");
    assert.equal(await p.sellerEarning.count({ where: { paymentId: payment.id } }), 1);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 0);
    // Approved 2% payee-only fee (15C.1): customer charged 5000 unchanged; seller net 4900 after 100 fee.
    assert.equal(updatedPay.amountCents, 5000);
    const sellerEarning = await p.sellerEarning.findUnique({ where: { paymentId: payment.id } });
    assert.equal(sellerEarning.grossAmountCents, 5000);
    assert.equal(sellerEarning.platformFeeCents, 100);
    assert.equal(sellerEarning.netAmountCents, 4900);
    assert.equal(sellerEarning.platformFeeBps, 200);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id, type: "PLATFORM_FEE" } }), 1);
  });

  await test("duplicate/concurrent ProductOrder callbacks do not double-settle", async () => {
    const po = await makeProductOrder(4, "PENDING_PAYMENT", 7000);
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: seller.id, amountCents: 7000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_po_4_${Date.now()}`, idempotencyKey: `idem_po_4_${Date.now()}` } });
    const verification = { valid: true, eventId: "val_po_4", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 7000, currency: "BDT", riskLevel: "0", verifySignValid: true };
    const run = async () => { const c = prisma(); const svc = makeSvc(PaymentsService, c, verification); try { return await svc.handleWebhook("sslcommerz", "{}", {}, {}); } finally { await c.$disconnect(); } };
    await Promise.all([run(), run(), run()]);
    assert.equal((await p.productOrder.findUnique({ where: { id: po.id } })).status, "PAID");
    assert.equal(await p.sellerEarning.count({ where: { paymentId: payment.id } }), 1);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.webhookEvent.count({ where: { provider: "sslcommerz", eventId: "val_po_4" } }), 1);
  });

  await test("risk-held ProductOrder payment does not settle order or create earnings", async () => {
    const po = await makeProductOrder(5, "PENDING_PAYMENT", 6000);
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: seller.id, amountCents: 6000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_po_5_${Date.now()}`, idempotencyKey: `idem_po_5_${Date.now()}` } });
    const svc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_po_5", eventType: "VALIDATED", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 6000, currency: "BDT", riskLevel: "1", riskTitle: "High risk", verifySignValid: true });
    const res = await svc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(res.riskHold, true);
    assert.equal((await p.productOrder.findUnique({ where: { id: po.id } })).status, "PENDING_PAYMENT");
    assert.equal(await p.sellerEarning.count({ where: { paymentId: payment.id } }), 0);
  });

  await test("wrong amount/currency and cross-resource mismatch are rejected", async () => {
    const po = await makeProductOrder(6, "PENDING_PAYMENT", 4000);
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: seller.id, amountCents: 4000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_po_6_${Date.now()}`, idempotencyKey: `idem_po_6_${Date.now()}` } });
    const badAmt = makeSvc(PaymentsService, p, { valid: true, eventId: "val_po_6a", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 3999, currency: "BDT", riskLevel: "0", verifySignValid: true });
    await assert.rejects(() => badAmt.handleWebhook("sslcommerz", "{}", {}, {}));
    const badCur = makeSvc(PaymentsService, p, { valid: true, eventId: "val_po_6b", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 4000, currency: "USD", riskLevel: "0", verifySignValid: true });
    await assert.rejects(() => badCur.handleWebhook("sslcommerz", "{}", {}, {}));
    assert.equal((await p.productOrder.findUnique({ where: { id: po.id } })).status, "PENDING_PAYMENT");

    // cross-resource mismatch: payment references product order but callback tran belongs to other product order
    const po2 = await makeProductOrder(7, "PENDING_PAYMENT", 4000);
    const pay2 = await p.payment.create({ data: { productOrderId: po2.id, customerId: customer.id, freelancerId: seller.id, amountCents: 4000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_po_7_${Date.now()}`, idempotencyKey: `idem_po_7_${Date.now()}` } });
    const mismatchSvc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_po_7", eventType: "VALID", providerReference: pay2.providerReference, status: "SUCCEEDED", amountCents: 4000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    await mismatchSvc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal((await p.productOrder.findUnique({ where: { id: po2.id } })).status, "PAID");
    assert.equal((await p.productOrder.findUnique({ where: { id: po.id } })).status, "PENDING_PAYMENT"); // untouched
  });

  await test("P-07 expiry: aged product payment cancels order and restores stock exactly once", async () => {
    const svc = new PaymentsService(p);
    const product = await p.product.findFirst({ where: { sellerId: seller.id } });
    await p.product.update({ where: { id: product.id }, data: { stockQuantity: 3, status: "ACTIVE" } });
    const po = await makeProductOrder(91, "PENDING_PAYMENT", 5000); // single item, qty 1
    const pay = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: seller.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_15c7_po_${Date.now()}`, idempotencyKey: `idem_15c7_po_${Date.now()}`, createdAt: new Date(Date.now() - 31 * 60000) } });
    const r1 = await svc.expireStalePayments(100);
    assert.ok(r1.expiredCount >= 1);
    assert.ok(r1.stockRestoredOrderCount >= 1);
    assert.equal((await p.payment.findUnique({ where: { id: pay.id } })).status, "EXPIRED");
    assert.equal((await p.productOrder.findUnique({ where: { id: po.id } })).status, "CANCELLED");
    assert.equal((await p.product.findUnique({ where: { id: product.id } })).stockQuantity, 4);
    const r2 = await svc.expireStalePayments(100);
    assert.equal(r2.expiredCount, 0);
    assert.equal((await p.product.findUnique({ where: { id: product.id } })).stockQuantity, 4);
    // Initiation stays blocked (order no longer pending-payment).
    await assert.rejects(() => svc.initiateProductOrderPayment({ id: customer.id, role: "CUSTOMER", email: customer.email, name: "C" }, po.id), /pending unpaid/i);
  });

  await test("P-10: non-BDT product-order initiation is rejected and creates no payment", async () => {
    const po = await makeProductOrder(92, "PENDING_PAYMENT", 5000);
    await p.productOrder.update({ where: { id: po.id }, data: { currency: "USD" } });
    const svc = new PaymentsService(p);
    svc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: false, eventId: "", eventType: "x" }), validateTransaction: async () => ({ valid: false, eventId: "", eventType: "x" }) };
    await assert.rejects(() => svc.initiateProductOrderPayment({ id: customer.id, role: "CUSTOMER", email: customer.email, name: "C" }, po.id), /Only BDT payments are supported/);
    assert.equal(await p.payment.count({ where: { productOrderId: po.id } }), 0);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
