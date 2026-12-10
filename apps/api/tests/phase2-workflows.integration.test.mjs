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
const schema = `phase2_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const stamp = Date.now();
  const custA = await p.user.create({ data: { email: `p2ca_${stamp}@test.local`, name: "Cust A", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p2cb_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p2fa_${stamp}@test.local`, name: "Free A", passwordHash: "hash", role: "FREELANCER" } });
  const freeB = await p.user.create({ data: { email: `p2fb_${stamp}@test.local`, name: "Free B", passwordHash: "hash", role: "FREELANCER" } });
  const sellerA = await p.sellerProfile.create({ data: { userId: freeA.id, displayName: "Seller A", slug: `seller-a-${stamp}`, status: "ACTIVE" } });
  const sellerB = await p.sellerProfile.create({ data: { userId: freeB.id, displayName: "Seller B", slug: `seller-b-${stamp}`, status: "ACTIVE" } });
  const productA = await p.product.create({ data: { sellerId: freeA.id, sellerProfileId: sellerA.id, title: "Prod A", slug: `prod-a-${stamp}`, description: "Description long enough", priceCents: 12500, currency: "BDT", stockQuantity: 3, status: "ACTIVE" } });
  const productB = await p.product.create({ data: { sellerId: freeB.id, sellerProfileId: sellerB.id, title: "Prod B", slug: `prod-b-${stamp}`, description: "Description long enough", priceCents: 9900, currency: "BDT", stockQuantity: 4, status: "ACTIVE" } });
  const productOrder = await p.productOrder.create({ data: { orderNumber: `PO-${stamp}`, customer: { connect: { id: custA.id } }, seller: { connect: { id: freeA.id } }, sellerProfile: { connect: { id: sellerA.id } }, subtotalCents: 25000, totalCents: 25000, currency: "BDT", status: "PENDING_PAYMENT", shippingName: "Cust A", shippingPhone: "+8801000000000", shippingAddressLine1: "Street 1", shippingCity: "Dhaka", shippingCountry: "BD", items: { create: [{ product: { connect: { id: productA.id } }, sellerProfile: { connect: { id: sellerA.id } }, productTitle: "Prod A", unitPriceCents: 12500, quantity: 2, lineTotalCents: 25000, currency: "BDT" }] } } });

  const category = await p.serviceCategory.create({ data: { name: "Cat P2", slug: `p2-cat-${stamp}` } });
  const service = await p.service.create({ data: { title: "Svc P2", slug: `p2-svc-${stamp}`, description: "Desc long enough", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 10000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: custA.id, freelancerId: freeA.id, serviceId: service.id, startAt: new Date("2026-12-21T09:00:00.000Z"), endAt: new Date("2026-12-21T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });

  const project = await p.project.create({ data: { ownerId: custA.id, title: "Proj P2", slug: `p2-proj-${stamp}`, description: "Description long enough for project", budgetType: "FIXED", budgetMinCents: 500000, budgetMaxCents: 1000000, currency: "BDT", status: "PUBLISHED", requiredSkills: ["QA"] } });
  const proposal = await p.projectProposal.create({ data: { projectId: project.id, freelancerId: freeA.id, proposedAmountCents: 750000, proposedDurationDays: 7, coverLetter: "Cover letter long enough for proposal", status: "PENDING" } });

  const providerProfile = await p.appointmentProviderProfile.create({ data: { userId: freeA.id, displayName: "Provider A", slug: `provider-a-${stamp}`, timezone: "UTC" } });
  const apptService = await p.appointmentService.create({ data: { providerUserId: freeA.id, providerProfileId: providerProfile.id, title: "Appt Svc P2", slug: `appt-svc-${stamp}`, description: "Appointment service description", durationMin: 60, priceMinor: 15000, currency: "BDT", mode: "ONLINE", status: "ACTIVE" } });
  // Next Monday (UTC) for deterministic slot math.
  const now = new Date();
  const daysUntilMonday = (8 - now.getUTCDay()) % 7 || 7;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + daysUntilMonday));
  const mondayStr = monday.toISOString().slice(0, 10);
  await p.appointmentAvailabilityRule.create({ data: { providerProfileId: providerProfile.id, dayOfWeek: 1, startTime: "09:00", endTime: "17:00", isActive: true } });
  const appt = await p.appointmentBooking.create({ data: { bookingNumber: `APT-${stamp}`, customerId: custA.id, providerUserId: freeA.id, providerProfileId: providerProfile.id, serviceId: apptService.id, startAt: new Date(`${mondayStr}T09:00:00.000Z`), endAt: new Date(`${mondayStr}T10:00:00.000Z`), timezoneSnapshot: "UTC", mode: "ONLINE", priceMinorSnapshot: 15000, currencySnapshot: "BDT", durationMinSnapshot: 60, status: "CONFIRMED" } });

  return { p, custA, custB, freeA, freeB, productA, productB, productOrder, booking, proposal, appt, mondayStr };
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

async function main() {
  const seed = await bootstrapDb();
  const { p, custA, custB, freeA, freeB, productA, productB, productOrder, booking, proposal, appt, mondayStr } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  try {
    await test("seller product detail: own product readable, others hidden", async () => {
      const own = await req(base, "GET", `/api/seller/products/${productA.id}`, { token: tokenFor(freeA) });
      assert.equal(own.status, 200, JSON.stringify(own.data));
      assert.equal(own.data.title, "Prod A");
      const other = await req(base, "GET", `/api/seller/products/${productB.id}`, { token: tokenFor(freeA) });
      assert.equal(other.status, 404);
      const customer = await req(base, "GET", `/api/seller/products/${productA.id}`, { token: tokenFor(custA) });
      assert.equal(customer.status, 403);
    });

    await test("profile name update via PATCH /auth/me", async () => {
      const ok = await req(base, "PATCH", "/api/auth/me", { token: tokenFor(custA), body: { name: "  Renamed Customer  " } });
      assert.equal(ok.status, 200, JSON.stringify(ok.data));
      assert.equal(ok.data.name, "Renamed Customer");
      const me = await req(base, "GET", "/api/auth/me", { token: tokenFor(custA) });
      assert.equal(me.data.name, "Renamed Customer");
      const blank = await req(base, "PATCH", "/api/auth/me", { token: tokenFor(custA), body: { name: "   " } });
      assert.equal(blank.status, 400);
    });

    await test("proposal detail: parties allowed, outsider denied", async () => {
      const byFree = await req(base, "GET", `/api/proposals/${proposal.id}`, { token: tokenFor(freeA) });
      assert.equal(byFree.status, 200, JSON.stringify(byFree.data));
      assert.equal(byFree.data.project.title, "Proj P2");
      const byOwner = await req(base, "GET", `/api/proposals/${proposal.id}`, { token: tokenFor(custA) });
      assert.equal(byOwner.status, 200);
      const outsider = await req(base, "GET", `/api/proposals/${proposal.id}`, { token: tokenFor(custB) });
      assert.equal(outsider.status, 403);
      const missing = await req(base, "GET", "/api/proposals/00000000-0000-4000-8000-000000000000", { token: tokenFor(freeA) });
      assert.equal(missing.status, 404);
    });

    await test("booking conversation: parties can open, outsider denied", async () => {
      const byCustomer = await req(base, "POST", `/api/conversations/booking/${booking.id}`, { token: tokenFor(custA) });
      assert.ok(byCustomer.status === 200 || byCustomer.status === 201, `customer create got ${byCustomer.status} ${JSON.stringify(byCustomer.data)}`);
      const convId = byCustomer.data.id;
      assert.ok(convId);
      const byFreelancer = await req(base, "POST", `/api/conversations/booking/${booking.id}`, { token: tokenFor(freeA) });
      assert.ok(byFreelancer.status === 200 || byFreelancer.status === 201);
      assert.equal(byFreelancer.data.id, convId, "same conversation reused");
      const outsider = await req(base, "POST", `/api/conversations/booking/${booking.id}`, { token: tokenFor(custB) });
      assert.ok([403, 404].includes(outsider.status), `outsider got ${outsider.status}`);
    });

    await test("product-order cancel: customer cancels unpaid order, stock restored, second cancel conflicts", async () => {
      const cancelled = await req(base, "POST", `/api/product-orders/${productOrder.id}/cancel`, { token: tokenFor(custA) });
      assert.ok([200,201].includes(cancelled.status), JSON.stringify(cancelled.data));
      assert.equal(cancelled.data.status, "CANCELLED");
      const product = await p.product.findUnique({ where: { id: productA.id } });
      assert.equal(product.stockQuantity, 5, "stock restored from 3 + qty 2");
      const again = await req(base, "POST", `/api/product-orders/${productOrder.id}/cancel`, { token: tokenFor(custA) });
      assert.equal(again.status, 409);
      const missing = await req(base, "POST", "/api/product-orders/00000000-0000-4000-8000-000000000000/cancel", { token: tokenFor(custA) });
      assert.equal(missing.status, 404);
    });

    await test("appointment reschedule: request, requester cannot accept, other party accepts", async () => {
      const targetStart = `${mondayStr}T10:00:00.000Z`;
      const req1 = await req(base, "POST", `/api/appointments/${appt.id}/reschedule`, { token: tokenFor(custA), body: { startAt: targetStart, note: "Phase2 test move" } });
      assert.ok([200,201].includes(req1.status), JSON.stringify(req1.data));
      assert.equal(req1.data.status, "RESCHEDULE_REQUESTED");
      const selfAccept = await req(base, "POST", `/api/appointments/${appt.id}/reschedule/accept`, { token: tokenFor(custA) });
      assert.equal(selfAccept.status, 403);
      const accepted = await req(base, "POST", `/api/appointments/${appt.id}/reschedule/accept`, { token: tokenFor(freeA) });
      assert.ok([200,201].includes(accepted.status), JSON.stringify(accepted.data));
      assert.equal(accepted.data.status, "CONFIRMED");
      assert.equal(new Date(accepted.data.startAt).toISOString(), targetStart);
      const outsider = await req(base, "POST", `/api/appointments/${appt.id}/reschedule`, { token: tokenFor(custB), body: { startAt: targetStart } });
      assert.ok([403, 404, 409].includes(outsider.status), `outsider reschedule got ${outsider.status}`);
    });

    console.log("phase2-workflows integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
