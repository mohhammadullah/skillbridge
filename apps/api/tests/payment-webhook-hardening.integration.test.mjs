/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

function loadEnv(file) {
  try {
    const txt = fs.readFileSync(file, "utf8");
    for (const line of txt.split(/\r?\n/)) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m && !process.env[m[1]]) {
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        process.env[m[1]] = v;
      }
    }
  } catch { /* ignore */ }
}

loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase1452_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });

  const p = prisma();
  const customer = await p.user.create({ data: { email: `hc_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `hf_${Date.now()}@test.local`, name: "F", passwordHash: "hash", role: "FREELANCER" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `hcat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `hsvc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  async function makePaidOrder(label, amountCents = 5000) {
    const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date(`2026-12-${10 + label}T09:00:00.000Z`), endAt: new Date(`2026-12-${10 + label}T10:00:00.000Z`), timezone: "UTC", status: "ACCEPTED" } });
    const contract = await p.contract.create({ data: { contractNumber: `CTR-${label}-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: amountCents, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order = await p.order.create({ data: { orderNumber: `ORD-${label}-${Date.now()}`, contractId: contract.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });
    const payment = await p.payment.create({ data: { orderId: order.id, customerId: customer.id, freelancerId: freelancer.id, amountCents, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_${label}_${Date.now()}`, idempotencyKey: `idem_${label}_${Date.now()}` } });
    return { order, payment };
  }
  return { p, customer, freelancer, makePaidOrder };
}

function loadService() {
  const mod = require(path.resolve("apps/api/dist/payments/payments.service.js"));
  return mod.PaymentsService;
}

function makeService(PaymentsService, prismaClient, verification) {
  const svc = new PaymentsService(prismaClient);
  // inject mock provider (test seam). No real gateway calls.
  svc.provider = {
    name: "sslcommerz",
    isConfigured: () => true,
    initiatePayment: async () => { throw new Error("not used"); },
    refund: async () => { throw new Error("not used"); },
    verifyWebhook: async () => verification,
  };
  return svc;
}

async function main() {
  const { p, makePaidOrder } = await bootstrap();
  const PaymentsService = loadService();

  await test("successful verified IPN marks payment succeeded and creates ledger/earning once (mocked validation)", async () => {
    const { payment } = await makePaidOrder(1, 5000);
    const svc = makeService(PaymentsService, p, { valid: true, eventId: "val_ok_1", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const res = await svc.handleWebhook("sslcommerz", "{}", {}, { val_id: "val_ok_1", tran_id: payment.providerReference });
    assert.equal(res.ok, true);
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "SUCCEEDED");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 1);
    // Approved 2% payee-only fee (15C.1): customer amount unchanged (5000), fee 100 snapshotted, net 4900.
    assert.equal(updated.amountCents, 5000);
    const earning = await p.freelancerEarning.findUnique({ where: { paymentId: payment.id } });
    assert.equal(earning.grossAmountCents, 5000);
    assert.equal(earning.platformFeeCents, 100);
    assert.equal(earning.netAmountCents, 4900);
    assert.equal(earning.platformFeeBps, 200);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id, type: "PLATFORM_FEE" } }), 1);
    const feeEntry = await p.ledgerEntry.findFirst({ where: { paymentId: payment.id, type: "PLATFORM_FEE" } });
    assert.equal(feeEntry.amountCents, 100);
  });

  await test("duplicate and concurrent callbacks for same val_id create no duplicate ledger/earning", async () => {
    const { payment } = await makePaidOrder(2, 7000);
    const verification = { valid: true, eventId: "val_dup_2", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 7000, currency: "BDT", riskLevel: "0", verifySignValid: true };
    const run = async () => {
      const c = prisma();
      const svc = makeService(PaymentsService, c, verification);
      try { return await svc.handleWebhook("sslcommerz", "{}", {}, { val_id: "val_dup_2", tran_id: payment.providerReference }); }
      finally { await c.$disconnect(); }
    };
    const results = await Promise.all([run(), run(), run()]);
    assert.ok(results.some((r) => r && r.ok));
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "SUCCEEDED");
    assert.equal(await p.webhookEvent.count({ where: { provider: "sslcommerz", eventId: "val_dup_2" } }), 1);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 1);
    // Fee charged exactly once despite concurrent duplicates: one 2% PLATFORM_FEE entry (7000 -> 140).
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id, type: "PLATFORM_FEE" } }), 1);
    const dupEarning = await p.freelancerEarning.findUnique({ where: { paymentId: payment.id } });
    assert.equal(dupEarning.platformFeeCents, 140);
    assert.equal(dupEarning.netAmountCents, 6860);
  });

  await test("replay after successful payment returns duplicate and does not add effects", async () => {
    const { payment } = await makePaidOrder(3, 3000);
    const svc = makeService(PaymentsService, p, { valid: true, eventId: "val_replay_3", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 3000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    await svc.handleWebhook("sslcommerz", "{}", {}, { val_id: "val_replay_3", tran_id: payment.providerReference });
    const replay = await svc.handleWebhook("sslcommerz", "{}", {}, { val_id: "val_replay_3", tran_id: payment.providerReference });
    assert.equal(replay.duplicate, true);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 1);
  });

  await test("wrong amount, wrong currency, and wrong tran_id are rejected and do not mark paid", async () => {
    const { payment } = await makePaidOrder(4, 4000);
    const badAmountSvc = makeService(PaymentsService, p, { valid: true, eventId: "val_badamt_4", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 3900, currency: "BDT", riskLevel: "0", verifySignValid: true });
    await assert.rejects(() => badAmountSvc.handleWebhook("sslcommerz", "{}", {}, {}));
    const badCurrencySvc = makeService(PaymentsService, p, { valid: true, eventId: "val_badcur_4", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 4000, currency: "USD", riskLevel: "0", verifySignValid: true });
    await assert.rejects(() => badCurrencySvc.handleWebhook("sslcommerz", "{}", {}, {}));
    const wrongTranSvc = makeService(PaymentsService, p, { valid: true, eventId: "val_badtran_4", eventType: "VALID", providerReference: "tran_does_not_exist", status: "SUCCEEDED", amountCents: 4000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const res = await wrongTranSvc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(res.ignored, true);
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 0);
  });

  await test("risky transaction is held (no ledger/earning) and later success callback cannot bypass hold", async () => {
    const { payment } = await makePaidOrder(5, 6000);
    const riskSvc = makeService(PaymentsService, p, { valid: true, eventId: "val_risk_5", eventType: "VALIDATED", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 6000, currency: "BDT", riskLevel: "1", riskTitle: "High risk", verifySignValid: true });
    const held = await riskSvc.handleWebhook("sslcommerz", "{}", {}, { val_id: "val_risk_5", tran_id: payment.providerReference });
    assert.equal(held.riskHold, true);
    const afterHold = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(afterHold.status, "PROCESSING");
    assert.match(afterHold.failureReason ?? "", /Risk hold/);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 0);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 0);

    // later callback with same val_id would be duplicate event; use a new event id but same payment to test bypass protection
    const laterSvc = makeService(PaymentsService, p, { valid: true, eventId: "val_risk_5_later", eventType: "VALIDATED", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 6000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const later = await laterSvc.handleWebhook("sslcommerz", "{}", {}, { val_id: "val_risk_5_later", tran_id: payment.providerReference });
    assert.equal(later.riskHold, true);
    assert.equal(later.blocked, true);
    const final = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(final.status, "PROCESSING");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 0);
  });

  await test("invalid/missing validation signature is rejected by provider and does not mark paid", async () => {
    // This case uses real provider with mocked HTTP but missing verify_sign.
    const { payment } = await makePaidOrder(6, 2500);
    const { SslCommerzPaymentProvider } = require(path.resolve("apps/api/dist/payments/providers/sslcommerz-payment.provider.js"));
    const provider = new SslCommerzPaymentProvider({
      SSLCOMMERZ_STORE_ID: "store1", SSLCOMMERZ_STORE_PASSWORD: "secretpw", SSLCOMMERZ_IS_LIVE: "false",
      SSLCOMMERZ_SUCCESS_URL: "https://e/s", SSLCOMMERZ_FAIL_URL: "https://e/f", SSLCOMMERZ_CANCEL_URL: "https://e/c",
    }, async () => ({ ok: true, status: 200, json: async () => ({ status: "VALID", val_id: "v6", tran_id: payment.providerReference, amount: "25.00", currency: "BDT" }), text: async () => "" }));
    const svc = new PaymentsService(p);
    svc.provider = provider;
    await assert.rejects(() => svc.handleWebhook("sslcommerz", "{}", {}, { val_id: "v6", tran_id: payment.providerReference, status: "VALID", amount: "25.00", currency: "BDT" }));
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");
  });

  await test("replay after successful payment does not overwrite a successful payment state", async () => {
    const { payment } = await makePaidOrder(7, 8000);
    const svc = makeService(PaymentsService, p, { valid: true, eventId: "val_rep7", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 8000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    await svc.handleWebhook("sslcommerz", "{}", {}, {});
    // different event but payment already succeeded; service should return duplicate/no-op
    const svc2 = makeService(PaymentsService, p, { valid: true, eventId: "val_rep7_new", eventType: "VALID", providerReference: payment.providerReference, status: "FAILED", amountCents: 8000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const res = await svc2.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(res.duplicate, true);
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "SUCCEEDED");
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
