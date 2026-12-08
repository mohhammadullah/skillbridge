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
if (!baseUrl) throw new Error("DATABASE_URL is required");
const schema = `phase14583_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const adminUser = await p.user.create({ data: { email: `ad_${Date.now()}@t.local`, name: "A", passwordHash: "hash", role: "ADMIN" } });
  const customer = await p.user.create({ data: { email: `cu_${Date.now()}@t.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const seller = await p.user.create({ data: { email: `sl_${Date.now()}@t.local`, name: "S", passwordHash: "hash", role: "FREELANCER" } });
  const provider = await p.user.create({ data: { email: `pr_${Date.now()}@t.local`, name: "P", passwordHash: "hash", role: "FREELANCER" } });

  const { PaymentsService } = require(path.resolve("apps/api/dist/payments/payments.service.js"));
  const { AdminAuditService } = require(path.resolve("apps/api/dist/admin-audit/admin-audit.service.js"));
  const payments = new PaymentsService(p, new AdminAuditService(p));

  let sellerProfile;
  async function mkSellerEarning(cents, label) {
    if (!sellerProfile) sellerProfile = await p.sellerProfile.create({ data: { userId: seller.id, displayName: "S", slug: `sp-${Date.now()}-${label}` } });
    const profile = sellerProfile;
    const product = await p.product.create({ data: { sellerId: seller.id, sellerProfileId: profile.id, title: "P", slug: `p-${Date.now()}-${label}`, description: "d", priceCents: cents, currency: "BDT", stockQuantity: 10, status: "ACTIVE" } });
    const po = await p.productOrder.create({ data: { orderNumber: `PO-${Date.now()}-${label}`, customerId: customer.id, sellerId: seller.id, sellerProfileId: profile.id, status: "PAID", currency: "BDT", subtotalCents: cents, totalCents: cents, shippingName: "N", shippingPhone: "1", shippingAddressLine1: "A", shippingCity: "Dhaka", items: { create: [{ productId: product.id, sellerProfileId: profile.id, productTitle: "P", unitPriceCents: cents, quantity: 1, lineTotalCents: cents, currency: "BDT" }] } } });
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: seller.id, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-${Date.now()}-${label}`, paidAt: new Date() } });
    const fee = Math.floor(cents * 0.05);
    await p.sellerEarning.create({ data: { paymentId: payment.id, productOrderId: po.id, sellerId: seller.id, grossAmountCents: cents, platformFeeCents: fee, netAmountCents: cents - fee, currency: "BDT", platformFeeBps: 500 } });
    return { payment, po };
  }

  await test("seller earning history shows reversal status/amount and admin summary includes named metrics", async () => {
    const e1 = await mkSellerEarning(10000, "a");
    const e2 = await mkSellerEarning(5000, "b");
    // partial refund on e1
    const r1 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, e1.payment.id, 4000, "partial");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r1.id, { evidenceNote: "e", manualReference: "m" });
    // full refund on e2
    const r2 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, e2.payment.id, 5000, "full");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r2.id, { evidenceNote: "e2", manualReference: "m2" });

    const history = await payments.getSellerEarnings({ id: seller.id, role: "FREELANCER" }, 1, 20);
    const h1 = history.items.find((i) => i.paymentId === e1.payment.id);
    const h2 = history.items.find((i) => i.paymentId === e2.payment.id);
    assert.ok(h1 && h2);
    assert.equal(h1.reversalStatus, "PARTIAL");
    assert.equal(h1.reversedCents, 3800);
    assert.equal(h2.reversalStatus, "FULL");
    assert.equal(h2.reversedCents, 4750);

    const summary = await payments.getAdminSummary({ id: adminUser.id, role: "ADMIN" });
    assert.equal(summary.earningReversals.sellerReversedCents, 8550);
    assert.equal(summary.earningReversals.freelancerReversedCents, 0);
    assert.equal(summary.earningReversals.appointmentProviderReversedCents, 0);
    assert.equal(summary.payoutLiabilities.outstandingCents, 0);
    assert.equal(summary.payoutLiabilities.paidCents, 0);
  });

  await test("provider earning history shows partial/full reversal and ownership isolation", async () => {
    const profile = await p.appointmentProviderProfile.create({ data: { userId: provider.id, displayName: "P", slug: `ap-${Date.now()}`, timezone: "Asia/Dhaka" } });
    const svc = await p.appointmentService.create({ data: { providerUserId: provider.id, providerProfileId: profile.id, title: "A", slug: `as-${Date.now()}`, description: "d", durationMin: 30, priceMinor: 10000, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
    async function mkAppt(cents, label) {
      const start = new Date(Date.UTC(2026, 11, 20, 8 + label, 0, 0)); const end = new Date(start.getTime() + 30 * 60000);
      const booking = await p.appointmentBooking.create({ data: { bookingNumber: `AB-${label}-${Date.now()}`, customerId: customer.id, providerUserId: provider.id, providerProfileId: profile.id, serviceId: svc.id, startAt: start, endAt: end, timezoneSnapshot: "Asia/Dhaka", mode: "ONLINE", priceMinorSnapshot: cents, currencySnapshot: "BDT", durationMinSnapshot: 30, status: "CONFIRMED" } });
      const payment = await p.payment.create({ data: { appointmentBookingId: booking.id, customerId: customer.id, freelancerId: provider.id, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", idempotencyKey: `idem-ap-${label}-${Date.now()}`, paidAt: new Date() } });
      const fee = Math.floor(cents * 0.05);
      await p.appointmentProviderEarning.create({ data: { paymentId: payment.id, appointmentBookingId: booking.id, providerUserId: provider.id, grossAmountCents: cents, platformFeeCents: fee, netAmountCents: cents - fee, currency: "BDT", platformFeeBps: 500 } });
      return { payment };
    }
    const a1 = await mkAppt(10000, 1);
    const a2 = await mkAppt(5000, 2);
    const r1 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, a1.payment.id, 4000, "partial appt");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r1.id, { evidenceNote: "e", manualReference: "m" });
    const r2 = await payments.requestRefund({ id: customer.id, role: "CUSTOMER" }, a2.payment.id, 5000, "full appt");
    await payments.adminCompleteManualRefund({ id: adminUser.id, role: "ADMIN" }, r2.id, { evidenceNote: "e2", manualReference: "m2" });

    const history = await payments.getProviderEarnings({ id: provider.id, role: "FREELANCER" }, 1, 20);
    const h1 = history.items.find((i) => i.paymentId === a1.payment.id);
    const h2 = history.items.find((i) => i.paymentId === a2.payment.id);
    assert.ok(h1 && h2);
    assert.equal(h1.reversalStatus, "PARTIAL");
    assert.equal(h1.reversedCents, 3800);
    assert.equal(h2.reversalStatus, "FULL");
    assert.equal(h2.reversedCents, 4750);

    const other = await payments.getProviderEarnings({ id: seller.id, role: "FREELANCER" }, 1, 20);
    assert.equal(other.items.length, 0);
  });

  await test("admin summary payout liabilities count only requested/approved/processing", async () => {
    await p.payout.createMany({ data: [
      { freelancerId: provider.id, recipientType: "APPOINTMENT_PROVIDER", amountCents: 100, currency: "BDT", status: "REQUESTED" },
      { freelancerId: provider.id, recipientType: "APPOINTMENT_PROVIDER", amountCents: 200, currency: "BDT", status: "APPROVED" },
      { freelancerId: provider.id, recipientType: "APPOINTMENT_PROVIDER", amountCents: 300, currency: "BDT", status: "PROCESSING" },
      { freelancerId: provider.id, recipientType: "APPOINTMENT_PROVIDER", amountCents: 400, currency: "BDT", status: "PAID" },
      { freelancerId: provider.id, recipientType: "APPOINTMENT_PROVIDER", amountCents: 500, currency: "BDT", status: "REJECTED" },
      { freelancerId: provider.id, recipientType: "APPOINTMENT_PROVIDER", amountCents: 600, currency: "BDT", status: "FAILED" },
      { freelancerId: provider.id, recipientType: "APPOINTMENT_PROVIDER", amountCents: 700, currency: "BDT", status: "CANCELLED" },
    ] });
    const summary = await payments.getAdminSummary({ id: adminUser.id, role: "ADMIN" });
    assert.equal(summary.payoutLiabilities.requestedCents >= 100, true);
    assert.equal(summary.payoutLiabilities.approvedCents >= 200, true);
    assert.equal(summary.payoutLiabilities.processingCents >= 300, true);
    assert.equal(summary.payoutLiabilities.paidCents >= 400, true);
    assert.equal(summary.payoutLiabilities.outstandingCents, summary.payoutLiabilities.requestedCents + summary.payoutLiabilities.approvedCents + summary.payoutLiabilities.processingCents);
  });

  await test("adminListPayments supports status/source filters and pagination", async () => {
    const list = await payments.adminListPayments({ id: adminUser.id, role: "ADMIN" }, { source: "PRODUCT_ORDER", page: 1, pageSize: 1 });
    assert.equal(list.items.length, 1);
    assert.equal(list.total >= 2, true);
    assert.equal(list.pageSize, 1);
    const byStatus = await payments.adminListPayments({ id: adminUser.id, role: "ADMIN" }, { status: "SUCCEEDED", page: 1, pageSize: 50 });
    assert.ok(byStatus.items.every((i) => i.status === "SUCCEEDED"));
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
