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
const schema = `phase1456_itest_${Date.now()}`;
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
  const freelancer = await p.user.create({ data: { email: `fr_${Date.now()}@test.local`, name: "Fr", passwordHash: "hash", role: "FREELANCER" } });
  const seller = await p.user.create({ data: { email: `sl_${Date.now()}@test.local`, name: "Sl", passwordHash: "hash", role: "FREELANCER" } });
  const provider = await p.user.create({ data: { email: `pr_${Date.now()}@test.local`, name: "Pr", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `ot_${Date.now()}@test.local`, name: "Ot", passwordHash: "hash", role: "CUSTOMER" } });

  // create minimal payment + earning fixtures
  const EIGHT_DAYS_AGO = () => new Date(Date.now() - 8 * 86400000);
  const mkOrderEarning = async (userId, cents, completedAt = EIGHT_DAYS_AGO()) => {
    const customer = other;
    const cat = await p.serviceCategory.create({ data: { name: `C${Math.random()}`, slug: `c-${Date.now()}-${Math.random()}` } });
    const svc = await p.service.create({ data: { title: "S", slug: `s-${Date.now()}-${Math.random()}`, description: "Desc long enough", categoryId: cat.id, ownerId: userId, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: cents, currency: "BDT", deliveryTimeDays: 2 } });
    const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: userId, serviceId: svc.id, startAt: new Date("2026-12-08T09:00:00.000Z"), endAt: new Date("2026-12-08T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
    const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}-${Math.random()}`, bookingId: booking.id, customerId: customer.id, freelancerId: userId, createdById: userId, title: "T", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: cents, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}-${Math.random()}`, contractId: contract.id, customerId: customer.id, freelancerId: userId, status: completedAt ? "COMPLETED" : "CREATED", completedAt } });
    const payment = await p.payment.create({ data: { orderId: order.id, customerId: customer.id, freelancerId: userId, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-${Date.now()}-${Math.random()}`, paidAt: new Date() } });
    await p.freelancerEarning.create({ data: { paymentId: payment.id, orderId: order.id, freelancerId: userId, grossAmountCents: cents, platformFeeCents: 0, netAmountCents: cents, currency: "BDT", platformFeeBps: 0 } });
    return { order, payment };
  };

  const mkSellerEarning = async (sellerUserId, cents, deliveredAt = EIGHT_DAYS_AGO()) => {
    const profile = await p.sellerProfile.create({ data: { userId: sellerUserId, displayName: "S", slug: `sp-${Date.now()}-${Math.random()}` } });
    const product = await p.product.create({ data: { sellerId: sellerUserId, sellerProfileId: profile.id, title: "P", slug: `p-${Date.now()}-${Math.random()}`, description: "d", priceCents: cents, currency: "BDT", stockQuantity: 10, status: "ACTIVE" } });
    const po = await p.productOrder.create({ data: { orderNumber: `PO-${Date.now()}-${Math.random()}`, customerId: other.id, sellerId: sellerUserId, sellerProfileId: profile.id, status: deliveredAt ? "DELIVERED" : "PAID", deliveredAt, currency: "BDT", subtotalCents: cents, totalCents: cents, shippingName: "N", shippingPhone: "1", shippingAddressLine1: "A", shippingCity: "Dhaka", items: { create: [{ productId: product.id, sellerProfileId: profile.id, productTitle: "P", unitPriceCents: cents, quantity: 1, lineTotalCents: cents, currency: "BDT" }] } } });
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: other.id, freelancerId: sellerUserId, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-${Date.now()}-${Math.random()}`, paidAt: new Date() } });
    await p.sellerEarning.create({ data: { paymentId: payment.id, productOrderId: po.id, sellerId: sellerUserId, grossAmountCents: cents, platformFeeCents: 0, netAmountCents: cents, currency: "BDT", platformFeeBps: 0 } });
    return { po, payment };
  };

  const mkProviderEarning = async (providerUserId, cents, completedAt = EIGHT_DAYS_AGO()) => {
    const profile = await p.appointmentProviderProfile.create({ data: { userId: providerUserId, displayName: "P", slug: `ap-${Date.now()}-${Math.random()}`, timezone: "Asia/Dhaka" } });
    const svc = await p.appointmentService.create({ data: { providerUserId, providerProfileId: profile.id, title: "A", slug: `as-${Date.now()}-${Math.random()}`, description: "d", durationMin: 30, priceMinor: cents, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
    const start = new Date(Date.UTC(2026, 11, 25, 9, 0, 0)); const end = new Date(start.getTime() + 30*60000);
    const booking = await p.appointmentBooking.create({ data: { bookingNumber: `AB-${Date.now()}-${Math.random()}`, customerId: other.id, providerUserId, providerProfileId: profile.id, serviceId: svc.id, startAt: start, endAt: end, timezoneSnapshot: "Asia/Dhaka", mode: "ONLINE", priceMinorSnapshot: cents, currencySnapshot: "BDT", durationMinSnapshot: 30, status: completedAt ? "COMPLETED" : "CONFIRMED", completedAt } });
    const payment = await p.payment.create({ data: { appointmentBookingId: booking.id, customerId: other.id, freelancerId: providerUserId, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-${Date.now()}-${Math.random()}`, paidAt: new Date() } });
    await p.appointmentProviderEarning.create({ data: { paymentId: payment.id, appointmentBookingId: booking.id, providerUserId, grossAmountCents: cents, platformFeeCents: 0, netAmountCents: cents, currency: "BDT", platformFeeBps: 0 } });
    return { booking, payment };
  };

  await mkOrderEarning(freelancer.id, 200000);
  await mkSellerEarning(seller.id, 300000);
  await mkProviderEarning(provider.id, 200000);

  const { PayoutsService } = require(path.resolve("apps/api/dist/payouts/payouts.service.js"));
  const { AdminAuditService } = require(path.resolve("apps/api/dist/admin-audit/admin-audit.service.js"));
  const audit = new AdminAuditService(p);
  const svc = new PayoutsService(p, audit);

  await test("freelancer/seller/provider can request payout within available balance", async () => {
    const fr = await svc.requestPayout({ id: freelancer.id, role: "FREELANCER" }, { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: "fr-1" });
    assert.equal(fr.status, "REQUESTED");
    const sl = await svc.requestPayout({ id: seller.id, role: "FREELANCER" }, { recipientType: "SELLER", amountCents: 50000, currency: "BDT", idempotencyKey: "sl-1" });
    assert.equal(sl.recipientType, "SELLER");
    const ap = await svc.requestPayout({ id: provider.id, role: "FREELANCER" }, { recipientType: "APPOINTMENT_PROVIDER", amountCents: 50000, currency: "BDT", idempotencyKey: "ap-1" });
    assert.equal(ap.recipientType, "APPOINTMENT_PROVIDER");
  });

  await test("insufficient balance and cross-user isolation", async () => {
    await assert.rejects(() => svc.requestPayout({ id: freelancer.id, role: "FREELANCER" }, { recipientType: "FREELANCER", amountCents: 999999, currency: "BDT", idempotencyKey: "fr-big" }), /available balance/);
    const mine = await svc.listMine({ id: other.id, role: "CUSTOMER" });
    assert.equal(mine.length, 0);
  });

  await test("duplicate idempotency and concurrent requests do not over-reserve", async () => {
    const before = await svc.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    const a = await svc.requestPayout({ id: freelancer.id, role: "FREELANCER" }, { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: "dup-1" });
    const b = await svc.requestPayout({ id: freelancer.id, role: "FREELANCER" }, { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: "dup-1" });
    assert.equal(a.id, b.id);
    const after = await svc.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    assert.equal(before.availableCents - after.availableCents, 50000);

    // concurrent requests racing for remaining balance
    const bal = await svc.getMyBalance({ id: seller.id, role: "FREELANCER" }, "SELLER", "BDT");
    const run = async (key) => { const c = prisma(); const s = new PayoutsService(c, new AdminAuditService(c)); try { return await s.requestPayout({ id: seller.id, role: "FREELANCER" }, { recipientType: "SELLER", amountCents: bal.availableCents, currency: "BDT", idempotencyKey: key }); } catch (e) { return e; } finally { await c.$disconnect(); } };
    const results = await Promise.all([run("race-a"), run("race-b")]);
    const successes = results.filter((r) => r && !(r instanceof Error) && r.status === "REQUESTED");
    assert.equal(successes.length, 1);
  });

  await test("requester can cancel own REQUESTED payout and balance is released", async () => {
    const before = await svc.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    const req = await svc.requestPayout({ id: freelancer.id, role: "FREELANCER" }, { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: "cancel-1" });
    const afterReq = await svc.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    assert.equal(before.availableCents - afterReq.availableCents, 50000);
    await assert.rejects(() => svc.cancelOwn({ id: other.id, role: "CUSTOMER" }, req.id), /access/);
    const cancelled = await svc.cancelOwn({ id: freelancer.id, role: "FREELANCER" }, req.id);
    assert.equal(cancelled.status, "CANCELLED");
    const afterCancel = await svc.getMyBalance({ id: freelancer.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    assert.equal(afterCancel.availableCents, before.availableCents);
  });

  await test("admin approval/rejection/manual paid evidence and failed release", async () => {
    const req = await svc.requestPayout({ id: provider.id, role: "FREELANCER" }, { recipientType: "APPOINTMENT_PROVIDER", amountCents: 50000, currency: "BDT", idempotencyKey: "ap-approve" });
    await assert.rejects(() => svc.approve({ id: other.id, role: "CUSTOMER" }, req.id), /Admin access required/);
    const approved = await svc.approve({ id: adminUser.id, role: "ADMIN" }, req.id, "ok");
    assert.equal(approved.status, "APPROVED");
    const processing = await svc.markProcessing({ id: adminUser.id, role: "ADMIN" }, req.id, "bank-ref-1");
    assert.equal(processing.status, "PROCESSING");
    await assert.rejects(() => svc.markPaid({ id: adminUser.id, role: "ADMIN" }, req.id, { evidenceNote: "", reference: "" }), /evidence/i);
    const paid = await svc.markPaid({ id: adminUser.id, role: "ADMIN" }, req.id, { evidenceNote: "manual transfer confirmed", reference: "bank-ref-1" });
    assert.equal(paid.status, "PAID");
    const ledger = await p.ledgerEntry.findMany({ where: { referenceType: "PAYOUT", referenceId: req.id, type: "PAYOUT_DEBIT" } });
    assert.equal(ledger.length, 1);

    // failed releases reserved balance
    const req2 = await svc.requestPayout({ id: provider.id, role: "FREELANCER" }, { recipientType: "APPOINTMENT_PROVIDER", amountCents: 50000, currency: "BDT", idempotencyKey: "ap-fail" });
    const before = await svc.getMyBalance({ id: provider.id, role: "FREELANCER" }, "APPOINTMENT_PROVIDER", "BDT");
    await svc.approve({ id: adminUser.id, role: "ADMIN" }, req2.id);
    await svc.markFailed({ id: adminUser.id, role: "ADMIN" }, req2.id, "bank error");
    const after = await svc.getMyBalance({ id: provider.id, role: "FREELANCER" }, "APPOINTMENT_PROVIDER", "BDT");
    assert.equal(after.availableCents, before.availableCents + 50000);
  });

  await test("P-04 seven-day hold: timing boundaries, refund/dispute freezes, payout enforcement", async () => {
    const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
    const paymentsSvc = new PaymentsService(p, audit);
    const asFree = (id) => ({ id, role: "FREELANCER" });
    const freshUser = async (role) => p.user.create({ data: { email: `hold_${Date.now()}_${Math.random()}@test.local`, name: "H", passwordHash: "hash", role } });
    const DAY = 86400000;
    // Held: completed just now -> unavailable, heldCents reports the full net.
    const heldUser = await freshUser("FREELANCER");
    await mkOrderEarning(heldUser.id, 10000, new Date());
    let bal = await svc.getMyBalance(asFree(heldUser.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 0);
    assert.equal(bal.heldCents, 10000);
    assert.equal(bal.totalEarnedCents, 10000);
    await assert.rejects(() => svc.requestPayout(asFree(heldUser.id), { recipientType: "FREELANCER", amountCents: 1000, currency: "BDT", idempotencyKey: `hold-${heldUser.id}` }), /exceeds available/i);
    // No authoritative completion (null) -> held indefinitely, never released by settlement time.
    const noCompUser = await freshUser("FREELANCER");
    await mkOrderEarning(noCompUser.id, 5000, null);
    bal = await svc.getMyBalance(asFree(noCompUser.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 0);
    assert.equal(bal.heldCents, 5000);
    // Boundary: exactly 7 days after completion -> released; 7d minus 1s -> still held.
    const edgeUser = await freshUser("FREELANCER");
    await mkOrderEarning(edgeUser.id, 7000, new Date(Date.now() - 7 * DAY));
    bal = await svc.getMyBalance(asFree(edgeUser.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 7000);
    assert.equal(bal.heldCents, 0);
    const beforeEdgeUser = await freshUser("FREELANCER");
    await mkOrderEarning(beforeEdgeUser.id, 7000, new Date(Date.now() - 7 * DAY + 1000));
    bal = await svc.getMyBalance(asFree(beforeEdgeUser.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 0);
    assert.equal(bal.heldCents, 7000);
    // Seller + provider sources held/eligible symmetrically.
    const heldSeller = await freshUser("FREELANCER");
    await mkSellerEarning(heldSeller.id, 8000, new Date());
    bal = await svc.getMyBalance(asFree(heldSeller.id), "SELLER", "BDT");
    assert.equal(bal.availableCents, 0);
    assert.equal(bal.heldCents, 8000);
    const heldProvider = await freshUser("FREELANCER");
    await mkProviderEarning(heldProvider.id, 6000, new Date());
    bal = await svc.getMyBalance(asFree(heldProvider.id), "APPOINTMENT_PROVIDER", "BDT");
    assert.equal(bal.availableCents, 0);
    assert.equal(bal.heldCents, 6000);
    // Refund freeze: REQUESTED partial refund freezes the prorated portion; rejecting it restores availability.
    const refundUser = await freshUser("FREELANCER");
    const { payment: refundPayment } = await mkOrderEarning(refundUser.id, 10000);
    bal = await svc.getMyBalance(asFree(refundUser.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 10000);
    const refund = await paymentsSvc.requestRefund({ id: other.id, role: "CUSTOMER" }, refundPayment.id, 4000, "hold freeze test");
    bal = await svc.getMyBalance(asFree(refundUser.id), "FREELANCER", "BDT");
    assert.equal(bal.frozenCents, 4000);
    assert.equal(bal.availableCents, 6000);
    await assert.rejects(() => svc.requestPayout(asFree(refundUser.id), { recipientType: "FREELANCER", amountCents: 6001, currency: "BDT", idempotencyKey: `hold-refund-${refundUser.id}` }), /exceeds available/i);
    await paymentsSvc.adminRejectRefund({ id: adminUser.id, role: "ADMIN" }, refund.id, "not justified");
    bal = await svc.getMyBalance(asFree(refundUser.id), "FREELANCER", "BDT");
    assert.equal(bal.frozenCents, 0);
    assert.equal(bal.availableCents, 10000);
    // Dispute freeze: unresolved dispute on the order freezes the full earning; resolution restores it.
    const disputeUser = await freshUser("FREELANCER");
    const { order: disputeOrder } = await mkOrderEarning(disputeUser.id, 9000);
    const dispute = await p.dispute.create({ data: { orderId: disputeOrder.id, openedById: other.id, againstUserId: disputeUser.id, reason: "QUALITY_ISSUE", description: "hold freeze test dispute" } });
    bal = await svc.getMyBalance(asFree(disputeUser.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 0);
    assert.equal(bal.frozenCents, 9000);
    await assert.rejects(() => svc.requestPayout(asFree(disputeUser.id), { recipientType: "FREELANCER", amountCents: 1000, currency: "BDT", idempotencyKey: `hold-dispute-${disputeUser.id}` }), /exceeds available/i);
    await p.dispute.update({ where: { id: dispute.id }, data: { status: "RESOLVED" } });
    bal = await svc.getMyBalance(asFree(disputeUser.id), "FREELANCER", "BDT");
    assert.equal(bal.frozenCents, 0);
    assert.equal(bal.availableCents, 9000);
    // Release evaluation is idempotent/read-only: repeated calls agree and create nothing.
    const eval1 = await svc.evaluateReleasedBalance(asFree(heldUser.id), "FREELANCER", "BDT");
    const eval2 = await svc.evaluateReleasedBalance(asFree(heldUser.id), "FREELANCER", "BDT");
    assert.deepEqual(eval1, eval2);
    assert.equal(await p.payout.count({ where: { freelancerId: heldUser.id } }), 0);
  });

  await test("dispute creation vs payout race: freeze is effective immediately after dispute commits", async () => {
    const { DisputesService } = require(path.resolve("apps/api/dist/disputes/disputes.service.js"));
    const { NotificationsService } = require(path.resolve("apps/api/dist/notifications/notifications.service.js"));
    const disputesSvc = new DisputesService(p, new NotificationsService(p), audit);
    const raceUser = await p.user.create({ data: { email: `race_${Date.now()}_${Math.random()}@test.local`, name: "R", passwordHash: "hash", role: "FREELANCER" } });
    const { order } = await mkOrderEarning(raceUser.id, 100000);
    const [disputeResult, payoutResult] = await Promise.allSettled([
      disputesSvc.create({ id: other.id, role: "CUSTOMER" }, { orderId: order.id, reason: "QUALITY_ISSUE", description: "race freeze test dispute" }),
      svc.requestPayout({ id: raceUser.id, role: "FREELANCER" }, { recipientType: "FREELANCER", amountCents: 100000, currency: "BDT", idempotencyKey: `race-${raceUser.id}` }),
    ]);
    assert.equal(disputeResult.status, "fulfilled");
    const bal = await svc.getMyBalance({ id: raceUser.id, role: "FREELANCER" }, "FREELANCER", "BDT");
    assert.equal(bal.frozenCents, 100000);
    // Whatever won the race, no further payout can be allocated against the frozen earning.
    await assert.rejects(() => svc.requestPayout({ id: raceUser.id, role: "FREELANCER" }, { recipientType: "FREELANCER", amountCents: 1, currency: "BDT", idempotencyKey: `race-after-${raceUser.id}` }), /exceeds available/i);
    void payoutResult;
  });

  await test("P-06 minimum: BDT 500 enforced for all payee types; held/reserved excluded; non-BDT exempt", async () => {
    const asFree = (id) => ({ id, role: "FREELANCER" });
    const fresh = async () => p.user.create({ data: { email: `min_${Date.now()}_${Math.random()}@test.local`, name: "M", passwordHash: "hash", role: "FREELANCER" } });
    // Freelancer: 49999 rejected, exactly 50000 accepted (released funds).
    const fu = await fresh();
    await mkOrderEarning(fu.id, 200000);
    await assert.rejects(() => svc.requestPayout(asFree(fu.id), { recipientType: "FREELANCER", amountCents: 49999, currency: "BDT", idempotencyKey: `min-under-${fu.id}` }), /Minimum payout amount is BDT 500/);
    const exact = await svc.requestPayout(asFree(fu.id), { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: `min-exact-${fu.id}` });
    assert.equal(exact.status, "REQUESTED");
    assert.equal(exact.amountCents, 50000);
    // Seller: same minimum.
    const su = await fresh();
    await mkSellerEarning(su.id, 200000);
    await assert.rejects(() => svc.requestPayout(asFree(su.id), { recipientType: "SELLER", amountCents: 49999, currency: "BDT", idempotencyKey: `min-under-${su.id}` }), /Minimum payout amount is BDT 500/);
    // Provider: same minimum.
    const pu = await fresh();
    await mkProviderEarning(pu.id, 200000);
    await assert.rejects(() => svc.requestPayout(asFree(pu.id), { recipientType: "APPOINTMENT_PROVIDER", amountCents: 49999, currency: "BDT", idempotencyKey: `min-under-${pu.id}` }), /Minimum payout amount is BDT 500/);
    // Held earnings cannot satisfy the minimum (available is 0 -> balance error takes precedence).
    const hu = await fresh();
    await mkOrderEarning(hu.id, 200000, new Date());
    await assert.rejects(() => svc.requestPayout(asFree(hu.id), { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: `min-held-${hu.id}` }), /exceeds available/i);
    // Reserved earnings excluded: after reserving the full released balance, nothing remains.
    const ru = await fresh();
    await mkOrderEarning(ru.id, 100000);
    await svc.requestPayout(asFree(ru.id), { recipientType: "FREELANCER", amountCents: 100000, currency: "BDT", idempotencyKey: `min-reserve-${ru.id}` });
    await assert.rejects(() => svc.requestPayout(asFree(ru.id), { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: `min-reserved-${ru.id}` }), /exceeds available/i);
    // P-10 (15C.9): non-BDT payout requests are rejected; historical USD balance remains readable.
    const nu = await fresh();
    await mkOrderEarning(nu.id, 100000);
    await p.freelancerEarning.updateMany({ where: { freelancerId: nu.id }, data: { currency: "USD" } });
    const usdBal = await svc.getMyBalance(asFree(nu.id), "FREELANCER", "USD");
    assert.equal(usdBal.availableCents, 100000);
    await assert.rejects(() => svc.requestPayout(asFree(nu.id), { recipientType: "FREELANCER", amountCents: 50000, currency: "USD", idempotencyKey: `min-usd-${nu.id}` }), /Payouts must be in BDT/);
    assert.equal(await p.payout.count({ where: { freelancerId: nu.id } }), 0);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
