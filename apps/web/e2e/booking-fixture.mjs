/* eslint-env node */
/* global process, console, URL, fetch */
/**
 * Deterministic local-only fixture for the Phase 15A.1 booking browser E2E.
 *
 * Modes:
 *   node booking-fixture.mjs setup             -> create/verify prerequisites, print FIXTURE_JSON:<manifest>
 *   node booking-fixture.mjs verify <bookingId> -> print VERIFY_JSON:<booking evidence> (read-only)
 *   node booking-fixture.mjs cleanup           -> remove only fixture-tracked records, restore prior availability
 *
 * Safety: refuses to run unless DATABASE_URL (from prisma/.env) parses to a
 * localhost/127.0.0.1/::1 Postgres target. Never prints the URL or credentials.
 * Only synthetic @skillbridge.test users and the deterministic fixture service
 * (slug e2e-wf-booking-service) are mutated. Pre-existing availability of the
 * fixture freelancer is snapshotted in the manifest and restored on cleanup.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..", "..", "..");
const manifestPath = path.join(scriptDir, ".booking-fixture-manifest.json");

const FIXTURE = {
  customerEmail: "e2e-customer@skillbridge.test",
  freelancerEmail: "e2e-freelancer@skillbridge.test",
  outsiderEmail: "e2e-seller@skillbridge.test",
  categorySlug: "e2e-wf-category",
  categoryName: "E2E WF Category",
  serviceSlug: "e2e-wf-booking-service",
  serviceTitle: "E2E WF Booking Service",
  timezone: "Asia/Dhaka",
  slotDurationMinutes: 60,
  bufferMinutes: 0,
  windowStart: "09:00",
  windowEnd: "17:00",
  daysAhead: 7,
};
const API_BASE = (process.env.PLAYWRIGHT_API_URL || process.env.API_INTERNAL_URL || "http://127.0.0.1:4000").replace(/\/$/, "");

function loadEnv(file) {
  const env = {};
  try {
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
      if (m) {
        let v = m[2].trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
        env[m[1]] = v;
      }
    }
  } catch { /* handled by caller */ }
  return env;
}

function assertLocalDb(rawUrl) {
  if (!rawUrl) throw new Error("Refusing to run: DATABASE_URL is missing (cannot verify local-only target)");
  let u;
  try { u = new URL(rawUrl); } catch { throw new Error("Refusing to run: DATABASE_URL is unparseable (ambiguous target)"); }
  if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") {
    throw new Error("Refusing to run: DATABASE_URL scheme is not postgres (ambiguous target)");
  }
  const host = (u.hostname || "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
    throw new Error("Refusing to run: DATABASE_URL host is not a verified local host (remote/ambiguous target refused)");
  }
  const db = decodeURIComponent(u.pathname.replace(/^\//, ""));
  if (!db) throw new Error("Refusing to run: DATABASE_URL has no database name (ambiguous target)");
  return { host, db };
}

function dhakaDatePlusDays(days) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: FIXTURE.timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t) => parts.find((p) => p.type === t)?.value;
  const base = Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day")));
  return new Date(base + days * 86_400_000).toISOString().slice(0, 10);
}

function zonedParts(iso, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date(iso));
  const get = (t) => parts.find((p) => p.type === t)?.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

function canonicalRules() {
  return [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({ dayOfWeek, startTime: FIXTURE.windowStart, endTime: FIXTURE.windowEnd, isEnabled: true }));
}

function isCanonical(avail) {
  if (!avail) return false;
  if (avail.timezone !== FIXTURE.timezone || avail.slotDurationMinutes !== FIXTURE.slotDurationMinutes || avail.bufferMinutes !== FIXTURE.bufferMinutes) return false;
  const rules = [...avail.weeklyRules].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
  const canon = canonicalRules();
  return rules.length === canon.length && rules.every((r, i) => r.dayOfWeek === canon[i].dayOfWeek && r.startTime === canon[i].startTime && r.endTime === canon[i].endTime && r.isEnabled === true);
}

function snapshotOf(avail) {
  if (!avail) return null;
  return {
    timezone: avail.timezone,
    slotDurationMinutes: avail.slotDurationMinutes,
    bufferMinutes: avail.bufferMinutes,
    weeklyRules: avail.weeklyRules.map((r) => ({ dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isEnabled: r.isEnabled })),
  };
}

