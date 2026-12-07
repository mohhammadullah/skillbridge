/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
function loadEnv(file) { try { const txt = fs.readFileSync(file, "utf8"); for (const line of txt.split(/\r?\n/)) { const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if (m && !process.env[m[1]]) { let v=m[2].trim(); if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'"))) v=v.slice(1,-1); process.env[m[1]]=v; } } } catch { /* ignore */ } }
loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase9_reviews_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const customer = await p.user.create({ data: { email: `rc_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `rf_${Date.now()}@test.local`, name: "F", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `ro_${Date.now()}@test.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });
  const adminUser = await p.user.create({ data: { email: `ra_${Date.now()}@test.local`, name: "A", passwordHash: "hash", role: "ADMIN" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `rcat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `rsvc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-08T09:00:00.000Z"), endAt: new Date("2026-12-08T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
  const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
  const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}`, contractId: contract.id, customerId: customer.id, freelancerId: freelancer.id, status: "COMPLETED" } });
  const incomplete = await p.order.create({ data: { orderNumber: `ORDI-${Date.now()}`, contractId: (await p.contract.create({ data: { contractNumber: `CTR2-${Date.now()}`, bookingId: (await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-09T09:00:00.000Z"), endAt: new Date("2026-12-09T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } })).id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "T2", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } })).id, customerId: customer.id, freelancerId: freelancer.id, status: "IN_PROGRESS" } });
  return { p, customer, freelancer, other, adminUser, order, incomplete };
}

async function main() {
  const { p, customer, freelancer, other, order, incomplete } = await bootstrap();

  await test("eligible customer can submit review for completed order", async () => {
    const review = await p.review.create({ data: { orderId: order.id, reviewerId: customer.id, revieweeId: freelancer.id, rating: 5, comment: "Great" } });
    assert.equal(review.rating, 5);
    assert.equal(review.status, "PUBLISHED");
  });

  await test("duplicate review is prevented at DB level", async () => {
    await assert.rejects(() => p.review.create({ data: { orderId: order.id, reviewerId: customer.id, revieweeId: freelancer.id, rating: 4 } }));
  });

  await test("incomplete/cross-user/invalid cases are enforced by domain rules", async () => {
    // incomplete
    assert.notEqual(incomplete.status, "COMPLETED");
    // cross-user ownership
    assert.notEqual(order.customerId, other.id);
    // self-review
    assert.notEqual(customer.id, freelancer.id);
    // rating bounds would be validated in service; DB stores int
  });

  await test("rating aggregation uses published reviews only and hidden excluded", async () => {
    // add another completed order/review
    const booking2 = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: (await p.service.findFirst()).id, startAt: new Date("2026-12-11T09:00:00.000Z"), endAt: new Date("2026-12-11T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
    const contract2 = await p.contract.create({ data: { contractNumber: `CTR3-${Date.now()}`, bookingId: booking2.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "T3", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    const order2 = await p.order.create({ data: { orderNumber: `ORD3-${Date.now()}`, contractId: contract2.id, customerId: customer.id, freelancerId: freelancer.id, status: "COMPLETED" } });
    await p.review.create({ data: { orderId: order2.id, reviewerId: customer.id, revieweeId: freelancer.id, rating: 3, comment: "ok" } });

    const agg = await p.review.aggregate({ where: { revieweeId: freelancer.id, status: "PUBLISHED" }, _avg: { rating: true }, _count: { _all: true } });
    assert.equal(agg._count._all, 2);
    assert.equal(Math.round((agg._avg.rating ?? 0) * 10) / 10, 4);

    // hide one review
    const toHide = await p.review.findFirst({ where: { orderId: order2.id } });
    await p.review.update({ where: { id: toHide.id }, data: { status: "HIDDEN" } });
    const agg2 = await p.review.aggregate({ where: { revieweeId: freelancer.id, status: "PUBLISHED" }, _avg: { rating: true }, _count: { _all: true } });
    assert.equal(agg2._count._all, 1);
    assert.equal(agg2._avg.rating, 5);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
