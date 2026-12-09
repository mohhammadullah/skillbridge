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
const schema = `phase1457_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const adminUser = await p.user.create({ data: { email: `ad_${Date.now()}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
  const customer = await p.user.create({ data: { email: `cu_${Date.now()}@test.local`, name: "Cu", passwordHash: "hash", role: "CUSTOMER" } });
  const other = await p.user.create({ data: { email: `ot_${Date.now()}@test.local`, name: "Ot", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `fr_${Date.now()}@test.local`, name: "Fr", passwordHash: "hash", role: "FREELANCER" } });
  const seller = await p.user.create({ data: { email: `sl_${Date.now()}@test.local`, name: "Sl", passwordHash: "hash", role: "FREELANCER" } });
  const provider = await p.user.create({ data: { email: `pr_${Date.now()}@test.local`, name: "Pr", passwordHash: "hash", role: "FREELANCER" } });

  const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
  const { PayoutsService } = require(path.resolve("apps/api/dist/payouts/payouts.service.js"));
  const { AdminAuditService } = require(path.resolve("apps/api/dist/admin-audit/admin-audit.service.js"));
  const audit = new AdminAuditService(p);
  const payments = new PaymentsService(p, audit);
  const payouts = new PayoutsService(p, audit);

  let slot = 0;
  async function mkOrderPayment(payeeId, cents) {
    slot += 1;
    const cat = await p.serviceCategory.create({ data: { name: `C${Math.random()}`, slug: `c-${Date.now()}-${Math.random()}` } });
    const svc = await p.service.create({ data: { title: "S", slug: `s-${Date.now()}-${Math.random()}`, description: "Desc long enough", categoryId: cat.id, ownerId: payeeId, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: cents, currency: "BDT", deliveryTimeDays: 2 } });
    const start = new Date(Date.UTC(2026, 11, 8, 8 + slot, 0, 0));
    const end = new Date(Date.UTC(2026, 11, 8, 9 + slot, 0, 0));
    const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: payeeId, serviceId: svc.id, startAt: start, endAt: end, timezone: "UTC", status: "ACCEPTED" } });
    const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}-${Math.random()}`, bookingId: booking.id, customerId: customer.id, freelancerId: payeeId, createdById: payeeId, title: "T", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: cents, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}-${Math.random()}`, contractId: contract.id, customerId: customer.id, freelancerId: payeeId, status: "COMPLETED", completedAt: new Date(Date.now() - 8 * 86400000) } });
    const payment = await p.payment.create({ data: { orderId: order.id, customerId: customer.id, freelancerId: payeeId, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-${Date.now()}-${Math.random()}`, paidAt: new Date() } });
    const fee = Math.floor(cents * 0.05);
    await p.freelancerEarning.create({ data: { paymentId: payment.id, orderId: order.id, freelancerId: payeeId, grossAmountCents: cents, platformFeeCents: fee, netAmountCents: cents - fee, currency: "BDT", platformFeeBps: 500 } });
    return { payment, order };
  }

  async function mkProductPayment(sellerId, cents) {
    const profile = await p.sellerProfile.create({ data: { userId: sellerId, displayName: "S", slug: `sp-${Date.now()}-${Math.random()}` } });
    const product = await p.product.create({ data: { sellerId, sellerProfileId: profile.id, title: "P", slug: `p-${Date.now()}-${Math.random()}`, description: "d", priceCents: cents, currency: "BDT", stockQuantity: 10, status: "ACTIVE" } });
    const po = await p.productOrder.create({ data: { orderNumber: `PO-${Date.now()}-${Math.random()}`, customerId: customer.id, sellerId, sellerProfileId: profile.id, status: "DELIVERED", deliveredAt: new Date(Date.now() - 8 * 86400000), currency: "BDT", subtotalCents: cents, totalCents: cents, shippingName: "N", shippingPhone: "1", shippingAddressLine1: "A", shippingCity: "Dhaka", items: { create: [{ productId: product.id, sellerProfileId: profile.id, productTitle: "P", unitPriceCents: cents, quantity: 1, lineTotalCents: cents, currency: "BDT" }] } } });
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: sellerId, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-${Date.now()}-${Math.random()}`, paidAt: new Date() } });
    const fee = Math.floor(cents * 0.05);
    await p.sellerEarning.create({ data: { paymentId: payment.id, productOrderId: po.id, sellerId, grossAmountCents: cents, platformFeeCents: fee, netAmountCents: cents - fee, currency: "BDT", platformFeeBps: 500 } });
    return { payment, po };
  }

  async function mkAppointmentPayment(providerUserId, cents) {
    const profile = await p.appointmentProviderProfile.create({ data: { userId: providerUserId, displayName: "P", slug: `ap-${Date.now()}-${Math.random()}`, timezone: "Asia/Dhaka" } });
    const svc = await p.appointmentService.create({ data: { providerUserId, providerProfileId: profile.id, title: "A", slug: `as-${Date.now()}-${Math.random()}`, description: "d", durationMin: 30, priceMinor: cents, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
    const start = new Date(Date.UTC(2026, 11, 25, Math.floor(Math.random()*10)+1, 0, 0)); const end = new Date(start.getTime() + 30*60000);
    const booking = await p.appointmentBooking.create({ data: { bookingNumber: `AB-${Date.now()}-${Math.random()}`, customerId: customer.id, providerUserId, providerProfileId: profile.id, serviceId: svc.id, startAt: start, endAt: end, timezoneSnapshot: "Asia/Dhaka", mode: "ONLINE", priceMinorSnapshot: cents, currencySnapshot: "BDT", durationMinSnapshot: 30, status: "COMPLETED", completedAt: new Date(Date.now() - 8 * 86400000) } });
    const payment = await p.payment.create({ data: { appointmentBookingId: booking.id, customerId: customer.id, freelancerId: providerUserId, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-${Date.now()}-${Math.random()}`, paidAt: new Date() } });
    const fee = Math.floor(cents * 0.05);
    await p.appointmentProviderEarning.create({ data: { paymentId: payment.id, appointmentBookingId: booking.id, providerUserId, grossAmountCents: cents, platformFeeCents: fee, netAmountCents: cents - fee, currency: "BDT", platformFeeBps: 500 } });
    return { payment, booking };
  }

  await test("order full refund reverses freelancer earning and reduces payout balance", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 10000);
    const before = await payouts.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    const refund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 10000, "full");
    assert.equal(refund.status, "REQUESTED");
    const done = await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, refund.id, { evidenceNote: "bank proof", manualReference: "sslref-1", approvedAmountCents: refund.amountCents });
    assert.equal(done.status, "SUCCEEDED");
    const after = await payouts.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    assert.equal(before.availableCents - after.availableCents, 9500);
    const rev = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_FREELANCER" } });
    assert.equal(rev.length, 1);
    assert.equal(rev[0].amountCents, 9500);
    const debits = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "REFUND_DEBIT" } });
    assert.equal(debits.length, 1);
    assert.equal(debits[0].amountCents, 10000);
    const audits = await p.adminAuditLog.findMany({ where: { entityType: "REFUND", entityId: refund.id, action: "REFUND_COMPLETED_MANUAL" } });
    assert.equal(audits.length, 1);
    assert.equal(audits[0].actorId, adminUser.id);
  });

  await test("order partial refunds are proportional and cannot exceed original", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 10000); // net 9500
    const r1 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 4000, "p1");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r1.id, { evidenceNote: "e1", manualReference: "m1", approvedAmountCents: r1.amountCents });
    const r2 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 6000, "p2");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r2.id, { evidenceNote: "e2", manualReference: "m2", approvedAmountCents: r2.amountCents });
    const revs = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_FREELANCER" }, orderBy: { createdAt: "asc" } });
    assert.equal(revs.length, 2);
    assert.equal(revs[0].amountCents, 3800); // floor(4000*9500/10000)
    assert.equal(revs[1].amountCents, 5700); // remaining net
    const totalRev = revs.reduce((s,r)=>s+r.amountCents,0);
    assert.equal(totalRev, 9500);
    await assert.rejects(() => payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 1, "too much"), /Refund amount exceeds refundable balance/);
  });

  await test("product and appointment refunds reverse correct earning types", async () => {
    const prod = await mkProductPayment(seller.id, 5000);
    const rp = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, prod.payment.id, 5000, "prod");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, rp.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: rp.amountCents });
    const revS = await p.ledgerEntry.findMany({ where: { paymentId: prod.payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_SELLER" } });
    assert.equal(revS.length, 1);
    assert.equal(revS[0].amountCents, 4750);

    const ap = await mkAppointmentPayment(provider.id, 5000);
    const ra = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, ap.payment.id, 2500, "appt partial");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, ra.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: ra.amountCents });
    const revA = await p.ledgerEntry.findMany({ where: { paymentId: ap.payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_APPOINTMENT_PROVIDER" } });
    assert.equal(revA.length, 1);
    assert.equal(revA[0].amountCents, 2375); // floor(2500*4750/5000)
  });

  await test("duplicate request and duplicate completion are idempotent; unauthorized rejected", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 2000);
    const r1 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 2000, "same");
    const r2 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 2000, "same");
    assert.equal(r1.id, r2.id);
    await assert.rejects(() => payments.requestRefund({ id: other.id, role: "CUSTOMER" }, payment.id, 2000, "x"), /access/);

    const done1 = await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r1.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: r1.amountCents });
    const done2 = await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r1.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: r1.amountCents });
    assert.equal(done1.status, "SUCCEEDED");
    assert.equal(done2.status, "SUCCEEDED");
    const revs = await p.ledgerEntry.findMany({ where: { referenceType: "EARNING_REVERSAL_FREELANCER", referenceId: r1.id } });
    assert.equal(revs.length, 1);
    const debits = await p.ledgerEntry.findMany({ where: { referenceType: "REFUND", referenceId: r1.id, type: "REFUND_DEBIT" } });
    assert.equal(debits.length, 1);
    const audits = await p.adminAuditLog.findMany({ where: { entityType: "REFUND", entityId: r1.id, action: "REFUND_COMPLETED_MANUAL" } });
    assert.equal(audits.length, 1);
  });

  await test("rejected refund does not reverse earnings; payout reservation blocks unsafe refund", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 3000);
    const r = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 3000, "no");
    const rejected = await payments.adminRejectRefund({ id: adminUser.id, role: "ADMIN" }, r.id, "fraud");
    assert.equal(rejected.status, "FAILED");
    const revs = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "ADJUSTMENT" } });
    assert.equal(revs.length, 0);
    const rejectAudits = await p.adminAuditLog.findMany({ where: { entityType: "REFUND", entityId: r.id, action: "REFUND_REJECTED" } });
    assert.equal(rejectAudits.length, 1);
    assert.equal(rejectAudits[0].actorId, adminUser.id);

    // payout reservation conflict: use isolated seller
    const seller2 = await p.user.create({ data: { email: `sl2_${Date.now()}@test.local`, name: "Sl2", passwordHash: "hash", role: "FREELANCER" } });
    const prod = await mkProductPayment(seller2.id, 100000); // net 95000, above BDT 500 payout minimum
    const bal = await payouts.getMyBalance({ id: seller2.id, role: "FREELANCER" }, "SELLER", "BDT");
    await payouts.requestPayout({ id: seller2.id, role: "FREELANCER" }, { recipientType: "SELLER", amountCents: bal.availableCents, currency: "BDT", idempotencyKey: `reserve-${Date.now()}` });
    const r2 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, prod.payment.id, 100000, "after reserve");
    await assert.rejects(() => payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r2.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: r2.amountCents }), /payout-reserved balance/);
  });

  await test("concurrent refund requests cannot over-refund", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 5000);
    const run = async (key) => { const c = prisma(); const s = new PaymentsService(c, new AdminAuditService(c)); try { return await s.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 5000, key); } catch (e) { return e; } finally { await c.$disconnect(); } };
    const results = await Promise.all([run("a"), run("b")]);
    const ok = results.filter(r => r && !(r instanceof Error) && r.status === "REQUESTED");
    const errs = results.filter(r => r instanceof Error);
    assert.equal(ok.length, 1);
    assert.equal(errs.length, 1);
  });

  await test("DB unique index rejects duplicate logical earning reversal ledger entry", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 1000);
    const refund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 1000, "dup-ledger");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, refund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: refund.amountCents });
    await assert.rejects(() => p.ledgerEntry.create({ data: { paymentId: payment.id, orderId: null, productOrderId: null, appointmentBookingId: null, customerId: customer.id, freelancerId: freelancer.id, type: "ADJUSTMENT", amountCents: 1, currency: "BDT", referenceType: "EARNING_REVERSAL_FREELANCER", referenceId: refund.id, metadata: {} } }), /unique|duplicate/i);
  });

  await test("refund request creation writes audit and duplicate request does not duplicate audit", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 1500);
    const r1 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 1500, "audit req");
    const r2 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 1500, "audit req");
    assert.equal(r1.id, r2.id);
    const audits = await p.adminAuditLog.findMany({ where: { entityType: "REFUND", entityId: r1.id, action: "REFUND_REQUESTED" } });
    assert.equal(audits.length, 1);
  });

  await test("audit failure does not leave successful unaudited refund transition", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 1200);
    const refund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 1200, "audit-fail");
    const badAudit = { log: async () => { throw new Error("audit down"); } };
    const badSvc = new PaymentsService(p, badAudit);
    await assert.rejects(() => badSvc.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, refund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: refund.amountCents }), /audit down/);
    const stored = await p.refund.findUnique({ where: { id: refund.id } });
    assert.equal(stored.status, "REQUESTED");
    const revs = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "ADJUSTMENT" } });
    assert.equal(revs.length, 0);
    const debits = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "REFUND_DEBIT" } });
    assert.equal(debits.length, 0);
  });

  await test("P-05 tiers: pre-start full defaults, started/completed require explicit reviewed amount, authorization", async () => {
    const admin = { id: adminUser.id, role: "ADMIN" };
    // PRE_START (order reset to CREATED, never started): full completion without explicit amount.
    const pre = await mkOrderPayment(freelancer.id, 10000);
    await p.order.update({ where: { id: pre.order.id }, data: { status: "CREATED", startedAt: null, completedAt: null } });
    const preRefund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, pre.payment.id, 10000, "cancelled before start");
    const preDone = await payments.adminCompleteManualRefund(admin, preRefund.id, { evidenceNote: "cancel proof", manualReference: "pre-1" });
    assert.equal(preDone.status, "SUCCEEDED");
    assert.equal(preDone.amountCents, 10000);
    const preRev = await p.ledgerEntry.findMany({ where: { paymentId: pre.payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_FREELANCER" } });
    assert.equal(preRev.length, 1);
    assert.equal(preRev[0].amountCents, 9500);
    // STARTED: request with reason ok; completion without explicit amount rejected; partial approved amount reverses prorated.
    const started = await mkOrderPayment(freelancer.id, 10000);
    await p.order.update({ where: { id: started.order.id }, data: { status: "IN_PROGRESS", startedAt: new Date(Date.now() - 86400000), completedAt: null } });
    const startedRefund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, started.payment.id, 10000, "partially delivered");
    await assert.rejects(() => payments.adminCompleteManualRefund(admin, startedRefund.id, { evidenceNote: "e", manualReference: "m" }), /Explicit approvedAmountCents/);
    const startedDone = await payments.adminCompleteManualRefund(admin, startedRefund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: 3000 });
    assert.equal(startedDone.status, "SUCCEEDED");
    assert.equal(startedDone.amountCents, 3000);
    const startedRev = await p.ledgerEntry.findMany({ where: { paymentId: started.payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_FREELANCER" } });
    assert.equal(startedRev.length, 1);
    assert.equal(startedRev[0].amountCents, 2850); // floor(3000*9500/10000)
    const startedDebit = await p.ledgerEntry.findFirst({ where: { paymentId: started.payment.id, type: "REFUND_DEBIT" } });
    assert.equal(startedDebit.amountCents, 3000);
    assert.equal(startedDebit.metadata.requestedAmountCents, 10000);
    assert.equal(startedDebit.metadata.refundTier, "STARTED");
    // Approved amount above requested is rejected; over-remaining request rejected at request time.
    const over = await mkOrderPayment(freelancer.id, 10000);
    await p.order.update({ where: { id: over.order.id }, data: { status: "IN_PROGRESS", startedAt: new Date(Date.now() - 86400000), completedAt: null } });
    const overRefund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, over.payment.id, 4000, "started over-approve check");
    await assert.rejects(() => payments.adminCompleteManualRefund(admin, overRefund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: 4001 }), /exceeds requested/i);
    await assert.rejects(() => payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, over.payment.id, 7000, "exceeds remaining"), /exceeds refundable/i);
    // COMPLETED: reason required at request; no automatic approval (explicit amount + evidence); payee/customer cannot approve.
    const done1 = await mkOrderPayment(freelancer.id, 10000);
    await assert.rejects(() => payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, done1.payment.id, 2000), /reason is required/i);
    const doneRefund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, done1.payment.id, 4000, "deficient delivery");
    assert.equal(doneRefund.status, "REQUESTED");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: done1.payment.id, type: "REFUND_DEBIT" } }), 0); // request alone moves no money
    await assert.rejects(() => payments.adminCompleteManualRefund({ id: customer.id, role: "CUSTOMER" }, doneRefund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: 4000 }), /Admin access required/);
    await assert.rejects(() => payments.adminRejectRefund({ id: freelancer.id, role: "FREELANCER" }, doneRefund.id, "self approve"), /Admin access required/);
    await assert.rejects(() => payments.adminCompleteManualRefund(admin, doneRefund.id, { evidenceNote: "e", manualReference: "m" }), /Explicit approvedAmountCents/);
    const doneOk = await payments.adminCompleteManualRefund(admin, doneRefund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: 4000 });
    assert.equal(doneOk.status, "SUCCEEDED");
    const doneRev = await p.ledgerEntry.findMany({ where: { paymentId: done1.payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_FREELANCER" } });
    assert.equal(doneRev[0].amountCents, 3800); // floor(4000*9500/10000)
    // Partial completion is idempotent: repeating does not double-reverse.
    const doneAgain = await payments.adminCompleteManualRefund(admin, doneRefund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: 4000 });
    assert.equal(doneAgain.status, "SUCCEEDED");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: done1.payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_FREELANCER" } }), 1);
    // Authorization: payee cannot request refund of own earning payment; other customer cannot request.
    const authCase = await mkOrderPayment(freelancer.id, 5000);
    await assert.rejects(() => payments.requestRefund({ id: freelancer.id, role: "FREELANCER" }, authCase.payment.id, 1000, "payee attempt"), /access/i);
    await assert.rejects(() => payments.requestRefund({ id: other.id, role: "CUSTOMER" }, authCase.payment.id, 1000, "other attempt"), /access/i);
  });

  await test("P-05 freeze isolation: rejecting one refund releases only its own freeze", async () => {
    const { payment } = await mkOrderPayment(freelancer.id, 10000); // net 9500 (seeded 5% snapshot), released (completed 8d ago)
    const base = await payouts.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    const rSmall = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 3000, "freeze-a");
    const rLarge = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 2000, "freeze-b");
    let bal = await payouts.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    assert.equal(bal.frozenCents - base.frozenCents, 4750); // floor(3000*.95)+floor(2000*.95) prorated
    assert.equal(base.availableCents - bal.availableCents, 4750);
    await payments.adminRejectRefund({ id: adminUser.id, role: "ADMIN" }, rSmall.id, "not justified");
    bal = await payouts.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    assert.equal(bal.frozenCents - base.frozenCents, 1900); // only the rejected refund's freeze released
    assert.equal(base.availableCents - bal.availableCents, 1900);
    assert.equal(rLarge.status, "REQUESTED");
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
