/* eslint-env node */
/* global process, console, URL */
/**
 * Deterministic local-only fixture for the Phase 15A.3 project/proposal/contract browser E2E.
 *
 * Modes:
 *   node project-contract-fixture.mjs setup                 -> verify prerequisites, clean prior fixture residue
 *   node project-contract-fixture.mjs verify projects       -> fixture project count for the customer (read-only)
 *   node project-contract-fixture.mjs verify project <id>   -> project evidence (read-only)
 *   node project-contract-fixture.mjs verify proposal <id>  -> proposal evidence (read-only)
 *   node project-contract-fixture.mjs verify contract <id>  -> contract (+order) evidence (read-only)
 *   node project-contract-fixture.mjs cleanup               -> delete only fixture-owned residue
 *
 * Safety: same strict local gate as booking-fixture.mjs — DATABASE_URL must parse
 * to localhost/127.0.0.1/::1 and current_database() must match. Project, proposal,
 * and contract are created through the real UI/API by the spec (proposal acceptance
 * creates the contract server-side); this helper only cleans residue from prior
 * aborted fixture runs and refuses if a residue order has a payment record.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(scriptDir, "..", "..", "..");
const manifestPath = path.join(scriptDir, ".project-contract-fixture-manifest.json");

const FIXTURE = {
  customerEmail: "e2e-customer@skillbridge.test",
  freelancerEmail: "e2e-freelancer@skillbridge.test",
  otherFreelancerEmail: "e2e-seller@skillbridge.test",
  unrelatedEmail: "e2e-provider@skillbridge.test",
  projectTitle: "E2E Project Proposal Contract",
  projectDescription: "Deterministic synthetic project for the Phase 15A.3 project proposal contract browser E2E verification.",
  requiredSkills: ["React", "Node.js"],
  budgetMinCents: 500000,
  budgetMaxCents: 1000000,
  proposedAmountCents: 750000,
  proposedDurationDays: 14,
  coverLetter: "Deterministic synthetic proposal cover letter for Phase 15A.3 browser verification of the project proposal contract lifecycle.",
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
    ["freelancer", FIXTURE.freelancerEmail, "FREELANCER"],
    ["otherFreelancer", FIXTURE.otherFreelancerEmail, "FREELANCER"],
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
  const projects = await prisma.project.findMany({
    where: { ownerId: users.customer.id, title: FIXTURE.projectTitle },
    select: { id: true },
  });
  const projectIds = projects.map((p) => p.id);
  const summary = { projects: 0, proposals: 0, contracts: 0, orders: 0, notifications: 0 };
  if (projectIds.length === 0) return summary;

  const proposals = await prisma.projectProposal.findMany({ where: { projectId: { in: projectIds } }, select: { id: true } });
  const proposalIds = proposals.map((p) => p.id);
  summary.proposals = proposalIds.length;
  const contracts = proposalIds.length
    ? await prisma.contract.findMany({ where: { proposalId: { in: proposalIds } }, select: { id: true } })
    : [];
  const contractIds = contracts.map((c) => c.id);
  summary.contracts = contractIds.length;
  const orders = contractIds.length
    ? await prisma.order.findMany({ where: { contractId: { in: contractIds } }, select: { id: true } })
    : [];
  const orderIds = orders.map((o) => o.id);

  if (orderIds.length > 0) {
    const payments = await prisma.payment.count({ where: { orderId: { in: orderIds } } });
    if (payments > 0) throw new Error("Refusing cleanup: fixture residue order has a payment record (payment boundary); manual inspection required");
  }
  const resourceIds = [...projectIds, ...proposalIds, ...contractIds];
  if (resourceIds.length > 0) {
    const n = await prisma.notification.deleteMany({ where: { resourceId: { in: resourceIds } } });
    summary.notifications = n.count;
  }
  if (orderIds.length > 0) {
    // Conversation + OrderActivity cascade from Order deletes.
    const d = await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    summary.orders = d.count;
  }
  if (contractIds.length > 0) {
    await prisma.contract.deleteMany({ where: { id: { in: contractIds } } });
  }
  // Proposals cascade with the project delete.
  const dp = await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  summary.projects = dp.count;
  return summary;
}

async function setup() {
  const { prisma, identity } = await openPrisma();
  try {
    const users = await loadUsers(prisma);
    const slugCollision = await prisma.project.findFirst({
      where: { slug: { startsWith: "e2e-project-proposal-contract" }, ownerId: { not: users.customer.id } },
      select: { id: true, slug: true },
    });
    if (slugCollision) throw new Error("Refusing to run: fixture project slug exists under a different owner (collision with existing record)");
    const residueRemoved = await deleteFixtureResidue(prisma, users);
    const manifest = {
      ok: true,
      dbHost: identity.host,
      dbName: identity.db,
      customerEmail: users.customer.email,
      customerId: users.customer.id,
      freelancerEmail: users.freelancer.email,
      freelancerId: users.freelancer.id,
      otherFreelancerEmail: users.otherFreelancer.email,
      otherFreelancerId: users.otherFreelancer.id,
      unrelatedEmail: users.unrelated.email,
      unrelatedId: users.unrelated.id,
      projectTitle: FIXTURE.projectTitle,
      projectDescription: FIXTURE.projectDescription,
      requiredSkills: FIXTURE.requiredSkills,
      budgetMinCents: FIXTURE.budgetMinCents,
      budgetMaxCents: FIXTURE.budgetMaxCents,
      proposedAmountCents: FIXTURE.proposedAmountCents,
      proposedDurationDays: FIXTURE.proposedDurationDays,
      coverLetter: FIXTURE.coverLetter,
      baselineFixtureProjects: await prisma.project.count({ where: { ownerId: users.customer.id, title: FIXTURE.projectTitle } }),
      residueRemoved,
    };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
    console.log(`FIXTURE_JSON:${JSON.stringify(manifest)}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyProjects() {
  const { prisma } = await openPrisma();
  try {
    const customer = await prisma.user.findUnique({ where: { email: FIXTURE.customerEmail }, select: { id: true } });
    const evidence = {
      ok: true,
      fixtureProjectCount: await prisma.project.count({ where: { ownerId: customer.id, title: FIXTURE.projectTitle } }),
      customerProjectTotal: await prisma.project.count({ where: { ownerId: customer.id } }),
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyProject(projectId) {
  if (!projectId) throw new Error("verify project requires a projectId argument");
  const { prisma } = await openPrisma();
  try {
    const p = await prisma.project.findUnique({
      where: { id: projectId },
      include: { owner: { select: { email: true } }, _count: { select: { proposals: true } } },
    });
    if (!p) throw new Error(`Project ${projectId} not found in local DB`);
    const evidence = {
      ok: true,
      projectId: p.id,
      title: p.title,
      slug: p.slug,
      status: p.status,
      visibility: p.visibility,
      ownerEmail: p.owner.email,
      ownerIsFixtureCustomer: p.owner.email === FIXTURE.customerEmail,
      publishedAt: p.publishedAt ? p.publishedAt.toISOString() : null,
      awardedAt: p.awardedAt ? p.awardedAt.toISOString() : null,
      budgetMinCents: p.budgetMinCents,
      budgetMaxCents: p.budgetMaxCents,
      proposalCount: p._count.proposals,
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
    return evidence;
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyProposal(proposalId) {
  if (!proposalId) throw new Error("verify proposal requires a proposalId argument");
  const { prisma } = await openPrisma();
  try {
    const pr = await prisma.projectProposal.findUnique({
      where: { id: proposalId },
      include: { freelancer: { select: { email: true } }, project: { select: { status: true, title: true } } },
    });
    if (!pr) throw new Error(`Proposal ${proposalId} not found in local DB`);
    const evidence = {
      ok: true,
      proposalId: pr.id,
      status: pr.status,
      projectTitle: pr.project.title,
      projectStatus: pr.project.status,
      freelancerEmail: pr.freelancer.email,
      freelancerIsFixtureFreelancer: pr.freelancer.email === FIXTURE.freelancerEmail,
      proposedAmountCents: pr.proposedAmountCents,
      proposedDurationDays: pr.proposedDurationDays,
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
    return evidence;
  } finally {
    await prisma.$disconnect();
  }
}

async function verifyContract(contractId) {
  if (!contractId) throw new Error("verify contract requires a contractId argument");
  const { prisma } = await openPrisma();
  try {
    const c = await prisma.contract.findUnique({
      where: { id: contractId },
      include: {
        customer: { select: { email: true } },
        freelancer: { select: { email: true } },
        order: { select: { id: true, orderNumber: true, status: true } },
      },
    });
    if (!c) throw new Error(`Contract ${contractId} not found in local DB`);
    const paymentCount = c.order ? await prisma.payment.count({ where: { orderId: c.order.id } }) : 0;
    const evidence = {
      ok: true,
      contractId: c.id,
      contractNumber: c.contractNumber,
      title: c.title,
      status: c.status,
      proposalId: c.proposalId,
      bookingId: c.bookingId,
      customerEmail: c.customer.email,
      freelancerEmail: c.freelancer.email,
      customerIsFixtureCustomer: c.customer.email === FIXTURE.customerEmail,
      freelancerIsFixtureFreelancer: c.freelancer.email === FIXTURE.freelancerEmail,
      totalAmountCents: c.totalAmountCents,
      currency: c.currency,
      sentAt: c.sentAt ? c.sentAt.toISOString() : null,
      customerAcceptedAt: c.customerAcceptedAt ? c.customerAcceptedAt.toISOString() : null,
      freelancerAcceptedAt: c.freelancerAcceptedAt ? c.freelancerAcceptedAt.toISOString() : null,
      activatedAt: c.activatedAt ? c.activatedAt.toISOString() : null,
      orderId: c.order?.id ?? null,
      orderNumber: c.order?.orderNumber ?? null,
      orderStatus: c.order?.status ?? null,
      paymentCount,
    };
    console.log(`VERIFY_JSON:${JSON.stringify(evidence)}`);
    return evidence;
  } finally {
    await prisma.$disconnect();
  }
}

async function cleanup() {
  if (!fs.existsSync(manifestPath)) throw new Error("No fixture manifest found; nothing to clean up (refusing blind cleanup)");
  const { prisma } = await openPrisma();
  try {
    const users = await loadUsers(prisma);
    const removed = await deleteFixtureResidue(prisma, users);
    const summary = {
      ok: true,
      removed,
      remainingFixtureProjects: await prisma.project.count({ where: { ownerId: users.customer.id, title: FIXTURE.projectTitle } }),
      customerProjectsNow: await prisma.project.count({ where: { ownerId: users.customer.id } }),
      customerContractsNow: await prisma.contract.count({ where: { customerId: users.customer.id } }),
      freelancerContractsNow: await prisma.contract.count({ where: { freelancerId: users.freelancer.id } }),
    };
    if (summary.remainingFixtureProjects !== 0) throw new Error("Cleanup verification failed: fixture projects remain");
    console.log(`CLEANUP_JSON:${JSON.stringify(summary)}`);
    return summary;
  } finally {
    await prisma.$disconnect();
  }
}

const mode = process.argv[2] || "setup";
if (mode === "setup") await setup();
else if (mode === "verify" && process.argv[3] === "projects") await verifyProjects();
else if (mode === "verify" && process.argv[3] === "project") await verifyProject(process.argv[4]);
else if (mode === "verify" && process.argv[3] === "proposal") await verifyProposal(process.argv[4]);
else if (mode === "verify" && process.argv[3] === "contract") await verifyContract(process.argv[4]);
else if (mode === "cleanup") await cleanup();
else throw new Error(`Unknown mode/args: ${process.argv.slice(2).join(" ")} (expected setup|verify projects|verify project <id>|verify proposal <id>|verify contract <id>|cleanup)`);
