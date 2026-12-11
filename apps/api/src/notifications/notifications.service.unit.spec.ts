/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { ForbiddenException } from "@nestjs/common";
import { NotificationType } from "@skillbridge/prisma";
import { NotificationsService } from "./notifications.service";

type N = { id: string; recipientId: string; actorId: string | null; type: NotificationType; title: string; body: string; resourceType: string; resourceId: string; readAt: Date | null; createdAt: Date };

class FakePrisma {
  public rows: N[] = [];
  private seq = 1;
  public notification = {
    create: async ({ data, select }: any) => { const row: N = { id: `n-${++this.seq}`, createdAt: new Date(`2026-12-07T00:00:${String(this.seq).padStart(2,"0")}Z`), readAt: null, ...data }; this.rows.push(row); return this.project(row, select); },
    createMany: async ({ data }: any) => { for (const d of data) this.rows.push({ id: `n-${++this.seq}`, createdAt: new Date(), readAt: null, actorId: d.actorId ?? null, ...d }); return { count: data.length }; },
    findMany: async (args: any) => { let rows = this.rows.filter((r) => r.recipientId === args.where.recipientId).sort((a,b)=> b.createdAt.getTime()-a.createdAt.getTime() || b.id.localeCompare(a.id)); if (args.cursor) { const idx = rows.findIndex((r)=>r.id===args.cursor.id); rows = rows.slice(idx+1); } return rows.slice(0, args.take).map((r)=>this.project(r,args.select)); },
    findUnique: async ({ where, select }: any) => { const r = this.rows.find((x)=>x.id===where.id); return r ? this.project(r, select) : null; },
    count: async ({ where }: any) => this.rows.filter((r)=>r.recipientId===where.recipientId && (where.readAt === null ? r.readAt===null : true)).length,
    update: async ({ where, data, select }: any) => { const r = this.rows.find((x)=>x.id===where.id)!; Object.assign(r,data); return this.project(r,select); },
    updateMany: async ({ where, data }: any) => { let n=0; for(const r of this.rows){ if(r.recipientId===where.recipientId && r.readAt===null){ r.readAt=data.readAt; n++; } } return {count:n}; },
    delete: async ({ where }: any) => { const i=this.rows.findIndex((x)=>x.id===where.id); const [r]=this.rows.splice(i,1); return r; },
  };
  private project(r: N, select: any) { if(!select) return r; const out: any = {}; for(const k of Object.keys(select)) { if(k==='actor') out.actor=null; else (out as any)[k]=(r as any)[k]; } return out; }
}

function make(){ const prisma=new FakePrisma(); const svc=new NotificationsService(prisma as any, { dispatch: async () => undefined } as any); return {prisma,svc}; }

void test("recipient can list/read/delete own notification and non-recipient cannot", async () => {
  const { svc } = make();
  const n = await svc.create({ recipientId:"u1", actorId:"u2", type: NotificationType.NEW_MESSAGE, title:"t", body:"b", resourceType:"ORDER", resourceId:"o1" });
  assert.ok(n);
  const list = await svc.listForUser({ id:"u1" });
  assert.equal(list.items.length, 1);
  await assert.rejects(()=>svc.markRead({id:"u2"}, n!.id), ForbiddenException);
  await assert.rejects(()=>svc.delete({id:"u2"}, n!.id), ForbiddenException);
  const read = await svc.markRead({id:"u1"}, n!.id);
  assert.ok(read.readAt);
  const del = await svc.delete({id:"u1"}, n!.id);
  assert.equal(del.deleted, true);
});

void test("mark-all-read affects only current user and unread count is accurate", async () => {
  const { svc } = make();
  await svc.create({ recipientId:"u1", actorId:"u2", type: NotificationType.ORDER_STARTED, title:"t", body:"b", resourceType:"ORDER", resourceId:"o1" });
  await svc.create({ recipientId:"u1", actorId:"u2", type: NotificationType.ORDER_COMPLETED, title:"t2", body:"b2", resourceType:"ORDER", resourceId:"o1" });
  await svc.create({ recipientId:"u2", actorId:"u1", type: NotificationType.ORDER_STARTED, title:"t3", body:"b3", resourceType:"ORDER", resourceId:"o2" });
  assert.equal((await svc.unreadCount({id:"u1"})).count, 2);
  await svc.markAllRead({id:"u1"});
  assert.equal((await svc.unreadCount({id:"u1"})).count, 0);
  assert.equal((await svc.unreadCount({id:"u2"})).count, 1);
});

void test("self-notification is suppressed", async () => {
  const { svc } = make();
  const n = await svc.create({ recipientId:"u1", actorId:"u1", type: NotificationType.NEW_MESSAGE, title:"t", body:"b", resourceType:"ORDER", resourceId:"o1" });
  assert.equal(n, null);
});


void test("pagination is stable and cursor-based", async () => {
  const { svc } = make();
  await svc.create({ recipientId:"u1", actorId:"u2", type: NotificationType.ORDER_STARTED, title:"t1", body:"b", resourceType:"ORDER", resourceId:"o1" });
  await svc.create({ recipientId:"u1", actorId:"u2", type: NotificationType.ORDER_STARTED, title:"t2", body:"b", resourceType:"ORDER", resourceId:"o2" });
  await svc.create({ recipientId:"u1", actorId:"u2", type: NotificationType.ORDER_STARTED, title:"t3", body:"b", resourceType:"ORDER", resourceId:"o3" });
  const p1 = await svc.listForUser({ id:"u1" }, undefined, 2);
  assert.equal(p1.items.length, 2);
  assert.ok(p1.nextCursor);
  const p2 = await svc.listForUser({ id:"u1" }, p1.nextCursor ?? undefined, 2);
  assert.equal(p2.items.length, 1);
  const ids = new Set([...p1.items.map((n:any)=>n.id), ...p2.items.map((n:any)=>n.id)]);
  assert.equal(ids.size, 3);
});

void test("non-recipient cannot read notification (invalid/inaccessible)", async () => {
  const { svc } = make();
  const n = await svc.create({ recipientId:"u1", actorId:"u2", type: NotificationType.ORDER_STARTED, title:"t", body:"b", resourceType:"ORDER", resourceId:"o1" });
  await assert.rejects(()=>svc.markRead({id:"intruder"}, n!.id), ForbiddenException);
});
