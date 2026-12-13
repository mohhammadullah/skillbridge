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
const schema = `phase10_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";
delete process.env.AI_CHAT_ENABLED;
delete process.env.GROQ_API_KEY;
delete process.env.AI_MOCK_FORCE_RATE_LIMIT;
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
  const custA = await p.user.create({ data: { email: `p10a_${stamp}@test.local`, name: "Cust A", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p10b_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p10f_${stamp}@test.local`, name: "Free", passwordHash: "hash", role: "FREELANCER" } });
  const category = await p.serviceCategory.create({ data: { name: "Design", slug: `design-${stamp}` } });
  const service = await p.service.create({ data: { title: "Dhaka Logo Design", slug: `dhaka-logo-${stamp}`, description: "Logo design service in Dhaka", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 500000, currency: "BDT", deliveryTimeDays: 3, locationCity: "Dhaka" } });
  return { p, stamp, custA, custB, freeA, service };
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
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, text, headers: res.headers };
}

function sseEvents(text) {
  return text.split("\n").filter((l) => l.startsWith("data:")).map((l) => {
    try { return JSON.parse(l.slice("data:".length).trim()); } catch { return null; }
  }).filter(Boolean);
}

async function main() {
  const seed = await bootstrapDb();
  const { p, custA, custB, service } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const tokA = tokenFor(custA);
  const tokB = tokenFor(custB);

  const setChat = (enabled, provider = "mock") => {
    // Chat sits behind BOTH the global AI kill-switch and its own flag.
    if (enabled) { process.env.AI_CHAT_ENABLED = "true"; process.env.AI_ENABLED = "true"; }
    else { delete process.env.AI_CHAT_ENABLED; delete process.env.AI_ENABLED; }
    process.env.AI_PROVIDER = provider;
  };

  try {
    await test("CHAT-01: conversations require auth; status reports chat disabled by default", async () => {
      setChat(false, "groq");
      const unauth = await req(base, "GET", "/api/ai/chat/conversations");
      assert.equal(unauth.status, 401);
      const st = await req(base, "GET", "/api/ai/status", { token: tokA });
      assert.equal(st.status, 200);
      assert.equal(st.data.chat.enabled, false);
      assert.equal(st.data.chat.provider, "groq");
    });

    await test("CHAT-02: disabled chat returns 503 on send but CRUD still works", async () => {
      setChat(false);
      const created = await req(base, "POST", "/api/ai/chat/conversations", { token: tokA, body: {} });
      assert.equal(created.status, 201, JSON.stringify(created.data));
      const convId = created.data.id;
      const send = await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokA, body: { content: "hello" } });
      assert.equal(send.status, 503, send.text);
      const list = await req(base, "GET", "/api/ai/chat/conversations", { token: tokA });
      assert.equal(list.status, 200);
      assert.ok(list.data.some((c) => c.id === convId));
      // stash for later tests via closure on seed object
      seed.convId = convId;
    });

    await test("CHAT-03: mock streaming turn persists user+assistant and writes ledger", async () => {
      setChat(true, "mock");
      const convId = seed.convId;
      const res = await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokA, body: { content: "hello, find a logo designer" } });
      assert.equal(res.status, 200, res.text);
      assert.ok((res.headers.get("content-type") ?? "").includes("text/event-stream"));
      const events = sseEvents(res.text);
      const deltas = events.filter((e) => e.type === "delta").map((e) => e.text).join("");
      const done = events.find((e) => e.type === "done");
      assert.ok(deltas.includes(service.title) || deltas.includes("SkillBridge AI assistant"), deltas);
      assert.ok(done && done.messageId);
      const detail = await req(base, "GET", `/api/ai/chat/conversations/${convId}`, { token: tokA });
      assert.equal(detail.status, 200);
      const roles = detail.data.messages.map((m) => m.role);
      assert.deepEqual(roles, ["USER", "ASSISTANT"]);
      assert.ok(detail.data.messages[1].content.includes("Dhaka Logo Design") || detail.data.messages[1].content.length > 0);
      const ledger = await p.aiUsageEvent.findMany({ where: { userId: custA.id, feature: "CHAT" } });
      assert.ok(ledger.some((r) => r.status === "SUCCEEDED" && r.provider === "mock" && r.promptVersion === "phase10-v1"), JSON.stringify(ledger));
    });

    await test("CHAT-04: Bengali message gets a Bengali assistant reply (golden mock)", async () => {
      setChat(true, "mock");
      const created = await req(base, "POST", "/api/ai/chat/conversations", { token: tokA, body: {} });
      const convId = created.data.id;
      const res = await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokA, body: { content: "আমার ঢাকায় একজন ডিজাইনার দরকার" } });
      assert.equal(res.status, 200, res.text);
      const deltas = sseEvents(res.text).filter((e) => e.type === "delta").map((e) => e.text).join("");
      assert.ok(/[\u0980-\u09FF]/.test(deltas), deltas);
      assert.ok(deltas.includes(service.title), deltas);
    });

    await test("CHAT-05: cross-user isolation - other user gets 404 everywhere, lists stay separate", async () => {
      setChat(true, "mock");
      const convId = seed.convId;
      assert.equal((await req(base, "GET", `/api/ai/chat/conversations/${convId}`, { token: tokB })).status, 404);
      assert.equal((await req(base, "PATCH", `/api/ai/chat/conversations/${convId}`, { token: tokB, body: { title: "hijack" } })).status, 404);
      assert.equal((await req(base, "DELETE", `/api/ai/chat/conversations/${convId}`, { token: tokB })).status, 404);
      const send = await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokB, body: { content: "probe" } });
      assert.equal(send.status, 404, send.text);
      const listB = await req(base, "GET", "/api/ai/chat/conversations", { token: tokB });
      assert.ok(!listB.data.some((c) => c.id === convId));
    });

    await test("CHAT-06: rename + delete own conversation", async () => {
      setChat(true, "mock");
      const convId = seed.convId;
      const renamed = await req(base, "PATCH", `/api/ai/chat/conversations/${convId}`, { token: tokA, body: { title: "Logo hunt" } });
      assert.equal(renamed.status, 200, JSON.stringify(renamed.data));
      assert.equal(renamed.data.title, "Logo hunt");
      assert.equal((await req(base, "DELETE", `/api/ai/chat/conversations/${convId}`, { token: tokA })).status, 200);
      assert.equal((await req(base, "GET", `/api/ai/chat/conversations/${convId}`, { token: tokA })).status, 404);
    });

    await test("CHAT-07: daily chat limit returns 429 before streaming", async () => {
      setChat(true, "mock");
      process.env.AI_CHAT_DAILY_LIMIT = "1";
      try {
        const created = await req(base, "POST", "/api/ai/chat/conversations", { token: tokB, body: {} });
        const convId = created.data.id;
        const first = await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokB, body: { content: "first message" } });
        assert.equal(first.status, 200, first.text);
        const second = await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokB, body: { content: "second message" } });
        assert.equal(second.status, 429, second.text);
      } finally {
        delete process.env.AI_CHAT_DAILY_LIMIT;
      }
    });

    await test("CHAT-08: provider rate limit yields friendly error event, no assistant row, FAILED ledger", async () => {
      setChat(true, "mock");
      process.env.AI_MOCK_FORCE_RATE_LIMIT = "true";
      try {
        const created = await req(base, "POST", "/api/ai/chat/conversations", { token: tokA, body: {} });
        const convId = created.data.id;
        const before = await p.aiMessage.count({ where: { conversationId: convId, role: "ASSISTANT" } });
        const res = await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokA, body: { content: "hello quota" } });
        assert.equal(res.status, 200, res.text);
        const events = sseEvents(res.text);
        const err = events.find((e) => e.type === "error");
        assert.ok(err && err.code === "RATE_LIMITED", res.text);
        assert.ok(err.message.includes("rate limit"));
        const after = await p.aiMessage.count({ where: { conversationId: convId, role: "ASSISTANT" } });
        assert.equal(after, before);
        const failed = await p.aiUsageEvent.findMany({ where: { userId: custA.id, feature: "CHAT", status: "FAILED" } });
        assert.ok(failed.length >= 1);
      } finally {
        delete process.env.AI_MOCK_FORCE_RATE_LIMIT;
      }
    });

    await test("CHAT-09: groq without key fails safe (friendly error, no secret material)", async () => {
      setChat(true, "groq");
      delete process.env.GROQ_API_KEY;
      const created = await req(base, "POST", "/api/ai/chat/conversations", { token: tokA, body: {} });
      const res = await req(base, "POST", `/api/ai/chat/conversations/${created.data.id}/messages`, { token: tokA, body: { content: "hello groq" } });
      assert.equal(res.status, 200, res.text);
      const events = sseEvents(res.text);
      const err = events.find((e) => e.type === "error");
      assert.ok(err && err.code === "UNAVAILABLE", res.text);
      assert.equal(res.text.includes("sk-"), false);
      setChat(false);
    });

    await test("CHAT-10: validation - empty and oversized messages are 400", async () => {
      setChat(true, "mock");
      const created = await req(base, "POST", "/api/ai/chat/conversations", { token: tokA, body: {} });
      const convId = created.data.id;
      assert.equal((await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokA, body: { content: "   " } })).status, 400);
      assert.equal((await req(base, "POST", `/api/ai/chat/conversations/${convId}/messages`, { token: tokA, body: { content: "x".repeat(4001) } })).status, 400);
      setChat(false);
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
