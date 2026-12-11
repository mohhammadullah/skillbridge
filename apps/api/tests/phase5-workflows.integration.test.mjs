/* eslint-env node */
/* global process, console, Buffer, fetch */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs";
import os from "node:os";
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
const schema = `phase5_wf_${Date.now()}`;
const testUrl = baseUrl.includes("?") ? `${baseUrl}&schema=${schema}` : `${baseUrl}?schema=${schema}`;

process.env.DATABASE_URL = testUrl;
process.env.JWT_ACCESS_SECRET = process.env.JWT_ACCESS_SECRET || "test_access_secret_1234567890";
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || "test_refresh_secret_1234567890";
process.env.CORS_ORIGIN = "http://localhost:3001";
process.env.PORT = "0";
const uploadDir = fs.mkdtempSync(path.join(os.tmpdir(), "sb-p5-uploads-"));
process.env.STORAGE_PROVIDER = "local";
process.env.UPLOAD_DIR = uploadDir;
process.env.STORAGE_PUBLIC_BASE_URL = "http://127.0.0.1:9";
process.env.MAIL_PROVIDER = "captured";

const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));
function prisma() { return new PrismaClient({ datasources: { db: { url: testUrl } } }); }

async function bootstrapDb() {
  const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
  await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
  await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p = prisma();
  const stamp = Date.now();
  const adminUser = await p.user.create({ data: { email: `p5admin_${stamp}@test.local`, name: "Admin", passwordHash: "hash", role: "ADMIN" } });
  const custA = await p.user.create({ data: { email: `p5ca_${stamp}@test.local`, name: "Cust A", passwordHash: "hash", role: "CUSTOMER" } });
  const custB = await p.user.create({ data: { email: `p5cb_${stamp}@test.local`, name: "Cust B", passwordHash: "hash", role: "CUSTOMER" } });
  const freeA = await p.user.create({ data: { email: `p5fa_${stamp}@test.local`, name: "Free A", passwordHash: "hash", role: "FREELANCER" } });

  const category = await p.serviceCategory.create({ data: { name: "Cat P5", slug: `p5-cat-${stamp}` } });
  const service = await p.service.create({ data: { title: "Svc P5", slug: `p5-svc-${stamp}`, description: "Desc long enough for phase five", categoryId: category.id, ownerId: freeA.id, type: "DIGITAL", deliveryMode: "REMOTE", status: "APPROVED", isActive: true, priceCents: 10000, currency: "BDT", deliveryTimeDays: 2 } });
  const booking = await p.booking.create({ data: { customerId: custA.id, freelancerId: freeA.id, serviceId: service.id, startAt: new Date("2026-12-21T09:00:00.000Z"), endAt: new Date("2026-12-21T10:00:00.000Z"), timezone: "UTC", status: "ACCEPTED" } });
  const contract = await p.contract.create({ data: { contractNumber: `CON-P5-${stamp}`, booking: { connect: { id: booking.id } }, customer: { connect: { id: custA.id } }, freelancer: { connect: { id: freeA.id } }, createdBy: { connect: { id: custA.id } }, title: "Contract P5", description: "Contract description", scope: "Scope", deliverables: ["one"], totalAmountCents: 50000, startAt: new Date("2026-12-21T09:00:00.000Z"), dueAt: new Date("2026-12-28T09:00:00.000Z"), cancellationPolicy: "Standard", termsSnapshot: "Terms" } });
  const order = await p.order.create({ data: { orderNumber: `ORD-P5-${stamp}`, contract: { connect: { id: contract.id } }, customer: { connect: { id: custA.id } }, freelancer: { connect: { id: freeA.id } } } });

  const providerProfile = await p.appointmentProviderProfile.create({ data: { userId: freeA.id, displayName: "Provider A", slug: `p5-provider-${stamp}`, timezone: "UTC", acceptsOnline: true, acceptsInPerson: true } });
  const apptService = await p.appointmentService.create({ data: { providerUserId: freeA.id, providerProfileId: providerProfile.id, title: "Appt P5", slug: `p5-appt-${stamp}`, description: "Appointment service description", durationMin: 60, priceMinor: 15000, currency: "BDT", mode: "IN_PERSON", status: "ACTIVE" } });
  const apptBooking = await p.appointmentBooking.create({ data: { bookingNumber: `APT-P5-${stamp}`, customerId: custA.id, providerUserId: freeA.id, providerProfileId: providerProfile.id, serviceId: apptService.id, startAt: new Date("2026-12-21T09:00:00.000Z"), endAt: new Date("2026-12-21T10:00:00.000Z"), timezoneSnapshot: "UTC", mode: "IN_PERSON", priceMinorSnapshot: 15000, currencySnapshot: "BDT", durationMinSnapshot: 60, status: "CONFIRMED" } });

  return { p, adminUser, custA, custB, freeA, service, booking, order, apptBooking };
}

