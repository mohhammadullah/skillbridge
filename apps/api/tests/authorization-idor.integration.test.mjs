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
const schema = `phase4_idor_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });

  const p = prisma();
  const customerA = await p.user.create({ data: { email: `ca_${Date.now()}@test.local`, name: "CA", passwordHash: "hash", role: "CUSTOMER" } });
  const customerB = await p.user.create({ data: { email: `cb_${Date.now()}@test.local`, name: "CB", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancerA = await p.user.create({ data: { email: `fa_${Date.now()}@test.local`, name: "FA", passwordHash: "hash", role: "FREELANCER" } });
  const freelancerB = await p.user.create({ data: { email: `fb_${Date.now()}@test.local`, name: "FB", passwordHash: "hash", role: "FREELANCER" } });
  const adminUser = await p.user.create({ data: { email: `ad_${Date.now()}@test.local`, name: "AD", passwordHash: "hash", role: "ADMIN" } });

  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `idor-cat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `idor-svc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancerA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });

  const booking = await p.booking.create({ data: { customerId: customerA.id, freelancerId: freelancerA.id, serviceId: service.id, startAt: new Date("2026-12-20T09:00:00.000Z"), endAt: new Date("2026-12-20T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
  const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, bookingId: booking.id, customerId: customerA.id, freelancerId: freelancerA.id, createdById: freelancerA.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
  const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}`, contractId: contract.id, customerId: customerA.id, freelancerId: freelancerA.id, status: "CREATED" } });
  const payment = await p.payment.create({ data: { orderId: order.id, customerId: customerA.id, freelancerId: freelancerA.id, amountCents: 5000, currency: "BDT", status: "PENDING", provider: "sslcommerz", idempotencyKey: `idem_${Date.now()}` } });

  const notifA = await p.notification.create({ data: { recipientId: customerA.id, type: "NEW_MESSAGE", title: "Hello A", body: "Body", resourceType: "MESSAGE", resourceId: customerA.id } });

  const payoutA = await p.payout.create({ data: { freelancerId: freelancerA.id, recipientType: "FREELANCER", amountCents: 1000, currency: "BDT", status: "REQUESTED" } });

  return { p, customerA, customerB, freelancerA, freelancerB, adminUser, order, payment, notifA, payoutA };
}

async function cleanup() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await admin.$disconnect();
}

function load(modPath) {
  return require(path.resolve(modPath));
}

async function main() {
  const { p, customerA, customerB, freelancerA, freelancerB, adminUser, order, notifA, payoutA } = await bootstrap();
  try {
    await test("notifications: other user cannot mark/read another user's notification", async () => {
      const { NotificationsService } = load("apps/api/dist/notifications/notifications.service.js");
      const svc = new NotificationsService(p);
      await assert.rejects(() => svc.markRead({ id: customerB.id, role: "CUSTOMER" }, notifA.id), (e) => e?.status === 403 || e?.name === "ForbiddenException");
      const before = await p.notification.findUnique({ where: { id: notifA.id } });
      assert.equal(before.readAt, null);
      const ok = await svc.markRead({ id: customerA.id, role: "CUSTOMER" }, notifA.id);
      assert.ok(ok.readAt);
    });

    await test("payouts: other user cannot cancel someone else's payout; owner can cancel own", async () => {
      const { PayoutsService } = load("apps/api/dist/payouts/payouts.service.js");
      const svc = new PayoutsService(p, { log: async () => ({}) });
      await assert.rejects(() => svc.cancelOwn({ id: customerB.id, role: "CUSTOMER" }, payoutA.id), (e) => [403,404].includes(e?.status) || ["ForbiddenException","NotFoundException"].includes(e?.name));
      const unchanged = await p.payout.findUnique({ where: { id: payoutA.id } });
      assert.equal(unchanged.status, "REQUESTED");
      const cancelled = await svc.cancelOwn({ id: freelancerA.id, role: "FREELANCER" }, payoutA.id);
      assert.equal(cancelled.status, "CANCELLED");
    });

    await test("payouts: service exposes admin list method (controller must enforce ADMIN role)", async () => {
      const { PayoutsService } = load("apps/api/dist/payouts/payouts.service.js");
      const svc = new PayoutsService(p, { log: async () => ({}) });
      const list = await svc.adminList({ id: adminUser.id, role: "ADMIN" });
      assert.ok(Array.isArray(list));
      // NOTE: service-level role enforcement not present on adminList; HTTP guard enforces ADMIN. Documented as defense-in-depth gap.
    });

    await test("payments: customer cannot initiate another customer's order payment", async () => {
      const { PaymentsService } = load("apps/api/dist/payments/payments.service.js");
      const svc = new PaymentsService(p);
      await assert.rejects(() => svc.initiateOrderPayment({ id: customerB.id, role: "CUSTOMER" }, order.id, { idempotencyKey: "x" }), (e) => [403,404,400].includes(e?.status) || ["ForbiddenException","NotFoundException","BadRequestException"].includes(e?.name));
      const count = await p.payment.count({ where: { orderId: order.id, customerId: customerB.id } });
      assert.equal(count, 0);
    });

    await test("admin audit: list returns data (controller enforces ADMIN; service lacks role arg)", async () => {
      const mod = load("apps/api/dist/admin-audit/admin-audit.service.js");
      const Svc = mod.AdminAuditService;
      const svc = new Svc(p);
      const ok = await svc.list({ page: 1, limit: 10 });
      assert.ok(ok);
      // NOTE: defense-in-depth gap - service does not enforce role; controller guard does.
    });

    console.log("authorization-idor integration tests passed");
  } finally {
    await p.$disconnect();
    await cleanup();
  }
}

main().catch(async (e) => { console.error(e); try { await cleanup(); } catch {} process.exit(1); });
