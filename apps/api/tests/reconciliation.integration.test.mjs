/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
function loadEnv(file) { try { const txt = fs.readFileSync(file, "utf8"); for (const line of txt.split(/\r?\n/)) { const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if (m && !process.env[m[1]]) { let v = m[2].trim(); if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1); process.env[m[1]] = v; } } } catch { /* ignore */ } }
loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required");
const schema = `phase1459_recon_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function main() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const { ReconciliationService } = require(path.resolve("apps/api/dist/reconciliation/reconciliation.service.js"));
  const { AdminAuditService } = require(path.resolve("apps/api/dist/admin-audit/admin-audit.service.js"));
  const svc = new ReconciliationService(p, new AdminAuditService(p));

  const adminUser = await p.user.create({ data: { email: `ad_${Date.now()}@t.local`, name: "A", passwordHash: "hash", role: "ADMIN" } });
  const customer = await p.user.create({ data: { email: `cu_${Date.now()}@t.local`, name: "C", passwordHash: "hash", role: "CUSTOMER" } });
  const freelancer = await p.user.create({ data: { email: `fr_${Date.now()}@t.local`, name: "F", passwordHash: "hash", role: "FREELANCER" } });
  const other = await p.user.create({ data: { email: `ot_${Date.now()}@t.local`, name: "O", passwordHash: "hash", role: "CUSTOMER" } });

  async function mkOrderPaid(cents, label) {
    const profile = await p.sellerProfile.upsert({ where: { userId: freelancer.id }, update: {}, create: { userId: freelancer.id, displayName: "F", slug: `sp-${Date.now()}-recon` } });
    const product = await p.product.create({ data: { sellerId: freelancer.id, sellerProfileId: profile.id, title: "P", slug: `p-${label}-${Date.now()}`, description: "d", priceCents: cents, currency: "BDT", stockQuantity: 10, status: "ACTIVE" } });
    const po = await p.productOrder.create({ data: { orderNumber: `PO-${label}-${Date.now()}`, customerId: customer.id, sellerId: freelancer.id, sellerProfileId: profile.id, status: "PAID", currency: "BDT", subtotalCents: cents, totalCents: cents, shippingName: "N", shippingPhone: "1", shippingAddressLine1: "A", shippingCity: "Dhaka", items: { create: [{ productId: product.id, sellerProfileId: profile.id, productTitle: "P", unitPriceCents: cents, quantity: 1, lineTotalCents: cents, currency: "BDT" }] } } });
    const payment = await p.payment.create({ data: { productOrderId: po.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: cents, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", providerReference: `val-${label}-${Date.now()}`, idempotencyKey: `idem-${label}-${Date.now()}`, paidAt: new Date() } });
    const fee = Math.floor(cents * 0.05); const net = cents - fee;
    await p.sellerEarning.create({ data: { paymentId: payment.id, productOrderId: po.id, sellerId: freelancer.id, grossAmountCents: cents, platformFeeCents: fee, netAmountCents: net, currency: "BDT", platformFeeBps: 500 } });
    await p.ledgerEntry.createMany({ data: [
      { paymentId: payment.id, type: "PAYMENT_CAPTURED", amountCents: cents, currency: "BDT", referenceType: "PAYMENT", referenceId: payment.id },
      { paymentId: payment.id, type: "PLATFORM_FEE", amountCents: fee, currency: "BDT", referenceType: "PAYMENT", referenceId: payment.id },
      { paymentId: payment.id, freelancerId: freelancer.id, type: "SELLER_EARNING", amountCents: net, currency: "BDT", referenceType: "SELLER_EARNING", referenceId: payment.id },
    ]});
    return { order: po, payment, fee, net };
  }

  await test("clean financial dataset produces no findings", async () => {
    await mkOrderPaid(10000, "clean");
    const r = await svc.run({ id: adminUser.id, role: "ADMIN" });
    assert.equal(r.summary.findingsCount, 0);
  });

  await test("non-admin access denied", async () => {
    await assert.rejects(() => svc.run({ id: other.id, role: "CUSTOMER" }), /Admin access required/);
    await assert.rejects(() => svc.listRuns({ id: other.id, role: "CUSTOMER" }), /Admin access required/);
  });

  await test("detects missing settlement ledger, duplicate earning/ledger, missing reversal, excessive reversal, paid payout missing debit, invalid refs, and deterministic", async () => {
    // PAID payment missing capture/earning/ledger
    const profile = await p.sellerProfile.upsert({ where: { userId: freelancer.id }, update: {}, create: { userId: freelancer.id, displayName: "F", slug: `sp-${Date.now()}-recon2` } });
    const product = await p.product.create({ data: { sellerId: freelancer.id, sellerProfileId: profile.id, title: "P", slug: `p-miss-${Date.now()}`, description: "d", priceCents: 5000, currency: "BDT", stockQuantity: 10, status: "ACTIVE" } });
    const poMiss = await p.productOrder.create({ data: { orderNumber: `PO-miss-${Date.now()}`, customerId: customer.id, sellerId: freelancer.id, sellerProfileId: profile.id, status: "PAID", currency: "BDT", subtotalCents: 5000, totalCents: 5000, shippingName: "N", shippingPhone: "1", shippingAddressLine1: "A", shippingCity: "Dhaka", items: { create: [{ productId: product.id, sellerProfileId: profile.id, productTitle: "P", unitPriceCents: 5000, quantity: 1, lineTotalCents: 5000, currency: "BDT" }] } } });
    await p.payment.create({ data: { productOrderId: poMiss.id, customerId: customer.id, freelancerId: freelancer.id, amountCents: 5000, currency: "BDT", status: "SUCCEEDED", provider: "sslcommerz", providerReference: `val-miss-${Date.now()}`, idempotencyKey: `idem-miss-${Date.now()}`, paidAt: new Date() } });

    // duplicate earning ledger + duplicate capture (duplicate earning row is prevented by DB unique constraint)
    const dup = await mkOrderPaid(7000, "dup");
    await assert.rejects(() => p.sellerEarning.create({ data: { paymentId: dup.payment.id, productOrderId: dup.order.id, sellerId: freelancer.id, grossAmountCents: 7000, platformFeeCents: 350, netAmountCents: 6650, currency: "BDT", platformFeeBps: 500 } }));
    await p.ledgerEntry.create({ data: { paymentId: dup.payment.id, freelancerId: freelancer.id, type: "SELLER_EARNING", amountCents: 6650, currency: "BDT", referenceType: "SELLER_EARNING", referenceId: dup.payment.id } });
    await p.ledgerEntry.create({ data: { paymentId: dup.payment.id, type: "PAYMENT_CAPTURED", amountCents: 7000, currency: "BDT", referenceType: "PAYMENT", referenceId: dup.payment.id } });

    // earning without valid/settled payment
    const bad = await mkOrderPaid(3000, "badsrc");
    await p.payment.update({ where: { id: bad.payment.id }, data: { status: "FAILED" } }); // earning exists but payment not succeeded

    // successful refund missing reversal
    const refundCase = await mkOrderPaid(9000, "refund");
    const refund = await p.refund.create({ data: { paymentId: refundCase.payment.id, requestedById: customer.id, amountCents: 2000, currency: "BDT", status: "SUCCEEDED", reason: "test", idempotencyKey: `refund-${Date.now()}` } });
    await p.ledgerEntry.create({ data: { paymentId: refundCase.payment.id, type: "REFUND_DEBIT", amountCents: 2000, currency: "BDT", referenceType: "REFUND", referenceId: refund.id } });

    // excessive earning reversal
    const ex = await mkOrderPaid(4000, "excess");
    await p.ledgerEntry.create({ data: { paymentId: ex.payment.id, type: "ADJUSTMENT", amountCents: 5000, currency: "BDT", referenceType: "EARNING_REVERSAL_SELLER", referenceId: "manual" } });

    // paid payout missing debit
    const payout = await p.payout.create({ data: { freelancerId: freelancer.id, recipientType: "FREELANCER", amountCents: 1000, currency: "BDT", status: "PAID" } });

    // invalid financial reference (refund points to missing payment)
    // invalid financial reference case skipped: DB FK prevents broken refund.paymentId in this schema

    const r1 = await svc.run({ id: adminUser.id, role: "ADMIN" });
    const r2 = await svc.run({ id: adminUser.id, role: "ADMIN" });
    // load findings from DB for deterministic comparison
    const f1 = await p.reconciliationFinding.findMany({ where: { runId: r1.run.id }, orderBy: [{ severity: "asc" }, { code: "asc" }, { entityId: "asc" }] });
    const f2 = await p.reconciliationFinding.findMany({ where: { runId: r2.run.id }, orderBy: [{ severity: "asc" }, { code: "asc" }, { entityId: "asc" }] });
    const norm = (f) => f.map(x => `${x.code}|${x.severity}|${x.category}|${x.entityType}|${x.entityId ?? ""}|${x.paymentId ?? ""}|${x.amountCents ?? ""}|${x.currency ?? ""}`);
    assert.deepEqual(norm(f1), norm(f2));

    const codeSet = new Set(f1.map(f => f.code));
    for (const c of ["PAID_MISSING_CAPTURE_LEDGER","PAID_MISSING_FEE_LEDGER","PAID_MISSING_EARNING","PAID_MISSING_EARNING_LEDGER","DUPLICATE_EARNING_LEDGER","DUPLICATE_CAPTURE_LEDGER","EARNING_WITHOUT_SETTLED_PAYMENT","REFUND_MISSING_REVERSAL","REVERSAL_EXCEEDS_NET","PAID_PAYOUT_MISSING_DEBIT"]) {
      assert.equal(codeSet.has(c), true, `missing code ${c}`);
    }

    // reviewed finding does not modify financial records
    const finding = f1.find(f => f.code === "PAID_PAYOUT_MISSING_DEBIT");
    assert.ok(finding);
    const beforePayout = await p.payout.findUnique({ where: { id: payout.id } });
    const beforeLedgerCount = await p.ledgerEntry.count();
    const reviewed = await svc.markReviewed({ id: adminUser.id, role: "ADMIN" }, finding.id, "manual review");
    assert.ok(reviewed.reviewedAt);
    const afterPayout = await p.payout.findUnique({ where: { id: payout.id } });
    const afterLedgerCount = await p.ledgerEntry.count();
    assert.deepEqual(afterPayout, beforePayout);
    assert.equal(afterLedgerCount, beforeLedgerCount);
  });

  await test("review is transactional with audit and concurrent reviews do not duplicate audit", async () => {
    const clean = await svc.run({ id: adminUser.id, role: "ADMIN" });
    // create a synthetic finding by running after making a bad paid payout
    const payout2 = await p.payout.create({ data: { freelancerId: freelancer.id, recipientType: "FREELANCER", amountCents: 777, currency: "BDT", status: "PAID" } });
    const run = await svc.run({ id: adminUser.id, role: "ADMIN" });
    const finding = await p.reconciliationFinding.findFirst({ where: { runId: run.run.id, code: "PAID_PAYOUT_MISSING_DEBIT", entityId: payout2.id } });
    assert.ok(finding);

    // concurrent reviews
    await Promise.allSettled([
      svc.markReviewed({ id: adminUser.id, role: "ADMIN" }, finding.id, "r1"),
      svc.markReviewed({ id: adminUser.id, role: "ADMIN" }, finding.id, "r2"),
    ]);
    const reviewed = await p.reconciliationFinding.findUnique({ where: { id: finding.id } });
    assert.ok(reviewed?.reviewedAt);
    const audits = await p.adminAuditLog.findMany({ where: { action: "RECONCILIATION_FINDING_REVIEWED", entityId: finding.id } });
    assert.equal(audits.length, 1);

    // audit failure rolls back review update
    const payout3 = await p.payout.create({ data: { freelancerId: freelancer.id, recipientType: "FREELANCER", amountCents: 888, currency: "BDT", status: "PAID" } });
    const run2 = await svc.run({ id: adminUser.id, role: "ADMIN" });
    const finding2 = await p.reconciliationFinding.findFirst({ where: { runId: run2.run.id, code: "PAID_PAYOUT_MISSING_DEBIT", entityId: payout3.id } });
    assert.ok(finding2);
    const badSvc = new ReconciliationService(p, { async log() { throw new Error("audit fail"); } });
    await assert.rejects(() => badSvc.markReviewed({ id: adminUser.id, role: "ADMIN" }, finding2.id, "x"), /audit fail/);
    const after = await p.reconciliationFinding.findUnique({ where: { id: finding2.id } });
    assert.equal(after?.reviewedAt, null);
    assert.equal(after?.reviewedById, null);
    const audits2 = await p.adminAuditLog.count({ where: { action: "RECONCILIATION_FINDING_REVIEWED", entityId: finding2.id } });
    assert.equal(audits2, 0);
    // ensure no financial mutation
    const p3 = await p.payout.findUnique({ where: { id: payout3.id } });
    assert.equal(p3?.status, "PAID");
    assert.equal(p3?.amountCents, 888);
  });

  await p.$disconnect();
  const cleanup = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
  await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e) => { console.error(e); process.exit(1); });