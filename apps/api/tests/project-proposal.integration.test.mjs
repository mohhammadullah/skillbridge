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
const schema = `phase10_projects_itest_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = new PrismaClient({ datasources: { db: { url: testUrl } } });

  const owner = await p.user.create({ data: { email: `po_${Date.now()}@test.local`, name: "Owner", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `pf_${Date.now()}@test.local`, name: "Freelancer", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `po2_${Date.now()}@test.local`, name: "Other", passwordHash: "hash", role: "FREELANCER" } });
  const category = await p.serviceCategory.create({ data: { name: "Web", slug: `web-${Date.now()}` } });

  const project = await p.project.create({ data: { ownerId: owner.id, title: "Build landing page", slug: `lp-${Date.now()}`, description: "Need a landing page built with clean code and tests.", categoryId: category.id, requiredSkills: ["nextjs","typescript"], budgetType: "FIXED", budgetMinCents: 5000, budgetMaxCents: 10000, currency: "BDT", status: "PUBLISHED", publishedAt: new Date() } });

  await test("proposal can be submitted and duplicate active proposal blocked", async () => {
    const proposal = await p.projectProposal.create({ data: { projectId: project.id, freelancerId: freelancer.id, coverLetter: "I can deliver this project with quality.", proposedAmountCents: 7000 } });
    assert.equal(proposal.status, "PENDING");
    await assert.rejects(() => p.projectProposal.create({ data: { projectId: project.id, freelancerId: freelancer.id, coverLetter: "Duplicate proposal should fail.", proposedAmountCents: 7000 } }));
  });

  await test("only one accepted proposal and contract/order created atomically", async () => {
    const p2 = await p.projectProposal.create({ data: { projectId: project.id, freelancerId: other.id, coverLetter: "Second freelancer proposal.", proposedAmountCents: 8000 } });
    // accept first proposal in transaction
    const first = await p.projectProposal.findFirst({ where: { projectId: project.id, freelancerId: freelancer.id } });
    await p.$transaction(async (tx) => {
      await tx.projectProposal.update({ where: { id: first.id }, data: { status: "ACCEPTED" } });
      await tx.projectProposal.updateMany({ where: { projectId: project.id, id: { not: first.id }, status: { in: ["PENDING","SHORTLISTED"] } }, data: { status: "REJECTED" } });
      await tx.project.update({ where: { id: project.id }, data: { status: "AWARDED" } });
      const contract = await tx.contract.create({ data: { contractNumber: `CTR-${Date.now()}`, proposalId: first.id, customerId: owner.id, freelancerId: freelancer.id, createdById: owner.id, title: "Project contract", description: "Desc", scope: "Scope", deliverables: ["Deliver"], totalAmountCents: 7000, currency: "BDT", startAt: new Date(), dueAt: new Date(Date.now()+86400000), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms", status: "PENDING_ACCEPTANCE", sentAt: new Date() } });
      await tx.order.create({ data: { orderNumber: `ORD-${Date.now()}`, contractId: contract.id, customerId: owner.id, freelancerId: freelancer.id, status: "CREATED" } });
    });

    const acceptedCount = await p.projectProposal.count({ where: { projectId: project.id, status: "ACCEPTED" } });
    const rejected = await p.projectProposal.findUnique({ where: { id: p2.id } });
    const contract = await p.contract.findFirst({ where: { proposalId: first.id } });
    const order = await p.order.findFirst({ where: { contractId: contract.id } });
    assert.equal(acceptedCount, 1);
    assert.equal(rejected.status, "REJECTED");
    assert.ok(contract);
    assert.ok(order);
    assert.equal(order.customerId, owner.id);
    assert.equal(order.freelancerId, freelancer.id);
  });

  await test("contract source constraint prevents invalid source combos", async () => {
    // cannot create contract with no source
    await assert.rejects(() => p.contract.create({ data: { contractNumber: `CTR-BAD-${Date.now()}`, customerId: owner.id, freelancerId: freelancer.id, createdById: owner.id, title: "Bad", description: "Desc", scope: "Scope", deliverables: ["x"], totalAmountCents: 1, currency: "BDT", startAt: new Date(), dueAt: new Date(Date.now()+86400000), revisionLimit: 1, cancellationPolicy: "Policy", termsSnapshot: "Terms", status: "DRAFT" } }));
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
