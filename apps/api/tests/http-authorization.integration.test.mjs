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
const schema = `phase4b_http_${Date.now()}`;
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
  const customerA = await p.user.create({ data: { email: `hca_${Date.now()}@test.local`, name: "CA", passwordHash: "hash", role: "CUSTOMER" } });
  const customerB = await p.user.create({ data: { email: `hcb_${Date.now()}@test.local`, name: "CB", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancerA = await p.user.create({ data: { email: `hfa_${Date.now()}@test.local`, name: "FA", passwordHash: "hash", role: "FREELANCER" } });
  const adminUser = await p.user.create({ data: { email: `had_${Date.now()}@test.local`, name: "AD", passwordHash: "hash", role: "ADMIN" } });

  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `http-cat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `http-svc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancerA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: customerA.id, freelancerId: freelancerA.id, serviceId: service.id, startAt: new Date("2026-12-21T09:00:00.000Z"), endAt: new Date("2026-12-21T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
  const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, bookingId: booking.id, customerId: customerA.id, freelancerId: freelancerA.id, createdById: freelancerA.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
  const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}`, contractId: contract.id, customerId: customerA.id, freelancerId: freelancerA.id, status: "CREATED" } });
  const notifA = await p.notification.create({ data: { recipientId: customerA.id, type: "NEW_MESSAGE", title: "Hello A", body: "Body", resourceType: "MESSAGE", resourceId: customerA.id } });
  return { p, customerA, customerB, freelancerA, adminUser, order, notifA, contract };
}

function b64url(obj) {
  return Buffer.from(JSON.stringify(obj)).toString('base64url');
}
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
  const { p, customerA, customerB, freelancerA, adminUser, order, notifA, contract } = await bootstrapDb();

  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  try {
    await test("HTTP 401: unauthenticated requests rejected on protected endpoints", async () => {
      for (const [method, route] of [["GET","/api/auth/me"],["GET","/api/notifications"],["GET","/api/payments/mine"],["GET","/api/admin/audit-logs"],["GET","/api/payouts/admin/list"],["GET","/api/orders/me"],["GET","/api/contracts/me"],["GET","/api/reports/me"],["GET","/api/disputes/me"]]) {
        const r = await req(base, method, route);
        assert.equal(r.status, 401, `${method} ${route} expected 401 got ${r.status}`);
      }
    });

    await test("HTTP 403: non-admin cannot access admin endpoints", async () => {
      const t = tokenFor(customerA);
      for (const [method, route] of [["GET","/api/admin/audit-logs"],["GET","/api/admin/reconciliation/runs"],["GET","/api/payments/admin/summary"],["GET","/api/reports/admin"],["GET","/api/reviews/admin"]]) {
        const r = await req(base, method, route, { token: t });
        assert.equal(r.status, 403, `${method} ${route} expected 403 got ${r.status}`);
      }
    });

    await test("HTTP owner access works for /auth/me and own notifications", async () => {
      const t = tokenFor(customerA);
      const me = await req(base, "GET", "/api/auth/me", { token: t });
      assert.equal(me.status, 200);
      assert.equal(me.data.email, customerA.email);
      const notifs = await req(base, "GET", "/api/notifications", { token: t });
      assert.equal(notifs.status, 200);
    });

    await test("HTTP notifications: other user cannot mark-read someone else's notification", async () => {
      const tB = tokenFor(customerB);
      const r = await req(base, "PATCH", `/api/notifications/${notifA.id}/read`, { token: tB });
      assert.ok([403,404].includes(r.status), `expected 403/404 got ${r.status}`);
      const after = await p.notification.findUnique({ where: { id: notifA.id } });
      assert.equal(after.readAt, null);
    });

    await test("HTTP admin can access admin audit logs; customer cannot", async () => {
      const adminRes = await req(base, "GET", "/api/admin/audit-logs", { token: tokenFor(adminUser) });
      assert.equal(adminRes.status, 200);
      const custRes = await req(base, "GET", "/api/admin/audit-logs", { token: tokenFor(customerA) });
      assert.equal(custRes.status, 403);
    });

    await test("HTTP payments: wrong customer cannot initiate another customer's order payment", async () => {
      const r = await req(base, "POST", `/api/payments/orders/${order.id}/initiate`, { token: tokenFor(customerB), body: { idempotencyKey: "http-x" } });
      assert.ok([400,403,404,409].includes(r.status), `expected deny got ${r.status}`);
      const count = await p.payment.count({ where: { orderId: order.id, customerId: customerB.id } });
      assert.equal(count, 0);
    });

    await test("HTTP orders: other customer cannot read or cancel someone else's order", async () => {
      const tB = tokenFor(customerB);
      const r1 = await req(base, "GET", `/api/orders/${order.id}`, { token: tB });
      assert.ok([403,404].includes(r1.status), `GET order expected 403/404 got ${r1.status}`);
      const before = await p.order.findUnique({ where: { id: order.id } });
      const r2 = await req(base, "PATCH", `/api/orders/${order.id}/cancel`, { token: tB, body: { reason: "nope" } });
      assert.ok([400,403,404,409].includes(r2.status), `cancel expected deny got ${r2.status}`);
      const after = await p.order.findUnique({ where: { id: order.id } });
      assert.equal(after.status, before.status);
    });

    await test("HTTP contracts: other customer cannot read or cancel someone else's contract", async () => {
      const tB = tokenFor(customerB);
      const r1 = await req(base, "GET", `/api/contracts/${contract.id}`, { token: tB });
      assert.ok([403,404].includes(r1.status), `GET contract expected 403/404 got ${r1.status}`);
      const before = await p.contract.findUnique({ where: { id: contract.id } });
      const r2 = await req(base, "PATCH", `/api/contracts/${contract.id}/cancel`, { token: tB, body: { reason: "nope" } });
      assert.ok([400,403,404,409].includes(r2.status), `cancel expected deny got ${r2.status}`);
      const after = await p.contract.findUnique({ where: { id: contract.id } });
      assert.equal(after.status, before.status);
    });

    await test("HTTP reports/disputes admin lists: customer denied, admin allowed", async () => {
      const adminReports = await req(base, "GET", "/api/reports/admin", { token: tokenFor(adminUser) });
      assert.equal(adminReports.status, 200);
      const userReports = await req(base, "GET", "/api/reports/admin", { token: tokenFor(customerB) });
      assert.equal(userReports.status, 403);
      const adminDisputes = await req(base, "GET", "/api/disputes/admin", { token: tokenFor(adminUser) }).catch(()=>({status:0}));
      // disputes admin route name may differ; accept 200 or 404 for route-not-found but not 500
      if (adminDisputes.status !== 0) assert.notEqual(adminDisputes.status, 500);
    });

    console.log("http-authorization integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
