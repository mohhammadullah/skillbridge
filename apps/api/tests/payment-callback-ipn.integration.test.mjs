/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
function loadEnv(file) {
  try { const txt = fs.readFileSync(file, "utf8"); for (const line of txt.split(/\r?\n/)) { const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if (m && !process.env[m[1]]) { let v = m[2].trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1); process.env[m[1]] = v; } } } catch { /* ignore */ }
}
loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase14521_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const customer = await p.user.create({ data: { email: `cb_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `fb_${Date.now()}@test.local`, name: "F", passwordHash: "hash", role: "FREELANCER" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `cbcat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `cbsvc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  async function makePaidOrder(label, amountCents = 5000) {
    const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date(`2026-12-${10 + label}T09:00:00.000Z`), endAt: new Date(`2026-12-${10 + label}T10:00:00.000Z`), timezone: "UTC", status: "ACCEPTED" } });
    const contract = await p.contract.create({ data: { contractNumber: `CTR-${label}-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: amountCents, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order = await p.order.create({ data: { orderNumber: `ORD-${label}-${Date.now()}`, contractId: contract.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });
    const payment = await p.payment.create({ data: { orderId: order.id, customerId: customer.id, freelancerId: freelancer.id, amountCents, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_${label}_${Date.now()}`, idempotencyKey: `idem_${label}_${Date.now()}` } });
    return { order, payment };
  }
  return { p, makePaidOrder };
}

function makeSignedPayload(fields, storePassword, verifyKeyOrder) {
  const keys = verifyKeyOrder ?? Object.keys(fields);
  const parts = keys.map((k) => `${k}=${fields[k]}`);
  parts.push(`store_passwd=${createHash("md5").update(storePassword).digest("hex")}`);
  const verify_sign = createHash("md5").update(parts.join("&")).digest("hex");
  return { ...fields, verify_key: keys.join(","), verify_sign };
}

async function main() {
  const { p, makePaidOrder } = await bootstrap();
  const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
  const { SslCommerzPaymentProvider } = require(path.resolve("apps/api/dist/payments/providers/sslcommerz-payment.provider.js"));

  const env = { SSLCOMMERZ_STORE_ID: "store1", SSLCOMMERZ_STORE_PASSWORD: "secretpw", SSLCOMMERZ_IS_LIVE: "false", SSLCOMMERZ_SUCCESS_URL: "https://e/s", SSLCOMMERZ_FAIL_URL: "https://e/f", SSLCOMMERZ_CANCEL_URL: "https://e/c" };

  function makeSvcWithValidation(validationBody) {
    const svc = new PaymentsService(p);
    svc.provider = new SslCommerzPaymentProvider(env, async () => ({ ok: true, status: 200, json: async () => validationBody, text: async () => JSON.stringify(validationBody) }));
    return svc;
  }

  await test("missing/wrong IPN store_id rejected; valid signed IPN with matching store_id accepted", async () => {
    const { payment } = await makePaidOrder(1, 5000);
    const svc = makeSvcWithValidation({ status: "VALID", val_id: "val_ipn_1", tran_id: payment.providerReference, amount: "50.00", currency: "BDT", risk_level: "0" });
    const wrong = makeSignedPayload({ val_id: "val_ipn_1", tran_id: payment.providerReference, status: "VALID", amount: "50.00", currency: "BDT", store_id: "wrong" }, env.SSLCOMMERZ_STORE_PASSWORD);
    await assert.rejects(() => svc.handleWebhook("sslcommerz", JSON.stringify(wrong), {}, wrong));
    const missing = makeSignedPayload({ val_id: "val_ipn_1m", tran_id: payment.providerReference, status: "VALID", amount: "50.00", currency: "BDT", store_id: "" }, env.SSLCOMMERZ_STORE_PASSWORD);
    // missing store_id becomes empty string which fails match
    await assert.rejects(() => svc.handleWebhook("sslcommerz", JSON.stringify(missing), {}, missing));

    const ok = makeSignedPayload({ val_id: "val_ipn_1", tran_id: payment.providerReference, status: "VALID", amount: "50.00", currency: "BDT", store_id: env.SSLCOMMERZ_STORE_ID }, env.SSLCOMMERZ_STORE_PASSWORD);
    const res = await svc.handleWebhook("sslcommerz", JSON.stringify(ok), {}, ok);
    assert.equal(res.ok, true);
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "SUCCEEDED");
  });

  await test("unsigned browser success callback with valid server-side validation succeeds (mocked)", async () => {
    const { payment } = await makePaidOrder(2, 2500);
    const svc = makeSvcWithValidation({ status: "VALID", val_id: "val_cb_2", tran_id: payment.providerReference, amount: "25.00", currency: "BDT", risk_level: "0" });
    // no verify_sign/verify_key in payload - browser callback path must still work via validation API
    const res = await svc.handleBrowserCallback("sslcommerz", "success", { val_id: "val_cb_2", tran_id: payment.providerReference });
    assert.equal(res.ok, true);
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "SUCCEEDED");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
  });

  await test("browser callback with invalid val_id or mismatched transaction/amount/currency is rejected", async () => {
    const { payment } = await makePaidOrder(3, 3000);
    const svc = makeSvcWithValidation({ status: "INVALID_TRANSACTION", val_id: "bad", tran_id: payment.providerReference, amount: "30.00", currency: "BDT" });
    const badVal = await svc.handleBrowserCallback("sslcommerz", "success", { val_id: "bad", tran_id: payment.providerReference });
    assert.equal(badVal.ok, false);
    let updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");

    const svcMismatch = makeSvcWithValidation({ status: "VALID", val_id: "val_cb_3", tran_id: payment.providerReference, amount: "29.99", currency: "BDT", risk_level: "0" });
    const badAmt = await svcMismatch.handleBrowserCallback("sslcommerz", "success", { val_id: "val_cb_3", tran_id: payment.providerReference });
    assert.equal(badAmt.ok, false);
    updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");

    const svcCur = makeSvcWithValidation({ status: "VALID", val_id: "val_cb_3c", tran_id: payment.providerReference, amount: "30.00", currency: "USD", risk_level: "0" });
    const badCur = await svcCur.handleBrowserCallback("sslcommerz", "success", { val_id: "val_cb_3c", tran_id: payment.providerReference });
    assert.equal(badCur.ok, false);
    updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");
  });

  await test("duplicate browser callback and IPN for same transaction converge idempotently", async () => {
    const { payment } = await makePaidOrder(4, 4000);
    const svc = makeSvcWithValidation({ status: "VALID", val_id: "val_same_4", tran_id: payment.providerReference, amount: "40.00", currency: "BDT", risk_level: "0" });
    const cb = await svc.handleBrowserCallback("sslcommerz", "success", { val_id: "val_same_4", tran_id: payment.providerReference });
    assert.equal(cb.ok, true);
    const signedIpn = makeSignedPayload({ val_id: "val_same_4", tran_id: payment.providerReference, status: "VALID", amount: "40.00", currency: "BDT", store_id: env.SSLCOMMERZ_STORE_ID }, env.SSLCOMMERZ_STORE_PASSWORD);
    const ipn = await svc.handleWebhook("sslcommerz", JSON.stringify(signedIpn), {}, signedIpn);
    assert.equal(ipn.ok, true);
    assert.equal(ipn.duplicate, true);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 1);
  });

  await test("browser callback cannot bypass risk hold and fail/cancel cannot overwrite success", async () => {
    const { payment } = await makePaidOrder(5, 6000);
    const svcRisk = makeSvcWithValidation({ status: "VALIDATED", val_id: "val_risk_5", tran_id: payment.providerReference, amount: "60.00", currency: "BDT", risk_level: "1", risk_title: "High risk" });
    const cb = await svcRisk.handleBrowserCallback("sslcommerz", "success", { val_id: "val_risk_5", tran_id: payment.providerReference });
    assert.equal(cb.riskHold, true);
    let updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 0);

    // later browser callback with safe-looking validation must not bypass hold
    const svcLater = makeSvcWithValidation({ status: "VALIDATED", val_id: "val_risk_5_later", tran_id: payment.providerReference, amount: "60.00", currency: "BDT", risk_level: "0" });
    const later = await svcLater.handleBrowserCallback("sslcommerz", "success", { val_id: "val_risk_5_later", tran_id: payment.providerReference });
    assert.equal(later.riskHold, true);
    updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");

    // fail/cancel callbacks must not overwrite successful payment
    const { payment: p2 } = await makePaidOrder(6, 7000);
    const svcOk = makeSvcWithValidation({ status: "VALID", val_id: "val_ok_6", tran_id: p2.providerReference, amount: "70.00", currency: "BDT", risk_level: "0" });
    await svcOk.handleBrowserCallback("sslcommerz", "success", { val_id: "val_ok_6", tran_id: p2.providerReference });
    const fail = await svcOk.handleBrowserCallback("sslcommerz", "fail", { tran_id: p2.providerReference });
    const cancel = await svcOk.handleBrowserCallback("sslcommerz", "cancel", { tran_id: p2.providerReference });
    assert.equal(fail.status, "SUCCEEDED");
    assert.equal(cancel.status, "SUCCEEDED");
    const final = await p.payment.findUnique({ where: { id: p2.id } });
    assert.equal(final.status, "SUCCEEDED");
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
