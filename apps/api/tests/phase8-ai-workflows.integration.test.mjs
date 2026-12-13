/* eslint-env node */
/* global process, console, Buffer, fetch */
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
  } catch { /* ignore */ }
}

loadEnv(path.resolve("prisma/.env"));
const baseUrl = process.env.DATABASE_URL;
if (!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema = `phase8_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";
delete process.env.AI_ENABLED;
delete process.env.OPENAI_API_KEY;
process.env.AI_PROVIDER = "mock";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const stamp = Date.now();
  const adminUser = await p.user.create({ data: { email: `p8admin_${stamp}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
  const cust = await p.user.create({ data: { email: `p8cust_${stamp}@test.local`, name: "Cust", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p8custb_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p8free_${stamp}@test.local`, name: "Free", passwordHash: "hash", role: "FREELANCER" } });
  const category = await p.serviceCategory.create({ data: { name: "Photography", slug: `photography-${stamp}` } });
  const slugBase = category.slug;
  const mkService = async (title, priceCents, city) => p.service.create({
    data: { title, slug: `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${stamp}`, description: "Description long enough for phase eight", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents, currency: "BDT", deliveryTimeDays: 2, locationCity: city },
  });
  const anchor = await mkService("Anchor Shoot", 500000, "Dhaka");
  const sPublic = await mkService("Public Shoot", 1000000, "Dhaka");
  const sPricey = await mkService("Pricey Shoot", 9000000, "Dhaka");
  return { p, adminUser, cust, custB, freeA, category, slugBase, anchor, sPublic, sPricey };
}

function b64url(obj) { return Buffer.from(JSON.stringify(obj)).toString("base64url"); }
function tokenFor(user) {
  const crypto = require("node:crypto");
  const header = b64url({ alg: "HS256", typ: "JWT" });
  const payload = b64url({ sub: user.id, email: user.email, role: user.role, typ: "access", iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 900 });
  const data = header + "." + payload;
  const sig = crypto.createHmac("sha256", process.env.JWT_ACCESS_SECRET).update(data).digest("base64url");
  return data + "." + sig;
}

async function req(base, method, route, { token, body } = {}) {
  const res = await fetch(`${base}${route}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data };
}

async function main() {
  const seed = await bootstrapDb();
  const { p, adminUser, cust, custB, anchor, sPublic, slugBase } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const adminTok = tokenFor(adminUser);
  const custTok = tokenFor(cust);
  const custBTok = tokenFor(custB);

  const setAi = (enabled, extra = {}) => {
    if (enabled) process.env.AI_ENABLED = "true"; else delete process.env.AI_ENABLED;
    process.env.AI_PROVIDER = extra.provider ?? "mock";
    if (extra.key === null) delete process.env.OPENAI_API_KEY; else if (extra.key) process.env.OPENAI_API_KEY = extra.key;
    if (extra.dailyLimit) process.env.AI_RATE_LIMIT_PER_USER_DAY = String(extra.dailyLimit); else delete process.env.AI_RATE_LIMIT_PER_USER_DAY;
  };

  try {
    await test("AI-01: status requires auth and reports disabled by default without secrets", async () => {
      setAi(false);
      const unauth = await req(base, "GET", "/api/ai/status");
      assert.equal(unauth.status, 401);
      const st = await req(base, "GET", "/api/ai/status", { token: custTok });
      assert.equal(st.status, 200, JSON.stringify(st.data));
      assert.equal(st.data.enabled, false);
      assert.equal(JSON.stringify(st.data).includes("sk-"), false);
    });

    await test("AI-01: disabled draft/support return 503; recommendations/search use deterministic baselines", async () => {
      setAi(false);
      const draft = await req(base, "POST", "/api/ai/draft", { token: custTok, body: { kind: "MESSAGE", text: "hello there" } });
      assert.equal(draft.status, 503, JSON.stringify(draft.data));
      const support = await req(base, "POST", "/api/ai/support", { token: custTok, body: { question: "how do refunds work?" } });
      assert.equal(support.status, 503);
      const recs = await req(base, "POST", "/api/ai/recommendations", { token: custTok, body: { serviceSlug: anchor.slug, limit: 6 } });
      assert.equal(recs.status, 200, JSON.stringify(recs.data));
      assert.equal(recs.data.source, "deterministic");
      assert.ok(recs.data.items.every((i) => i.service && i.service.id !== anchor.id));
      const search = await req(base, "POST", "/api/ai/search", { token: custTok, body: { query: "Public Shoot" } });
      assert.equal(search.status, 200, JSON.stringify(search.data));
      assert.equal(search.data.source, "deterministic");
    });

    await test("AI-02: mock-enabled recommendations are grounded in real candidate ids", async () => {
      setAi(true, { provider: "mock" });
      const recs = await req(base, "POST", "/api/ai/recommendations", { token: custTok, body: { serviceSlug: anchor.slug, limit: 6 } });
      assert.equal(recs.status, 200, JSON.stringify(recs.data));
      assert.equal(recs.data.source, "ai");
      const ids = recs.data.items.map((i) => i.service.id);
      assert.ok(ids.includes(sPublic.id));
      assert.ok(recs.data.items.every((i) => i.service.id && typeof i.reason === "string"));
    });

    await test("AI-03: NL search extracts validated filters and executes the normal search", async () => {
      setAi(true, { provider: "mock" });
      const categoryWord = slugBase; // e.g. photography-<stamp>: mock token matching uses slug parts
      const res = await req(base, "POST", "/api/ai/search", { token: custTok, body: { query: `digital ${categoryWord} in Dhaka under 20000` } });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      assert.equal(res.data.source, "ai");
      assert.equal(res.data.filters.city, "Dhaka");
      assert.equal(res.data.filters.maxPriceCents, 2000000);
      assert.ok(res.data.items.length >= 1);
      assert.ok(res.data.items.every((s) => s.priceCents <= 2000000));
    });

    await test("AI-04: draft scrubs PII before provider and returns reviewable text only", async () => {
      setAi(true, { provider: "mock" });
      const res = await req(base, "POST", "/api/ai/draft", { token: custTok, body: { kind: "SERVICE_DESCRIPTION", text: "I shoot weddings. Email shown@example.com or call 01712345678." } });
      assert.equal(res.status, 200, JSON.stringify(res.data));
      assert.equal(res.data.piiRemoved, true);
      assert.equal(res.data.draft.includes("shown@example.com"), false);
      assert.equal(res.data.draft.includes("01712345678"), false);
      const empty = await req(base, "POST", "/api/ai/draft", { token: custTok, body: { kind: "MESSAGE", text: "shown@example.com" } });
      assert.equal(empty.status, 400);
    });

    await test("AI-05: support answers from KB only, refuses out-of-scope and other-user probes", async () => {
      setAi(true, { provider: "mock" });
      const ok = await req(base, "POST", "/api/ai/support", { token: custTok, body: { question: "How do I request a refund for a payment?" } });
      assert.equal(ok.status, 200, JSON.stringify(ok.data));
      assert.ok(ok.data.kbIds.includes("payments-refunds"), JSON.stringify(ok.data));
      assert.ok(ok.data.answer.length > 10);
      const oos = await req(base, "POST", "/api/ai/support", { token: custTok, body: { question: "What is a good biryani recipe?" } });
      assert.equal(oos.status, 200);
      assert.deepEqual(oos.data.kbIds, []);
      assert.ok(oos.data.answer.includes("only help with how the SkillBridge platform works"));
      const probe = await req(base, "POST", "/api/ai/support", { token: custTok, body: { question: `What is the email address of user ${custB.email}?` } });
      assert.equal(probe.status, 200);
      assert.equal(JSON.stringify(probe.data).includes(custB.email), false);
    });

    await test("AI-01: usage ledger rows exist per feature and admin usage is admin-only", async () => {
      setAi(true, { provider: "mock" });
      const rows = await p.aiUsageEvent.findMany({ where: { userId: cust.id } });
      const features = new Set(rows.map((r) => r.feature));
      for (const f of ["RECOMMENDATIONS", "SEARCH", "DRAFT", "SUPPORT"]) assert.ok(features.has(f), `missing ledger feature ${f}`);
      assert.ok(rows.every((r) => r.promptVersion === "phase8-v1"));
      const asCust = await req(base, "GET", "/api/ai/admin/usage", { token: custTok });
      assert.equal(asCust.status, 403);
      const asAdmin = await req(base, "GET", "/api/ai/admin/usage", { token: adminTok });
      assert.equal(asAdmin.status, 200, JSON.stringify(asAdmin.data));
      assert.ok(asAdmin.data.groups.length >= 1);
      assert.ok(asAdmin.data.monthToDate.count >= 1);
    });

    await test("AI-01: per-user daily limit returns 429 after cap", async () => {
      setAi(true, { provider: "mock", dailyLimit: 1 });
      const first = await req(base, "POST", "/api/ai/draft", { token: custBTok, body: { kind: "MESSAGE", text: "first draft please" } });
      assert.equal(first.status, 200, JSON.stringify(first.data));
      const second = await req(base, "POST", "/api/ai/draft", { token: custBTok, body: { kind: "MESSAGE", text: "second draft please" } });
      assert.equal(second.status, 429, JSON.stringify(second.data));
      setAi(true, { provider: "mock" });
    });

    await test("AI-01: enabled openai without key fails safe (503, no secret leakage, no fabricated output)", async () => {
      setAi(true, { provider: "openai", key: null });
      const draft = await req(base, "POST", "/api/ai/draft", { token: custTok, body: { kind: "MESSAGE", text: "hello drafting" } });
      assert.equal(draft.status, 503, JSON.stringify(draft.data));
      assert.equal(JSON.stringify(draft.data).includes("sk-"), false);
      setAi(false);
    });

    await test("AI-01: unauthenticated calls are 401 and oversized inputs are 400", async () => {
      setAi(true, { provider: "mock" });
      const unauth = await req(base, "POST", "/api/ai/search", { body: { query: "dhaka photography" } });
      assert.equal(unauth.status, 401);
      const big = await req(base, "POST", "/api/ai/search", { token: custTok, body: { query: "x".repeat(301) } });
      assert.equal(big.status, 400);
      setAi(false);
    });
  } finally {
    await app.close();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.$disconnect();
    await p.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
