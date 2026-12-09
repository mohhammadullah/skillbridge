/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { DisputeStatus, OrderStatus, Prisma, UserRole } from "@skillbridge/prisma";
import { DisputesService } from "./disputes.service";

type Order = { id: string; orderNumber: string; status: OrderStatus; customerId: string; freelancerId: string; contract: { currency: string } };
type Dispute = { id: string; orderId: string; openedById: string; againstUserId: string; reason: any; description: string; status: DisputeStatus; resolutionNote: string | null; resolvedById: string | null; resolvedAt: Date | null; createdAt: Date };

class FakePrisma {
  public orders: Order[] = [{ id: "o1", orderNumber: "ORD-1", status: OrderStatus.IN_PROGRESS, customerId: "cust-1", freelancerId: "free-1", contract: { currency: "BDT" } }];
  public disputes: Dispute[] = [];
  public messages: any[] = [];
  public order = { findUnique: async ({ where }: any) => this.orders.find((o) => o.id === where.id) ?? null };
  public dispute = {
    findFirst: async ({ where }: any) => this.disputes.find((d) => d.orderId === where.orderId && (where.status?.in as DisputeStatus[]).includes(d.status)) ?? null,
    create: async ({ data }: any) => { if (this.disputes.some((d) => d.orderId===data.orderId && ["OPEN","UNDER_REVIEW","AWAITING_CUSTOMER","AWAITING_PROVIDER"].includes(d.status))) { throw new Prisma.PrismaClientKnownRequestError("P2002", { code: "P2002", clientVersion: "test" } as any); } const row: Dispute = { id:`d-${this.disputes.length+1}`, createdAt:new Date(), resolutionNote:null, resolvedById:null, resolvedAt:null, ...data }; this.disputes.push(row); return this.hydrate(row); },
    findUnique: async ({ where }: any) => { const d=this.disputes.find((x)=>x.id===where.id); return d?this.hydrate(d):null; },
    findMany: async () => this.disputes.map((d)=>this.hydrate(d)),
    count: async () => this.disputes.length,
    update: async ({ where, data }: any) => { const d=this.disputes.find((x)=>x.id===where.id)!; Object.assign(d,data); return this.hydrate(d); },
  };
  public disputeMessage = { create: async ({ data }: any) => { const row={ id:`m-${this.messages.length+1}`, createdAt:new Date(), ...data }; this.messages.push(row); return row; } };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  public $executeRaw = async () => 1;
  private hydrate(d: Dispute) { const o=this.orders.find((x)=>x.id===d.orderId)!; return { ...d, order: { id:o.id, orderNumber:o.orderNumber, status:o.status, customerId:o.customerId, freelancerId:o.freelancerId }, openedBy:{id:d.openedById,name:"U",role:"CUSTOMER"}, againstUser:{id:d.againstUserId,name:"F",role:"FREELANCER"}, messages: this.messages.filter((m)=>m.disputeId===d.id).map((m)=>({ ...m, author:{id:m.authorId,name:"U",role:"CUSTOMER"} })) }; }
}

function make(){ const prisma=new FakePrisma(); const notifications={ create: async()=>({}) }; const audit={ log: async()=>({}) }; return { prisma, svc: new DisputesService(prisma as any, notifications as any, audit as any) }; }

void test("participant can open dispute for eligible order", async () => {
  const { svc } = make();
  const d = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", reason: "QUALITY_ISSUE" as any, description: "Work was not as agreed." });
  assert.equal(d.status, DisputeStatus.OPEN);
  assert.equal(d.againstUserId, "free-1");
});

void test("non-participant cannot open or read dispute", async () => {
  const { svc } = make();
  const d = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", reason: "OTHER" as any, description: "Problem happened here." });
  await assert.rejects(() => svc.create({ id: "stranger", role: UserRole.CUSTOMER }, { orderId: "o1", reason: "OTHER" as any, description: "Problem happened here." }), ForbiddenException);
  await assert.rejects(() => svc.getById({ id: "stranger", role: UserRole.CUSTOMER }, d.id), ForbiddenException);
});

void test("duplicate active dispute and invalid state rejected", async () => {
  const { prisma, svc } = make();
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", reason: "OTHER" as any, description: "Problem happened here." });
  await assert.rejects(() => svc.create({ id: "free-1", role: UserRole.FREELANCER }, { orderId: "o1", reason: "OTHER" as any, description: "Another problem here." }), ConflictException);
  prisma.orders[0].status = OrderStatus.CANCELLED;
  prisma.disputes = [];
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", reason: "OTHER" as any, description: "Problem happened here." }), ConflictException);
});

void test("admin transitions require note and valid flow", async () => {
  const { svc } = make();
  const d = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", reason: "OTHER" as any, description: "Problem happened here." });
  await assert.rejects(() => svc.adminUpdateStatus({ id: "cust-1", role: UserRole.CUSTOMER }, d.id, DisputeStatus.UNDER_REVIEW), ForbiddenException);
  await assert.rejects(() => svc.adminUpdateStatus({ id: "admin-1", role: UserRole.ADMIN }, d.id, DisputeStatus.RESOLVED), BadRequestException);
  const reviewing = await svc.adminUpdateStatus({ id: "admin-1", role: UserRole.ADMIN }, d.id, DisputeStatus.UNDER_REVIEW);
  assert.equal(reviewing.status, DisputeStatus.UNDER_REVIEW);
  const resolved = await svc.adminUpdateStatus({ id: "admin-1", role: UserRole.ADMIN }, d.id, DisputeStatus.RESOLVED, "Resolved in favor of customer record only.");
  assert.equal(resolved.status, DisputeStatus.RESOLVED);
});
