/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { ConflictException, ForbiddenException } from "@nestjs/common";
import { OrderStatus, UserRole } from "@skillbridge/prisma";
import { OrdersService } from "./orders.service";

type Order = { id: string; orderNumber: string; contractId: string; customerId: string; freelancerId: string; status: OrderStatus; startedAt: Date | null; submittedAt: Date | null; completedAt: Date | null; cancelledAt: Date | null; createdAt: Date; updatedAt: Date };
type Activity = { id: string; orderId: string; actorId: string; action: string; previousStatus: OrderStatus | null; newStatus: OrderStatus | null; message: string | null; createdAt: Date };

class FakePrisma {
  public orders: Order[] = [{ id: "o1", orderNumber: "ORD-1", contractId: "c1", customerId: "cust-1", freelancerId: "free-1", status: OrderStatus.CREATED, startedAt: null, submittedAt: null, completedAt: null, cancelledAt: null, createdAt: new Date(), updatedAt: new Date() }];
  public activities: Activity[] = [];
  public contract = { revisionLimit: 1 };
  public order = {
    findMany: async () => this.orders.map((o) => this.hydrate(o)),
    findUnique: async ({ where }: { where: { id: string } }) => { const o = this.orders.find((x) => x.id === where.id); return o ? this.hydrate(o) : null; },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Order> }) => { const o = this.orders.find((x) => x.id === where.id)!; Object.assign(o, data); o.updatedAt = new Date(); return this.hydrate(o); },
  };
  // Fulfillment transitions require a settled payment (15C.3 gate); the fake
  // hydrates a SUCCEEDED payment for every order.
  public payment = { findUnique: async () => ({ status: "SUCCEEDED" }) };
  public notifications: Array<Record<string, unknown>> = [];
  public notification = { create: async ({ data }: { data: Record<string, unknown> }) => { const row = { id: `n-${this.notifications.length + 1}`, ...data }; this.notifications.push(row); return row; } };
  public orderActivity = {
    findMany: async ({ where }: { where: { orderId: string } }) => this.activities.filter((a) => a.orderId === where.orderId).map((a) => ({ ...a, actor: { id: a.actorId, name: "User", role: "CUSTOMER" } })),
    create: async ({ data }: { data: Omit<Activity, "id" | "createdAt"> }) => { const row = { id: `a-${this.activities.length + 1}`, createdAt: new Date(), ...data }; this.activities.push(row as Activity); return row; },
    count: async ({ where }: { where: { orderId: string; action: string } }) => this.activities.filter((a) => a.orderId === where.orderId && a.action === where.action).length,
  };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  public $queryRaw = async () => [1];
  private hydrate(o: Order) { return { ...o, contract: { id: o.contractId, contractNumber: "CTR-1", title: "Contract", revisionLimit: 1, status: "ACTIVE" }, customer: { id: o.customerId, name: "Cust", role: "CUSTOMER" }, freelancer: { id: o.freelancerId, name: "Free", role: "FREELANCER" } }; }
}

function make() { const prisma = new FakePrisma(); const svc = new OrdersService(prisma as unknown as ConstructorParameters<typeof OrdersService>[0]); return { prisma, svc }; }

void test("freelancer can start and submit, customer can complete", async () => {
  const { svc, prisma } = make();
  await svc.start({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await svc.submit({ id: "free-1", role: UserRole.FREELANCER }, "o1", "done");
  const completed = await svc.complete({ id: "cust-1", role: UserRole.CUSTOMER }, "o1");
  assert.equal(completed.status, OrderStatus.COMPLETED);
  assert.equal(prisma.activities.length, 3);
});

void test("customer can request revision and freelancer restarts", async () => {
  const { svc } = make();
  await svc.start({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await svc.submit({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  const revised = await svc.requestRevision({ id: "cust-1", role: UserRole.CUSTOMER }, "o1", "Please fix");
  assert.equal(revised.status, OrderStatus.REVISION_REQUESTED);
  const restarted = await svc.start({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  assert.equal(restarted.status, OrderStatus.IN_PROGRESS);
});

void test("invalid transitions and unauthorized actions are blocked", async () => {
  const { svc } = make();
  await assert.rejects(() => svc.submit({ id: "free-1", role: UserRole.FREELANCER }, "o1"), ConflictException);
  await assert.rejects(() => svc.start({ id: "cust-1", role: UserRole.CUSTOMER } as never, "o1"), ForbiddenException);
});

void test("revision limit is enforced", async () => {
  const { svc } = make();
  await svc.start({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await svc.submit({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await svc.requestRevision({ id: "cust-1", role: UserRole.CUSTOMER }, "o1");
  await svc.start({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await svc.submit({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await assert.rejects(() => svc.requestRevision({ id: "cust-1", role: UserRole.CUSTOMER }, "o1"), ConflictException);
});


void test("cross-user cannot read order or activities", async () => {
  const { svc } = make();
  const outsider = { id: "other-1", role: UserRole.CUSTOMER };
  await assert.rejects(() => svc.getById(outsider, "o1"), ForbiddenException);
  await assert.rejects(() => svc.getActivities(outsider, "o1"), ForbiddenException);
});

void test("cross-user cannot mutate order", async () => {
  const { svc } = make();
  const outsider = { id: "other-1", role: UserRole.CUSTOMER };
  await assert.rejects(() => svc.start(outsider as never, "o1"), ForbiddenException);
  await assert.rejects(() => svc.cancel(outsider as never, "o1"), ForbiddenException);
});

void test("completed order cannot be restarted, submitted, or cancelled", async () => {
  const { svc } = make();
  await svc.start({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await svc.submit({ id: "free-1", role: UserRole.FREELANCER }, "o1");
  await svc.complete({ id: "cust-1", role: UserRole.CUSTOMER }, "o1");
  await assert.rejects(() => svc.start({ id: "free-1", role: UserRole.FREELANCER }, "o1"), ConflictException);
  await assert.rejects(() => svc.submit({ id: "free-1", role: UserRole.FREELANCER }, "o1"), ConflictException);
  await assert.rejects(() => svc.cancel({ id: "cust-1", role: UserRole.CUSTOMER }, "o1"), ConflictException);
});


void test("creates order notification for other party and not actor; no duplicate on invalid retry", async () => {
  const { prisma, svc } = make();
  await svc.start({ id: "free-1", role: UserRole.FREELANCER } as never, "o1");
  assert.equal(prisma.notifications.length, 1);
  assert.equal((prisma.notifications[0] as any).type, "ORDER_STARTED");
  assert.equal((prisma.notifications[0] as any).recipientId, "cust-1");
  assert.equal((prisma.notifications[0] as any).actorId, "free-1");
  const before = prisma.notifications.length;
  await assert.rejects(() => svc.start({ id: "free-1", role: UserRole.FREELANCER } as never, "o1"));
  assert.equal(prisma.notifications.length, before);
});
