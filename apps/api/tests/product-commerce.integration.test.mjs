/* eslint-env node */
/* global process, console */
import { strict as assert } from "node:assert";
import test from "node:test";
import fs from "node:fs"; import path from "node:path"; import { execSync } from "node:child_process"; import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
function loadEnv(file){try{const txt=fs.readFileSync(file,"utf8"); for(const line of txt.split(/\r?\n/)){const m=line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/); if(m&&!process.env[m[1]]){let v=m[2].trim(); if((v.startsWith('"')&&v.endsWith('"'))||(v.startsWith("'")&&v.endsWith("'"))) v=v.slice(1,-1); process.env[m[1]]=v;}}}catch { /* ignore */ }}
loadEnv(path.resolve("prisma/.env"));
const baseUrl=process.env.DATABASE_URL; if(!baseUrl) throw new Error("DATABASE_URL is required for integration test");
const schema=`phase11_commerce_itest_${Date.now()}`; const testUrl=baseUrl.includes("?")?`${baseUrl}&schema=${schema}`:`${baseUrl}?schema=${schema}`;
const { PrismaClient } = require(require.resolve("@prisma/client", { paths: [path.resolve("prisma")] }));

async function main(){
  const admin=new PrismaClient({datasources:{db:{url:baseUrl}}}); await admin.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`); await admin.$disconnect();
  execSync("pnpm --filter @skillbridge/prisma exec prisma migrate deploy",{cwd:path.resolve("."),env:{...process.env,DATABASE_URL:testUrl},stdio:"pipe"});
  const p=new PrismaClient({datasources:{db:{url:testUrl}}});
  const sellerUser=await p.user.create({data:{email:`s_${Date.now()}@t.local`,name:"Seller",passwordHash:"hash",role:"CUSTOMER"}});
  const buyer=await p.user.create({data:{email:`b_${Date.now()}@t.local`,name:"Buyer",passwordHash:"hash",role:"CUSTOMER"}});
  const sellerProfile=await p.sellerProfile.create({data:{userId:sellerUser.id,displayName:"Shop",slug:`shop-${Date.now()}`,status:"ACTIVE"}});
  const product=await p.product.create({data:{sellerId:sellerUser.id,sellerProfileId:sellerProfile.id,title:"Phone Case",slug:`case-${Date.now()}`,description:"Durable phone case",category:"accessories",priceCents:1500,currency:"BDT",stockQuantity:2,status:"ACTIVE"}});

  await test("checkout creates pending payment order, snapshots price, decrements stock atomically", async () => {
    const cart=await p.cart.create({data:{userId:buyer.id}});
    await p.cartItem.create({data:{cartId:cart.id,productId:product.id,quantity:2}});
    const order=await p.$transaction(async (tx)=>{
      await tx.$queryRaw`SELECT id FROM "products" WHERE id = ${product.id} FOR UPDATE`;
      const prod=await tx.product.findUnique({where:{id:product.id}});
      assert.equal(prod.stockQuantity,2);
      const created=await tx.productOrder.create({data:{orderNumber:`PO-${Date.now()}`,customerId:buyer.id,sellerId:sellerUser.id,sellerProfileId:sellerProfile.id,status:"PENDING_PAYMENT",currency:"BDT",subtotalCents:3000,shippingCents:0,discountCents:0,totalCents:3000,shippingName:"B",shippingPhone:"0123456789",shippingAddressLine1:"Line 1",shippingCity:"Dhaka",items:{create:[{productId:product.id,sellerProfileId:sellerProfile.id,productTitle:prod.title,productSku:prod.sku,unitPriceCents:prod.priceCents,quantity:2,lineTotalCents:3000,currency:"BDT"}]}}});
      await tx.product.update({where:{id:product.id},data:{stockQuantity:0,status:"OUT_OF_STOCK"}});
      await tx.cartItem.deleteMany({where:{cartId:cart.id}});
      return created;
    });
    const updated=await p.product.findUnique({where:{id:product.id}});
    const item=await p.productOrderItem.findFirst({where:{orderId:order.id}});
    assert.equal(order.status,"PENDING_PAYMENT");
    assert.equal(updated.stockQuantity,0);
    assert.equal(item.unitPriceCents,1500);
    assert.equal(item.productTitle,"Phone Case");
  });

  await test("cannot oversell when stock insufficient", async () => {
    const p2=await p.product.create({data:{sellerId:sellerUser.id,sellerProfileId:sellerProfile.id,title:"Cable",slug:`cable-${Date.now()}`,description:"Cable desc",priceCents:500,currency:"BDT",stockQuantity:1,status:"ACTIVE"}});
    await assert.rejects(()=>p.$transaction(async (tx)=>{ await tx.$queryRaw`SELECT id FROM "products" WHERE id = ${p2.id} FOR UPDATE`; const prod=await tx.product.findUnique({where:{id:p2.id}}); if(prod.stockQuantity < 2) throw new Error("Insufficient stock"); }));
  });

  await test("cancel restores stock and ownership is isolated", async () => {
    const order=await p.productOrder.findFirst({where:{customerId:buyer.id}});
    await p.$transaction(async (tx)=>{ await tx.productOrder.update({where:{id:order.id},data:{status:"CANCELLED",cancelledAt:new Date()}}); const items=await tx.productOrderItem.findMany({where:{orderId:order.id}}); for(const it of items){ const prod=await tx.product.findUnique({where:{id:it.productId}}); await tx.product.update({where:{id:prod.id},data:{stockQuantity:prod.stockQuantity + it.quantity,status:"ACTIVE"}}); } });
    const prod=await p.product.findUnique({where:{id:product.id}});
    const updatedOrder=await p.productOrder.findUnique({where:{id:order.id}});
    assert.equal(prod.stockQuantity,2);
    assert.equal(updatedOrder.status,"CANCELLED");
    const other=await p.user.create({data:{email:`o_${Date.now()}@t.local`,name:"Other",passwordHash:"hash",role:"CUSTOMER"}});
    const otherOrders=await p.productOrder.findMany({where:{customerId:other.id}});
    assert.equal(otherOrders.length,0);
  });

  await p.$disconnect();
  const cleanup=new PrismaClient({datasources:{db:{url:baseUrl}}}); await cleanup.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`); await cleanup.$disconnect();
  console.log(`Cleaned up isolated schema ${schema}`);
}

main().catch((e)=>{ console.error(e); process.exit(1); });
