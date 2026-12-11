/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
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
const schema = `phase3_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-p3-uploads-"));
process.env.STORAGE_PROVIDER = "local";
process.env.UPLOAD_DIR = uploadDir;
process.env.STORAGE_PUBLIC_BASE_URL = "http://127.0.0.1:9";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const stamp = Date.now();
  const adminUser = await p.user.create({ data: { email: `p3admin_${stamp}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
  const custA = await p.user.create({ data: { email: `p3ca_${stamp}@test.local`, name: "Cust A", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p3cb_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p3fa_${stamp}@test.local`, name: "Free A", passwordHash: "hash", role: "FREELANCER" } });
  const freeB = await p.user.create({ data: { email: `p3fb_${stamp}@test.local`, name: "Free B", passwordHash: "hash", role: "FREELANCER" } });
  const staffNoInq = await p.user.create({ data: { email: `p3staff_${stamp}@test.local`, name: "Staff", passwordHash: "hash", role: "FREELANCER" } });
  const sellerA = await p.sellerProfile.create({ data: { userId: freeA.id, displayName: "Seller A", slug: `seller-a-${stamp}`, status: "ACTIVE" } });
  const productA = await p.product.create({ data: { sellerId: freeA.id, sellerProfileId: sellerA.id, title: "Prod A P3", slug: `prod-a-${stamp}`, description: "Description long enough", priceCents: 12500, currency: "BDT", stockQuantity: 3, status: "ACTIVE" } });
  const productB = await p.product.create({ data: { sellerId: freeA.id, sellerProfileId: sellerA.id, title: "Prod B P3", slug: `prod-b-${stamp}`, description: "Description long enough", priceCents: 9900, currency: "BDT", stockQuantity: 20, status: "ACTIVE" } });

  function orderData(orderNumber, status, totalCents, items) {
    return {
      orderNumber, customer: { connect: { id: custA.id } }, seller: { connect: { id: freeA.id } }, sellerProfile: { connect: { id: sellerA.id } },
      subtotalCents: totalCents, totalCents, currency: "BDT", status,
      shippingName: "Cust A", shippingPhone: "+8801000000000", shippingAddressLine1: "Street 1", shippingCity: "Dhaka", shippingCountry: "BD",
      items: { create: items },
    };
  }
  const itemReal = { product: { connect: { id: productA.id } }, sellerProfile: { connect: { id: sellerA.id } }, productTitle: "Prod A P3", unitPriceCents: 12500, quantity: 2, lineTotalCents: 25000, currency: "BDT" };
  const itemTest = { product: { connect: { id: productB.id } }, sellerProfile: { connect: { id: sellerA.id } }, productTitle: "Prod B P3", unitPriceCents: 9900, quantity: 5, lineTotalCents: 49500, currency: "BDT" };
  const orderReal = await p.productOrder.create({ data: orderData(`PO-P3-R-${stamp}`, "DELIVERED", 25000, [itemReal]) });
  const orderRealPaid = await p.productOrder.create({ data: orderData(`PO-P3-RP-${stamp}`, "PAID", 12500, [{ ...itemReal, quantity: 1, lineTotalCents: 12500 }]) });
  const orderTest = await p.productOrder.create({ data: orderData(`PO-P3-T-${stamp}`, "PAID", 49500, [itemTest]) });

  const paymentReal = await p.payment.create({ data: { productOrderId: orderReal.id, customerId: custA.id, freelancerId: freeA.id, amountCents: 25000, currency: "BDT", status: "SUCCEEDED", isTestMode: false, provider: "stripe", idempotencyKey: `p3-pay-real-${stamp}` } });
  const paymentTest = await p.payment.create({ data: { productOrderId: orderTest.id, customerId: custA.id, freelancerId: freeA.id, amountCents: 49500, currency: "BDT", status: "SUCCEEDED", isTestMode: true, provider: "stripe", idempotencyKey: `p3-pay-test-${stamp}` } });
  await p.payment.create({ data: { productOrderId: orderRealPaid.id, customerId: custA.id, freelancerId: freeA.id, amountCents: 12500, currency: "BDT", status: "SUCCEEDED", isTestMode: false, provider: "stripe", idempotencyKey: `p3-pay-realpaid-${stamp}` } });
  await p.sellerEarning.create({ data: { paymentId: paymentReal.id, productOrderId: orderReal.id, sellerId: freeA.id, grossAmountCents: 25000, platformFeeCents: 500, netAmountCents: 24500, currency: "BDT", platformFeeBps: 200 } });
  await p.sellerEarning.create({ data: { paymentId: paymentTest.id, productOrderId: orderTest.id, sellerId: freeA.id, grossAmountCents: 49500, platformFeeCents: 990, netAmountCents: 48510, currency: "BDT", platformFeeBps: 200 } });
  await p.ledgerEntry.create({ data: { paymentId: paymentReal.id, productOrderId: orderReal.id, freelancerId: freeA.id, type: "ADJUSTMENT", referenceType: "EARNING_REVERSAL_SELLER", referenceId: paymentReal.id, amountCents: 500, currency: "BDT" } });

  const category = await p.serviceCategory.create({ data: { name: "Cat P3", slug: `p3-cat-${stamp}` } });
  const service = await p.service.create({ data: { title: "Svc P3", slug: `p3-svc-${stamp}`, description: "Desc long enough", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 10000, currency: "BDT", deliveryTimeDays: 2 } });
  await p.providerVerification.create({ data: { applicantId: freeA.id, type: "FREELANCER", status: "APPROVED", fullName: "Free A", professionalTitle: "Designer P3", bio: "Public bio P3", experienceSummary: "Five years", skills: ["UX"], serviceCategories: ["Design"], reviewedAt: new Date() } });

  const providerProfile = await p.appointmentProviderProfile.create({ data: { userId: freeA.id, displayName: "Provider A", slug: `provider-a-${stamp}`, timezone: "UTC" } });
  const providerProfileB = await p.appointmentProviderProfile.create({ data: { userId: freeB.id, displayName: "Provider B", slug: `provider-b-${stamp}`, timezone: "UTC" } });
  const apptService = await p.appointmentService.create({ data: { providerUserId: freeA.id, providerProfileId: providerProfile.id, title: "Appt Svc P3", slug: `appt-svc-${stamp}`, description: "Appointment service description", durationMin: 60, priceMinor: 15000, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
  const apptService2 = await p.appointmentService.create({ data: { providerUserId: freeA.id, providerProfileId: providerProfile.id, title: "Appt Svc2 P3", slug: `appt-svc2-${stamp}`, description: "Second appointment service description", durationMin: 60, priceMinor: 15000, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
  const now = new Date();
  const nextWeekday = (target) => {
    const delta = (target + 7 - now.getUTCDay()) % 7 || 7;
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + delta));
  };
  const mondayStr = nextWeekday(1).toISOString().slice(0, 10);
  const tuesdayStr = nextWeekday(2).toISOString().slice(0, 10);
  await p.appointmentAvailabilityRule.create({ data: { providerProfileId: providerProfile.id, dayOfWeek: 1, startTime: "09:00", endTime: "17:00", isActive: true } });
  await p.appointmentAvailabilityRule.create({ data: { providerProfileId: providerProfile.id, dayOfWeek: 2, startTime: "09:00", endTime: "17:00", isActive: true } });
  const appt = await p.appointmentBooking.create({ data: { bookingNumber: `APT-P3-${stamp}`, customerId: custA.id, providerUserId: freeA.id, providerProfileId: providerProfile.id, serviceId: apptService.id, startAt: new Date(`${mondayStr}T09:00:00.000Z`), endAt: new Date(`${mondayStr}T10:00:00.000Z`), timezoneSnapshot: "UTC", mode: "ONLINE", priceMinorSnapshot: 15000, currencySnapshot: "BDT", durationMinSnapshot: 60, status: "CONFIRMED" } });
  const appt2 = await p.appointmentBooking.create({ data: { bookingNumber: `APT-P3-2-${stamp}`, customerId: custA.id, providerUserId: freeA.id, providerProfileId: providerProfile.id, serviceId: apptService2.id, startAt: new Date(`${tuesdayStr}T09:00:00.000Z`), endAt: new Date(`${tuesdayStr}T10:00:00.000Z`), timezoneSnapshot: "UTC", mode: "ONLINE", priceMinorSnapshot: 15000, currencySnapshot: "BDT", durationMinSnapshot: 60, status: "CONFIRMED" } });

  return { p, adminUser, custA, custB, freeA, freeB, staffNoInq, productA, productB, service, appt, appt2, apptService, apptService2, providerProfileB, mondayStr, tuesdayStr };
}

function b64url(obj) { return Buffer.from(JSON.stringify(obj)).toString('base64url'); }
function tokenFor(user) {
  const crypto = require('node:crypto');
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({ sub: user.id, email: user.email, role: user.role, typ: 'access', iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+900 });
  const data = header + '.' + payload;
  const sig = crypto.createHmac('sha256', process.env.JWT_ACCESS_SECRET).update(data).digest('base64url');
  return data + '.' + sig;
}

async function req(base, method, route, { token, body } = {}) {
  const res = await fetch(`${base}${route}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function slots(base, serviceId, date) {
  const res = await req(base, "GET", `/api/appointment-services/${serviceId}/availability?date=${date}`);
  assert.equal(res.status, 200, JSON.stringify(res.data));
  return res.data.slots.map((s) => s.startAt);
}

async function main() {
  const seed = await bootstrapDb();
  const { p, adminUser, custA, custB, freeA, freeB, staffNoInq, productA, service, appt, appt2, apptService, apptService2, mondayStr, tuesdayStr } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  try { app.useStaticAssets(uploadDir, { prefix: "/uploads/", index: false }); } catch { /* static serving optional in test */ }
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  try {
    await test("FREE-03 availability baseline: weekly slots exclude booked hour", async () => {
      const starts = await slots(base, apptService2.id, mondayStr);
      assert.ok(starts.includes(`${mondayStr}T10:00:00.000Z`), JSON.stringify(starts));
      assert.ok(!starts.includes(`${mondayStr}T09:00:00.000Z`), "09:00 occupied by seeded booking");
    });

    await test("FREE-02 appointment service edit: owner edits, others denied, snapshot preserved", async () => {
      const edited = await req(base, "PATCH", `/api/appointment-services/${apptService.id}`, { token: tokenFor(freeA), body: { priceMinor: 20000, durationMin: 45, title: "Appt Svc P3 Edited" } });
      assert.ok([200, 201].includes(edited.status), JSON.stringify(edited.data));
      assert.equal(edited.data.priceMinor, 20000);
      assert.equal(edited.data.durationMin, 45);
      const pub = await req(base, "GET", `/api/appointment-services/${apptService.id}`);
      assert.equal(pub.status, 200);
      assert.equal(pub.data.priceMinor, 20000);
      const other = await req(base, "PATCH", `/api/appointment-services/${apptService.id}`, { token: tokenFor(freeB), body: { priceMinor: 1 } });
      assert.equal(other.status, 404);
      const customer = await req(base, "PATCH", `/api/appointment-services/${apptService.id}`, { token: tokenFor(custA), body: { priceMinor: 1 } });
      assert.equal(customer.status, 404);
      const invalid = await req(base, "PATCH", `/api/appointment-services/${apptService.id}`, { token: tokenFor(freeA), body: { durationMin: 3 } });
      assert.equal(invalid.status, 400);
      const booking = await p.appointmentBooking.findUnique({ where: { id: appt.id } });
      assert.equal(booking.priceMinorSnapshot, 15000, "existing booking keeps snapshot price after edit");
      assert.equal(booking.durationMinSnapshot, 60);
    });

    await test("FREE-03 overrides: unavailable date, replace semantics, delete restores", async () => {
      const closed = await req(base, "POST", "/api/appointment-providers/me/availability/overrides", { token: tokenFor(freeA), body: { date: mondayStr, isAvailable: false, reason: "Holiday" } });
      assert.ok([200, 201].includes(closed.status), JSON.stringify(closed.data));
      assert.deepEqual(await slots(base, apptService2.id, mondayStr), []);
      const custom = await req(base, "POST", "/api/appointment-providers/me/availability/overrides", { token: tokenFor(freeA), body: { date: mondayStr, isAvailable: true, startTime: "13:00", endTime: "15:00" } });
      assert.ok([200, 201].includes(custom.status), JSON.stringify(custom.data));
      const dateRows = await p.appointmentAvailabilityOverride.findMany({ where: { providerProfileId: apptService2.providerProfileId, date: new Date(`${mondayStr}T00:00:00.000Z`) } });
      assert.equal(dateRows.length, 1, "same-date override replaced, not duplicated");
      const customStarts = await slots(base, apptService2.id, mondayStr);
      assert.deepEqual(customStarts, [`${mondayStr}T13:00:00.000Z`, `${mondayStr}T14:00:00.000Z`]);
      const otherDelete = await req(base, "DELETE", `/api/appointment-providers/me/availability/overrides/${custom.data.id}`, { token: tokenFor(freeB) });
      assert.equal(otherDelete.status, 404);
      const removed = await req(base, "DELETE", `/api/appointment-providers/me/availability/overrides/${custom.data.id}`, { token: tokenFor(freeA) });
      assert.ok([200, 201].includes(removed.status), JSON.stringify(removed.data));
      const restored = await slots(base, apptService2.id, mondayStr);
      assert.ok(restored.includes(`${mondayStr}T10:00:00.000Z`));
    });

    await test("FREE-03 blocked periods: exclusion and removal restore; invalid calendar date rejected", async () => {
      const blocked = await req(base, "POST", "/api/appointment-providers/me/blocked-periods", { token: tokenFor(freeA), body: { startAt: `${mondayStr}T10:00:00.000Z`, endAt: `${mondayStr}T11:00:00.000Z`, reason: "Busy" } });
      assert.ok([200, 201].includes(blocked.status), JSON.stringify(blocked.data));
      const during = await slots(base, apptService2.id, mondayStr);
      assert.ok(!during.includes(`${mondayStr}T10:00:00.000Z`));
      assert.ok(during.includes(`${mondayStr}T11:00:00.000Z`));
      const removed = await req(base, "DELETE", `/api/appointment-providers/me/blocked-periods/${blocked.data.id}`, { token: tokenFor(freeA) });
      assert.ok([200, 201].includes(removed.status), JSON.stringify(removed.data));
      const restored = await slots(base, apptService2.id, mondayStr);
      assert.ok(restored.includes(`${mondayStr}T10:00:00.000Z`));
      const invalidDate = await req(base, "GET", `/api/appointment-services/${apptService2.id}/availability?date=2026-02-31`);
      assert.equal(invalidDate.status, 400);
    });

    await test("FREE-03 reschedule accept revalidates availability (blocked after request)", async () => {
      const target = `${tuesdayStr}T10:00:00.000Z`;
      const request = await req(base, "POST", `/api/appointments/${appt2.id}/reschedule`, { token: tokenFor(custA), body: { startAt: target } });
      assert.ok([200, 201].includes(request.status), JSON.stringify(request.data));
      assert.equal(request.data.status, "RESCHEDULE_REQUESTED");
      const blocked = await req(base, "POST", "/api/appointment-providers/me/blocked-periods", { token: tokenFor(freeA), body: { startAt: target, endAt: `${tuesdayStr}T11:00:00.000Z` } });
      assert.ok([200, 201].includes(blocked.status), JSON.stringify(blocked.data));
      const rejected = await req(base, "POST", `/api/appointments/${appt2.id}/reschedule/accept`, { token: tokenFor(freeA) });
      assert.equal(rejected.status, 409, JSON.stringify(rejected.data));
      await req(base, "DELETE", `/api/appointment-providers/me/blocked-periods/${blocked.data.id}`, { token: tokenFor(freeA) });
      const accepted = await req(base, "POST", `/api/appointments/${appt2.id}/reschedule/accept`, { token: tokenFor(freeA) });
      assert.ok([200, 201].includes(accepted.status), JSON.stringify(accepted.data));
      assert.equal(accepted.data.status, "CONFIRMED");
      assert.equal(new Date(accepted.data.startAt).toISOString(), target);
    });

    await test("FREE-04 local business: hours per business, approval, public hours, inquiry flow + permissions", async () => {
      const created = await req(base, "POST", "/api/local-businesses", { token: tokenFor(freeA), body: { name: "P3 Bakery", description: "A test bakery for phase three", addressLine1: "House 1 Road 2", district: "Dhaka", area: "Mirpur", logoUrl: "https://example.com/logo.png" } });
      assert.ok([200, 201].includes(created.status), JSON.stringify(created.data));
      const bizId = created.data.id;
      const created2 = await req(base, "POST", "/api/local-businesses", { token: tokenFor(freeA), body: { name: "P3 Bakery Two", description: "Second test bakery for phase three", addressLine1: "House 9 Road 9" } });
      const biz2Id = created2.data.id;

      const hours = await req(base, "PUT", `/api/local-businesses/${bizId}/hours`, { token: tokenFor(freeA), body: { rules: [{ dayOfWeek: 1, openTime: "09:00", closeTime: "17:00", isClosed: false }, { dayOfWeek: 5, openTime: "09:00", closeTime: "13:00", isClosed: false }] } });
      assert.ok([200, 201].includes(hours.status), JSON.stringify(hours.data));
      assert.equal(hours.data.length, 2);
      const hours2 = await req(base, "PUT", `/api/local-businesses/${biz2Id}/hours`, { token: tokenFor(freeA), body: { rules: [{ dayOfWeek: 3, openTime: "10:00", closeTime: "18:00", isClosed: false }] } });
      assert.ok([200, 201].includes(hours2.status), JSON.stringify(hours2.data));
      const biz1Hours = await req(base, "GET", `/api/local-businesses/${bizId}/hours`, { token: tokenFor(freeA) });
      assert.equal(biz1Hours.status, 200);
      assert.equal(biz1Hours.data.hours.length, 2, "second business hours must not overwrite the first");
      const otherUser = await req(base, "PUT", `/api/local-businesses/${bizId}/hours`, { token: tokenFor(custA), body: { rules: [] } });
      assert.equal(otherUser.status, 404);

      const dupDay = await req(base, "PUT", `/api/local-businesses/${bizId}/hours`, { token: tokenFor(freeA), body: { rules: [{ dayOfWeek: 1, openTime: "09:00", closeTime: "17:00" }, { dayOfWeek: 1, openTime: "18:00", closeTime: "20:00" }] } });
      assert.equal(dupDay.status, 400);

      const approved = await req(base, "POST", `/api/admin/local-businesses/${bizId}/approve`, { token: tokenFor(adminUser), body: { reason: "P3 test approval" } });
      assert.ok([200, 201].includes(approved.status), JSON.stringify(approved.data));
      assert.equal(approved.data.status, "ACTIVE");
      const pub = await req(base, "GET", `/api/local-businesses/slug/${created.data.slug}`);
      assert.equal(pub.status, 200);
      assert.equal(pub.data.logoUrl, "https://example.com/logo.png");
      assert.equal(pub.data.hours.length, 2);

      const inquiry = await req(base, "POST", `/api/local-businesses/${bizId}/inquiries`, { token: tokenFor(custA), body: { subject: "Cake order?", message: "Can I order a cake for Friday?" } });
      assert.ok([200, 201].includes(inquiry.status), JSON.stringify(inquiry.data));
      const inqId = inquiry.data.id;
      await p.localBusinessMember.create({ data: { businessId: bizId, userId: staffNoInq.id, role: "STAFF", canManageInquiries: false } });
      await p.localBusinessMember.create({ data: { businessId: bizId, userId: freeB.id, role: "MANAGER", canManageInquiries: true } });
      const staffList = await req(base, "GET", `/api/local-businesses/${bizId}/inquiries`, { token: tokenFor(staffNoInq) });
      assert.equal(staffList.status, 403);
      const managerList = await req(base, "GET", `/api/local-businesses/${bizId}/inquiries`, { token: tokenFor(freeB) });
      assert.equal(managerList.status, 200);
      assert.equal(managerList.data.length, 1);
      assert.equal(managerList.data[0].status, "OPEN");

      const responded = await req(base, "PATCH", `/api/local-business-inquiries/${inqId}/status`, { token: tokenFor(freeA), body: { status: "RESPONDED", ownerNote: "Yes, confirmed" } });
      assert.ok([200, 201].includes(responded.status), JSON.stringify(responded.data));
      assert.equal(responded.data.status, "RESPONDED");
      const reopened = await req(base, "PATCH", `/api/local-business-inquiries/${inqId}/status`, { token: tokenFor(freeB), body: { status: "OPEN" } });
      assert.ok([200, 201].includes(reopened.status), JSON.stringify(reopened.data));
      const spam = await req(base, "PATCH", `/api/local-business-inquiries/${inqId}/status`, { token: tokenFor(freeA), body: { status: "SPAM" } });
      assert.equal(spam.data.status, "SPAM");
      const illegal = await req(base, "PATCH", `/api/local-business-inquiries/${inqId}/status`, { token: tokenFor(freeA), body: { status: "OPEN" } });
      assert.equal(illegal.status, 409);
      const outsiderPatch = await req(base, "PATCH", `/api/local-business-inquiries/${inqId}/status`, { token: tokenFor(custB), body: { status: "CLOSED" } });
      assert.equal(outsiderPatch.status, 403);
    });

    await test("FREE-05 image upload: valid png stored+served, text rejected, customer forbidden", async () => {
      const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
      const form = new FormData();
      form.append("file", new File([png], "test.png", { type: "image/png" }));
      const upRes = await fetch(`${base}/api/uploads/images`, { method: "POST", headers: { authorization: `Bearer ${tokenFor(freeA)}` }, body: form });
      const upBody = await upRes.json().catch(() => null);
      assert.ok([200, 201].includes(upRes.status), JSON.stringify(upBody));
      assert.match(upBody.url, /\/uploads\/[0-9a-f-]{36}\.png$/);
      assert.equal(upBody.mimeType, "image/png");
      const savedPath = path.join(uploadDir, upBody.key);
      assert.ok(fs.existsSync(savedPath), "uploaded file exists on disk");
      const served = await fetch(`${base}/uploads/${upBody.key}`);
      assert.equal(served.status, 200);
      assert.match(served.headers.get("content-type") ?? "", /image\/png/);
      const servedBytes = Buffer.from(await served.arrayBuffer());
      assert.deepEqual([...servedBytes.subarray(0, 8)], [...png.subarray(0, 8)]);

      const badForm = new FormData();
      badForm.append("file", new File(["not an image"], "note.png", { type: "image/png" }));
      const badRes = await fetch(`${base}/api/uploads/images`, { method: "POST", headers: { authorization: `Bearer ${tokenFor(freeA)}` }, body: badForm });
      assert.equal(badRes.status, 400);

      const custForm = new FormData();
      custForm.append("file", new File([png], "test.png", { type: "image/png" }));
      const custRes = await fetch(`${base}/api/uploads/images`, { method: "POST", headers: { authorization: `Bearer ${tokenFor(custA)}` }, body: custForm });
      assert.equal(custRes.status, 403);

      const noFileRes = await fetch(`${base}/api/uploads/images`, { method: "POST", headers: { authorization: `Bearer ${tokenFor(freeA)}` }, body: new FormData() });
      assert.equal(noFileRes.status, 400);
    });

    await test("FREE-06 public provider profile: safe aggregate, badge, 404", async () => {
      const pub = await req(base, "GET", `/api/providers/${freeA.id}`);
      assert.equal(pub.status, 200, JSON.stringify(pub.data));
      assert.equal(pub.data.verified, true);
      assert.equal(pub.data.verifications[0].bio, "Public bio P3");
      assert.ok(pub.data.services.some((s) => s.slug === service.slug));
      const serialized = JSON.stringify(pub.data);
      assert.ok(!serialized.includes(freeA.email), "email must not leak");
      assert.ok(!serialized.includes("passwordHash"));
      assert.ok(!serialized.includes("adminNote"));
      assert.ok(!serialized.includes("+8801000000000"), "no private phone");
      const unverified = await req(base, "GET", `/api/providers/${freeB.id}`);
      assert.equal(unverified.status, 200);
      assert.equal(unverified.data.verified, false);
      const missing = await req(base, "GET", "/api/providers/00000000-0000-4000-8000-000000000000");
      assert.equal(missing.status, 404);
    });

    await test("SELL-03 seller analytics: real/test separation, reversals, low stock, top products", async () => {
      const res = await req(base, "GET", "/api/seller/analytics/me", { token: tokenFor(freeA) });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      assert.equal(res.data.earningsReal.grossCents, 25000);
      assert.equal(res.data.earningsReal.netCents, 24500);
      assert.equal(res.data.earningsReal.netAfterReversalsCents, 24000);
      assert.equal(res.data.earningsTest.netCents, 48510);
      assert.equal(res.data.awaitingFulfillment.real, 1);
      assert.equal(res.data.awaitingFulfillment.test, 1);
      assert.ok(res.data.lowStock.some((p) => p.id === productA.id), "stock 3 product flagged low");
      assert.equal(res.data.topProductsReal[0].unitsSold, 3, "2 delivered + 1 paid real units; test units excluded");
      assert.equal(res.data.topProductsReal[0].productId, productA.id);
      assert.ok(res.data.topProductsTest.some((p) => p.unitsSold === 5));
      const forbidden = await req(base, "GET", "/api/seller/analytics/me", { token: tokenFor(custA) });
      assert.equal(forbidden.status, 403);
    });

    console.log("phase3-workflows integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