function b64url(obj) { return Buffer.from(JSON.stringify(obj)).toString('base64url'); }
function tokenFor(user) {
  const crypto = require('node:crypto');
  const header = b64url({ alg: 'HS256', typ: 'JWT' });
  const payload = b64url({ sub: user.id, email: user.email, role: user.role, typ: 'access', iat: Math.floor(Date.now()/1000), exp: Math.floor(Date.now()/1000)+900 });
  const data = header + '.' + payload;
  const sig = crypto.createHmac('sha256', process.env.JWT_ACCESS_SECRET).update(data).digest('base64url');
  return data + '.' + sig;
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
  return { status: res.status, data, headers: res.headers };
}

async function reqRaw(base, route, { token, body } = {}) {
  const res = await fetch(`${base}${route}`, {
    method: "GET",
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}) },
  });
  const bytes = Buffer.from(await res.arrayBuffer());
  return { status: res.status, bytes, contentType: res.headers.get("content-type") };
}

async function upload(base, route, token, fileBytes, fileName, caption) {
  const form = new FormData();
  form.append("file", new File([fileBytes], fileName));
  if (caption) form.append("caption", caption);
  const res = await fetch(`${base}${route}`, { method: "POST", headers: { authorization: `Bearer ${token}` }, body: form });
  const data = await res.json().catch(() => null);
  return { status: res.status, data };
}

async function waitForDelivery(p, predicate, timeoutMs = 8000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const rows = await p.emailDelivery.findMany({ orderBy: { createdAt: "desc" }, take: 10 });
    const hit = rows.find(predicate);
    if (hit) return hit;
    await new Promise((r) => setTimeout(r, 200));
  }
  return null;
}

const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("phase5-png-payload")]);
const PDF_BYTES = Buffer.from("%PDF-1.7\nphase5 pdf payload\n%%EOF");