async function openPrisma() {
  const env = loadEnv(path.resolve(repoRoot, "prisma/.env"));
  const dbUrl = env.DATABASE_URL || process.env.DATABASE_URL;
  const identity = assertLocalDb(dbUrl);
  const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve(repoRoot, "prisma")] }));
  const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const rows = await prisma.$queryRawUnsafe(`SELECT current_database() AS db`);
  const serverDb = String(rows[0]?.db ?? "");
  if (serverDb !== identity.db) {
    await prisma.$disconnect().catch(() => {});
    throw new Error("Refusing to run: server current_database() does not match the verified local target (ambiguous target)");
  }
  return { prisma, identity };
}

async function setup() {
  const { prisma, identity } = await openPrisma();
  try {
    const password = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";
    const argon2 = require(require.resolve("argon2", { paths: [path.resolve(repoRoot, "apps/api")] }));
    const passwordHash = await argon2.hash(password);

    // --- Phase 1: read-only preflight (no writes on collision) ---
    const existingUsers = {};
    for (const [key, email] of [["customer", FIXTURE.customerEmail], ["freelancer", FIXTURE.freelancerEmail], ["outsider", FIXTURE.outsiderEmail]]) {
      existingUsers[key] = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, role: true } });
    }
    const expectedRoles = { customer: "CUSTOMER", freelancer: "FREELANCER", outsider: "FREELANCER" };
    for (const key of Object.keys(expectedRoles)) {
      const u = existingUsers[key];
      if (u && u.role !== expectedRoles[key]) throw new Error(`Refusing to run: synthetic user ${u.email} has unexpected role ${u.role} (collision with non-fixture record)`);
    }
    const freelancerId = existingUsers.freelancer?.id;
    let existingService = await prisma.service.findUnique({ where: { slug: FIXTURE.serviceSlug }, select: { id: true, ownerId: true } });
    if (existingService) {
      if (!freelancerId || existingService.ownerId !== freelancerId) {
        throw new Error("Refusing to run: fixture service slug already exists under a different owner (collision with existing record)");
      }
    }
    const existingCategory = await prisma.serviceCategory.findUnique({ where: { slug: FIXTURE.categorySlug }, select: { id: true } });

    // Snapshot prior availability BEFORE mutation. If a previous fixture run
    // is still applied (canonical config present), reuse its original snapshot.
    let priorAvailability = null;
    let reusedPriorSnapshot = false;
    if (freelancerId) {
      const current = await prisma.freelancerAvailability.findUnique({ where: { freelancerId }, include: { weeklyRules: true } });
      if (isCanonical(current) && fs.existsSync(manifestPath)) {
        try {
          const old = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
          if (old && old.freelancerEmail === FIXTURE.freelancerEmail) { priorAvailability = old.priorAvailability ?? null; reusedPriorSnapshot = true; }
        } catch { /* fall through */ }
      }
      if (!reusedPriorSnapshot) priorAvailability = snapshotOf(current);
    }

    // --- Phase 2: writes (synthetic users, category, service, availability) ---
    const upsertUser = async (key, email, name, role) => {
      const created = !existingUsers[key];
      const u = await prisma.user.upsert({
        where: { email },
        update: { name, role, passwordHash },
        create: { email, name, role, passwordHash },
        select: { id: true, email: true, role: true },
      });
      return { ...u, created };
    };
    const customer = await upsertUser("customer", FIXTURE.customerEmail, "E2E Customer", "CUSTOMER");
    const freelancer = await upsertUser("freelancer", FIXTURE.freelancerEmail, "E2E Freelancer", "FREELANCER");
    const outsider = await upsertUser("outsider", FIXTURE.outsiderEmail, "E2E Seller Freelancer", "FREELANCER");

    const categoryCreated = !existingCategory;
    const category = await prisma.serviceCategory.upsert({
      where: { slug: FIXTURE.categorySlug },
      update: { name: FIXTURE.categoryName },
      create: { slug: FIXTURE.categorySlug, name: FIXTURE.categoryName },
      select: { id: true, slug: true },
    });

    const serviceCreated = !existingService;
    const serviceData = {
      title: FIXTURE.serviceTitle,
      description: "Deterministic synthetic service for the Phase 15A.1 booking browser E2E.",
      categoryId: category.id,
      ownerId: freelancer.id,
      type: "DIGITAL",
      deliveryMode: "REMOTE",
      status: "APPROVED",
      isActive: true,
      priceCents: 1500,
      currency: "BDT",
      deliveryTimeDays: 2,
    };
    const service = serviceCreated
      ? await prisma.service.create({ data: { ...serviceData, slug: FIXTURE.serviceSlug }, select: { id: true, slug: true, status: true, isActive: true, ownerId: true } })
      : await prisma.service.update({ where: { slug: FIXTURE.serviceSlug }, data: serviceData, select: { id: true, slug: true, status: true, isActive: true, ownerId: true } });
    if (service.ownerId !== freelancer.id || service.status !== "APPROVED" || !service.isActive) {
      throw new Error("Fixture service does not satisfy public visibility requirements (APPROVED + active + fixture owner)");
    }

    const rules = canonicalRules();
    await prisma.freelancerAvailability.upsert({
      where: { freelancerId: freelancer.id },
      create: {
        freelancerId: freelancer.id,
        timezone: FIXTURE.timezone,
        slotDurationMinutes: FIXTURE.slotDurationMinutes,
        bufferMinutes: FIXTURE.bufferMinutes,
        weeklyRules: { create: rules },
      },
      update: {
        timezone: FIXTURE.timezone,
        slotDurationMinutes: FIXTURE.slotDurationMinutes,
        bufferMinutes: FIXTURE.bufferMinutes,
        weeklyRules: { deleteMany: {}, create: rules },
      },
    });

    // --- Phase 3: deterministic availability verification via the real API ---
    const testDate = dhakaDatePlusDays(FIXTURE.daysAhead);
    const slotsUrl = `${API_BASE}/api/services/${service.id}/available-slots?date=${testDate}&timezone=${encodeURIComponent(FIXTURE.timezone)}`;
    let slotsData = null;
    let slotsResp;
    try {
      slotsResp = await fetch(slotsUrl);
    } catch {
      throw new Error(`Availability API unreachable at the local API base (fixture requires the running local API; launch via Playwright webServer)`);
    }
    slotsData = await slotsResp.json().catch(() => null);
    if (slotsResp.status !== 200) throw new Error(`Availability API returned HTTP ${slotsResp.status} during fixture verification`);
    const slots = Array.isArray(slotsData?.slots) ? slotsData.slots : [];
    if (slots.length < 1) throw new Error(`No available slots returned by the real API for testDate=${testDate} (deterministic fixture failed to produce a discoverable slot)`);
    const first = slots[0];
    if (!(new Date(first.startAt).getTime() > Date.now())) throw new Error("First API slot is not in the future");
    const firstZoned = zonedParts(first.startAt, FIXTURE.timezone);
    if (firstZoned.date !== testDate || firstZoned.time !== FIXTURE.windowStart) {
      throw new Error(`Timezone conversion mismatch: first slot ${first.startAt} renders as ${firstZoned.date} ${firstZoned.time} in ${FIXTURE.timezone}, expected ${testDate} ${FIXTURE.windowStart}`);
    }
    const overlap = await prisma.booking.count({
      where: {
        freelancerId: freelancer.id,
        status: { in: ["REQUESTED", "ACCEPTED"] },
        startAt: { lt: new Date(first.endAt) },
        endAt: { gt: new Date(first.startAt) },
      },
    });
    if (overlap > 0) throw new Error("First API slot overlaps an existing REQUESTED/ACCEPTED booking (slot not free)");

    const manifest = {
      ok: true,
      dbHost: identity.host,
      dbName: identity.db,
      customerEmail: customer.email,
      customerId: customer.id,
      customerCreated: customer.created,
      freelancerEmail: freelancer.email,
      freelancerId: freelancer.id,
      freelancerCreated: freelancer.created,
      outsiderEmail: outsider.email,
      outsiderId: outsider.id,
      outsiderCreated: outsider.created,
      categoryId: category.id,
      categorySlug: category.slug,
      categoryCreated,
      serviceId: service.id,
      serviceSlug: service.slug,
      serviceCreated,
      timezone: FIXTURE.timezone,
      slotDurationMinutes: FIXTURE.slotDurationMinutes,
      windowStart: FIXTURE.windowStart,
      windowEnd: FIXTURE.windowEnd,
      testDate,
      deterministicRule: "weekly rules for all 7 days (weekday-independent), testDate = Asia/Dhaka today + 7 days",
      firstSlot: { startAt: first.startAt, endAt: first.endAt },
      returnedTimezone: slotsData?.timezone ?? null,
      slotCount: slots.length,
      priorAvailability,
      reusedPriorSnapshot,
      bookingIds: [],
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`FIXTURE_JSON:${JSON.stringify(manifest)}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyBooking(bookingId) {
  if (!bookingId) throw new Error("verify requires a bookingId argument");
  const { prisma } = await openPrisma();
  try {
    const b = await prisma.booking.findUnique({
      where: { id: bookingId },
      include: {
        service: { select: { slug: true, title: true } },
        customer: { select: { email: true } },
        freelancer: { select: { email: true } },
      },
    });
    if (!b) throw new Error(`Booking ${bookingId} not found in local DB`);
    const evidence = {
      ok: true,
      bookingId: b.id,
      status: b.status,
      serviceSlug: b.service.slug,
      serviceTitle: b.service.title,
      customerEmail: b.customer.email,
      freelancerEmail: b.freelancer.email,
      customerIsFixtureCustomer: b.customer.email === FIXTURE.customerEmail,
      freelancerIsFixtureFreelancer: b.freelancer.email === FIXTURE.freelancerEmail,
      startAt: b.startAt.toISOString(),
      endAt: b.endAt.toISOString(),
      timezone: b.timezone,
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
    return evidence;
  } finally {
    await prisma.$disconnect();
  }
}

async function cleanup() {
  if (!fs.existsSync(manifestPath)) throw new Error("No fixture manifest found; nothing to clean up (refusing blind cleanup)");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const { prisma } = await openPrisma();
  try {
    const freelancer = await prisma.user.findUnique({ where: { email: FIXTURE.freelancerEmail }, select: { id: true } });
    const customer = await prisma.user.findUnique({ where: { email: FIXTURE.customerEmail }, select: { id: true } });
    if (!freelancer || !customer) throw new Error("Fixture users missing at cleanup; refusing partial cleanup");
    const service = await prisma.service.findUnique({ where: { slug: FIXTURE.serviceSlug }, select: { id: true, ownerId: true } });
    let serviceDeleted = false;
    let categoryDeleted = false;
    let deletedBookings = 0;
    let deletedNotifications = 0;
    if (service) {
      if (service.ownerId !== freelancer.id) throw new Error("Refusing cleanup: fixture service owner changed (collision); no records touched");
      // Only bookings created through the fixture pairing (fixture customer on fixture service).
      const own = await prisma.booking.findMany({ where: { serviceId: service.id, customerId: customer.id }, select: { id: true } });
      const ids = own.map((x) => x.id);
      if (ids.length > 0) {
        const n = await prisma.notification.deleteMany({ where: { resourceType: "BOOKING", resourceId: { in: ids } } });
        deletedNotifications = n.count;
        const d = await prisma.booking.deleteMany({ where: { id: { in: ids } } });
        deletedBookings = d.count;
      }
      const remaining = await prisma.booking.count({ where: { serviceId: service.id } });
      if (manifest.serviceCreated && remaining === 0) {
        await prisma.service.delete({ where: { id: service.id } });
        serviceDeleted = true;
        if (manifest.categoryCreated) {
          const catServices = await prisma.service.count({ where: { categoryId: manifest.categoryId } });
          if (catServices === 0) { await prisma.serviceCategory.delete({ where: { id: manifest.categoryId } }); categoryDeleted = true; }
        }
      }
    }
    // Restore prior availability exactly, or remove the fixture-created record.
    const prior = manifest.priorAvailability ?? null;
    if (prior === null) {
      await prisma.freelancerAvailability.deleteMany({ where: { freelancerId: freelancer.id } });
    } else {
      await prisma.freelancerAvailability.upsert({
        where: { freelancerId: freelancer.id },
        create: {
          freelancerId: freelancer.id,
          timezone: prior.timezone,
          slotDurationMinutes: prior.slotDurationMinutes,
          bufferMinutes: prior.bufferMinutes,
          weeklyRules: { create: prior.weeklyRules },
        },
        update: {
          timezone: prior.timezone,
          slotDurationMinutes: prior.slotDurationMinutes,
          bufferMinutes: prior.bufferMinutes,
          weeklyRules: { deleteMany: {}, create: prior.weeklyRules },
        },
      });
    }
    const after = await prisma.freelancerAvailability.findUnique({ where: { freelancerId: freelancer.id }, include: { weeklyRules: true } });
    const restoredMatches = prior === null ? after === null : snapshotOf(after) !== null && JSON.stringify(snapshotOf(after)) === JSON.stringify(prior);
    if (!restoredMatches) throw new Error("Cleanup verification failed: restored availability does not match the pre-fixture snapshot");
    const summary = { ok: true, deletedBookings, deletedNotifications, serviceDeleted, categoryDeleted, availabilityRestoredToPrior: true, priorAvailability: prior };
    console.log(`CLEANUP_JSON:${JSON.stringify(summary)}`);
    return summary;
  } finally {
    await prisma.$disconnect();
  }
}

const mode = process.argv[2] || "setup";
if (mode === "setup") await setup();
else if (mode === "verify") await verifyBooking(process.argv[3]);
else if (mode === "cleanup") await cleanup();
else throw new Error(`Unknown mode: ${mode} (expected setup|verify|cleanup)`);
