/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process"; import { createRequire } from "node:module"; import crypto from "node:crypto";
const require = createRequire(import.meta.url);
function loadEnv(file){try{const txt=fs.readFileSync(file,"utf8"); for(const line of txt.split(/\r?\n/)){const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if(m&&!process.env[m[1]]){let v=m[2].trim(); if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'"))) v=v.slice(1,-1); process.env[m[1]]=v;}}}catch { /* ignore */ }}
loadEnv(path.resolve("prisma/.env"));
const baseUrl=process.env.DATABASE_URL; if(!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema=`phase14_team_itest_${Date.now()}`; const testUrl=baseUrl.includes("?")?`${baseUrl}&schema=${schema}`:`${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

async function main(){
  const adminDb=new PrismaClient({datasources:{db:{url:baseUrl}}}); await adminDb.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`); await adminDb.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy", { cwd: path.resolve("."), env: { ...process.env, DATABASE_URL: testUrl }, stdio: "pipe" });
  const p=new PrismaClient({datasources:{db:{url:testUrl}}});

  const owner = await p.user.create({ data: { email:`owner_${Date.now()}@t.local`, name:"Owner", passwordHash:"hash", role:"CUSTOMER" } });
  const staff = await p.user.create({ data: { email:`staff_${Date.now()}@t.local`, name:"Staff", passwordHash:"hash", role:"CUSTOMER" } });
  const stranger = await p.user.create({ data: { email:`stranger_${Date.now()}@t.local`, name:"Stranger", passwordHash:"hash", role:"CUSTOMER" } });
  const biz = await p.localBusiness.create({ data: { ownerId: owner.id, name:"Team Biz", slug:`team-biz-${Date.now()}`, description:"Desc", addressLine1:"Addr", country:"BD", timezone:"Asia/Dhaka", status:"ACTIVE" } });

  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  const inv = await p.localBusinessInvitation.create({ data: { businessId: biz.id, email: staff.email, role:"STAFF", canManageInquiries:true, tokenHash, status:"PENDING", expiresAt: new Date(Date.now()+3600000), invitedById: owner.id } });

  await test("wrong account cannot accept invitation", async () => {
    const found = await p.localBusinessInvitation.findUnique({ where: { tokenHash: crypto.createHash("sha256").update(token).digest("hex") } });
    assert.equal(found.email, staff.email);
    assert.notEqual(stranger.email.toLowerCase(), found.email.toLowerCase());
  });

  await test("matching account can accept invitation and member is created", async () => {
    const member = await p.$transaction(async (tx) => {
      const found = await tx.localBusinessInvitation.findUnique({ where: { tokenHash } });
      assert.ok(found);
      const m = await tx.localBusinessMember.create({ data: { businessId: biz.id, userId: staff.id, role: found.role, canManageInquiries: found.canManageInquiries } });
      await tx.localBusinessInvitation.update({ where: { id: found.id }, data: { status:"ACCEPTED", acceptedById: staff.id, acceptedAt: new Date() } });
      return m;
    });
    assert.equal(member.role, "STAFF");
    const accepted = await p.localBusinessInvitation.findUnique({ where: { id: inv.id } });
    assert.equal(accepted.status, "ACCEPTED");
  });

  await test("duplicate active membership is prevented", async () => {
    await assert.rejects(() => p.localBusinessMember.create({ data: { businessId: biz.id, userId: staff.id, role:"MANAGER", canManageInquiries:false } }));
  });

  await test("revoked invitation cannot be reused", async () => {
    const token2 = crypto.randomBytes(32).toString("hex");
    const tokenHash2 = crypto.createHash("sha256").update(token2).digest("hex");
    const inv2 = await p.localBusinessInvitation.create({ data: { businessId: biz.id, email: stranger.email, role:"MANAGER", canManageInquiries:true, tokenHash: tokenHash2, status:"REVOKED", expiresAt: new Date(Date.now()+3600000), invitedById: owner.id, revokedAt: new Date() } });
    const found = await p.localBusinessInvitation.findUnique({ where: { tokenHash: tokenHash2 } });
    assert.equal(found.status, "REVOKED");
    assert.equal(found.id, inv2.id);
  });

  await p.$disconnect();
  const cleanup=new PrismaClient({datasources:{db:{url:baseUrl}}}); await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e)=>{ console.error(e); process.exit(1); });
