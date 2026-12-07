/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
function loadEnv(file){try{const txt=fs.readFileSync(file,"utf8"); for(const line of txt.split(/\r?\n/)){const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if(m&&!process.env[m[1]]){let v=m[2].trim(); if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'"))) v=v.slice(1,-1); process.env[m[1]]=v;}}}catch { /* ignore */ }}
loadEnv(path.resolve("prisma/.env"));
const baseUrl=process.env.DATABASE_URL; if(!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema=`phase13_local_itest_${Date.now()}`; const testUrl=baseUrl.includes("?")?`${baseUrl}&schema=${schema}`:`${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

async function main(){
  const adminDb=new PrismaClient({datasources:{db:{url:baseUrl}}}); await adminDb.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`); await adminDb.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p=new PrismaClient({datasources:{db:{url:testUrl}}});

  const owner = await p.user.create({ data: { email:`lb_${Date.now()}@t.local`, name:"Owner", passwordHash:"hash", role:"CUSTOMER" } });
  const admin = await p.user.create({ data: { email:`ad_${Date.now()}@t.local`, name:"Admin", passwordHash:"hash", role:"ADMIN" } });
  const other = await p.user.create({ data: { email:`ot_${Date.now()}@t.local`, name:"Other", passwordHash:"hash", role:"CUSTOMER" } });
  const cat = await p.localBusinessCategory.create({ data: { name:"Repair", slug:`repair-${Date.now()}`, isActive:true } });

  const biz = await p.localBusiness.create({ data: { ownerId: owner.id, name:"FixIt Dhaka", slug:`fixit-${Date.now()}`, description:"Repair services", categoryId: cat.id, addressLine1:"Road 1", country:"BD", division:"Dhaka", district:"Dhaka", upazila:"Dhanmondi", area:"Dhanmondi 27", latitude:23.7465, longitude:90.3760, timezone:"Asia/Dhaka", status:"DRAFT" } });

  await test("draft business is not public, active is public", async () => {
    const before = await p.localBusiness.count({ where: { status: "ACTIVE", id: biz.id } });
    assert.equal(before, 0);
    await p.localBusiness.update({ where: { id: biz.id }, data: { status: "ACTIVE", isVerified: true, verifiedAt: new Date() } });
    const after = await p.localBusiness.count({ where: { status: "ACTIVE", id: biz.id } });
    assert.equal(after, 1);
  });

  await test("ownership and moderation fields persist", async () => {
    const found = await p.localBusiness.findUnique({ where: { id: biz.id } });
    assert.equal(found.ownerId, owner.id);
    await p.localBusiness.update({ where: { id: biz.id }, data: { status: "SUSPENDED", moderationReason: "Policy", reviewedById: admin.id, reviewedAt: new Date(), isVerified: true } });
    const suspended = await p.localBusiness.findUnique({ where: { id: biz.id } });
    assert.equal(suspended.status, "SUSPENDED");
    assert.equal(suspended.reviewedById, admin.id);
  });

  await test("inquiry is created for active business and linked to sender/business", async () => {
    await p.localBusiness.update({ where: { id: biz.id }, data: { status: "ACTIVE" } });
    const inquiry = await p.localBusinessInquiry.create({ data: { businessId: biz.id, senderId: other.id, subject:"Need help", message:"Do you repair laptops?", contactPhone:"01700000000" } });
    assert.equal(inquiry.status, "OPEN");
    const list = await p.localBusinessInquiry.findMany({ where: { businessId: biz.id } });
    assert.equal(list.length, 1);
    assert.equal(list[0].senderId, other.id);
  });

  await p.$disconnect();
  const cleanup=new PrismaClient({datasources:{db:{url:baseUrl}}}); await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e)=>{ console.error(e); process.exit(1); });
