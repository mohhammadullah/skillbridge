/* eslint-env node */
/* global process, console, Buffer, fetch */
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
const schema = `phase7_wf_${Date.now()}`;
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
  const adminUser = await p.user.create({ data: { email: `p7admin_${stamp}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
  const admin2 = await p.user.create({ data: { email: `p7admin2_${stamp}@test.local`, name: "Admin Two", passwordHash: "hash", role: "ADMIN" } });
  const custA = await p.user.create({ data: { email: `p7ca_${stamp}@test.local`, name: "Cust A", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p7cb_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p7fa_${stamp}@test.local`, name: "Free A", passwordHash: "hash", role: "FREELANCER" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat P7", slug: `p7-cat-${stamp}` } });
  const service = await p.service.create({ data: { title: "Svc P7", slug: `p7-svc-${stamp}`, description: "Description long enough for phase seven", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 10000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: custA.id, freelancerId: freeA.id, serviceId: service.id, startAt: new Date("2026-12-21T09:00:00.000Z"), endAt: new Date("2026-12-21T10:00:00.000Z"), timezone: "UTC", status: "COMPLETED", priceCentsSnapshot: 100000, currencySnapshot: "BDT" } });
  return { p, adminUser, admin2, custA, custB, freeA, booking, service };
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
  const { p, adminUser, admin2, custA, custB, freeA, booking, service } = seed;
  let bookingSeq = 0;
  async function mkBooking() {
    bookingSeq += 1;
    return p.booking.create({ data: { customerId: custA.id, freelancerId: freeA.id, serviceId: service.id, startAt: new Date("2026-12-21T09:00:00.000Z"), endAt: new Date("2026-12-21T10:00:00.000Z"), timezone: "UTC", status: "COMPLETED", priceCentsSnapshot: 100000, currencySnapshot: "BDT" } });
  }
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const adminTok = tokenFor(adminUser); const admin2Tok = tokenFor(admin2); const custATok = tokenFor(custA); const custBTok = tokenFor(custB);

  try {
    await test("ADM-01: admin list/search/detail are admin-only and never leak passwordHash", async () => {
      const list = await req(base, "GET", "/api/admin/users?limit=3", { token: adminTok });
      assert.equal(list.status, 200, JSON.stringify(list.data));
      assert.ok(list.data.total >= 5);
      assert.ok(list.data.items.every((u) => !("passwordHash" in u)), "passwordHash never selected");
      const asCustomer = await req(base, "GET", "/api/admin/users", { token: custATok });
      assert.equal(asCustomer.status, 403);
      const detail = await req(base, "GET", `/api/admin/users/${custB.id}`, { token: adminTok });
      assert.equal(detail.status, 200);
      assert.equal(detail.data.email, custB.email);
      assert.equal(detail.data.status, "ACTIVE");
      assert.ok(!("passwordHash" in detail.data));
      const missing = await req(base, "GET", "/api/admin/users/00000000-0000-4000-8000-000000000000", { token: adminTok });
      assert.equal(missing.status, 404);
    });

    await test("ADM-01: suspension blocks login + existing token use, reactivation restores; audited", async () => {
      const suspended = await req(base, "PATCH", `/api/admin/users/${custB.id}/status`, { token: adminTok, body: { status: "SUSPENDED" } });
      assert.ok([200, 201].includes(suspended.status), JSON.stringify(suspended.data));
      assert.equal(suspended.data.status, "SUSPENDED");

      // Existing access token: getAuthenticatedUser gate fires on /api/auth/me.
      const meSuspended = await req(base, "GET", "/api/auth/me", { token: custBTok });
      assert.equal(meSuspended.status, 401, JSON.stringify(meSuspended.data));

      // Login: password is seeded as literal "hash" (not argon) in this fixture, so
      // verify the suspension gate order via a real registered user instead below.
      const audit = await p.adminAuditLog.findFirst({ where: { action: "USER_SUSPENDED", entityId: custB.id }, orderBy: { createdAt: "desc" } });
      assert.ok(audit, "USER_SUSPENDED audit row written");
      assert.equal(audit.actorId, adminUser.id);

      const reactivated = await req(base, "PATCH", `/api/admin/users/${custB.id}/status`, { token: adminTok, body: { status: "ACTIVE" } });
      assert.equal(reactivated.data.status, "ACTIVE");
      const meOk = await req(base, "GET", "/api/auth/me", { token: custBTok });
      assert.equal(meOk.status, 200, "reactivated user can authenticate again");
    });

    await test("ADM-01: real password login is blocked while suspended (registered fixture)", async () => {
      const email = `p7login_${Date.now()}@test.local`;
      const reg = await req(base, "POST", "/api/auth/register", { body: { email, password: "Phase7Test!2026", name: "Login Check", role: "CUSTOMER" } });
      assert.ok([200, 201].includes(reg.status), JSON.stringify(reg.data));
      const loginOk = await req(base, "POST", "/api/auth/login", { body: { email, password: "Phase7Test!2026" } });
      assert.equal(loginOk.status, 200, "login works before suspension");
      const newUserId = loginOk.data.user.id;
      const suspended = await req(base, "PATCH", `/api/admin/users/${newUserId}/status`, { token: adminTok, body: { status: "SUSPENDED" } });
      assert.ok([200, 201].includes(suspended.status));
      const loginBlocked = await req(base, "POST", "/api/auth/login", { body: { email, password: "Phase7Test!2026" } });
      assert.equal(loginBlocked.status, 403, JSON.stringify(loginBlocked.data));
      // Refresh with the pre-suspension refresh token must also fail (revoked on suspend + status gate).
      const refreshBlocked = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: loginOk.data.refreshToken ?? loginOk.data.tokens?.refreshToken } });
      assert.ok([400, 401, 403].includes(refreshBlocked.status), `refresh blocked: ${refreshBlocked.status}`);
      await req(base, "PATCH", `/api/admin/users/${newUserId}/status`, { token: adminTok, body: { status: "ACTIVE" } });
      const loginAgain = await req(base, "POST", "/api/auth/login", { body: { email, password: "Phase7Test!2026" } });
      assert.equal(loginAgain.status, 200, "login works after reactivation");
    });

    await test("ADM-01: self-suspension is blocked; other-admin suspension works and is audited", async () => {
      const self = await req(base, "PATCH", `/api/admin/users/${adminUser.id}/status`, { token: adminTok, body: { status: "SUSPENDED" } });
      assert.equal(self.status, 400);
      const other = await req(base, "PATCH", `/api/admin/users/${admin2.id}/status`, { token: admin2Tok, body: { status: "SUSPENDED" } });
      // admin2 suspending itself -> also self-blocked; use adminUser to suspend admin2 instead:
      assert.equal(other.status, 400);
      const byAdmin = await req(base, "PATCH", `/api/admin/users/${admin2.id}/status`, { token: adminTok, body: { status: "SUSPENDED" } });
      assert.ok([200, 201].includes(byAdmin.status), JSON.stringify(byAdmin.data));
      const audit = await p.adminAuditLog.findFirst({ where: { action: "USER_SUSPENDED", entityId: admin2.id } });
      assert.ok(audit);
      await req(base, "PATCH", `/api/admin/users/${admin2.id}/status`, { token: adminTok, body: { status: "ACTIVE" } });
      const asCustomer = await req(base, "PATCH", `/api/admin/users/${custA.id}/status`, { token: custATok, body: { status: "SUSPENDED" } });
      assert.equal(asCustomer.status, 403);
    });

    await test("ADM-02: analytics tie out to seeded fixtures with real/test separation", async () => {
      const now = Date.now();
      const day = (offset) => new Date(now - offset * 86400000);
      const mkPayment = async (status, isTestMode, amountCents, daysAgo, suffix) => {
        const b = await mkBooking();
        const pay = await p.payment.create({ data: { bookingId: b.id, customerId: custA.id, freelancerId: freeA.id, amountCents, currency: "BDT", status, isTestMode, provider: "stripe", idempotencyKey: `p7-pay-${suffix}-${now}` } });
        // Server-side interval (JS Date params through raw SQL get tz-shifted on this host).
        await p.$executeRawUnsafe(`UPDATE "payments" SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - make_interval(days => ${daysAgo}) WHERE id = '${pay.id}'`);
        return { pay, b };
      };
      const { pay: realOk, b: realOkBooking } = await mkPayment("SUCCEEDED", false, 100000, 1, "real-ok");
      await p.freelancerEarning.create({ data: { paymentId: realOk.id, bookingId: realOkBooking.id, freelancerId: freeA.id, grossAmountCents: 100000, platformFeeCents: 2000, netAmountCents: 98000, currency: "BDT", platformFeeBps: 200 } });
      await mkPayment("FAILED", false, 50000, 1, "real-fail");
      await mkPayment("EXPIRED", false, 30000, 2, "real-exp");
      const { pay: testOk, b: testOkBooking } = await mkPayment("SUCCEEDED", true, 40000, 1, "test-ok");
      await p.freelancerEarning.create({ data: { paymentId: testOk.id, bookingId: testOkBooking.id, freelancerId: freeA.id, grossAmountCents: 40000, platformFeeCents: 800, netAmountCents: 39200, currency: "BDT", platformFeeBps: 200 } });

      const res = await req(base, "GET", "/api/payments/admin/analytics?days=7", { token: adminTok });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      assert.equal(res.data.days, 7);
      assert.equal(res.data.series.length, 7);
      assert.equal(res.data.totals.real.grossCents, 180000);
      assert.equal(res.data.totals.real.feeCents, 2000);
      assert.equal(res.data.totals.real.succeeded, 1);
      assert.equal(res.data.totals.real.failed, 1);
      assert.equal(res.data.totals.real.expired, 1);
      assert.equal(res.data.totals.real.declineRate, 0.5);
      assert.equal(res.data.totals.test.grossCents, 40000);
      assert.equal(res.data.totals.test.feeCents, 800);
      assert.equal(res.data.totals.test.declineRate, 0, "0 failed of 1 finished test payment");

      const asCustomer = await req(base, "GET", "/api/payments/admin/analytics?days=7", { token: custATok });
      assert.equal(asCustomer.status, 403);
    });

    await test("ADM-03: invoice access (buyer/payee/admin), test watermark flag, outsider denied, non-captured 409", async () => {
      const succeeded = await p.payment.findFirst({ where: { status: "SUCCEEDED", isTestMode: false }, orderBy: { createdAt: "desc" } });
      assert.ok(succeeded, "precondition: real succeeded payment exists");
      const asBuyer = await req(base, "GET", `/api/payments/${succeeded.id}/invoice`, { token: custATok });
      assert.equal(asBuyer.status, 200, JSON.stringify(asBuyer.data));
      assert.equal(asBuyer.data.grossCents, 100000);
      assert.equal(asBuyer.data.platformFeeCents, 2000);
      assert.equal(asBuyer.data.platformFeeBps, 200);
      assert.equal(asBuyer.data.netCents, 98000);
      assert.equal(asBuyer.data.isTestMode, false);
      assert.equal(asBuyer.data.watermark, null);
      assert.match(asBuyer.data.invoiceNumber, /^INV-/);

      const asOutsider = await req(base, "GET", `/api/payments/${succeeded.id}/invoice`, { token: custBTok });
      assert.equal(asOutsider.status, 403);

      const testPay = await p.payment.findFirst({ where: { isTestMode: true, status: "SUCCEEDED" } });
      assert.ok(testPay, "precondition: test succeeded payment exists");
      const asPayee = await req(base, "GET", `/api/payments/${testPay.id}/invoice`, { token: tokenFor(freeA) });
      assert.equal(asPayee.status, 200);
      assert.equal(asPayee.data.isTestMode, true);
      assert.match(asPayee.data.watermark ?? "", /TEST MODE/);

      const initiatedBooking = await mkBooking();
      const initiated = await p.payment.create({ data: { bookingId: initiatedBooking.id, customerId: custA.id, freelancerId: freeA.id, amountCents: 1000, currency: "BDT", status: "PENDING", isTestMode: true, provider: "stripe", idempotencyKey: `p7-inv-init-${Date.now()}` } });
      const notCaptured = await req(base, "GET", `/api/payments/${initiated.id}/invoice`, { token: custATok });
      assert.equal(notCaptured.status, 409);
    });

    await test("ADM-03: expire-stale sweep transitions stale payment once (idempotent)", async () => {
      const staleBooking = await mkBooking();
      const stale = await p.payment.create({ data: { bookingId: staleBooking.id, customerId: custA.id, freelancerId: freeA.id, amountCents: 7000, currency: "BDT", status: "PROCESSING", isTestMode: true, provider: "stripe", idempotencyKey: `p7-stale-${Date.now()}` } });
      await p.$executeRawUnsafe(`UPDATE "payments" SET "createdAt" = (NOW() AT TIME ZONE 'UTC') - INTERVAL '2 hours' WHERE id = '${stale.id}'`);
      const first = await req(base, "POST", "/api/payments/admin/expire-stale", { token: adminTok, body: { limit: 100 } });
      assert.ok([200, 201].includes(first.status), JSON.stringify(first.data));
      const after = await p.payment.findUnique({ where: { id: stale.id } });
      assert.equal(after.status, "EXPIRED");
      const second = await req(base, "POST", "/api/payments/admin/expire-stale", { token: adminTok, body: { limit: 100 } });
      assert.ok([200, 201].includes(second.status));
      const after2 = await p.payment.findUnique({ where: { id: stale.id } });
      assert.equal(after2.status, "EXPIRED", "second sweep is a no-op for already-expired rows");
      const asCustomer = await req(base, "POST", "/api/payments/admin/expire-stale", { token: custATok, body: {} });
      assert.equal(asCustomer.status, 403);
    });

    console.log("phase7-workflows integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
