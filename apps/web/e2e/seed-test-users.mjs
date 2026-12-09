/* eslint-env node */
/* global process, console */
import fs from "node:fs";
import path from "node:path";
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

const repoRoot = path.resolve(process.cwd());
loadEnv(path.resolve(repoRoot, "prisma/.env"));
const dbUrl = process.env.DATABASE_URL;
if (!dbUrl) throw new Error("DATABASE_URL required");
if (!/localhost|127\.0\.0\.1/.test(dbUrl)) throw new Error("Refusing to seed non-local DB");

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve(repoRoot, "prisma")] }));
const argon2 = require(require.resolve("argon2", { paths: [path.resolve(repoRoot, "apps/api")] }));

const password = process.env.E2E_TEST_PASSWORD || "E2e!SkillBridge123";
const hash = await argon2.hash(password);
const prisma = new PrismaClient({ datasources: { db: { url: dbUrl } } });

async function upsertUser(email, name, role) {
  return prisma.user.upsert({
    where: { email },
    update: { name, role, passwordHash: hash },
    create: { email, name, role, passwordHash: hash },
    select: { id: true, email: true, role: true },
  });
}

const customer = await upsertUser("e2e-customer@skillbridge.test", "E2E Customer", "CUSTOMER");
const freelancer = await upsertUser("e2e-freelancer@skillbridge.test", "E2E Freelancer", "FREELANCER");
const sellerFreelancer = await upsertUser("e2e-seller@skillbridge.test", "E2E Seller Freelancer", "FREELANCER");
const providerFreelancer = await upsertUser("e2e-provider@skillbridge.test", "E2E Provider Freelancer", "FREELANCER");
const bothFreelancer = await upsertUser("e2e-both@skillbridge.test", "E2E Both Freelancer", "FREELANCER");
const admin = await upsertUser("e2e-admin@skillbridge.test", "E2E Admin", "ADMIN");

await prisma.sellerProfile.upsert({
  where: { userId: sellerFreelancer.id },
  update: { displayName: "E2E Seller", slug: "e2e-seller" },
  create: { userId: sellerFreelancer.id, displayName: "E2E Seller", slug: "e2e-seller" },
});
await prisma.sellerProfile.upsert({
  where: { userId: bothFreelancer.id },
  update: { displayName: "E2E Both Seller", slug: "e2e-both-seller" },
  create: { userId: bothFreelancer.id, displayName: "E2E Both Seller", slug: "e2e-both-seller" },
});
await prisma.appointmentProviderProfile.upsert({
  where: { userId: providerFreelancer.id },
  update: { displayName: "E2E Provider", slug: "e2e-provider", timezone: "Asia/Dhaka" },
  create: { userId: providerFreelancer.id, displayName: "E2E Provider", slug: "e2e-provider", timezone: "Asia/Dhaka" },
});
await prisma.appointmentProviderProfile.upsert({
  where: { userId: bothFreelancer.id },
  update: { displayName: "E2E Both Provider", slug: "e2e-both-provider", timezone: "Asia/Dhaka" },
  create: { userId: bothFreelancer.id, displayName: "E2E Both Provider", slug: "e2e-both-provider", timezone: "Asia/Dhaka" },
});

console.log(JSON.stringify({ ok: true, users: [customer.email, freelancer.email, sellerFreelancer.email, providerFreelancer.email, bothFreelancer.email, admin.email] }));
await prisma.$disconnect();
