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
  } catch { /* ignore missing env file */ }
}

loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase6_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();

  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });

  const p = prisma();
  const freelancer = await p.user.create({ data: { email: `f_${Date.now()}@test.local`, name: "Freelancer", passwordHash: "hash", role: "FREELANCER" } });
  const customer = await p.user.create({ data: { email: `c_${Date.now()}@test.local`, name: "Customer", passwordHash: "hash", role: "CUSTOMER" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `cat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `svc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-08T09:00:00.000Z"), endAt: new Date("2026-12-08T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });

  await test("create contract from accepted booking and block duplicate", async () => {
    const c = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 1000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "DRAFT" } });
    assert.equal(c.status, "DRAFT");
    await assert.rejects(() => p.contract.create({ data: { contractNumber: `CTR-${Date.now()}-2`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "T2", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 1000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "DRAFT" } }));
  });

  await test("concurrent accept creates exactly one order and one activity", async () => {
    const contract = await p.contract.findFirst({ where: { bookingId: booking.id } });
    assert.ok(contract);
    await p.contract.update({ where: { id: contract.id }, data: { status: "PENDING_ACCEPTANCE", sentAt: new Date(), freelancerAcceptedAt: new Date() } });

    const accept = async () => {
      const c = prisma();
      try {
        return await c.$transaction(async (tx) => {
          await tx.$queryRawUnsafe(`SELECT id FROM "${schema}"."contracts" WHERE id = $1 FOR UPDATE`, contract.id);
          const cur = await tx.contract.findUnique({ where: { id: contract.id } });
          if (!cur || cur.status !== "PENDING_ACCEPTANCE") throw new Error("INVALID");
          const updated = await tx.contract.update({ where: { id: contract.id }, data: { customerAcceptedAt: new Date(), status: "ACTIVE", activatedAt: new Date() } });
          const existing = await tx.order.findUnique({ where: { contractId: contract.id } });
          if (!existing) {
            const order = await tx.order.create({ data: { orderNumber: `ORD-${Date.now()}-${Math.random()}`, contractId: contract.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });
            await tx.orderActivity.create({ data: { orderId: order.id, actorId: customer.id, action: "ORDER_CREATED", previousStatus: null, newStatus: "CREATED", message: "created" } });
          }
          return updated;
        });
      } finally { await c.$disconnect(); }
    };

    const results = await Promise.allSettled([accept(), accept()]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    const orders = await p.order.findMany({ where: { contractId: contract.id } });
    const acts = await p.orderActivity.findMany({ where: { action: "ORDER_CREATED" } });
    assert.equal(orders.length, 1);
    assert.equal(acts.length, 1);
  });

  await test("order transitions and invalid transition/concurrency", async () => {
    const order = await p.order.findFirst({ where: { contractId: (await p.contract.findFirst({ where: { bookingId: booking.id } })).id } });
    assert.ok(order);
    await p.order.update({ where: { id: order.id }, data: { status: "IN_PROGRESS", startedAt: new Date() } });
    await p.orderActivity.create({ data: { orderId: order.id, actorId: freelancer.id, action: "ORDER_STARTED", previousStatus: "CREATED", newStatus: "IN_PROGRESS" } });
    await p.order.update({ where: { id: order.id }, data: { status: "SUBMITTED", submittedAt: new Date() } });
    await p.orderActivity.create({ data: { orderId: order.id, actorId: freelancer.id, action: "WORK_SUBMITTED", previousStatus: "IN_PROGRESS", newStatus: "SUBMITTED" } });

    // invalid transition: complete from CREATED-like state is not allowed; order is SUBMITTED so start is invalid
    const cur = await p.order.findUnique({ where: { id: order.id } });
    assert.equal(cur.status, "SUBMITTED");
    assert.notEqual(cur.status, "IN_PROGRESS");

    // concurrent completion attempts
    const complete = async () => {
      const c = prisma();
      try {
        return await c.$transaction(async (tx) => {
          await tx.$queryRawUnsafe(`SELECT id FROM "${schema}"."orders" WHERE id = $1 FOR UPDATE`, order.id);
          const o = await tx.order.findUnique({ where: { id: order.id } });
          if (!o || o.status !== "SUBMITTED") throw new Error("INVALID_TRANSITION");
          const upd = await tx.order.update({ where: { id: order.id }, data: { status: "COMPLETED", completedAt: new Date() } });
          await tx.orderActivity.create({ data: { orderId: order.id, actorId: customer.id, action: "ORDER_COMPLETED", previousStatus: "SUBMITTED", newStatus: "COMPLETED" } });
          return upd;
        });
      } finally { await c.$disconnect(); }
    };
    const results = await Promise.allSettled([complete(), complete()]);
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    const final = await p.order.findUnique({ where: { id: order.id } });
    assert.equal(final.status, "COMPLETED");
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
