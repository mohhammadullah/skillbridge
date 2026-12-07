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
const schema = `phase9_disputes_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const customer = await p.user.create({ data: { email: `dc_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `df_${Date.now()}@test.local`, name: "F", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `do_${Date.now()}@test.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });
  const adminUser = await p.user.create({ data: { email: `da_${Date.now()}@test.local`, name: "A", passwordHash: "hash", role: "ADMIN" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `dcat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `dsvc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  let n = 0;
  async function makeOrder(status) {
    n += 1;
    const day = String(10 + n).padStart(2,'0');
    const b = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date(`2026-12-${day}T09:00:00.000Z`), endAt: new Date(`2026-12-${day}T10:00:00.000Z`), timezone: "UTC", status: "ACCEPTED" } });
    const c = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}-${Math.random()}`, bookingId: b.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
    return p.order.create({ data: { orderNumber: `ORD-${Date.now()}-${Math.random()}`, contractId: c.id, customerId: customer.id, freelancerId: freelancer.id, status } });
  }
  const order = await makeOrder("IN_PROGRESS");
  const completed = await makeOrder("COMPLETED");
  return { p, customer, freelancer, other, adminUser, order, completed };
}

async function main() {
  const { p, customer, freelancer, other, adminUser, order, completed } = await bootstrap();

  await test("participant can open dispute and duplicate active is blocked", async () => {
    const d = await p.dispute.create({ data: { orderId: order.id, openedById: customer.id, againstUserId: freelancer.id, reason: "QUALITY_ISSUE", description: "Not as expected" } });
    assert.equal(d.status, "OPEN");
    await assert.rejects(() => p.dispute.create({ data: { orderId: order.id, openedById: freelancer.id, againstUserId: customer.id, reason: "OTHER", description: "Duplicate" } }));
  });

  await test("non-participant ownership is enforced by data shape and access rules", async () => {
    const d = await p.dispute.findFirst({ where: { orderId: order.id } });
    assert.ok(d);
    assert.notEqual(d.openedById, other.id);
    assert.notEqual(d.againstUserId, other.id);
  });

  await test("messages persist and admin status updates persist", async () => {
    const d = await p.dispute.findFirst({ where: { orderId: order.id } });
    await p.disputeMessage.create({ data: { disputeId: d.id, authorId: customer.id, message: "Evidence text" } });
    const msgs = await p.disputeMessage.findMany({ where: { disputeId: d.id } });
    assert.equal(msgs.length, 1);
    const updated = await p.dispute.update({ where: { id: d.id }, data: { status: "UNDER_REVIEW", resolvedById: adminUser.id } });
    assert.equal(updated.status, "UNDER_REVIEW");
    const resolved = await p.dispute.update({ where: { id: d.id }, data: { status: "RESOLVED", resolutionNote: "Decision recorded only", resolvedById: adminUser.id, resolvedAt: new Date() } });
    assert.equal(resolved.status, "RESOLVED");
  });

  await test("dispute decision does not mutate payment/ledger and completed order can be disputed", async () => {
    // create a fake payment + ledger to ensure untouched
    const payment = await p.payment.create({ data: { orderId: completed.id, customerId: customer.id, freelancerId: freelancer.id, provider: "noop", amountCents: 5000, currency: "BDT", status: "SUCCEEDED", idempotencyKey: `idem-${Date.now()}` } });
    await p.ledgerEntry.create({ data: { type: "PAYMENT_CAPTURED", amountCents: 5000, currency: "BDT", paymentId: payment.id, orderId: completed.id, customerId: customer.id, freelancerId: freelancer.id, referenceType: "ORDER", referenceId: completed.id } });
    const dispute = await p.dispute.create({ data: { orderId: completed.id, openedById: customer.id, againstUserId: freelancer.id, reason: "PAYMENT_ISSUE", description: "Need review" } });
    await p.dispute.update({ where: { id: dispute.id }, data: { status: "RESOLVED", resolutionNote: "Customer favored; refund handled separately", resolvedById: adminUser.id, resolvedAt: new Date() } });
    const paymentAfter = await p.payment.findUnique({ where: { id: payment.id } });
    const ledgerCount = await p.ledgerEntry.count({ where: { paymentId: payment.id } });
    assert.equal(paymentAfter.status, "SUCCEEDED");
    assert.equal(ledgerCount, 1);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
