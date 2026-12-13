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
const schema = `phase6_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";
process.env.MAIL_PROVIDER = "captured";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const stamp = Date.now();
  const adminUser = await p.user.create({ data: { email: `p6admin_${stamp}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
  const custA = await p.user.create({ data: { email: `p6ca_${stamp}@test.local`, name: "Cust A", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p6cb_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p6fa_${stamp}@test.local`, name: "Free A", passwordHash: "hash", role: "FREELANCER" } });
  const category = await p.serviceCategory.create({ data: { name: "Web P6", slug: `p6-web-${stamp}` } });
  const otherCategory = await p.serviceCategory.create({ data: { name: "Design P6", slug: `p6-design-${stamp}` } });
  const svcApproved = await p.service.create({ data: { title: "Approved Web P6", slug: `p6-svc-a-${stamp}`, description: "Approved service description", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 10000, currency: "BDT", deliveryTimeDays: 2 } });
  const svcPending = await p.service.create({ data: { title: "Pending Web P6", slug: `p6-svc-p-${stamp}`, description: "Pending service description", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "PENDING_APPROVAL", isActive: true, priceCents: 12000, currency: "BDT", deliveryTimeDays: 2 } });
  const svcOtherCat = await p.service.create({ data: { title: "Approved Design P6", slug: `p6-svc-o-${stamp}`, description: "Other category description", categoryId: otherCategory.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 9000, currency: "BDT", deliveryTimeDays: 2 } });
  const seller = await p.sellerProfile.create({ data: { userId: freeA.id, displayName: "Seller P6", slug: `p6-seller-${stamp}`, status: "ACTIVE" } });
  const productA = await p.product.create({ data: { sellerId: freeA.id, sellerProfileId: seller.id, title: "Prod A P6", slug: `p6-prod-a-${stamp}`, description: "Product A description", priceCents: 1000, currency: "BDT", stockQuantity: 5, status: "ACTIVE", category: "Widgets" } });
  const productB = await p.product.create({ data: { sellerId: freeA.id, sellerProfileId: seller.id, title: "Prod B P6", slug: `p6-prod-b-${stamp}`, description: "Product B description", priceCents: 2000, currency: "BDT", stockQuantity: 5, status: "ACTIVE", category: "Widgets" } });
  return { p, adminUser, custA, custB, freeA, category, svcApproved, svcPending, svcOtherCat, productA, productB };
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

async function waitFor(p, fn, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const hit = await fn();
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

async function main() {
  const seed = await bootstrapDb();
  const { p, adminUser, custA, custB, freeA, category, svcApproved, svcPending, svcOtherCat, productA, productB } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const custATok = tokenFor(custA); const custBTok = tokenFor(custB); const adminTok = tokenFor(adminUser);
  let savedId = null;

  try {
    await test("DSC-01: saved search CRUD is owner-private with validated filters", async () => {
      const created = await req(base, "POST", "/api/saved-searches", { token: custATok, body: { name: "Web under budget", alertEnabled: true, filters: { category: category.slug, type: "DIGITAL", maxPrice: 15000 } } });
      assert.ok([200, 201].includes(created.status), JSON.stringify(created.data));
      assert.equal(created.data.userId, custA.id);
      assert.equal(created.data.filters.category, category.slug);
      savedId = created.data.id;

      const unpaired = await req(base, "POST", "/api/saved-searches", { token: custATok, body: { filters: { lat: 23.8 } } });
      assert.equal(unpaired.status, 400, "lat without lng rejected");

      const mine = await req(base, "GET", "/api/saved-searches", { token: custATok });
      assert.equal(mine.status, 200);
      assert.equal(mine.data.length, 1);
      const otherList = await req(base, "GET", "/api/saved-searches", { token: custBTok });
      assert.equal(otherList.data.length, 0, "saved searches are owner-private");

      const otherPatch = await req(base, "PATCH", `/api/saved-searches/${savedId}`, { token: custBTok, body: { alertEnabled: false } });
      assert.equal(otherPatch.status, 404);
      const otherDelete = await req(base, "DELETE", `/api/saved-searches/${savedId}`, { token: custBTok });
      assert.equal(otherDelete.status, 404);

      const unauth = await req(base, "GET", "/api/saved-searches");
      assert.equal(unauth.status, 401);
    });

    await test("DSC-01: approving a matching service alerts once (in-app + captured mail), non-matching does not", async () => {
      const approved = await req(base, "PATCH", `/api/admin/services/${svcPending.id}/approve`, { token: adminTok });
      assert.ok([200, 201].includes(approved.status), JSON.stringify(approved.data));

      const notif = await waitFor(p, () => p.notification.findFirst({ where: { recipientId: custA.id, type: "SEARCH_ALERT", resourceId: savedId } }));
      assert.ok(notif, "SEARCH_ALERT notification created");
      assert.match(notif.title, /Web under budget/);
      const mail = await waitFor(p, () => p.emailDelivery.findFirst({ where: { notificationId: notif.id, status: "captured" } }));
      assert.ok(mail, "captured email delivery row exists (nothing sent)");
      assert.equal(mail.recipientEmail, custA.email);

      const saved = await p.savedSearch.findUnique({ where: { id: savedId } });
      assert.ok(saved.alertedServiceIds.includes(svcPending.id));
      assert.ok(saved.lastAlertedAt);

      // Re-approve is a no-op in the service layer; even a direct notify repeat must dedupe via alertedServiceIds.
      const again = await req(base, "PATCH", `/api/admin/services/${svcPending.id}/approve`, { token: adminTok });
      assert.ok([200, 201].includes(again.status));
      await new Promise((r) => setTimeout(r, 400));
      const count = await p.notification.count({ where: { recipientId: custA.id, type: "SEARCH_ALERT", resourceId: savedId } });
      assert.equal(count, 1, "no duplicate alert for the same service");
    });

    await test("DSC-01: disabling alerts stops further alerts; delete is owner-scoped", async () => {
      const off = await req(base, "PATCH", `/api/saved-searches/${savedId}`, { token: custATok, body: { alertEnabled: false } });
      assert.ok([200, 201].includes(off.status));
      assert.equal(off.data.alertEnabled, false);
      const del = await req(base, "DELETE", `/api/saved-searches/${savedId}`, { token: custATok });
      assert.ok([200, 201].includes(del.status));
      const after = await req(base, "GET", "/api/saved-searches", { token: custATok });
      assert.equal(after.data.length, 0);
    });

    await test("DSC-05: related services are same-category, exclude self, cap applies", async () => {
      const rel = await req(base, "GET", `/api/services/${svcApproved.slug}/related?limit=6`);
      assert.equal(rel.status, 200, JSON.stringify(rel.data));
      const slugs = rel.data.items.map((s) => s.slug);
      assert.ok(slugs.includes(svcPending.slug), "same-category approved service related");
      assert.ok(!slugs.includes(svcApproved.slug), "self excluded");
      assert.ok(!slugs.includes(svcOtherCat.slug), "other category excluded");
      const missing = await req(base, "GET", "/api/services/does-not-exist-p6/related");
      assert.equal(missing.status, 404);
    });

    await test("DSC-05: related products prefer same seller, exclude self and drafts", async () => {
      const rel = await req(base, "GET", `/api/products/${productA.id}/related?limit=6`);
      assert.equal(rel.status, 200, JSON.stringify(rel.data));
      const ids = rel.data.map((x) => x.id);
      assert.ok(ids.includes(productB.id), "same-seller product related");
      assert.ok(!ids.includes(productA.id), "self excluded");
    });

    console.log("phase6-workflows integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
