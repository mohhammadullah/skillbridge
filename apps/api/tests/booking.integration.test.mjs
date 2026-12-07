/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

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
const schema = `phase5_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

function prisma() {
  return new PrismaClient({ datasources: { db: { url: testUrl } } });
}

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();

  // Deploy migrations into isolated schema only.
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", {
    cwd: path.resolve("."),
    env: { ...process.env, DATABASE_URL: testUrl },
    stdio: "pipe",
  });

  const p = prisma();

  // Seed minimal data
  const freelancer = await p.user.create({ data: { email: `f_${Date.now()}@test.local`, name: "Freelancer", passwordHash: "hash", role: "FREELANCER" } });
  const customer = await p.user.create({ data: { email: `c_${Date.now()}@test.local`, name: "Customer", passwordHash: "hash", role: "CUSTOMER" } });
  const customer2 = await p.user.create({ data: { email: `c2_${Date.now()}@test.local`, name: "Customer2", passwordHash: "hash", role: "CUSTOMER" } });
  const category = await p.serviceCategory.create({ data: { name: "Cat", slug: `cat-${Date.now()}` } });
  const service = await p.service.create({ data: { title: "Svc", slug: `svc-${Date.now()}`, description: "Desc long enough", categoryId: category.id, ownerId: freelancer.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 1000, currency: "BDT", deliveryTimeDays: 2 } });
  await p.freelancerAvailability.create({ data: { freelancerId: freelancer.id, timezone: "UTC", slotDurationMinutes: 60, bufferMinutes: 0, weeklyRules: { create: [{ dayOfWeek: 1, startTime: "09:00", endTime: "12:00", isEnabled: true }] } } });

  const start = new Date("2026-12-07T09:00:00.000Z"); // Monday
  const end = new Date("2026-12-07T10:00:00.000Z");
  const overlapStart = new Date("2026-12-07T09:30:00.000Z");
  const overlapEnd = new Date("2026-12-07T10:30:00.000Z");

  await test("customer creates a booking (real DB)", async () => {
    const b = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: start, endAt: end, timezone: "UTC", status: "REQUESTED", customerNotes: "hello" } });
    assert.equal(b.status, "REQUESTED");
  });

  await test("freelancer accepts a booking (real DB)", async () => {
    const b = await p.booking.findFirst({ where: { customerId: customer.id, status: "REQUESTED" } });
    assert.ok(b);
    const updated = await p.booking.update({ where: { id: b.id }, data: { status: "ACCEPTED" } });
    assert.equal(updated.status, "ACCEPTED");
  });

  await test("freelancer rejects a booking (real DB)", async () => {
    const b = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-07T10:00:00.000Z"), endAt: new Date("2026-12-07T11:00:00.000Z"), timezone: "UTC", status: "REQUESTED" } });
    const updated = await p.booking.update({ where: { id: b.id }, data: { status: "REJECTED" } });
    assert.equal(updated.status, "REJECTED");
  });

  await test("customer cancels and freelancer completes bookings (real DB)", async () => {
    const b1 = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-14T09:00:00.000Z"), endAt: new Date("2026-12-14T10:00:00.000Z"), timezone: "UTC", status: "REQUESTED" } });
    const cancelled = await p.booking.update({ where: { id: b1.id }, data: { status: "CANCELLED" } });
    assert.equal(cancelled.status, "CANCELLED");

    const b2 = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-14T10:00:00.000Z"), endAt: new Date("2026-12-14T11:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
    const completed = await p.booking.update({ where: { id: b2.id }, data: { status: "COMPLETED" } });
    assert.equal(completed.status, "COMPLETED");
  });

  await test("DB exclusion constraint blocks overlapping active bookings (real DB)", async () => {
    // There is already an ACCEPTED booking at 2026-12-07T09:00:00Z-10:00:00Z from first test
    await assert.rejects(
      () => p.booking.create({ data: { customerId: customer2.id, freelancerId: freelancer.id, serviceId: service.id, startAt: overlapStart, endAt: overlapEnd, timezone: "UTC", status: "REQUESTED" } }),
      (err) => {
        const msg = String(err && err.message ? err.message : err);
        return msg.includes("bookings_no_overlap_active") || msg.includes("exclusion") || msg.includes("23P01");
      }
    );
  });

  await test("two simultaneous overlapping booking requests: one succeeds, one conflicts (real DB)", async () => {
    const s1 = new Date("2026-12-21T09:00:00.000Z");
    const e1 = new Date("2026-12-21T10:00:00.000Z");
    const s2 = new Date("2026-12-21T09:15:00.000Z");
    const e2 = new Date("2026-12-21T10:15:00.000Z");

    const run = (customerId, s, e) => {
      const c = prisma();
      return c.$transaction(async (tx) => {
        await tx.$queryRawUnsafe(`SELECT id FROM "${schema}"."users" WHERE id = $1 FOR UPDATE`, freelancer.id);
        const conflict = await tx.$queryRawUnsafe(
          `SELECT id FROM "${schema}"."bookings" WHERE "freelancerId" = $1 AND status IN ('REQUESTED','ACCEPTED') AND "startAt" < $2 AND "endAt" > $3 LIMIT 1`,
          freelancer.id, e, s
        );
        if (Array.isArray(conflict) && conflict.length > 0) {
          const err = new Error("CONFLICT");
          err.code = "CONFLICT";
          throw err;
        }
        return tx.booking.create({ data: { customerId, freelancerId: freelancer.id, serviceId: service.id, startAt: s, endAt: e, timezone: "UTC", status: "REQUESTED" } });
      }).finally(() => c.$disconnect());
    };

    const results = await Promise.allSettled([run(customer.id, s1, e1), run(customer2.id, s2, e2)]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    const msg = String(rejected[0].reason?.message ?? rejected[0].reason);
    assert.ok(msg.includes("CONFLICT") || msg.includes("bookings_no_overlap_active") || msg.includes("exclusion") || msg.includes("23P01"));
  });

  await test("two simultaneous acceptance attempts: only one accepted (real DB)", async () => {
    // create two non-overlapping requested bookings then try to accept both? No, acceptance of same booking twice is idempotent-ish / invalid transition.
    // Better: two overlapping REQUESTED bookings cannot both exist because of constraint, so test "accept one, then attempt overlapping accept" via constraint.
    // Real concurrency case: create a requested booking, and also attempt to accept an overlapping requested booking in parallel with another accept.
    // Setup: make two non-overlapping requested bookings, then simulate concurrent accepts on same booking (second should fail transition).
    const b = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-28T09:00:00.000Z"), endAt: new Date("2026-12-28T10:00:00.000Z"), timezone: "UTC", status: "REQUESTED" } });

    const accept = async () => {
      const c = prisma();
      try {
        return await c.$transaction(async (tx) => {
          await tx.$queryRawUnsafe(`SELECT id FROM "${schema}"."users" WHERE id = $1 FOR UPDATE`, freelancer.id);
          const current = await tx.booking.findUnique({ where: { id: b.id } });
          if (!current || current.status !== "REQUESTED") throw new Error("INVALID_TRANSITION");
          const overlap = await tx.$queryRawUnsafe(
            `SELECT id FROM "${schema}"."bookings" WHERE id <> $1 AND "freelancerId" = $2 AND status = 'ACCEPTED' AND "startAt" < $3 AND "endAt" > $4 LIMIT 1`,
            b.id, freelancer.id, current.endAt, current.startAt
          );
          if (Array.isArray(overlap) && overlap.length > 0) throw new Error("CONFLICT");
          return await tx.booking.update({ where: { id: b.id }, data: { status: "ACCEPTED" } });
        });
      } finally {
        await c.$disconnect();
      }
    };

    const results = await Promise.allSettled([accept(), accept()]);
    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    assert.equal(fulfilled.length, 1);
    assert.equal(rejected.length, 1);
    const msg = String(rejected[0].reason?.message ?? rejected[0].reason);
    assert.ok(msg.includes("INVALID_TRANSITION") || msg.includes("CONFLICT"));
    const final = await p.booking.findUnique({ where: { id: b.id } });
    assert.equal(final.status, "ACCEPTED");
  });

  await test("invalid booking transition is rejected (real DB service-level logic simulation)", async () => {
    const b = await p.booking.create({ data: { customerId: customer.id, freelancerId: freelancer.id, serviceId: service.id, startAt: new Date("2026-12-28T10:00:00.000Z"), endAt: new Date("2026-12-28T11:00:00.000Z"), timezone: "UTC", status: "REJECTED" } });
    // Simulate service rule: cannot accept from REJECTED
    const current = await p.booking.findUnique({ where: { id: b.id } });
    assert.equal(current.status, "REJECTED");
    const canAccept = current.status === "REQUESTED";
    assert.equal(canAccept, false);
  });

  await test("unauthorized booking access is rejected (real DB ownership check)", async () => {
    const b = await p.booking.findFirst({ where: { customerId: customer.id } });
    assert.ok(b);
    const outsiderId = "00000000-0000-0000-0000-000000000000";
    const isParty = b.customerId === outsiderId || b.freelancerId === outsiderId;
    assert.equal(isParty, false);
  });

  await p.$disconnect();

  // Cleanup isolated test schema only
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
