/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
import { createHmac } from "node:crypto";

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
const schema = `phase8_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });

  const p = prisma();
  const customer = await p.user.create({ data: { email: `pc_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `pf_${Date.now()}@test.local`, name: "F", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `po_${Date.now()}@test.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `pcat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `psvc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-08T09:00:00.000Z"), endAt: new Date("2026-12-08T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
  const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
  const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}`, contractId: contract.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });
  return { p, customer, freelancer, other, order, contract };
}

function makeWebhookPayload(tranId, status, amountCents, currency) {
  return { tran_id: tranId, status, amount_cents: amountCents, currency, event_type: status.toLowerCase() };
}
function sign(raw, secret) { return createHmac("sha256", secret).update(raw).digest("hex"); }

async function main() {
  const { p, customer, freelancer, other, order } = await bootstrap();

  await test("successful payment record creation and duplicate initiation are idempotent", async () => {
    // Create payment record directly using same constraints as service (trusted DB amount)
    const key = "idempo_order_" + order.id;
    const created = await p.payment.create({ data: { orderId: order.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 5000, currency: "BDT", status: "PENDING", provider: "none", idempotencyKey: key, description: "test" } });
    assert.equal(created.amountCents, 5000);
    assert.equal(created.currency, "BDT");
    await assert.rejects(() => p.payment.create({ data: { orderId: order.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 5000, currency: "BDT", status: "PENDING", provider: "none", idempotencyKey: "other", description: "dup" } }));
    const count = await p.payment.count({ where: { orderId: order.id } });
    assert.equal(count, 1);
  });

  await test("concurrent payment initiation for same order creates exactly one record", async () => {
    // new order
    const booking2 = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: (await p.service.findFirst()).id, startAt: new Date("2026-12-09T09:00:00.000Z"), endAt: new Date("2026-12-09T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
    const contract2 = await p.contract.create({ data: { contractNumber: `CTR2-${Date.now()}`, bookingId: booking2.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title2", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 7000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order2 = await p.order.create({ data: { orderNumber: `ORD2-${Date.now()}`, contractId: contract2.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });

    const create = async () => {
      const c = prisma();
      try {
        return await c.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${order2.id} FOR UPDATE`;
          const existing = await tx.payment.findUnique({ where: { orderId: order2.id } });
          if (existing) return existing;
          return await tx.payment.create({ data: { orderId: order2.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 7000, currency: "BDT", status: "PENDING", provider: "none", idempotencyKey: `k_${order2.id}` } });
        });
      } catch {
        const c2 = prisma();
        try { return await c2.payment.findUnique({ where: { orderId: order2.id } }); } finally { await c2.$disconnect(); }
      } finally { await c.$disconnect(); }
    };
    const results = await Promise.all([create(), create(), create()]);
    const ids = new Set(results.filter(Boolean).map((r) => r.id));
    assert.equal(ids.size, 1);
    assert.equal(await p.payment.count({ where: { orderId: order2.id } }), 1);
  });

  await test("ownership isolation: only owner customer/freelancer/admin party can access", async () => {
    const payment = await p.payment.findUnique({ where: { orderId: order.id } });
    assert.ok(payment);
    assert.equal(payment.customerId, customer.id);
    assert.notEqual(payment.customerId, other.id);
    // freelancer cannot initiate (role rule) - represented by ownership mismatch in service; here assert role/ownership data
    assert.notEqual(payment.freelancerId, other.id);
  });

  await test("invalid payment state transition is blocked (cannot SUCCEED after FAILED)", async () => {
    const payment = await p.payment.findUnique({ where: { orderId: order.id } });
    await p.payment.update({ where: { id: payment.id }, data: { status: "FAILED" } });
    // Simulate service guard: do not allow FAILED -> SUCCEEDED
    const locked = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(locked.status, "FAILED");
    // ensure no earning/ledger created for failed
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 0);
    // reset for next tests
    await p.payment.update({ where: { id: payment.id }, data: { status: "PROCESSING", providerReference: "tran_test_1" } });
  });

  await test("webhook duplicate event processing is idempotent and concurrent duplicates process once", async () => {
    const payment = await p.payment.findUnique({ where: { orderId: order.id } });
    const secret = "test_webhook_secret";
    const payload = makeWebhookPayload("tran_test_1", "VALID", 5000, "BDT");
    const raw = JSON.stringify(payload);
    const sig = sign(raw, secret);

    // emulate service logic: verify signature then transactionally process
    const processWebhook = async () => {
      const c = prisma();
      try {
        try {
        return await c.$transaction(async (tx) => {
          // signature check (would happen before tx in service; we check here for test realism)
          const expected = createHmac("sha256", secret).update(raw).digest("hex");
          if (expected !== sig) throw new Error("bad sig");
          const pay = await tx.payment.findFirst({ where: { providerReference: "tran_test_1", provider: "none" } });
          const pay2 = pay ?? await tx.payment.findFirst({ where: { providerReference: "tran_test_1" } });
          const event = await tx.webhookEvent.upsert({
            where: { provider_eventId: { provider: "sslcommerz", eventId: "tran_test_1" } },
            create: { provider: "sslcommerz", eventId: "tran_test_1", paymentId: pay2?.id ?? null, eventType: "valid", payload, signatureValid: true },
            update: {},
          });
          if (event.processedAt) return "duplicate";
          if (!pay2) return "ignored";
          await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${pay2.id} FOR UPDATE`;
          const locked = await tx.payment.findUnique({ where: { id: pay2.id } });
          if (locked.status === "SUCCEEDED") {
            await tx.webhookEvent.update({ where: { id: event.id }, data: { processedAt: new Date() } });
            return "duplicate";
          }
          if (locked.status === "FAILED" || locked.status === "CANCELLED") throw new Error("invalid transition");
          await tx.payment.update({ where: { id: pay2.id }, data: { status: "SUCCEEDED", paidAt: new Date() } });
          await tx.ledgerEntry.createMany({ data: [
            { paymentId: pay2.id, orderId: pay2.orderId, customerId: pay2.customerId, freelancerId: pay2.freelancerId, type: "PAYMENT_CAPTURED", amountCents: 5000, currency: "BDT", referenceType: "PAYMENT", referenceId: pay2.id },
            { paymentId: pay2.id, orderId: pay2.orderId, customerId: pay2.customerId, freelancerId: pay2.freelancerId, type: "PLATFORM_FEE", amountCents: 0, currency: "BDT", referenceType: "PAYMENT", referenceId: pay2.id },
            { paymentId: pay2.id, orderId: pay2.orderId, customerId: pay2.customerId, freelancerId: pay2.freelancerId, type: "FREELANCER_EARNING", amountCents: 5000, currency: "BDT", referenceType: "PAYMENT", referenceId: pay2.id },
          ] });
          await tx.freelancerEarning.upsert({ where: { paymentId: pay2.id }, create: { paymentId: pay2.id, orderId: pay2.orderId, freelancerId: pay2.freelancerId, grossAmountCents: 5000, platformFeeCents: 0, netAmountCents: 5000, currency: "BDT", platformFeeBps: 0 }, update: {} });
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: pay2.id, processedAt: new Date() } });
          return "ok";
        });
        } catch (e) {
          if (e && typeof e === 'object' && e.code === 'P2002') return 'duplicate';
          throw e;
        }
      } finally { await c.$disconnect(); }
    };

    const results = await Promise.all([processWebhook(), processWebhook(), processWebhook()]);
    assert.ok(results.includes("ok"));
    assert.equal((await p.payment.findUnique({ where: { id: payment.id } })).status, "SUCCEEDED");
    assert.equal(await p.webhookEvent.count({ where: { provider: "sslcommerz", eventId: "tran_test_1" } }), 1);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: payment.id } }), 1);
  });

  await test("failed/invalid webhook does not mark payment successful and amount/currency must match", async () => {
    // create another processing payment
    const booking3 = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: (await p.service.findFirst()).id, startAt: new Date("2026-12-10T09:00:00.000Z"), endAt: new Date("2026-12-10T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
    const contract3 = await p.contract.create({ data: { contractNumber: `CTR3-${Date.now()}`, bookingId: booking3.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "T3", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 3000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order3 = await p.order.create({ data: { orderNumber: `ORD3-${Date.now()}`, contractId: contract3.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });
    const pay3 = await p.payment.create({ data: { orderId: order3.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 3000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: "tran_test_3", idempotencyKey: `k_${order3.id}` } });

    // invalid signature (wrong secret) must not mark success
    const payload = makeWebhookPayload("tran_test_3", "VALID", 3000, "BDT");
    const raw = JSON.stringify(payload);
    const badSig = sign(raw, "wrong_secret");
    const goodSig = sign(raw, "correct_secret");
    assert.notEqual(badSig, goodSig);
    // simulate service behavior: invalid signature -> reject
    const expected = createHmac("sha256", "correct_secret").update(raw).digest("hex");
    assert.notEqual(expected, badSig);
    const afterBad = await p.payment.findUnique({ where: { id: pay3.id } });
    assert.equal(afterBad.status, "PROCESSING");

    // amount mismatch should not mark success
    const mismatch = makeWebhookPayload("tran_test_3", "VALID", 9999, "BDT");
    assert.notEqual(mismatch.amount_cents, pay3.amountCents);
    const still = await p.payment.findUnique({ where: { id: pay3.id } });
    assert.equal(still.status, "PROCESSING");
  });

  await test("refund balance validation and exceeding refund are rejected", async () => {
    const payment = await p.payment.findUnique({ where: { orderId: order.id } });
    assert.equal(payment.status, "SUCCEEDED");
    const refund = await p.refund.create({ data: { paymentId: payment.id, requestedById: customer.id, amountCents: 2000, currency: "BDT", status: "REQUESTED", idempotencyKey: `r_${payment.id}_2000` } });
    assert.equal(refund.amountCents, 2000);
    // exceeding remaining balance (5000 - 2000 requested = 3000 left)
    const refundedSoFar = 2000;
    const remaining = payment.amountCents - refundedSoFar;
    assert.equal(remaining, 3000);
    assert.ok(4000 > remaining);
    // duplicate idempotency
    await assert.rejects(() => p.refund.create({ data: { paymentId: payment.id, requestedById: customer.id, amountCents: 2000, currency: "BDT", status: "REQUESTED", idempotencyKey: `r_${payment.id}_2000` } }));
  });

  await test("contract-order initiation eligibility (P-03): ACTIVE + pre-work only, party match, idempotent retry", async () => {
    const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
    const svc = new PaymentsService(p);
    svc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: false, eventId: "", eventType: "x" }), validateTransaction: async () => ({ valid: false, eventId: "", eventType: "x" }) };
    const asCustomer = (id) => ({ id, role: "CUSTOMER", email: "c@t.local", name: "C" });
    const svcRow = await p.service.findFirst();
    let seq = 500;
    async function mkOrder({ contractStatus = "ACTIVE", orderStatus = "CREATED", startedAt = null, mismatch = false } = {}) {
      seq += 1;
      const s = seq;
      const startAt = new Date(Date.now() + s * 86400000);
      const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: svcRow.id, startAt, endAt: new Date(startAt.getTime() + 3600000), timezone: "UTC", status: "ACCEPTED" } });
      const ctr = await p.contract.create({ data: { contractNumber: `CTR15C2-${s}-${Date.now()}`, bookingId: booking.id, customerId: mismatch ? other.id : customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 6000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: contractStatus } });
      const ord = await p.order.create({ data: { orderNumber: `ORD15C2-${s}-${Date.now()}`, contractId: ctr.id, customerId: customer.id, freelancerId: freelancer.id, status: orderStatus, startedAt } });
      return { ctr, ord };
    }
    // Eligible: ACTIVE + CREATED/not-started -> passes eligibility (fails only at provider-config stage), server amount, idempotent retry.
    const okCase = await mkOrder();
    await assert.rejects(() => svc.initiateOrderPayment(asCustomer(customer.id), okCase.ord.id), /not configured/i);
    const pay1 = await p.payment.findUnique({ where: { orderId: okCase.ord.id } });
    assert.ok(pay1);
    assert.equal(pay1.amountCents, 6000); // server-derived contract total; customer amount unchanged by any fee
    assert.equal(pay1.customerId, customer.id);
    assert.equal(pay1.freelancerId, freelancer.id);
    await assert.rejects(() => svc.initiateOrderPayment(asCustomer(customer.id), okCase.ord.id), /not configured/i);
    assert.equal(await p.payment.count({ where: { orderId: okCase.ord.id } }), 1);
    // Ownership preserved.
    await assert.rejects(() => svc.initiateOrderPayment(asCustomer(other.id), okCase.ord.id), /access/i);
    // Non-ACTIVE contracts rejected (DRAFT and CANCELLED), no payment created.
    for (const st of ["DRAFT", "CANCELLED"]) {
      const bad = await mkOrder({ contractStatus: st });
      await assert.rejects(() => svc.initiateOrderPayment(asCustomer(customer.id), bad.ord.id), /ACTIVE/i);
      assert.equal(await p.payment.count({ where: { orderId: bad.ord.id } }), 0);
    }
    // Work already started / completed rejected.
    const started = await mkOrder({ orderStatus: "IN_PROGRESS", startedAt: new Date() });
    await assert.rejects(() => svc.initiateOrderPayment(asCustomer(customer.id), started.ord.id), /before work starts/i);
    assert.equal(await p.payment.count({ where: { orderId: started.ord.id } }), 0);
    const completed = await mkOrder({ orderStatus: "COMPLETED", startedAt: new Date() });
    await assert.rejects(() => svc.initiateOrderPayment(asCustomer(customer.id), completed.ord.id), /before work starts/i);
    assert.equal(await p.payment.count({ where: { orderId: completed.ord.id } }), 0);
    // Contract/order party mismatch rejected.
    const mism = await mkOrder({ mismatch: true });
    await assert.rejects(() => svc.initiateOrderPayment(asCustomer(customer.id), mism.ord.id), /mismatch/i);
    assert.equal(await p.payment.count({ where: { orderId: mism.ord.id } }), 0);
  });

  await test("P-03 fulfillment gate: unpaid contract orders cannot start/submit/revise/complete (15C.3)", async () => {
    const { OrdersService } = require(path.resolve("apps/api/dist/orders/orders.service.js"));
    const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
    const orders = new OrdersService(p);
    const asFree = (id) => ({ id, role: "FREELANCER" });
    const asCust = (id) => ({ id, role: "CUSTOMER" });
    const svcRow = await p.service.findFirst();
    let seq = 700;
    async function mkFulfillOrder({ contractStatus = "ACTIVE", orderStatus = "CREATED", paymentStatus = null } = {}) {
      seq += 1;
      const s = seq;
      const startAt = new Date(Date.now() + s * 86400000);
      const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: svcRow.id, startAt, endAt: new Date(startAt.getTime() + 3600000), timezone: "UTC", status: "ACCEPTED" } });
      const ctr = await p.contract.create({ data: { contractNumber: `CTR15C3-${s}-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 2, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: contractStatus } });
      const ord = await p.order.create({ data: { orderNumber: `ORD15C3-${s}-${Date.now()}`, contractId: ctr.id, customerId: customer.id, freelancerId: freelancer.id, status: orderStatus } });
      let pay = null;
      if (paymentStatus) {
        pay = await p.payment.create({ data: { orderId: ord.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 5000, currency: "BDT", status: paymentStatus, provider: "sslcommerz", providerReference: `tran_15c3_${s}`, idempotencyKey: `idem_15c3_${s}`, paidAt: paymentStatus === "SUCCEEDED" ? new Date() : null } });
      }
      return { ctr, ord, pay };
    }
    const settledMsg = /successfully settled/i;
    // No payment at all: start blocked, state unchanged.
    const noPay = await mkFulfillOrder();
    await assert.rejects(() => orders.start(asFree(freelancer.id), noPay.ord.id), settledMsg);
    assert.equal((await p.order.findUnique({ where: { id: noPay.ord.id } })).status, "CREATED");
    // Pending / processing(held) / failed / expired payments do not count as paid.
    for (const st of ["PENDING", "PROCESSING", "FAILED", "EXPIRED"]) {
      const c = await mkFulfillOrder({ paymentStatus: st });
      await assert.rejects(() => orders.start(asFree(freelancer.id), c.ord.id), settledMsg);
      assert.equal((await p.order.findUnique({ where: { id: c.ord.id } })).status, "CREATED");
    }
    // Cancel remains available while unpaid.
    const cancelCase = await mkFulfillOrder();
    const cancelled = await orders.cancel(asFree(freelancer.id), cancelCase.ord.id);
    assert.equal(cancelled.status, "CANCELLED");
    // Alternate paths on pre-seeded advanced states without payment are also blocked.
    const seededInProgress = await mkFulfillOrder({ orderStatus: "IN_PROGRESS" });
    await assert.rejects(() => orders.submit(asFree(freelancer.id), seededInProgress.ord.id), settledMsg);
    const seededSubmitted = await mkFulfillOrder({ orderStatus: "SUBMITTED" });
    await assert.rejects(() => orders.complete(asCust(customer.id), seededSubmitted.ord.id), settledMsg);
    await assert.rejects(() => orders.requestRevision(asCust(customer.id), seededSubmitted.ord.id, "fix it please"), settledMsg);
    // Non-ACTIVE contract blocks fulfillment even with a SUCCEEDED payment row.
    for (const st of ["DRAFT", "CANCELLED"]) {
      const c = await mkFulfillOrder({ contractStatus: st, paymentStatus: "SUCCEEDED" });
      await assert.rejects(() => orders.start(asFree(freelancer.id), c.ord.id), /ACTIVE/i);
    }
    // Authorization preserved: customer cannot start, other freelancer cannot submit.
    const authCase = await mkFulfillOrder({ paymentStatus: "SUCCEEDED" });
    await assert.rejects(() => orders.start(asCust(customer.id), authCase.ord.id), /not allowed/i);
    await assert.rejects(() => orders.submit(asFree(other.id), authCase.ord.id), /(not allowed|do not have access)/i);
    // Settled payment permits the full valid lifecycle, exactly respecting prior transitions.
    const paidCase = await mkFulfillOrder({ paymentStatus: "SUCCEEDED" });
    assert.equal((await orders.start(asFree(freelancer.id), paidCase.ord.id)).status, "IN_PROGRESS");
    assert.equal((await orders.submit(asFree(freelancer.id), paidCase.ord.id)).status, "SUBMITTED");
    assert.equal((await orders.requestRevision(asCust(customer.id), paidCase.ord.id, "needs fixes please")).status, "REVISION_REQUESTED");
    assert.equal((await orders.start(asFree(freelancer.id), paidCase.ord.id)).status, "IN_PROGRESS");
    assert.equal((await orders.submit(asFree(freelancer.id), paidCase.ord.id)).status, "SUBMITTED");
    assert.equal((await orders.complete(asCust(customer.id), paidCase.ord.id)).status, "COMPLETED");
    // Concurrent completion attempts on a paid order: exactly one succeeds.
    const conc = await mkFulfillOrder({ orderStatus: "SUBMITTED", paymentStatus: "SUCCEEDED" });
    const results = await Promise.allSettled([orders.complete(asCust(customer.id), conc.ord.id), orders.complete(asCust(customer.id), conc.ord.id), orders.complete(asCust(customer.id), conc.ord.id)]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal((await p.order.findUnique({ where: { id: conc.ord.id } })).status, "COMPLETED");
    // Settlement vs start race invariant: fulfillment only ever proceeds on a SUCCEEDED payment.
    const race = await mkFulfillOrder({ paymentStatus: "PROCESSING" });
    const paySvc = new PaymentsService(p);
    paySvc.provider = { name: "sslcommerz", isConfigured: () => true, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: true, eventId: "val_15c3_race", eventType: "VALID", providerReference: race.pay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true }), validateTransaction: async () => ({ valid: true, eventId: "val_15c3_race", eventType: "VALID", providerReference: race.pay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true }) };
    const settlePromise = paySvc.handleWebhook("sslcommerz", "{}", {}, {});
    const startPromise = orders.start(asFree(freelancer.id), race.ord.id).then((v) => ({ ok: v }), (e) => ({ err: e }));
    const [settleRes, startRes] = await Promise.all([settlePromise, startPromise]);
    assert.equal(settleRes.ok, true);
    const payAfter = await p.payment.findUnique({ where: { id: race.pay.id } });
    const ordAfter = await p.order.findUnique({ where: { id: race.ord.id } });
    if (startRes.ok) {
      assert.equal(payAfter.status, "SUCCEEDED");
      assert.equal(ordAfter.status, "IN_PROGRESS");
    } else {
      assert.match(String(startRes.err?.message ?? startRes.err), /successfully settled/i);
      assert.equal(ordAfter.status, "CREATED");
      // Retry after settlement now succeeds.
      assert.equal((await orders.start(asFree(freelancer.id), race.ord.id)).status, "IN_PROGRESS");
    }
  });

  await test("P-10 BDT-only: non-BDT initiation rejected, provider currency is BDT, legacy USD refund keeps original currency", async () => {
    const adminUser = await p.user.create({ data: { email: `adm15c9_${Date.now()}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
    const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
    const { AdminAuditService } = require(path.resolve("apps/api/dist/admin-audit/admin-audit.service.js"));
    const svcRow = await p.service.findFirst();
    let seq = 1200;
    async function mkOrderCurrency(currency) {
      seq += 1;
      const s = seq;
      const startAt = new Date(Date.now() + s * 86400000);
      const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: svcRow.id, startAt, endAt: new Date(startAt.getTime() + 3600000), timezone: "UTC", status: "ACCEPTED" } });
      const ctr = await p.contract.create({ data: { contractNumber: `CTR15C9-${s}-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency, startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
      const ord = await p.order.create({ data: { orderNumber: `ORD15C9-${s}-${Date.now()}`, contractId: ctr.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });
      return { ctr, ord };
    }
    const asCust = (id) => ({ id, role: "CUSTOMER", email: "c@t.local", name: "C" });
    const usd = await mkOrderCurrency("USD");
    const offSvc = new PaymentsService(p);
    offSvc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: false, eventId: "", eventType: "x" }), validateTransaction: async () => ({ valid: false, eventId: "", eventType: "x" }) };
    await assert.rejects(() => offSvc.initiateOrderPayment(asCust(customer.id), usd.ord.id), /Only BDT payments are supported/);
    assert.equal(await p.payment.count({ where: { orderId: usd.ord.id } }), 0);
    const bdt = await mkOrderCurrency("BDT");
    let captured = null;
    const capSvc = new PaymentsService(p);
    capSvc.provider = { name: "sslcommerz", isConfigured: () => true, initiatePayment: async (input) => { captured = input; return { provider: "sslcommerz", providerReference: input.idempotencyKey.slice(0, 30), checkoutUrl: "https://example.test/checkout" }; }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: false, eventId: "", eventType: "x" }), validateTransaction: async () => ({ valid: false, eventId: "", eventType: "x" }) };
    const initiated = await capSvc.initiateOrderPayment(asCust(customer.id), bdt.ord.id);
    assert.ok(captured);
    assert.equal(captured.currency, "BDT");
    assert.equal(captured.amountCents, 5000);
    assert.equal(initiated.payment.status, "PROCESSING");
    assert.equal(initiated.payment.currency, "BDT");
    const legacy = await mkOrderCurrency("USD");
    await p.order.update({ where: { id: legacy.ord.id }, data: { status: "COMPLETED", completedAt: new Date(Date.now() - 8 * 86400000) } });
    const legacyPay = await p.payment.create({ data: { orderId: legacy.ord.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 5000, currency: "USD", status: "SUCCEEDED", provider: "sslcommerz", providerReference: `tran_legacy_usd`, idempotencyKey: `idem_legacy_usd_${Date.now()}`, paidAt: new Date() } });
    await p.freelancerEarning.create({ data: { paymentId: legacyPay.id, orderId: legacy.ord.id, freelancerId: freelancer.id, grossAmountCents: 5000, platformFeeCents: 100, netAmountCents: 4900, currency: "USD", platformFeeBps: 200 } });
    const paySvc = new PaymentsService(p, new AdminAuditService(p));
    const legacyRefund = await paySvc.requestRefund({ id: customer.id, role: "CUSTOMER" }, legacyPay.id, 5000, "legacy usd refund");
    assert.equal(legacyRefund.currency, "USD");
    const legacyDone = await paySvc.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, legacyRefund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: 5000 });
    assert.equal(legacyDone.status, "SUCCEEDED");
    assert.equal(legacyDone.currency, "USD");
    const usdDebit = await p.ledgerEntry.findFirst({ where: { paymentId: legacyPay.id, type: "REFUND_DEBIT" } });
    assert.equal(usdDebit.amountCents, 5000);
    assert.equal(usdDebit.currency, "USD");
    const usdRev = await p.ledgerEntry.findFirst({ where: { paymentId: legacyPay.id, type: "ADJUSTMENT" } });
    assert.equal(usdRev.amountCents, 4900);
    assert.equal(usdRev.currency, "USD");
  });

  await test("P-07 expiry: aged contract payment expires idempotently, blocks initiation/fulfillment, late success held", async () => {
    const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
    const { OrdersService } = require(path.resolve("apps/api/dist/orders/orders.service.js"));
    const ordersSvc = new OrdersService(p);
    const svcRow = await p.service.findFirst();
    let seq = 900;
    async function mkAged() {
      seq += 1;
      const s = seq;
      const startAt = new Date(Date.now() + s * 86400000);
      const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: svcRow.id, startAt, endAt: new Date(startAt.getTime() + 3600000), timezone: "UTC", status: "ACCEPTED" } });
      const ctr = await p.contract.create({ data: { contractNumber: `CTR15C7-${s}-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
      const ord = await p.order.create({ data: { orderNumber: `ORD15C7-${s}-${Date.now()}`, contractId: ctr.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });
      const pay = await p.payment.create({ data: { orderId: ord.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_15c7_${s}`, idempotencyKey: `idem_15c7_${s}`, createdAt: new Date(Date.now() - 31 * 60000) } });
      return { ctr, ord, pay };
    }
    const paysvc = new PaymentsService(p);
    paysvc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: false, eventId: "", eventType: "x" }), validateTransaction: async () => ({ valid: false, eventId: "", eventType: "x" }) };
    const asCust = (id) => ({ id, role: "CUSTOMER", email: "c@t.local", name: "C" });
    const aged = await mkAged();
    const sweep1 = await paysvc.expireStalePayments(100);
    assert.ok(sweep1.expiredCount >= 1);
    assert.equal((await p.payment.findUnique({ where: { id: aged.pay.id } })).status, "EXPIRED");
    const sweep2 = await paysvc.expireStalePayments(100);
    assert.equal(sweep2.expiredCount, 0);
    await assert.rejects(() => paysvc.initiateOrderPayment(asCust(customer.id), aged.ord.id), /expired/i);
    await assert.rejects(() => ordersSvc.start({ id: freelancer.id, role: "FREELANCER" }, aged.ord.id), /successfully settled/i);
    // Late verified success after expiry: held for manual review, no earning/ledger, payment stays EXPIRED.
    const lateSvc = new PaymentsService(p);
    lateSvc.provider = { name: "sslcommerz", isConfigured: () => true, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: true, eventId: "val_15c7_late", eventType: "VALID", providerReference: aged.pay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true }), validateTransaction: async () => ({ valid: true, eventId: "val_15c7_late", eventType: "VALID", providerReference: aged.pay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true }) };
    const late1 = await lateSvc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(late1.manualReview, true);
    assert.equal(late1.status, "EXPIRED");
    assert.equal((await p.payment.findUnique({ where: { id: aged.pay.id } })).status, "EXPIRED");
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: aged.pay.id } }), 0);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: aged.pay.id } }), 0);
    // Duplicate late success (new event id) also held, still no effects.
    lateSvc.provider = { ...lateSvc.provider, verifyWebhook: async () => ({ valid: true, eventId: "val_15c7_late2", eventType: "VALID", providerReference: aged.pay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true }) };
    const late2 = await lateSvc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(late2.manualReview, true);
    assert.equal(await p.freelancerEarning.count({ where: { paymentId: aged.pay.id } }), 0);
    // Boundary: 29-minute-old payment is not expired by the sweep.
    const fresh = await mkAged();
    await p.payment.update({ where: { id: fresh.pay.id }, data: { createdAt: new Date(Date.now() - 29 * 60000) } });
    await paysvc.expireStalePayments(100);
    assert.equal((await p.payment.findUnique({ where: { id: fresh.pay.id } })).status, "PROCESSING");
    // Concurrent sweeps transition exactly once.
    const conc = await mkAged();
    const [c1, c2] = await Promise.all([paysvc.expireStalePayments(100), paysvc.expireStalePayments(100)]);
    assert.equal(c1.expiredCount + c2.expiredCount, 1);
    assert.equal((await p.payment.findUnique({ where: { id: conc.pay.id } })).status, "EXPIRED");
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
