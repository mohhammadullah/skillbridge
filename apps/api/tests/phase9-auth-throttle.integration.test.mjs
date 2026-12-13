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
const schema = `phase9_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";
// Limiter config is read at module import; set the register cap for this suite.
process.env.AUTH_REGISTER_IP_LIMIT = "3";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
const argon2 = require("argon2");
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const stamp = Date.now();
  const passwordHash = await argon2.hash("CorrectHorse1!", { type: argon2.argon2id, memoryCost: 19456 });
  const userA = await p.user.create({ data: { email: `p9a_${stamp}@test.local`, name: "A", passwordHash, role: "CUSTOMER" } });
  const userB = await p.user.create({ data: { email: `p9b_${stamp}@test.local`, name: "B", passwordHash, role: "CUSTOMER" } });
  return { p, stamp, userA, userB };
}

async function req(base, method, route, { token, body, headers: extraHeaders } = {}) {
  const res = await fetch(`${base}${route}`, {
    method,
    headers: {
      ...(body ? { "content-type": "application/json" } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(extraHeaders ?? {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  let data = null;
  const text = await res.text();
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  const seed = await bootstrapDb();
  const { p, stamp, userA, userB } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();

  try {
    await test("Phase 9: API responses carry conservative security headers", async () => {
      const res = await req(base, "GET", "/api/auth/me");
      assert.equal(res.status, 401);
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.ok((res.headers.get("referrer-policy") ?? "").includes("strict-origin"));
    });

    await test("Phase 9: failed logins throttle after 10 (429), even correct password is blocked while throttled", async () => {
      for (let i = 0; i < 10; i++) {
        const r = await req(base, "POST", "/api/auth/login", { body: { email: userA.email, password: "WrongPassword1!" } });
        assert.equal(r.status, 401, `attempt ${i + 1} expected 401 got ${r.status}`);
      }
      const blocked = await req(base, "POST", "/api/auth/login", { body: { email: userA.email, password: "CorrectHorse1!" } });
      assert.equal(blocked.status, 429, JSON.stringify(blocked.data));
      // A different account from the same IP is unaffected.
      const other = await req(base, "POST", "/api/auth/login", { body: { email: userB.email, password: "CorrectHorse1!" } });
      assert.equal(other.status, 200, JSON.stringify(other.data));
    });

    await test("Phase 9: successful login clears the failure counter", async () => {
      for (let i = 0; i < 3; i++) {
        const r = await req(base, "POST", "/api/auth/login", { body: { email: userB.email, password: "WrongPassword1!" } });
        assert.equal(r.status, 401);
      }
      const ok = await req(base, "POST", "/api/auth/login", { body: { email: userB.email, password: "CorrectHorse1!" } });
      assert.equal(ok.status, 200, JSON.stringify(ok.data));
      // Counter cleared: 9 more failures are still plain 401s (no 429 yet).
      for (let i = 0; i < 9; i++) {
        const r = await req(base, "POST", "/api/auth/login", { body: { email: userB.email, password: "WrongPassword1!" } });
        assert.equal(r.status, 401, `post-clear attempt ${i + 1} expected 401 got ${r.status}`);
      }
    });

    await test("Phase 9: register attempts throttle per IP (suite cap = 3)", async () => {
      for (let i = 0; i < 3; i++) {
        const r = await req(base, "POST", "/api/auth/register", { body: { email: `p9reg${i}_${stamp}@test.local`, password: "CorrectHorse1!", name: "Reg" } });
        assert.equal(r.status, 201, JSON.stringify(r.data));
      }
      const blocked = await req(base, "POST", "/api/auth/register", { body: { email: `p9reg3_${stamp}@test.local`, password: "CorrectHorse1!", name: "Reg" } });
      assert.equal(blocked.status, 429, JSON.stringify(blocked.data));
    });

    await test("Phase 9: spoofed first XFF hops do not bypass the login limiter (last hop keys the counter)", async () => {
      const email = `p9spoof_${stamp}@test.local`;
      for (let i = 0; i < 10; i++) {
        const r = await req(base, "POST", "/api/auth/login", {
          body: { email, password: "WrongPassword1!" },
          headers: { "x-forwarded-for": `10.0.0.${i + 1}, 2.2.2.2` },
        });
        assert.equal(r.status, 401, `spoof attempt ${i + 1} expected 401 got ${r.status}`);
      }
      const blocked = await req(base, "POST", "/api/auth/login", {
        body: { email, password: "WrongPassword1!" },
        headers: { "x-forwarded-for": "9.9.9.9, 2.2.2.2" },
      });
      assert.equal(blocked.status, 429, JSON.stringify(blocked.data));
      // A genuinely different last hop is a different counter.
      const other = await req(base, "POST", "/api/auth/login", {
        body: { email, password: "WrongPassword1!" },
        headers: { "x-forwarded-for": "9.9.9.9, 8.8.8.8" },
      });
      assert.equal(other.status, 401);
    });

    await test("Phase 9: CF-Connecting-IP keys the counter (edge egress rotation does not split it)", async () => {
      const email = `p9cf_${stamp}@test.local`;
      for (let i = 0; i < 10; i++) {
        const r = await req(base, "POST", "/api/auth/login", {
          body: { email, password: "WrongPassword1!" },
          headers: { "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": `10.1.0.${i + 1}, 198.51.100.${i + 1}` },
        });
        assert.equal(r.status, 401, `cf attempt ${i + 1} expected 401 got ${r.status}`);
      }
      const blocked = await req(base, "POST", "/api/auth/login", {
        body: { email, password: "WrongPassword1!" },
        headers: { "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1, 2.2.2.2" },
      });
      assert.equal(blocked.status, 429, JSON.stringify(blocked.data));
      const other = await req(base, "POST", "/api/auth/login", {
        body: { email, password: "WrongPassword1!" },
        headers: { "cf-connecting-ip": "203.0.113.10" },
      });
      assert.equal(other.status, 401);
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