async function main() {
  const seed = await bootstrapDb();
  const { p, adminUser, custA, custB, freeA, booking, order, apptBooking } = seed;
  const { NestFactory } = require("@nestjs/core");
  const { ValidationPipe } = require("@nestjs/common");
  const { AppModule } = require(path.resolve("apps/api/dist/app.module.js"));
  const app = await NestFactory.create(AppModule, { logger: false, rawBody: true });
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true, transformOptions: { enableImplicitConversion: false } }));
  await app.listen(0, "127.0.0.1");
  const base = await app.getUrl();
  const custATok = tokenFor(custA); const custBTok = tokenFor(custB); const freeATok = tokenFor(freeA); const adminTok = tokenFor(adminUser);
  let appointmentConvId = null;

  try {
    await test("COMM-02: appointment conversation create + participant rules + sourceKind in list", async () => {
      const created = await req(base, "POST", `/api/conversations/appointment/${apptBooking.id}`, { token: custATok });
      assert.ok([200, 201].includes(created.status), JSON.stringify(created.data));
      assert.equal(created.data.type, "APPOINTMENT");
      assert.equal(created.data.sourceKind, "APPOINTMENT");
      assert.equal(created.data.appointmentBookingId, apptBooking.id);
      assert.equal(created.data.appointmentBooking.bookingNumber, apptBooking.bookingNumber);
      appointmentConvId = created.data.id;
      const participantIds = created.data.participants.map((x) => x.userId).sort();
      assert.deepEqual(participantIds, [custA.id, freeA.id].sort());

      const again = await req(base, "POST", `/api/conversations/appointment/${apptBooking.id}`, { token: freeATok });
      assert.equal(again.data.id, appointmentConvId, "get-or-create is idempotent per appointment booking");

      const outsider = await req(base, "POST", `/api/conversations/appointment/${apptBooking.id}`, { token: custBTok });
      assert.equal(outsider.status, 403);

      const outsiderRead = await req(base, "GET", `/api/conversations/${appointmentConvId}`, { token: custBTok });
      assert.equal(outsiderRead.status, 403);

      const sent = await req(base, "POST", `/api/conversations/${appointmentConvId}/messages`, { token: freeATok, body: { content: "See you at the studio" } });
      assert.ok([200, 201].includes(sent.status), JSON.stringify(sent.data));

      const mine = await req(base, "GET", "/api/conversations", { token: custATok });
      assert.equal(mine.status, 200);
      const found = mine.data.find((c) => c.id === appointmentConvId);
      assert.ok(found, "appointment conversation appears in customer inbox");
      assert.equal(found.sourceKind, "APPOINTMENT");
      assert.equal(found.lastMessage.content, "See you at the studio");
    });

    await test("COMM-02: order and booking conversations keep sourceKind ORDER/BOOKING", async () => {
      const oc = await req(base, "POST", `/api/conversations/order/${order.id}`, { token: custATok });
      assert.ok([200, 201].includes(oc.status), JSON.stringify(oc.data));
      assert.equal(oc.data.sourceKind, "ORDER");
      const bc = await req(base, "POST", `/api/conversations/booking/${booking.id}`, { token: freeATok });
      assert.ok([200, 201].includes(bc.status), JSON.stringify(bc.data));
      assert.equal(bc.data.sourceKind, "BOOKING");
      const mine = await req(base, "GET", "/api/conversations", { token: custATok });
      const kinds = new Set(mine.data.map((c) => c.sourceKind));
      assert.ok(kinds.has("ORDER") && kinds.has("BOOKING") && kinds.has("APPOINTMENT"), `kinds=${[...kinds].join(",")}`);
    });

    await test("COMM-04: chat notification produces a captured email delivery row (nothing sent)", async () => {
      const sent = await req(base, "POST", `/api/conversations/${appointmentConvId}/messages`, { token: custATok, body: { content: "Captured mail check" } });
      assert.ok([200, 201].includes(sent.status), JSON.stringify(sent.data));
      const row = await waitForDelivery(p, (d) => d.userId === freeA.id && d.status === "captured");
      assert.ok(row, "captured delivery row written for provider");
      assert.equal(row.provider, "captured");
      assert.equal(row.recipientEmail, freeA.email);
      assert.equal(row.notificationType, "NEW_MESSAGE");

      const adminList = await req(base, "GET", "/api/admin/mail/captures?limit=5", { token: adminTok });
      assert.equal(adminList.status, 200);
      assert.ok(Array.isArray(adminList.data) && adminList.data.some((d) => d.id === row.id), "admin captures endpoint shows the row");
      const forbidden = await req(base, "GET", "/api/admin/mail/captures", { token: custATok });
      assert.equal(forbidden.status, 403);
    });

    await test("COMM-05: email opt-out suppresses mail but in-app notification still records", async () => {
      const before = await p.notification.count({ where: { recipientId: freeA.id } });
      const put = await req(base, "PUT", "/api/notifications/preferences", { token: freeATok, body: { emailEnabled: true, disabledEmailTypes: ["NEW_MESSAGE"] } });
      assert.ok([200, 201].includes(put.status), JSON.stringify(put.data));
      assert.deepEqual(put.data.disabledEmailTypes, ["NEW_MESSAGE"]);

      const sent = await req(base, "POST", `/api/conversations/${appointmentConvId}/messages`, { token: custATok, body: { content: "Opt-out check message" } });
      assert.ok([200, 201].includes(sent.status), JSON.stringify(sent.data));

      const row = await waitForDelivery(p, (d) => d.userId === freeA.id && d.status === "suppressed");
      assert.ok(row, "suppressed delivery row written");
      assert.equal(row.errorSummary, "preference-opt-out");
      const after = await p.notification.count({ where: { recipientId: freeA.id } });
      assert.ok(after > before, "in-app notification still created despite email opt-out");

      const get = await req(base, "GET", "/api/notifications/preferences", { token: freeATok });
      assert.equal(get.status, 200);
      assert.deepEqual(get.data.disabledEmailTypes, ["NEW_MESSAGE"]);
      // Restore so later tests are unaffected.
      await req(base, "PUT", "/api/notifications/preferences", { token: freeATok, body: { emailEnabled: true, disabledEmailTypes: [] } });
    });

    await test("COMM-03: participant uploads PNG (attachment-only), downloads bytes, key never exposed", async () => {
      const up = await upload(base, `/api/conversations/${appointmentConvId}/attachments`, custATok, PNG_BYTES, "my photo.png");
      assert.ok([200, 201].includes(up.status), JSON.stringify(up.data));
      assert.equal(up.data.messageType, "ATTACHMENT");
      assert.equal(up.data.content, null, "attachment-only message has null content");
      assert.equal(up.data.attachments.length, 1);
      const att = up.data.attachments[0];
      assert.equal(att.mimeType, "image/png");
      assert.equal(att.fileName, "my_photo.png", "file name sanitized");
      assert.ok(!("storageKey" in att), "storage key never exposed");
      assert.ok(!JSON.stringify(up.data).includes("storageKey"));

      const down = await reqRaw(base, `/api/conversations/${appointmentConvId}/attachments/${att.id}/download`, { token: freeATok });
      assert.equal(down.status, 200);
      assert.deepEqual([...down.bytes], [...PNG_BYTES], "bytes round-trip identically");
      assert.match(down.contentType ?? "", /image\/png/);

      const listed = await req(base, "GET", `/api/conversations/${appointmentConvId}/messages?limit=50`, { token: custATok });
      const found = listed.data.items.find((m) => m.id === up.data.id);
      assert.ok(found && found.attachments[0].id === att.id, "attachment visible in message list for participants");
    });

    await test("COMM-03: non-participant upload and download are denied; dangerous types rejected", async () => {
      const upOutsider = await upload(base, `/api/conversations/${appointmentConvId}/attachments`, custBTok, PNG_BYTES, "evil.png");
      assert.equal(upOutsider.status, 403, JSON.stringify(upOutsider.data));

      // find a real attachment id from the previous test via participant list
      const listed = await req(base, "GET", `/api/conversations/${appointmentConvId}/messages?limit=50`, { token: freeATok });
      const att = listed.data.items.flatMap((m) => m.attachments || []).find((a) => a.mimeType === "image/png");
      assert.ok(att, "precondition: png attachment exists");
      const downOutsider = await reqRaw(base, `/api/conversations/${appointmentConvId}/attachments/${att.id}/download`, { token: custBTok });
      assert.equal(downOutsider.status, 403, "non-participant download denied");

      const exe = await upload(base, `/api/conversations/${appointmentConvId}/attachments`, custATok, Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x01]), "evil.exe");
      assert.equal(exe.status, 400, `executable rejected: ${JSON.stringify(exe.data)}`);
      const gif = await upload(base, `/api/conversations/${appointmentConvId}/attachments`, custATok, Buffer.from("GIF89a...."), "anim.gif");
      assert.equal(gif.status, 400, "GIF outside attachment policy");
      const pdf = await upload(base, `/api/conversations/${appointmentConvId}/attachments`, custATok, PDF_BYTES, "invoice.pdf", "Invoice attached");
      assert.ok([200, 201].includes(pdf.status), JSON.stringify(pdf.data));
      assert.equal(pdf.data.attachments[0].mimeType, "application/pdf");
      assert.equal(pdf.data.content, "Invoice attached", "caption preserved");
    });

    console.log("phase5-workflows integration tests passed");
  } finally {
    await app.close();
    await p.$disconnect();
    const admin = new PrismaClient({ datasources: { db: { url: baseUrl } } });
    await admin.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await admin.$disconnect();
    fs.rmSync(uploadDir, { recursive: true, force: true });
  }
}

main().catch(async (e) => { console.error(e); process.exit(1); });
