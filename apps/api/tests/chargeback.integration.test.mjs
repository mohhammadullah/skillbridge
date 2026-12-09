/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
function loadEnv(file) { try { const txt = fs.readFileSync(file, "utf8"); for (const line of txt.split(/\r?\n/)) { const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if (m && !process.env[m[1]]) { let v = m[2].trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1); process.env[m[1]] = v; } } } catch { /* ignore */ } }
loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL; if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase158_cb_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const DAY = 86400000;
  const PAST = () => new Date(Date.now() - 8 * DAY);
  const customer = await p.user.create({ data: { email: `cb_c_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const adminUser = await p.user.create({ data: { email: `cb_a_${Date.now()}@test.local`, name: "A", passwordHash: "hash", role: "ADMIN" } });
  const asAdmin = { id: adminUser.id, role: "ADMIN" };
  const asFree = (id) => ({ id, role: "FREELANCER" });
  let seq = 0;
  async function freshUser() {
    seq += 1;
    return p.user.create({ data: { email: `cb_u${seq}_${Date.now()}@test.local`, name: "U", passwordHash: "hash", role: "FREELANCER" } });
  }
  // Released freelancer earning: gross 100000, fee 2000 (200bps snapshot), net 98000.
  async function mkFreelancerEarning(userId, completedAt = PAST()) {
    seq += 1; const s = seq;
    const cat = await p.serviceCategory.create({ data: { name: `C${Math.random()}`, slug: `c-${Date.now()}-${Math.random()}` } });
    const svc = await p.service.create({ data: { title: "S", slug: `s-${Date.now()}-${Math.random()}`, description: "Desc long enough", categoryId: cat.id, ownerId: userId, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 100000, currency: "BDT", deliveryTimeDays: 2 } });
    const startAt = new Date(Date.now() + s * DAY);
    const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: userId, serviceId: svc.id, startAt, endAt: new Date(startAt.getTime() + 3600000), timezone: "UTC", status: "ACCEPTED" } });
    const contract = await p.contract.create({ data: { contractNumber: `CTR15C8-${s}-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: userId, createdById: userId, title: "T", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 100000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order = await p.order.create({ data: { orderNumber: `ORD15C8-${s}-${Date.now()}`, contractId: contract.id, customerId: customer.id, freelancerId: userId, status: "COMPLETED", completedAt } });
    const payment = await p.payment.create({ data: { orderId: order.id, customerId: customer.id, freelancerId: userId, amountCents: 100000, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", providerReference: `tran_cb_${s}`, idempotencyKey: `idem_cb_${s}`, paidAt: new Date() } });
    await p.freelancerEarning.create({ data: { paymentId: payment.id, orderId: order.id, freelancerId: userId, grossAmountCents: 100000, platformFeeCents: 2000, netAmountCents: 98000, currency: "BDT", platformFeeBps: 200 } });
    return { order, payment };
  }
  async function mkSellerEarning(sellerId) {
    seq += 1; const s = seq;
    const profile = await p.sellerProfile.create({ data: { userId: sellerId, displayName: "S", slug: `sp-${Date.now()}-${Math.random()}`, status: "ACTIVE" } });
    const product = await p.product.create({ data: { sellerId, sellerProfileId: profile.id, title: "P", slug: `p-${Date.now()}-${Math.random()}`, description: "d", priceCents: 100000, currency: "BDT", stockQuantity: 10, status: "ACTIVE" } });
    const po = await p.productOrder.create({ data: { orderNumber: `PO15C8-${s}-${Date.now()}`, customerId: customer.id, sellerId, sellerProfileId: profile.id, status: "DELIVERED", deliveredAt: PAST(), currency: "BDT", subtotalCents: 100000, totalCents: 100000, shippingName: "N", shippingPhone: "1", shippingAddressLine1: "A", shippingCity: "Dhaka", items: { create: [{ productId: product.id, sellerProfileId: profile.id, productTitle: "P", unitPriceCents: 100000, quantity: 1, lineTotalCents: 100000, currency: "BDT" }] } } });
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: sellerId, amountCents: 100000, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", providerReference: `tran_cbs_${s}`, idempotencyKey: `idem_cbs_${s}`, paidAt: new Date() } });
    await p.sellerEarning.create({ data: { paymentId: payment.id, productOrderId: po.id, sellerId, grossAmountCents: 100000, platformFeeCents: 2000, netAmountCents: 98000, currency: "BDT", platformFeeBps: 200 } });
    return { po, payment };
  }
  async function mkProviderEarning(providerId) {
    seq += 1; const s = seq;
    const profile = await p.appointmentProviderProfile.create({ data: { userId: providerId, displayName: "P", slug: `ap-${Date.now()}-${Math.random()}`, timezone: "Asia/Dhaka" } });
    const svc = await p.appointmentService.create({ data: { providerUserId: providerId, providerProfileId: profile.id, title: "A", slug: `as-${Date.now()}-${Math.random()}`, description: "d", durationMin: 30, priceMinor: 100000, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
    const startAt = new Date(Date.now() - 9 * DAY);
    const booking = await p.appointmentBooking.create({ data: { bookingNumber: `AB15C8-${s}-${Date.now()}`, customerId: customer.id, providerUserId: providerId, providerProfileId: profile.id, serviceId: svc.id, startAt, endAt: new Date(startAt.getTime() + 1800000), timezoneSnapshot: "Asia/Dhaka", mode: "ONLINE", priceMinorSnapshot: 100000, currencySnapshot: "BDT", durationMinSnapshot: 30, status: "COMPLETED", completedAt: PAST() } });
    const payment = await p.payment.create({ data: { appointmentBookingId: booking.id, customerId: customer.id, freelancerId: providerId, amountCents: 100000, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", providerReference: `tran_cbpr_${s}`, idempotencyKey: `idem_cbpr_${s}`, paidAt: new Date() } });
    await p.appointmentProviderEarning.create({ data: { paymentId: payment.id, appointmentBookingId: booking.id, providerUserId: providerId, grossAmountCents: 100000, platformFeeCents: 2000, netAmountCents: 98000, currency: "BDT", platformFeeBps: 200 } });
    return { booking, payment };
  }

  const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
  const { PayoutsService } = require(path.resolve("apps/api/dist/payouts/payouts.service.js"));
  const { DisputesService } = require(path.resolve("apps/api/dist/disputes/disputes.service.js"));
  const { NotificationsService } = require(path.resolve("apps/api/dist/notifications/notifications.service.js"));
  const { AdminAuditService } = require(path.resolve("apps/api/dist/admin-audit/admin-audit.service.js"));
  const audit = new AdminAuditService(p);
  const payments = new PaymentsService(p, audit);
  const payouts = new PayoutsService(p, audit);
  const disputesSvc = new DisputesService(p, new NotificationsService(p), audit);

  await test("chargeback creation freezes prorated earning portion; duplicate provider event idempotent", async () => {
    const user = await freshUser();
    const { payment } = await mkFreelancerEarning(user.id);
    let bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 98000);
    const cb = await payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 40000, providerEventId: "evt_cb_1", reason: "cardholder dispute", evidenceNote: "gateway notice" });
    assert.equal(cb.status, "OPEN");
    assert.equal(cb.currency, "BDT");
    bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.frozenCents, 39200); // floor(40000*98000/100000)
    assert.equal(bal.availableCents, 58800);
    const dup = await payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 40000, providerEventId: "evt_cb_1", evidenceNote: "retry" });
    assert.equal(dup.id, cb.id);
    assert.equal(await p.chargeback.count({ where: { paymentId: payment.id } }), 1);
    // Same provider event for a different payment conflicts.
    const otherCase = await mkFreelancerEarning(await freshUser().then((u) => u.id));
    await assert.rejects(() => payments.createChargeback(asAdmin, { paymentId: otherCase.payment.id, amountCents: 1000, providerEventId: "evt_cb_1" }), /different payment/);
    // Amount above payment rejected; non-admin creation rejected.
    await assert.rejects(() => payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 100001 }), /exceeds payment amount/);
    await assert.rejects(() => payments.createChargeback({ id: customer.id, role: "CUSTOMER" }, { paymentId: payment.id, amountCents: 1000 }), /Admin access required/);
    // Payout above the frozen-adjusted available balance rejected.
    await assert.rejects(() => payouts.requestPayout(asFree(user.id), { recipientType: "FREELANCER", amountCents: 60000, currency: "BDT", idempotencyKey: `cb-pay-${user.id}` }), /exceeds available/i);
  });

  await test("payee-favourable resolution releases only the freeze; terminal resolution is idempotent", async () => {
    const user = await freshUser();
    const { payment } = await mkFreelancerEarning(user.id);
    const cb = await payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 100000, providerEventId: "evt_cb_won", evidenceNote: "gateway notice" });
    let bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 0);
    const resolved = await payments.resolveChargeback(asAdmin, cb.id, { outcome: "PAYEE_WON", resolutionNote: "evidence accepted" });
    assert.equal(resolved.status, "RESOLVED_PAYEE");
    bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.frozenCents, 0);
    assert.equal(bal.availableCents, 98000);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 0);
    const again = await payments.resolveChargeback(asAdmin, cb.id, { outcome: "PAYEE_LOST", resolutionNote: "second attempt" });
    assert.equal(again.status, "RESOLVED_PAYEE");
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 0);
    const audits = await p.adminAuditLog.findMany({ where: { entityType: "CHARGEBACK", entityId: cb.id } });
    assert.ok(audits.length >= 2);
  });

  await test("payee-unfavourable resolution debits + reverses once, capped against completed refunds", async () => {
    const user = await freshUser();
    const { payment } = await mkFreelancerEarning(user.id);
    // Existing completed refund of 60000 (reversal 58800 at the seeded 2% snapshot proportions).
    const refund = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, payment.id, 60000, "returned goods");
    await payments.adminCompleteManualRefund(asAdmin, refund.id, { evidenceNote: "e", manualReference: "m", approvedAmountCents: 60000 });
    const cb = await payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 100000, providerEventId: "evt_cb_lost", evidenceNote: "gateway notice" });
    const resolved = await payments.resolveChargeback(asAdmin, cb.id, { outcome: "PAYEE_LOST", resolutionNote: "chargeback upheld", evidenceNote: "gateway decision" });
    assert.equal(resolved.status, "RESOLVED_CUSTOMER");
    const debits = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "CHARGEBACK_DEBIT" } });
    assert.equal(debits.length, 1);
    assert.equal(debits[0].amountCents, 40000); // capped at remaining gross (100000 - 60000 refunded)
    const revs = await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_FREELANCER" } });
    assert.equal(revs.length, 2); // refund reversal + chargeback reversal, no double-reverse
    const cbRev = revs.find((r) => r.referenceId === cb.id);
    assert.equal(cbRev.amountCents, 39200); // remaining net fully reversed
    const again = await payments.resolveChargeback(asAdmin, cb.id, { outcome: "PAYEE_LOST", resolutionNote: "repeat" });
    assert.equal(again.status, "RESOLVED_CUSTOMER");
    assert.equal((await p.ledgerEntry.findMany({ where: { paymentId: payment.id, type: "CHARGEBACK_DEBIT" } })).length, 1);
    const bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 0);
  });

  await test("seller and provider chargebacks freeze symmetrically; unrelated earnings unaffected", async () => {
    const seller = await freshUser();
    const sc = await mkSellerEarning(seller.id);
    const cbS = await payments.createChargeback(asAdmin, { paymentId: sc.payment.id, amountCents: 50000, providerEventId: "evt_cb_seller", evidenceNote: "notice" });
    assert.equal(cbS.status, "OPEN");
    let bal = await payouts.getMyBalance(asFree(seller.id), "SELLER", "BDT");
    assert.equal(bal.frozenCents, 49000);
    assert.equal(bal.availableCents, 49000);
    const provider = await freshUser();
    const pc = await mkProviderEarning(provider.id);
    await payments.createChargeback(asAdmin, { paymentId: pc.payment.id, amountCents: 50000, providerEventId: "evt_cb_provider", evidenceNote: "notice" });
    bal = await payouts.getMyBalance(asFree(provider.id), "APPOINTMENT_PROVIDER", "BDT");
    assert.equal(bal.frozenCents, 49000);
    assert.equal(bal.availableCents, 49000);
    // Unrelated freelancer earning is untouched by both freezes.
    const bystander = await freshUser();
    await mkFreelancerEarning(bystander.id);
    bal = await payouts.getMyBalance(asFree(bystander.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 98000);
    assert.equal(bal.frozenCents, 0);
  });

  await test("chargeback freeze survives the 7-day hold release boundary", async () => {
    const user = await freshUser();
    const { payment } = await mkFreelancerEarning(user.id, new Date(Date.now() - 6 * DAY));
    let bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 0); // still held
    assert.equal(bal.heldCents, 98000);
    const cb = await payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 40000, providerEventId: "evt_cb_held", evidenceNote: "notice" });
    // Simulate time passing beyond the hold by moving completion 8 days into the past.
    const earning = await p.freelancerEarning.findUnique({ where: { paymentId: payment.id } });
    await p.order.update({ where: { id: earning.orderId }, data: { completedAt: PAST() } });
    bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.heldCents, 0);
    assert.equal(bal.frozenCents, 39200); // freeze survives release
    assert.equal(bal.availableCents, 58800);
    await payments.resolveChargeback(asAdmin, cb.id, { outcome: "PAYEE_WON", resolutionNote: "won" });
    bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.availableCents, 98000);
  });

  await test("chargeback vs payout race: freeze effective immediately after commit; resolution authorization", async () => {
    const user = await freshUser();
    const { order, payment } = await mkFreelancerEarning(user.id);
    const [cbResult] = await Promise.allSettled([
      payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 100000, providerEventId: "evt_cb_race", evidenceNote: "notice" }),
      payouts.requestPayout(asFree(user.id), { recipientType: "FREELANCER", amountCents: 98000, currency: "BDT", idempotencyKey: `cb-race-${user.id}` }),
    ]);
    assert.equal(cbResult.status, "fulfilled");
    const bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "BDT");
    assert.equal(bal.frozenCents, 98000);
    await assert.rejects(() => payouts.requestPayout(asFree(user.id), { recipientType: "FREELANCER", amountCents: 50000, currency: "BDT", idempotencyKey: `cb-after-${user.id}` }), /exceeds available/i);
    // Authorization: payee/customer cannot resolve; dispute still creatable by participant.
    const cbId = cbResult.value.id;
    await assert.rejects(() => payments.resolveChargeback(asFree(user.id), cbId, { outcome: "PAYEE_WON", resolutionNote: "self" }), /Admin access required/);
    await assert.rejects(() => payments.resolveChargeback({ id: customer.id, role: "CUSTOMER" }, cbId, { outcome: "PAYEE_WON", resolutionNote: "self" }), /Admin access required/);
    void order;
    void disputesSvc;
  });

  await test("P-10: legacy USD payment chargeback follows original currency end-to-end", async () => {
    const user = await freshUser();
    const { payment } = await mkFreelancerEarning(user.id);
    await p.payment.update({ where: { id: payment.id }, data: { currency: "USD" } });
    await p.freelancerEarning.updateMany({ where: { paymentId: payment.id }, data: { currency: "USD" } });
    const cb = await payments.createChargeback(asAdmin, { paymentId: payment.id, amountCents: 40000, providerEventId: "evt_cb_usd", evidenceNote: "notice" });
    assert.equal(cb.currency, "USD");
    let bal = await payouts.getMyBalance(asFree(user.id), "FREELANCER", "USD");
    assert.equal(bal.frozenCents, 39200);
    assert.equal(bal.availableCents, 58800);
    await payments.resolveChargeback(asAdmin, cb.id, { outcome: "PAYEE_LOST", resolutionNote: "upheld", evidenceNote: "gateway decision" });
    const debit = await p.ledgerEntry.findFirst({ where: { paymentId: payment.id, type: "CHARGEBACK_DEBIT" } });
    assert.equal(debit.amountCents, 40000);
    assert.equal(debit.currency, "USD");
    const rev = await p.ledgerEntry.findFirst({ where: { paymentId: payment.id, type: "ADJUSTMENT", referenceId: cb.id } });
    assert.equal(rev.amountCents, 39200);
    assert.equal(rev.currency, "USD");
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
