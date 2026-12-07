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
const schema = `phase9_verify_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = new PrismaClient({ datasources: { db: { url: testUrl } } });
  const applicant = await p.user.create({ data: { email: `pv_${Date.now()}@test.local`, name: "Prov", passwordHash: "hash", role: "FREELANCER" } });
  const adminUser = await p.user.create({ data: { email: `pva_${Date.now()}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });

  await test("submit and duplicate active prevention", async () => {
    const v = await p.providerVerification.create({ data: { applicantId: applicant.id, type: "FREELANCER", status: "PENDING", fullName: "Prov Name", bio: "Bio long enough for verification", experienceSummary: "Experience summary", skills: ["js"], serviceCategories: ["web"] } });
    assert.equal(v.status, "PENDING");
    await assert.rejects(() => p.providerVerification.create({ data: { applicantId: applicant.id, type: "FREELANCER", status: "PENDING", fullName: "Prov Name", bio: "Bio long enough for verification", experienceSummary: "Experience summary", skills: ["js"], serviceCategories: ["web"] } }));
  });

  await test("approve makes public verified status true; rejected not verified", async () => {
    const pending = await p.providerVerification.findFirst({ where: { applicantId: applicant.id, status: "PENDING" } });
    await p.providerVerification.update({ where: { id: pending.id }, data: { status: "APPROVED", reviewedById: adminUser.id, reviewedAt: new Date(), adminNote: "ok" } });
    const approved = await p.providerVerification.findFirst({ where: { applicantId: applicant.id, status: "APPROVED" } });
    assert.ok(approved);
    // rejected app should not create verified status
    const other = await p.user.create({ data: { email: `pv2_${Date.now()}@test.local`, name: "Prov2", passwordHash: "hash", role: "FREELANCER" } });
    const rej = await p.providerVerification.create({ data: { applicantId: other.id, type: "FREELANCER", status: "REJECTED", fullName: "Prov2", bio: "Bio long enough for verification", experienceSummary: "Experience summary", skills: ["x"], serviceCategories: ["y"], rejectionReason: "no" } });
    const approvedOther = await p.providerVerification.findFirst({ where: { applicantId: other.id, status: "APPROVED" } });
    assert.equal(approvedOther, null);
    assert.equal(rej.status, "REJECTED");
  });

  await test("resubmission after rejection is allowed as history row", async () => {
    const other = await p.user.findFirst({ where: { email: { contains: "pv2_" } } });
    const next = await p.providerVerification.create({ data: { applicantId: other.id, type: "FREELANCER", status: "PENDING", fullName: "Prov2", bio: "Updated bio long enough", experienceSummary: "Experience summary", skills: ["x"], serviceCategories: ["y"] } });
    assert.equal(next.status, "PENDING");
    const count = await p.providerVerification.count({ where: { applicantId: other.id } });
    assert.equal(count, 2);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
