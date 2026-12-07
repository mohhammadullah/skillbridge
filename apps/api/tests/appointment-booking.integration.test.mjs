/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
function loadEnv(file){try{const txt=fs.readFileSync(file,"utf8"); for(const line of txt.split(/\r?\n/)){const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if(m&&!process.env[m[1]]){let v=m[2].trim(); if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'"))) v=v.slice(1,-1); process.env[m[1]]=v;}}}catch { /* ignore */ }}
loadEnv(path.resolve("prisma/.env"));
const baseUrl=process.env.DATABASE_URL; if(!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema=`phase12_appt_itest_${Date.now()}`; const testUrl=baseUrl.includes("?")?`${baseUrl}&schema=${schema}`:`${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

async function main(){
  const admin=new PrismaClient({datasources:{db:{url:baseUrl}}}); await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`); await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p=new PrismaClient({datasources:{db:{url:testUrl}}});

  const provider = await p.user.create({ data: { email:`prov_${Date.now()}@t.local`, name:"Provider", passwordHash:"hash", role:"FREELANCER" } });
  const c1 = await p.user.create({ data: { email:`c1_${Date.now()}@t.local`, name:"C1", passwordHash:"hash", role:"CUSTOMER" } });
  const c2 = await p.user.create({ data: { email:`c2_${Date.now()}@t.local`, name:"C2", passwordHash:"hash", role:"CUSTOMER" } });

  const profile = await p.appointmentProviderProfile.create({ data: { userId: provider.id, displayName:"Dr Test", slug:`dr-${Date.now()}`, timezone:"UTC", bookingNoticeMins:0, maxAdvanceDays:60, defaultDurationMin:30, bufferMin:0, isActive:true } });
  await p.appointmentAvailabilityRule.create({ data: { providerProfileId: profile.id, dayOfWeek: 1, startTime:"09:00", endTime:"12:00", isActive:true } }); // Monday
  const svc = await p.appointmentService.create({ data: { providerUserId: provider.id, providerProfileId: profile.id, title:"Consultation", slug:`consult-${Date.now()}`, description:"General consultation", durationMin:30, priceMinor:1000, currency:"BDT", mode:"ONLINE", status:"ACTIVE" } });

  const startAt = new Date("2026-12-14T09:00:00.000Z"); // Monday
  const endAt = new Date("2026-12-14T09:30:00.000Z");

  await test("creates appointment booking and stores snapshots", async () => {
    const booking = await p.appointmentBooking.create({ data: { bookingNumber:`APT-${Date.now()}`, customerId:c1.id, providerUserId:provider.id, providerProfileId:profile.id, serviceId:svc.id, startAt, endAt, timezoneSnapshot:"UTC", mode:"ONLINE", priceMinorSnapshot:svc.priceMinor, currencySnapshot:svc.currency, durationMinSnapshot:svc.durationMin, status:"PENDING" } });
    assert.equal(booking.status, "PENDING");
    assert.equal(booking.priceMinorSnapshot, 1000);
    assert.equal(booking.durationMinSnapshot, 30);
  });

  await test("DB exclusion prevents overlapping active booking (concurrency-safe guard)", async () => {
    await assert.rejects(() => p.appointmentBooking.create({ data: { bookingNumber:`APT-${Date.now()}-2`, customerId:c2.id, providerUserId:provider.id, providerProfileId:profile.id, serviceId:svc.id, startAt: new Date("2026-12-14T09:15:00.000Z"), endAt: new Date("2026-12-14T09:45:00.000Z"), timezoneSnapshot:"UTC", mode:"ONLINE", priceMinorSnapshot:svc.priceMinor, currencySnapshot:svc.currency, durationMinSnapshot:svc.durationMin, status:"PENDING" } }));
  });

  await test("non-overlapping slot is allowed and cancelled slot frees overlap", async () => {
    const ok = await p.appointmentBooking.create({ data: { bookingNumber:`APT-${Date.now()}-3`, customerId:c2.id, providerUserId:provider.id, providerProfileId:profile.id, serviceId:svc.id, startAt: new Date("2026-12-14T09:30:00.000Z"), endAt: new Date("2026-12-14T10:00:00.000Z"), timezoneSnapshot:"UTC", mode:"ONLINE", priceMinorSnapshot:svc.priceMinor, currencySnapshot:svc.currency, durationMinSnapshot:svc.durationMin, status:"PENDING" } });
    assert.equal(ok.status, "PENDING");
    await p.appointmentBooking.update({ where: { id: ok.id }, data: { status: "CANCELLED", cancelledAt: new Date() } });
    const reused = await p.appointmentBooking.create({ data: { bookingNumber:`APT-${Date.now()}-4`, customerId:c2.id, providerUserId:provider.id, providerProfileId:profile.id, serviceId:svc.id, startAt: new Date("2026-12-14T09:30:00.000Z"), endAt: new Date("2026-12-14T10:00:00.000Z"), timezoneSnapshot:"UTC", mode:"ONLINE", priceMinorSnapshot:svc.priceMinor, currencySnapshot:svc.currency, durationMinSnapshot:svc.durationMin, status:"PENDING" } });
    assert.equal(reused.status, "PENDING");
  });

  await p.$disconnect();
  const cleanup=new PrismaClient({datasources:{db:{url:baseUrl}}}); await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e)=>{ console.error(e); process.exit(1); });
