/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { OrderStatus, Prisma, ReviewStatus, UserRole } from "@skillbridge/prisma";
import { ReviewsService } from "./reviews.service";

type Order = { id: string; orderNumber: string; status: OrderStatus; customerId: string; freelancerId: string };
type Review = { id: string; orderId: string; reviewerId: string; revieweeId: string; rating: number; comment: string | null; status: ReviewStatus; createdAt: Date; moderatedAt: Date | null; moderatedById: string | null };

class FakePrisma {
  public orders: Order[] = [{ id: "o1", orderNumber: "ORD-1", status: OrderStatus.COMPLETED, customerId: "cust-1", freelancerId: "free-1" }];
  public reviews: Review[] = [];
  public order = { findUnique: async ({ where }: { where: { id: string } }) => this.orders.find((o) => o.id === where.id) ?? null };
  public review = {
    create: async ({ data }: any) => { if (this.reviews.some((r) => r.orderId === data.orderId && r.reviewerId === data.reviewerId)) { throw new Prisma.PrismaClientKnownRequestError("P2002", { code: "P2002", clientVersion: "test" } as any); } const row: Review = { id: `r-${this.reviews.length + 1}`, createdAt: new Date(), moderatedAt: null, moderatedById: null, ...data }; this.reviews.push(row); return this.hydrate(row); },
    findMany: async () => this.reviews.map((r) => this.hydrate(r)),
    count: async ({ where }: any) => this.reviews.filter((r) => (!where.revieweeId || r.revieweeId === where.revieweeId) && (!where.status || r.status === where.status) && (!where.reviewerId || r.reviewerId === where.reviewerId)).length,
    aggregate: async ({ where }: any) => { const rows = this.reviews.filter((r) => (!where.revieweeId || r.revieweeId === where.revieweeId) && (!where.status || r.status === where.status)); return { _avg: { rating: rows.length ? rows.reduce((s, r) => s + r.rating, 0) / rows.length : null }, _count: { _all: rows.length } }; },
    findUnique: async ({ where }: { where: { id: string } }) => { const r = this.reviews.find((x) => x.id === where.id); return r ? this.hydrate(r) : null; },
    update: async ({ where, data }: any) => { const r = this.reviews.find((x) => x.id === where.id)!; Object.assign(r, data); return this.hydrate(r); },
  };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  private hydrate(r: Review) { return { ...r, reviewer: { id: r.reviewerId, name: "C", role: "CUSTOMER" }, reviewee: { id: r.revieweeId, name: "F", role: "FREELANCER" }, order: { id: r.orderId, orderNumber: "ORD-1", status: OrderStatus.COMPLETED } }; }
}

function make() {
  const prisma = new FakePrisma();
  const notifications = { create: async () => ({}) };
  const audit = { log: async () => ({}) }; const svc = new ReviewsService(prisma as any, notifications as any, audit as any);
  return { prisma, svc };
}

void test("eligible customer can review completed own order", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5, comment: "Great" });
  assert.equal(r.revieweeId, "free-1");
  assert.equal(r.reviewerId, "cust-1");
});

void test("incomplete order cannot be reviewed", async () => {
  const { prisma, svc } = make();
  prisma.orders[0].status = OrderStatus.IN_PROGRESS;
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 }), ConflictException);
});

void test("cross-user cannot review someone else's order", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "other-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 }), ForbiddenException);
});

void test("duplicate review is rejected", async () => {
  const { svc } = make();
  await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 });
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 4 }), ConflictException);
});

void test("invalid rating rejected", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 6 }), BadRequestException);
});

void test("only admin can moderate", async () => {
  const { svc } = make();
  const r = await svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, { orderId: "o1", rating: 5 });
  await assert.rejects(() => svc.moderate({ id: "cust-1", role: UserRole.CUSTOMER }, r.id, ReviewStatus.HIDDEN), ForbiddenException);
  const hidden = await svc.moderate({ id: "admin-1", role: UserRole.ADMIN }, r.id, ReviewStatus.HIDDEN);
  assert.equal(hidden.status, ReviewStatus.HIDDEN);
});
