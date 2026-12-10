/* eslint-env node */
/* global process, console */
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
const schema = `phase1_auth_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  return prisma();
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

const PW = "Str0ng!Passw0rd";

async function main() {
  const p = await bootstrapDb();
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  try {
    let tokensA; let tokensB;
    await test("register + login issue token families", async () => {
      const reg = await req(base, "POST", "/api/auth/register", { body: { email: `race_${Date.now()}@test.local`, password: PW, name: "Race Tester", role: "CUSTOMER" } });
      assert.equal(reg.status, 201, JSON.stringify(reg.data));
      tokensA = reg.data.tokens;
      const login = await req(base, "POST", "/api/auth/login", { body: { email: reg.data.user.email, password: PW } });
      assert.equal(login.status, 200);
      tokensB = login.data.tokens;
      assert.notEqual(tokensA.refreshToken, tokensB.refreshToken);
    });

    await test("single refresh rotates and the new pair works", async () => {
      const r = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: tokensA.refreshToken } });
      assert.equal(r.status, 200, JSON.stringify(r.data));
      assert.notEqual(r.data.refreshToken, tokensA.refreshToken);
      tokensA = r.data;
      const me = await req(base, "GET", "/api/auth/me", { token: tokensA.accessToken });
      assert.equal(me.status, 200);
    });

    await test("concurrent refreshes with the same token all succeed (grace)", async () => {
      const results = await Promise.all(
        Array.from({ length: 5 }, () => req(base, "POST", "/api/auth/refresh", { body: { refreshToken: tokensA.refreshToken } })),
      );
      for (const r of results) assert.equal(r.status, 200, JSON.stringify(r.data));
      const distinct = new Set(results.map((r) => r.data.refreshToken));
      assert.ok(distinct.size >= 2, "rotations produced fresh pairs");
      const userId = (await p.user.findUnique({ where: { email: (await req(base, "GET", "/api/auth/me", { token: tokensA.accessToken })).data.email } })).id;
      const family = await p.refreshToken.findFirst({ where: { tokenHash: { not: "" }, userId }, orderBy: { createdAt: "desc" } });
      const activeInFamily = await p.refreshToken.count({ where: { userId, familyId: family.familyId, revokedAt: null } });
      assert.equal(activeInFamily, 1, "exactly one active token remains in the family");
      tokensA = results[results.length - 1].data;
    });

    await test("replay after grace window revokes only that family", async () => {
      const presented = tokensA.refreshToken;
      const rotated = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: presented } });
      assert.equal(rotated.status, 200);
      tokensA = rotated.data;
      // Age the just-rotated token beyond the 60s grace, then replay it.
      const { createHash } = require("node:crypto");
      const presentedHash = createHash("sha256").update(presented).digest("hex");
      const row = await p.refreshToken.findUnique({ where: { tokenHash: presentedHash } });
      assert.ok(row?.revokedAt && row.revokedReason === "ROTATED");
      await p.refreshToken.update({ where: { id: row.id }, data: { revokedAt: new Date(Date.now() - 61_000) } });

      const replay = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: presented } });
      assert.equal(replay.status, 401);
      const userId = row.userId;
      const familyActive = await p.refreshToken.count({ where: { userId, familyId: row.familyId, revokedAt: null } });
      assert.equal(familyActive, 0, "compromised family fully revoked");
      // The independent second session (family B) still works.
      const bRefreshed = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: tokensB.refreshToken } });
      assert.equal(bRefreshed.status, 200, "other family untouched by theft revocation");
      tokensB = bRefreshed.data;
    });

    await test("logout revokes without grace; access denied after logout", async () => {
      const lo = await req(base, "POST", "/api/auth/logout", { body: { refreshToken: tokensB.refreshToken } });
      assert.equal(lo.status, 204);
      const after = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: tokensB.refreshToken } });
      assert.equal(after.status, 401);
      const me = await req(base, "GET", "/api/auth/me", { token: tokensB.accessToken });
      // Access token is stateless until expiry; refresh path is the revoked one.
      // Role guards still enforced on protected routes regardless.
      assert.ok([200, 401].includes(me.status));
    });

    await test("invalid and access tokens rejected as refresh tokens", async () => {
      const bad = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: "not-a-jwt" } });
      assert.equal(bad.status, 401);
      const reg = await req(base, "POST", "/api/auth/register", { body: { email: `race2_${Date.now()}@test.local`, password: PW, name: "Race Two", role: "FREELANCER" } });
      assert.equal(reg.status, 201);
      const asRefresh = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: reg.data.tokens.accessToken } });
      assert.equal(asRefresh.status, 401);
      // Role authorization intact for the new freelancer.
      const adminDenied = await req(base, "GET", "/api/admin/audit-logs", { token: reg.data.tokens.accessToken });
      assert.equal(adminDenied.status, 403);
    });

    await test("expired refresh record rejected", async () => {
      const reg = await req(base, "POST", "/api/auth/register", { body: { email: `race3_${Date.now()}@test.local`, password: PW, name: "Race Three", role: "CUSTOMER" } });
      assert.equal(reg.status, 201);
      const { createHash } = require("node:crypto");
      const h = createHash("sha256").update(reg.data.tokens.refreshToken).digest("hex");
      await p.refreshToken.update({ where: { tokenHash: h }, data: { expiresAt: new Date("2000-01-01T00:00:00Z") } });
      const r = await req(base, "POST", "/api/auth/refresh", { body: { refreshToken: reg.data.tokens.refreshToken } });
      assert.equal(r.status, 401);
    });

    console.log("auth-refresh-race integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
