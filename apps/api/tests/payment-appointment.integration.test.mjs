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
const schema = `phase1453b_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const customer = await p.user.create({ data: { email: `apc_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const other = await p.user.create({ data: { email: `apo_${Date.now()}@test.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });
  const provider = await p.user.create({ data: { email: `app_${Date.now()}@test.local`, name: "P", passwordHash: "hash", role: "FREELANCER" } });
  const profile = await p.appointmentProviderProfile.create({ data: { userId: provider.id, displayName: "Prov", slug: `prov-${Date.now()}`, timezone: "Asia/Dhaka" } });
  const svc = await p.appointmentService.create({ data: { providerUserId: provider.id, providerProfileId: profile.id, title: "Consult", slug: `consult-${Date.now()}`, description: "d", durationMin: 30, priceMinor: 5000, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
  async function makeBooking(label, status = "PENDING") {
    const hour = 8 + label; // spaced 1 hour apart, duration 30min => no overlap
    const start = new Date(Date.UTC(2026, 11, 20, hour, 0, 0));
    const end = new Date(start.getTime() + 30 * 60000);
    return p.appointmentBooking.create({ data: { bookingNumber: `AB-${label}-${Date.now()}`, customerId: customer.id, providerUserId: provider.id, providerProfileId: profile.id, serviceId: svc.id, startAt: start, endAt: end, timezoneSnapshot: "Asia/Dhaka", mode: "ONLINE", priceMinorSnapshot: 5000, currencySnapshot: "BDT", durationMinSnapshot: 30, status } });
  }
  return { p, customer, other, provider, makeBooking };
}

function loadService() { const mod = require(path.resolve("apps/api/dist/payments/payments.service.js")); return mod.PaymentsService; }
function makeSvc(PaymentsService, prismaClient, verification) { const svc = new PaymentsService(prismaClient); svc.provider = { name: "sslcommerz", isConfigured: () => true, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => verification, validateTransaction: async () => verification }; return svc; }

async function main() {
  const { p, customer, other, provider, makeBooking } = await bootstrap();
  const PaymentsService = loadService();

  await test("appointment initiation enforces ownership and P-02 eligibility (CONFIRMED only, before start)", async () => {
    const appt = await makeBooking(1, "PENDING");
    const svc = new PaymentsService(p);
    svc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid:false,eventId:"",eventType:"x" }), validateTransaction: async () => ({ valid:false,eventId:"",eventType:"x" }) };
    await assert.rejects(() => svc.initiateAppointmentPayment({ id: other.id, role: "CUSTOMER", email: "o@t.local", name: "O" }, appt.id), /access/);
    // P-02: PENDING (unconfirmed) must not be charged.
    await assert.rejects(() => svc.initiateAppointmentPayment({ id: customer.id, role: "CUSTOMER", email: "c@t.local", name: "C" }, appt.id), /only confirmed/i);
    assert.equal(await p.payment.count({ where: { appointmentBookingId: appt.id } }), 0);
    const cancelled = await makeBooking(2, "CANCELLED");
    await assert.rejects(() => svc.initiateAppointmentPayment({ id: customer.id, role: "CUSTOMER", email: "c@t.local", name: "C" }, cancelled.id), /only confirmed/i);
    const confirmed = await makeBooking(3, "CONFIRMED");
    await assert.rejects(() => svc.initiateAppointmentPayment({ id: customer.id, role: "CUSTOMER", email: "c@t.local", name: "C" }, confirmed.id), /not configured/i); // eligible, reaches provider config check
  });

  await test("P-02 boundaries: at/after start rejected, settlement after start held, cancel race invariants", async () => {
    const profile = await p.appointmentProviderProfile.findUnique({ where: { userId: provider.id } });
    const svcRow = await p.appointmentService.findFirst({ where: { providerProfileId: profile.id } });
    const svcOff = new PaymentsService(p);
    svcOff.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid:false,eventId:"",eventType:"x" }), validateTransaction: async () => ({ valid:false,eventId:"",eventType:"x" }) };
    const asCustomer = (id) => ({ id, role: "CUSTOMER", email: "c@t.local", name: "C" });
    let seq = 100;
    const mkDirect = (status, startAt) => {
      seq += 1;
      return p.appointmentBooking.create({ data: { bookingNumber: `ABX-${seq}-${Date.now()}`, customerId: customer.id, providerUserId: provider.id, providerProfileId: profile.id, serviceId: svcRow.id, startAt, endAt: new Date(startAt.getTime() + 30 * 60000), timezoneSnapshot: "Asia/Dhaka", mode: "ONLINE", priceMinorSnapshot: 5000, currencySnapshot: "BDT", durationMinSnapshot: 30, status } });
    };
    // Already started (past) and exactly-at-start boundaries reject.
    // (Spaced hours apart so seeded windows never trip the exclusion constraint.)
    const past = await mkDirect("CONFIRMED", new Date(Date.now() - 3 * 3600000));
    await assert.rejects(() => svcOff.initiateAppointmentPayment(asCustomer(customer.id), past.id), /already started/i);
    const atStart = await mkDirect("CONFIRMED", new Date());
    await assert.rejects(() => svcOff.initiateAppointmentPayment(asCustomer(customer.id), atStart.id), /already started/i);
    // Timezone-safe instant comparison: future instant with Asia/Dhaka snapshot is eligible.
    const future = await mkDirect("CONFIRMED", new Date(Date.now() + 3600000));
    await assert.rejects(() => svcOff.initiateAppointmentPayment(asCustomer(customer.id), future.id), /not configured/i);
    assert.equal(await p.payment.count({ where: { appointmentBookingId: future.id } }), 1);
    // Settlement arriving at/after start is held for manual review (no earning):
    // a separate already-started CONFIRMED booking with a pre-seeded PROCESSING payment.
    const lateBooking = await mkDirect("CONFIRMED", new Date(Date.now() - 6 * 3600000));
    const latePay = await p.payment.create({ data: { appointmentBookingId: lateBooking.id, customerId: customer.id, freelancerId: provider.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_apx_${seq}`, idempotencyKey: `idem_apx_${seq}` } });
    const lateSvc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_apx_late", eventType: "VALID", providerReference: latePay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const lateRes = await lateSvc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(lateRes.manualReview, true);
    assert.equal((await p.payment.findUnique({ where: { id: latePay.id } })).status, "PROCESSING");
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: latePay.id } }), 0);
    // Cancel-before-initiate: initiation rejects and creates no payment.
    const raceNew = await mkDirect("CONFIRMED", new Date(Date.now() + 7200000));
    await p.appointmentBooking.update({ where: { id: raceNew.id }, data: { status: "CANCELLED" } });
    await assert.rejects(() => svcOff.initiateAppointmentPayment(asCustomer(customer.id), raceNew.id), /only confirmed/i);
    assert.equal(await p.payment.count({ where: { appointmentBookingId: raceNew.id } }), 0);
    // Initiate-then-cancel: verified settlement afterwards is held (existing manual-review path), no earning.
    const race2 = await mkDirect("CONFIRMED", new Date(Date.now() + 10800000));
    await assert.rejects(() => svcOff.initiateAppointmentPayment(asCustomer(customer.id), race2.id), /not configured/i);
    const racePay = await p.payment.findUnique({ where: { appointmentBookingId: race2.id } });
    assert.ok(racePay);
    // The not-configured stub never starts a gateway session, so seed the session reference the webhook will present.
    await p.payment.update({ where: { id: racePay.id }, data: { providerReference: `tran_apx_race_${seq}` } });
    await p.appointmentBooking.update({ where: { id: race2.id }, data: { status: "CANCELLED" } });
    const raceSvc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_apx_race", eventType: "VALID", providerReference: `tran_apx_race_${seq}`, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const raceRes = await raceSvc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(raceRes.manualReview, true);
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: racePay.id } }), 0);
  });

  await test("verified appointment settlement creates provider earning/ledger once (mocked)", async () => {
    const appt = await makeBooking(4, "PENDING");
    const payment = await p.payment.create({ data: { appointmentBookingId: appt.id, customerId: customer.id, freelancerId: provider.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_ap_4_${Date.now()}`, idempotencyKey: `idem_ap_4_${Date.now()}` } });
    const svc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_ap_4", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const res = await svc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(res.ok, true);
    assert.equal((await p.payment.findUnique({ where: { id: payment.id } })).status, "SUCCEEDED");
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: payment.id } }), 1);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
    assert.equal(await p.sellerEarning.count({ where: { paymentId: payment.id } }), 0);
    // Approved 2% payee-only fee (15C.1): customer charged 5000 unchanged; provider net 4900 after 100 fee.
    assert.equal((await p.payment.findUnique({ where: { id: payment.id } })).amountCents, 5000);
    const providerEarning = await p.appointmentProviderEarning.findUnique({ where: { paymentId: payment.id } });
    assert.equal(providerEarning.grossAmountCents, 5000);
    assert.equal(providerEarning.platformFeeCents, 100);
    assert.equal(providerEarning.netAmountCents, 4900);
    assert.equal(providerEarning.platformFeeBps, 200);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id, type: "PLATFORM_FEE" } }), 1);
  });

  await test("duplicate callback is idempotent for appointment payment", async () => {
    const appt = await makeBooking(5, "CONFIRMED");
    const payment = await p.payment.create({ data: { appointmentBookingId: appt.id, customerId: customer.id, freelancerId: provider.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_ap_5_${Date.now()}`, idempotencyKey: `idem_ap_5_${Date.now()}` } });
    const svc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_ap_5", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    await svc.handleWebhook("sslcommerz", "{}", {}, {});
    const dup = await svc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(dup.duplicate, true);
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: payment.id } }), 1);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 3);
  });

  await test("stale verified callback after cancellation routes to manual review (no settlement/earning)", async () => {
    const appt = await makeBooking(6, "CANCELLED");
    const payment = await p.payment.create({ data: { appointmentBookingId: appt.id, customerId: customer.id, freelancerId: provider.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_ap_6_${Date.now()}`, idempotencyKey: `idem_ap_6_${Date.now()}` } });
    const svc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_ap_6", eventType: "VALID", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const res = await svc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(res.manualReview, true);
    const updated = await p.payment.findUnique({ where: { id: payment.id } });
    assert.equal(updated.status, "PROCESSING");
    assert.match(updated.failureReason ?? "", /Manual review/);
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: payment.id } }), 0);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: payment.id } }), 0);
  });

  await test("risk-held appointment payment does not settle or create earning", async () => {
    const appt = await makeBooking(7, "PENDING");
    const payment = await p.payment.create({ data: { appointmentBookingId: appt.id, customerId: customer.id, freelancerId: provider.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_ap_7_${Date.now()}`, idempotencyKey: `idem_ap_7_${Date.now()}` } });
    const svc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_ap_7", eventType: "VALIDATED", providerReference: payment.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "1", riskTitle: "High risk", verifySignValid: true });
    const res = await svc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(res.riskHold, true);
    assert.equal((await p.payment.findUnique({ where: { id: payment.id } })).status, "PROCESSING");
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: payment.id } }), 0);
  });

  await test("P-07: aged appointment payment expires, booking unchanged, late success held", async () => {
    const appt = await makeBooking(9, "CONFIRMED");
    const pay = await p.payment.create({ data: { appointmentBookingId: appt.id, customerId: customer.id, freelancerId: provider.id, amountCents: 5000, currency: "BDT", status: "PROCESSING", provider: "sslcommerz", providerReference: `tran_15c7_ap_${Date.now()}`, idempotencyKey: `idem_15c7_ap_${Date.now()}`, createdAt: new Date(Date.now() - 31 * 60000) } });
    const sweepSvc = new PaymentsService(p);
    const swept = await sweepSvc.expireStalePayments(100);
    assert.ok(swept.expiredCount >= 1);
    assert.equal((await p.payment.findUnique({ where: { id: pay.id } })).status, "EXPIRED");
    // Booking is not auto-cancelled by payment expiry (slot release stays with cancel transitions).
    assert.equal((await p.appointmentBooking.findUnique({ where: { id: appt.id } })).status, "CONFIRMED");
    // Re-initiation blocked as expired.
    const offSvc = new PaymentsService(p);
    offSvc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: false, eventId: "", eventType: "x" }), validateTransaction: async () => ({ valid: false, eventId: "", eventType: "x" }) };
    await assert.rejects(() => offSvc.initiateAppointmentPayment({ id: customer.id, role: "CUSTOMER", email: "c@t.local", name: "C" }, appt.id), /expired/i);
    // Late verified success held for manual review; duplicate late success also held. No earning either time.
    const lateSvc = makeSvc(PaymentsService, p, { valid: true, eventId: "val_15c7_late", eventType: "VALID", providerReference: pay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const late1 = await lateSvc.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(late1.manualReview, true);
    assert.equal((await p.payment.findUnique({ where: { id: pay.id } })).status, "EXPIRED");
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: pay.id } }), 0);
    assert.equal(await p.ledgerEntry.count({ where: { paymentId: pay.id } }), 0);
    const lateSvc2 = makeSvc(PaymentsService, p, { valid: true, eventId: "val_15c7_late2", eventType: "VALID", providerReference: pay.providerReference, status: "SUCCEEDED", amountCents: 5000, currency: "BDT", riskLevel: "0", verifySignValid: true });
    const late2 = await lateSvc2.handleWebhook("sslcommerz", "{}", {}, {});
    assert.equal(late2.manualReview, true);
    assert.equal(await p.appointmentProviderEarning.count({ where: { paymentId: pay.id } }), 0);
  });

  await test("P-10: non-BDT appointment snapshot initiation is rejected and creates no payment", async () => {
    const appt = await makeBooking(10, "CONFIRMED");
    await p.appointmentBooking.update({ where: { id: appt.id }, data: { currencySnapshot: "USD" } });
    const svc = new PaymentsService(p);
    svc.provider = { name: "sslcommerz", isConfigured: () => false, initiatePayment: async () => { throw new Error("not used"); }, refund: async () => { throw new Error("not used"); }, verifyWebhook: async () => ({ valid: false, eventId: "", eventType: "x" }), validateTransaction: async () => ({ valid: false, eventId: "", eventType: "x" }) };
    await assert.rejects(() => svc.initiateAppointmentPayment({ id: customer.id, role: "CUSTOMER", email: "c@t.local", name: "C" }, appt.id), /Only BDT payments are supported/);
    assert.equal(await p.payment.count({ where: { appointmentBookingId: appt.id } }), 0);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
