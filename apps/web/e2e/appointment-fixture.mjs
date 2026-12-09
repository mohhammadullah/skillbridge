/* eslint-env node */
/* global process, console, URL */
/**
 * Deterministic local-only fixture for the Phase 15A.3 appointment browser E2E.
 *
 * Modes:
 *   node appointment-fixture.mjs setup                 -> snapshot provider availability, verify prerequisites, clean prior fixture residue
 *   node appointment-fixture.mjs verify service <id>   -> service evidence (read-only)
 *   node appointment-fixture.mjs verify booking <id>   -> booking evidence (read-only)
 *   node appointment-fixture.mjs cleanup               -> delete fixture residue, restore prior availability rules exactly
 *
 * Safety: same strict local gate as booking-fixture.mjs — DATABASE_URL must parse
 * to localhost/127.0.0.1/::1 and current_database() must match. The appointment
 * service, availability, and bookings are created through the real UI/API by the
 * spec; this helper only snapshots/restores availability and cleans residue from
 * prior aborted fixture runs. Refuses residue cleanup if a residue booking has a
 * payment record.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..", "..", "..");
const manifestPath = path.join(scriptDir, ".appointment-fixture-manifest.json");

const FIXTURE = {
  customerEmail: "e2e-customer@skillbridge.test",
  providerEmail: "e2e-provider@skillbridge.test",
  otherProviderEmail: "e2e-both@skillbridge.test",
  unrelatedEmail: "e2e-freelancer@skillbridge.test",
  serviceTitle: "E2E Appointment Service",
  serviceDescription: "Deterministic synthetic appointment service for the Phase 15A.3 browser E2E.",
  durationMin: 30,
  priceMinor: 1500,
  timezone: "Asia/Dhaka",
  daysAhead: 7,
};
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
  if (u.protocol !== "postgres:" && u.protocol !== "postgresql:") throw new Error("Refusing to run: DATABASE_URL scheme is not postgres (ambiguous target)");
  const host = (u.hostname || "").toLowerCase();
  if (!["localhost", "127.0.0.1", "::1"].includes(host)) throw new Error("Refusing to run: DATABASE_URL host is not a verified local host (remote/ambiguous target refused)");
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

async function loadUsers(prisma) {
  const wanted = [
    ["customer", FIXTURE.customerEmail, "CUSTOMER"],
    ["provider", FIXTURE.providerEmail, "FREELANCER"],
    ["otherProvider", FIXTURE.otherProviderEmail, "FREELANCER"],
    ["unrelated", FIXTURE.unrelatedEmail, "FREELANCER"],
  ];
  const users = {};
  for (const [key, email, role] of wanted) {
    const u = await prisma.user.findUnique({ where: { email }, select: { id: true, email: true, role: true } });
    if (!u) throw new Error(`Refusing to run: required existing synthetic user ${email} not found (run the existing e2e seeder first)`);
    if (u.role !== role) throw new Error(`Refusing to run: synthetic user ${email} has unexpected role ${u.role} (collision with non-fixture record)`);
    users[key] = u;
  }
  return users;
}

async function deleteFixtureResidue(prisma, users) {
  const services = await prisma.appointmentService.findMany({
    where: { providerUserId: users.provider.id, title: FIXTURE.serviceTitle },
    select: { id: true },
  });
  const serviceIds = services.map((s) => s.id);
  const summary = { services: 0, bookings: 0, notifications: 0 };
  if (serviceIds.length === 0) return summary;
  const bookings = await prisma.appointmentBooking.findMany({
    where: { serviceId: { in: serviceIds }, customerId: users.customer.id },
    select: { id: true },
  });
  const bookingIds = bookings.map((b) => b.id);
  if (bookingIds.length > 0) {
    const payments = await prisma.payment.count({ where: { appointmentBookingId: { in: bookingIds } } });
    if (payments > 0) throw new Error("Refusing cleanup: fixture residue booking has a payment record (payment boundary); manual inspection required");
    const n = await prisma.notification.deleteMany({ where: { resourceId: { in: bookingIds } } });
    summary.notifications = n.count;
    const d = await prisma.appointmentBooking.deleteMany({ where: { id: { in: bookingIds } } });
    summary.bookings = d.count;
  }
  const remaining = await prisma.appointmentBooking.count({ where: { serviceId: { in: serviceIds } } });
  if (remaining > 0) throw new Error("Refusing cleanup: fixture service still has bookings from other customers (not fixture-owned residue)");
  const ds = await prisma.appointmentService.deleteMany({ where: { id: { in: serviceIds } } });
  summary.services = ds.count;
  return summary;
}

function rulesSnapshot(rules) {
  return rules.map((r) => ({ dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isActive: r.isActive }));
}

async function setup() {
  const { prisma, identity } = await openPrisma();
  try {
    const users = await loadUsers(prisma);
    const profile = await prisma.appointmentProviderProfile.findUnique({ where: { userId: users.provider.id } });
    if (!profile) throw new Error("Refusing to run: provider synthetic account has no appointment provider profile (run the existing e2e seeder first)");
    if (!profile.isActive) throw new Error("Refusing to run: provider profile is not active");
    if (profile.timezone !== FIXTURE.timezone) throw new Error(`Refusing to run: provider profile timezone is '${profile.timezone}', expected '${FIXTURE.timezone}' for the deterministic fixture (collision)`);
    const otherProfile = await prisma.appointmentProviderProfile.findUnique({ where: { userId: users.otherProvider.id }, select: { id: true } });
    if (!otherProfile) throw new Error("Refusing to run: other-provider synthetic account lacks an appointment provider profile (run the existing e2e seeder first)");

    const testDate = dhakaDatePlusDays(FIXTURE.daysAhead);
    const testDateOnly = new Date(`${testDate}T00:00:00.000Z`);
    const overridesOnDate = await prisma.appointmentAvailabilityOverride.count({ where: { providerProfileId: profile.id, date: testDateOnly } });
    if (overridesOnDate > 0) throw new Error(`Refusing to run: provider already has an availability override on testDate ${testDate} (would change deterministic slots)`);
    const dayStart = new Date(testDateOnly.getTime() - 6 * 3600_000);
    const dayEnd = new Date(testDateOnly.getTime() + 24 * 3600_000);
    const blockedOverlap = await prisma.appointmentBlockedPeriod.count({ where: { providerProfileId: profile.id, startAt: { lt: dayEnd }, endAt: { gt: dayStart } } });
    if (blockedOverlap > 0) throw new Error(`Refusing to run: provider already has a blocked period overlapping testDate ${testDate} (would change deterministic slots)`);

    // Snapshot prior availability exactly (reuse original snapshot if a stale fixture run is still applied).
    let priorRules = null;
    let reusedPriorSnapshot = false;
    const currentRules = await prisma.appointmentAvailabilityRule.findMany({ where: { providerProfileId: profile.id }, orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] });
    const isCanonical = currentRules.length === 7 && currentRules.every((r, i) => r.dayOfWeek === i && r.startTime === "09:00" && r.endTime === "17:00" && r.isActive === true);
    if (isCanonical && fs.existsSync(manifestPath)) {
      try {
        const old = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        if (old && old.providerEmail === FIXTURE.providerEmail) { priorRules = old.priorRules ?? null; reusedPriorSnapshot = true; }
      } catch { /* fall through */ }
    }
    if (!reusedPriorSnapshot) priorRules = rulesSnapshot(currentRules);
    const priorOverrides = await prisma.appointmentAvailabilityOverride.count({ where: { providerProfileId: profile.id } });
    const priorBlocked = await prisma.appointmentBlockedPeriod.count({ where: { providerProfileId: profile.id } });

    const residueRemoved = await deleteFixtureResidue(prisma, users);

    const manifest = {
      ok: true,
      dbHost: identity.host,
      dbName: identity.db,
      customerEmail: users.customer.email,
      customerId: users.customer.id,
      providerEmail: users.provider.email,
      providerId: users.provider.id,
      providerProfileId: profile.id,
      providerProfileSlug: profile.slug,
      otherProviderEmail: users.otherProvider.email,
      otherProviderId: users.otherProvider.id,
      unrelatedEmail: users.unrelated.email,
      serviceTitle: FIXTURE.serviceTitle,
      serviceDescription: FIXTURE.serviceDescription,
      durationMin: FIXTURE.durationMin,
      priceMinor: FIXTURE.priceMinor,
      timezone: FIXTURE.timezone,
      testDate,
      deterministicRule: "weekly rules for all 7 days 09:00-17:00 Asia/Dhaka via provider availability UI; testDate = Dhaka today + 7 days",
      priorRules,
      reusedPriorSnapshot,
      priorOverridesCount: priorOverrides,
      priorBlockedCount: priorBlocked,
      residueRemoved,
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`FIXTURE_JSON:${JSON.stringify(manifest)}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyService(serviceId) {
  if (!serviceId) throw new Error("verify service requires a serviceId argument");
  const { prisma } = await openPrisma();
  try {
    const s = await prisma.appointmentService.findUnique({
      where: { id: serviceId },
      include: { providerUser: { select: { email: true } } },
    });
    if (!s) throw new Error(`Appointment service ${serviceId} not found in local DB`);
    const evidence = {
      ok: true,
      serviceId: s.id,
      title: s.title,
      slug: s.slug,
      status: s.status,
      durationMin: s.durationMin,
      priceMinor: s.priceMinor,
      providerEmail: s.providerUser.email,
      providerIsFixtureProvider: s.providerUser.email === FIXTURE.providerEmail,
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
    return evidence;
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyBooking(bookingId) {
  if (!bookingId) throw new Error("verify booking requires a bookingId argument");
  const { prisma } = await openPrisma();
  try {
    const b = await prisma.appointmentBooking.findUnique({
      where: { id: bookingId },
      include: {
        customer: { select: { email: true } },
        providerUser: { select: { email: true } },
        service: { select: { title: true } },
      },
    });
    if (!b) throw new Error(`Appointment booking ${bookingId} not found in local DB`);
    const paymentCount = await prisma.payment.count({ where: { appointmentBookingId: b.id } });
    const pairingCount = await prisma.appointmentBooking.count({ where: { customerId: b.customerId, providerUserId: b.providerUserId, serviceId: b.serviceId } });
    const evidence = {
      ok: true,
      bookingId: b.id,
      bookingNumber: b.bookingNumber,
      status: b.status,
      serviceTitle: b.service.title,
      customerEmail: b.customer.email,
      providerEmail: b.providerUser.email,
      customerIsFixtureCustomer: b.customer.email === FIXTURE.customerEmail,
      providerIsFixtureProvider: b.providerUser.email === FIXTURE.providerEmail,
      startAt: b.startAt.toISOString(),
      endAt: b.endAt.toISOString(),
      timezoneSnapshot: b.timezoneSnapshot,
      mode: b.mode,
      priceMinorSnapshot: b.priceMinorSnapshot,
      confirmedAt: b.confirmedAt ? b.confirmedAt.toISOString() : null,
      completedAt: b.completedAt ? b.completedAt.toISOString() : null,
      cancelledAt: b.cancelledAt ? b.cancelledAt.toISOString() : null,
      paymentCount,
      pairingBookingCount: pairingCount,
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
    const users = await loadUsers(prisma);
    const removed = await deleteFixtureResidue(prisma, users);

    // Restore prior availability rules exactly.
    const prior = manifest.priorRules ?? [];
    await prisma.$transaction(async (tx) => {
      await tx.appointmentAvailabilityRule.deleteMany({ where: { providerProfileId: manifest.providerProfileId } });
      if (prior.length > 0) {
        await tx.appointmentAvailabilityRule.createMany({
          data: prior.map((r) => ({ providerProfileId: manifest.providerProfileId, dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isActive: r.isActive ?? true })),
        });
      }
    });
    const after = await prisma.appointmentAvailabilityRule.findMany({ where: { providerProfileId: manifest.providerProfileId }, orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }] });
    const restoredMatches = JSON.stringify(rulesSnapshot(after)) === JSON.stringify([...prior].sort((a, b) => a.dayOfWeek - b.dayOfWeek || a.startTime.localeCompare(b.startTime)));
    if (!restoredMatches) throw new Error("Cleanup verification failed: restored availability rules do not match the pre-fixture snapshot");
    const overridesNow = await prisma.appointmentAvailabilityOverride.count({ where: { providerProfileId: manifest.providerProfileId } });
    const blockedNow = await prisma.appointmentBlockedPeriod.count({ where: { providerProfileId: manifest.providerProfileId } });
    if (overridesNow !== manifest.priorOverridesCount || blockedNow !== manifest.priorBlockedCount) {
      throw new Error("Cleanup verification failed: overrides/blocked periods changed during the fixture run");
    }
    const summary = {
      ok: true,
      removed,
      availabilityRestoredToPrior: true,
      priorRules: prior,
      remainingFixtureServices: await prisma.appointmentService.count({ where: { providerUserId: users.provider.id, title: FIXTURE.serviceTitle } }),
      remainingFixtureBookings: await prisma.appointmentBooking.count({ where: { providerUserId: users.provider.id, customerId: users.customer.id } }),
    };
    console.log(`CLEANUP_JSON:${JSON.stringify(summary)}`);
    return summary;
  } finally {
    await prisma.$disconnect();
  }
}

const mode = process.argv[2] || "setup";
if (mode === "setup") await setup();
else if (mode === "verify" && process.argv[3] === "service") await verifyService(process.argv[4]);
else if (mode === "verify" && process.argv[3] === "booking") await verifyBooking(process.argv[4]);
else if (mode === "cleanup") await cleanup();
else throw new Error(`Unknown mode/args: ${process.argv.slice(2).join(" ")} (expected setup|verify service <id>|verify booking <id>|cleanup)`);
