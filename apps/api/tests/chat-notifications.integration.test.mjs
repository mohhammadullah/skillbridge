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
const schema = `phase7_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();

  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });

  const p = prisma();
  const customer = await p.user.create({ data: { email: `c_${Date.now()}@test.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `f_${Date.now()}@test.local`, name: "F", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `o_${Date.now()}@test.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `cat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `svc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-08T09:00:00.000Z"), endAt: new Date("2026-12-08T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
  const contract = await p.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, bookingId: booking.id, customerId: customer.id, freelancerId: freelancer.id, createdById: freelancer.id, title: "Title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 1000, currency: "BDT", startAt: new Date("2026-12-10T00:00:00Z"), dueAt: new Date("2026-12-12T00:00:00Z"), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms snapshot", status: "ACTIVE" } });
  const order = await p.order.create({ data: { orderNumber: `ORD-${Date.now()}`, contractId: contract.id, customerId: customer.id, freelancerId: freelancer.id, status: "CREATED" } });

  await test("concurrent get-or-create for same order creates exactly one conversation", async () => {
    const create = async () => {
      const c = prisma();
      try {
        return await c.$transaction(async (tx) => {
          const existing = await tx.conversation.findUnique({ where: { orderId: order.id } });
          if (existing) return existing;
          return await tx.conversation.create({ data: { type: "ORDER", orderId: order.id, participants: { create: [{ userId: customer.id }, { userId: freelancer.id }] } } });
        });
      } catch {
        // Unique race: return existing
        const c2 = prisma();
        try { return await c2.conversation.findUnique({ where: { orderId: order.id } }); } finally { await c2.$disconnect(); }
      } finally { await c.$disconnect(); }
    };
    const results = await Promise.all([create(), create(), create()]);
    const ids = new Set(results.filter(Boolean).map((r) => r.id));
    assert.equal(ids.size, 1);
    const count = await p.conversation.count({ where: { orderId: order.id } });
    assert.equal(count, 1);
  });

  await test("messages persist and paginate stably", async () => {
    const conv = await p.conversation.findUnique({ where: { orderId: order.id } });
    assert.ok(conv);
    for (let i = 0; i < 5; i++) {
      await p.message.create({ data: { conversationId: conv.id, senderId: i % 2 === 0 ? customer.id : freelancer.id, content: `msg-${i}`, messageType: "TEXT", createdAt: new Date(`2026-12-07T00:00:0${i}.000Z`) } });
    }
    const page1 = await p.message.findMany({ where: { conversationId: conv.id, deletedAt: null }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3 });
    assert.equal(page1.length, 3);
    assert.equal(page1[0].content, "msg-4");
    const cursor = page1[page1.length - 1];
    const page2 = await p.message.findMany({ where: { conversationId: conv.id, deletedAt: null, OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 3 });
    assert.equal(page2.length, 2);
    assert.equal(page2[0].content, "msg-1");
  });

  await test("participant cannot access another conversation (ownership isolation)", async () => {
    const conv = await p.conversation.findUnique({ where: { orderId: order.id }, include: { participants: true } });
    assert.ok(conv);
    const isParticipant = conv.participants.some((pt) => pt.userId === other.id);
    assert.equal(isParticipant, false);
  });

  await test("read state is isolated per participant and notifications are recipient-scoped", async () => {
    const conv = await p.conversation.findUnique({ where: { orderId: order.id } });
    assert.ok(conv);
    await p.conversationParticipant.update({ where: { conversationId_userId: { conversationId: conv.id, userId: customer.id } }, data: { lastReadAt: new Date("2026-12-07T00:00:02.000Z") } });
    const c = await p.conversationParticipant.findUnique({ where: { conversationId_userId: { conversationId: conv.id, userId: customer.id } } });
    const f = await p.conversationParticipant.findUnique({ where: { conversationId_userId: { conversationId: conv.id, userId: freelancer.id } } });
    assert.ok(c?.lastReadAt);
    assert.equal(f?.lastReadAt, null);

    await p.notification.createMany({ data: [
      { recipientId: customer.id, actorId: freelancer.id, type: "ORDER_STARTED", title: "t", body: "b", resourceType: "ORDER", resourceId: order.id },
      { recipientId: freelancer.id, actorId: customer.id, type: "ORDER_STARTED", title: "t", body: "b", resourceType: "ORDER", resourceId: order.id },
    ]});
    const custNotifs = await p.notification.findMany({ where: { recipientId: customer.id } });
    const freeNotifs = await p.notification.findMany({ where: { recipientId: freelancer.id } });
    assert.equal(custNotifs.length, 1);
    assert.equal(freeNotifs.length, 1);
    await p.notification.updateMany({ where: { recipientId: customer.id, readAt: null }, data: { readAt: new Date() } });
    const custUnread = await p.notification.count({ where: { recipientId: customer.id, readAt: null } });
    const freeUnread = await p.notification.count({ where: { recipientId: freelancer.id, readAt: null } });
    assert.equal(custUnread, 0);
    assert.equal(freeUnread, 1);
  });

  await test("socket ticket is single-use under concurrent consumption", async () => {
    const tokenHash = "testhash_" + Date.now();
    // create via raw hash for test simplicity
    const ticket = await p.socketTicket.create({ data: { userId: customer.id, tokenHash, expiresAt: new Date(Date.now() + 60000) } });
    const consume = async () => {
      const c = prisma();
      try {
        return await c.$transaction(async (tx) => {
          const found = await tx.socketTicket.findUnique({ where: { tokenHash } });
          if (!found || found.usedAt || found.expiresAt <= new Date()) throw new Error("invalid");
          const updated = await tx.socketTicket.updateMany({ where: { id: found.id, usedAt: null }, data: { usedAt: new Date() } });
          if (updated.count !== 1) throw new Error("used");
          return "ok";
        });
      } finally { await c.$disconnect(); }
    };
    const results = await Promise.allSettled([consume(), consume()]);
    const ok = results.filter((r) => r.status === "fulfilled").length;
    const bad = results.filter((r) => r.status === "rejected").length;
    assert.equal(ok, 1);
    assert.equal(bad, 1);
    const final = await p.socketTicket.findUnique({ where: { id: ticket.id } });
    assert.ok(final?.usedAt);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
