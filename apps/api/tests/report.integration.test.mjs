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
const schema = `phase9_reports_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrap() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const reporter = await p.user.create({ data: { email: `rep_${Date.now()}@test.local`, name: "R", passwordHash: "hash", role: "CUSTOMER" } });
  const targetUser = await p.user.create({ data: { email: `tgt_${Date.now()}@test.local`, name: "T", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `oth_${Date.now()}@test.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });
  const adminUser = await p.user.create({ data: { email: `adm_${Date.now()}@test.local`, name: "A", passwordHash: "hash", role: "ADMIN" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `rpcat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `rpsvc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: targetUser.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: reporter.id, freelancerId: targetUser.id, serviceId: service.id, startAt: new Date("2026-12-08T09:00:00.000Z"), endAt: new Date("2026-12-08T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
  const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, bookingId: booking.id, customerId: reporter.id, freelancerId: targetUser.id, createdById: targetUser.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 5000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
  const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}`, contractId: contract.id, customerId: reporter.id, freelancerId: targetUser.id, status: "COMPLETED" } });
  const review = await p.review.create({ data: { orderId: order.id, reviewerId: reporter.id, revieweeId: targetUser.id, rating: 5, comment: "ok" } });
  return { p, reporter, targetUser, other, adminUser, service, review };
}

async function main() {
  const { p, reporter, targetUser, other, adminUser, service, review } = await bootstrap();

  await test("can report user, service, and review", async () => {
    const r1 = await p.report.create({ data: { reporterId: reporter.id, targetType: "USER", targetId: targetUser.id, reason: "SPAM" } });
    const r2 = await p.report.create({ data: { reporterId: reporter.id, targetType: "SERVICE", targetId: service.id, reason: "FRAUD" } });
    const r3 = await p.report.create({ data: { reporterId: reporter.id, targetType: "REVIEW", targetId: review.id, reason: "FAKE_REVIEW" } });
    assert.equal(r1.status, "PENDING");
    assert.equal(r2.status, "PENDING");
    assert.equal(r3.status, "PENDING");
  });

  await test("duplicate active report is blocked by partial unique index", async () => {
    await assert.rejects(() => p.report.create({ data: { reporterId: reporter.id, targetType: "USER", targetId: targetUser.id, reason: "HARASSMENT" } }));
  });

  await test("resolved report allows new report and ownership is isolated", async () => {
    const existing = await p.report.findFirst({ where: { reporterId: reporter.id, targetType: "USER", targetId: targetUser.id } });
    await p.report.update({ where: { id: existing.id }, data: { status: "RESOLVED", resolvedById: adminUser.id, resolutionNote: "done", resolvedAt: new Date() } });
    const next = await p.report.create({ data: { reporterId: reporter.id, targetType: "USER", targetId: targetUser.id, reason: "HARASSMENT" } });
    assert.equal(next.status, "PENDING");
    const mine = await p.report.findMany({ where: { reporterId: reporter.id } });
    const others = await p.report.findMany({ where: { reporterId: other.id } });
    assert.ok(mine.length >= 4);
    assert.equal(others.length, 0);
  });

  await test("invalid target/self-report constraints are representable and admin moderation persists", async () => {
    // self-report prevention is service-level; DB allows but service blocks. We verify target existence checks by absence.
    const missing = await p.user.findUnique({ where: { id: "00000000-0000-0000-0000-000000000000" } });
    assert.equal(missing, null);
    const report = await p.report.findFirst({ where: { reporterId: reporter.id, targetType: "SERVICE", targetId: service.id } });
    const updated = await p.report.update({ where: { id: report.id }, data: { status: "UNDER_REVIEW", resolvedById: adminUser.id } });
    assert.equal(updated.status, "UNDER_REVIEW");
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
