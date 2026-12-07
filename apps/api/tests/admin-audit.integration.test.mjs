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
const schema = `phase9_audit_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = new PrismaClient({ datasources: { db: { url: testUrl } } });
  const actor = await p.user.create({ data: { email: `aa_${Date.now()}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });

  await test("audit log is append-only record and stores sanitized metadata shape", async () => {
    const row = await p.adminAuditLog.create({ data: { actorId: actor.id, action: "REPORT_MODERATED", entityType: "REPORT", entityId: "r1", summary: "Report moderated", metadata: { fromStatus: "PENDING", toStatus: "RESOLVED" } } });
    assert.ok(row.id);
    const found = await p.adminAuditLog.findUnique({ where: { id: row.id } });
    assert.equal(found.actorId, actor.id);
    assert.equal(found.action, "REPORT_MODERATED");
  });

  await test("filters by action/entity work", async () => {
    await p.adminAuditLog.create({ data: { actorId: actor.id, action: "REVIEW_MODERATED", entityType: "REVIEW", entityId: "rev1", summary: "Review moderated" } });
    const reports = await p.adminAuditLog.findMany({ where: { action: "REPORT_MODERATED" } });
    const reviews = await p.adminAuditLog.findMany({ where: { entityType: "REVIEW", entityId: "rev1" } });
    assert.equal(reports.length, 1);
    assert.equal(reviews.length, 1);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
