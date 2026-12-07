/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { BookingStatus, ContractStatus, OrderStatus, UserRole } from "@skillbridge/prisma";
import { ContractsService } from "./contracts.service";

type Booking = { id: string; customerId: string; freelancerId: string; status: BookingStatus; serviceId: string; startAt: Date; endAt: Date };
type Contract = { id: string; contractNumber: string; bookingId: string; customerId: string; freelancerId: string; createdById: string; title: string; description: string; scope: string; deliverables: unknown; totalAmountCents: number; currency: string; startAt: Date; dueAt: Date; revisionLimit: number; cancellationPolicy: string; termsSnapshot: string; status: ContractStatus; sentAt: Date | null; customerAcceptedAt: Date | null; freelancerAcceptedAt: Date | null; rejectedAt: Date | null; cancelledAt: Date | null; activatedAt: Date | null; createdAt: Date; updatedAt: Date };
type Order = { id: string; orderNumber: string; contractId: string; customerId: string; freelancerId: string; status: OrderStatus };

class FakePrisma {
  public bookings: Booking[] = [
    { id: "b1", customerId: "cust-1", freelancerId: "free-1", status: BookingStatus.ACCEPTED, serviceId: "svc-1", startAt: new Date("2026-12-08T09:00:00Z"), endAt: new Date("2026-12-08T10:00:00Z") },
  ];
  public contracts: Contract[] = [];
  public orders: Order[] = [];
  public activities: Array<Record<string, unknown>> = [];
  private seq = 1;

  public booking = { findUnique: async ({ where }: { where: { id: string } }) => this.bookings.find((b) => b.id === where.id) ?? null };
  public contract = {
    findUnique: async ({ where }: { where: { id?: string; bookingId?: string } }) => this.contracts.find((c) => c.id === where.id || c.bookingId === where.bookingId) ?? null,
    findUniqueOrThrow: async ({ where }: { where: { id: string } }) => { const c = this.contracts.find((x) => x.id === where.id); if (!c) throw new Error("not found"); return this.hydrate(c); },
    create: async ({ data }: { data: Record<string, unknown> }) => {
      if (this.contracts.some((c) => c.bookingId === data.bookingId)) { const err = new Error("P2002") as Error & { code: string }; err.code = "P2002"; throw err; }
      const row = { id: `ctr-${++this.seq}`, contractNumber: data.contractNumber, bookingId: data.bookingId, customerId: data.customerId, freelancerId: data.freelancerId, createdById: data.createdById, title: data.title, description: data.description, scope: data.scope, deliverables: data.deliverables, totalAmountCents: data.totalAmountCents, currency: data.currency, startAt: data.startAt, dueAt: data.dueAt, revisionLimit: data.revisionLimit, cancellationPolicy: data.cancellationPolicy, termsSnapshot: data.termsSnapshot, status: data.status, sentAt: null, customerAcceptedAt: null, freelancerAcceptedAt: null, rejectedAt: null, cancelledAt: null, activatedAt: null, createdAt: new Date(), updatedAt: new Date() } as Contract;
      this.contracts.push(row); return this.hydrate(row);
    },
    update: async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => { const row = this.contracts.find((c) => c.id === where.id)!; Object.assign(row, data); row.updatedAt = new Date(); return this.hydrate(row); },
    findMany: async () => this.contracts.map((c) => this.hydrate(c)),
  };
  public order = {
    findUnique: async ({ where }: { where: { contractId?: string; id?: string } }) => this.orders.find((o) => o.contractId === where.contractId || o.id === where.id) ?? null,
    create: async ({ data }: { data: Record<string, unknown> }) => { if (this.orders.some((o) => o.contractId === data.contractId)) { const err = new Error("P2002") as Error & { code: string }; err.code = "P2002"; throw err; } const row = { id: `ord-${++this.seq}`, orderNumber: String(data.orderNumber), contractId: String(data.contractId), customerId: String(data.customerId), freelancerId: String(data.freelancerId), status: data.status as OrderStatus }; this.orders.push(row); return row; },
  };
  public orderActivity = { create: async ({ data }: { data: Record<string, unknown> }) => { this.activities.push(data); return data; } };
  public notifications: Array<Record<string, unknown>> = [];
  public notification = { create: async ({ data }: { data: Record<string, unknown> }) => { const row = { id: `n-${++this.seq}`, ...data }; this.notifications.push(row); return row; } };
  public conversations: Array<{ id: string; orderId: string; type: string }> = [];
  public conversation = {
    findUnique: async ({ where }: { where: { orderId?: string } }) => this.conversations.find((c) => c.orderId === where.orderId) ?? null,
    create: async ({ data }: { data: { orderId: string; type: string } }) => { const row = { id: `conv-${++this.seq}`, orderId: data.orderId, type: data.type }; this.conversations.push(row); return row; },
  };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  public $queryRaw = async () => [1];
  private hydrate(c: Contract) {
    const order = this.orders.find((o) => o.contractId === c.id);
    return { ...c, booking: { id: c.bookingId, status: "ACCEPTED", startAt: new Date(), endAt: new Date(), serviceId: "svc-1" }, customer: { id: c.customerId, name: "Cust", role: "CUSTOMER" }, freelancer: { id: c.freelancerId, name: "Free", role: "FREELANCER" }, order: order ? { id: order.id, orderNumber: order.orderNumber, status: order.status } : null };
  }
}

function make() { const prisma = new FakePrisma(); const svc = new ContractsService(prisma as unknown as ConstructorParameters<typeof ContractsService>[0]); return { prisma, svc }; }
const baseDto = { bookingId: "b1", title: "Contract title", description: "Description long enough", scope: "Scope long enough", deliverables: ["One"], totalAmountCents: 1000, currency: "BDT", startAt: "2026-12-10T00:00:00.000Z", dueAt: "2026-12-12T00:00:00.000Z", revisionLimit: 1, cancellationPolicy: "Policy text", terms: "Terms text long enough" };

void test("freelancer can create contract from accepted booking; duplicate blocked", async () => {
  const { svc } = make();
  const c = await svc.create({ id: "free-1", role: UserRole.FREELANCER }, baseDto as never);
  assert.equal(c.status, ContractStatus.DRAFT);
  await assert.rejects(() => svc.create({ id: "free-1", role: UserRole.FREELANCER }, baseDto as never), ConflictException);
});

void test("only booking freelancer can create contract and only accepted booking", async () => {
  const { svc, prisma } = make();
  await assert.rejects(() => svc.create({ id: "cust-1", role: UserRole.CUSTOMER }, baseDto as never), ForbiddenException);
  prisma.bookings[0].status = BookingStatus.REQUESTED;
  await assert.rejects(() => svc.create({ id: "free-1", role: UserRole.FREELANCER }, baseDto as never), BadRequestException);
});

void test("send + dual acceptance activates contract and creates exactly one order", async () => {
  const { svc, prisma } = make();
  const c = await svc.create({ id: "free-1", role: UserRole.FREELANCER }, baseDto as never);
  const sent = await svc.send({ id: "free-1", role: UserRole.FREELANCER }, c.id);
  assert.equal(sent.status, ContractStatus.PENDING_ACCEPTANCE);
  const accepted = await svc.accept({ id: "cust-1", role: UserRole.CUSTOMER }, c.id);
  assert.equal(accepted.status, ContractStatus.ACTIVE);
  assert.equal(prisma.orders.length, 1);
  assert.equal(prisma.orders[0].status, OrderStatus.CREATED);
  assert.equal(prisma.activities.length, 1);
});

void test("cannot edit after send and invalid party cannot accept", async () => {
  const { svc } = make();
  const c = await svc.create({ id: "free-1", role: UserRole.FREELANCER }, baseDto as never);
  await svc.send({ id: "free-1", role: UserRole.FREELANCER }, c.id);
  await assert.rejects(() => svc.update({ id: "free-1", role: UserRole.FREELANCER }, c.id, { title: "x" } as never), ConflictException);
  await assert.rejects(() => svc.accept({ id: "free-2", role: UserRole.FREELANCER } as never, c.id), ForbiddenException);
});


void test("cross-user cannot read or mutate another user's contract", async () => {
  const { svc } = make();
  const c = await svc.create({ id: "free-1", role: UserRole.FREELANCER }, baseDto as never);
  const outsider = { id: "other-1", role: UserRole.CUSTOMER };
  await assert.rejects(() => svc.getById(outsider, c.id), ForbiddenException);
  await assert.rejects(() => svc.send(outsider as never, c.id), ForbiddenException);
  await svc.send({ id: "free-1", role: UserRole.FREELANCER }, c.id);
  await assert.rejects(() => svc.accept(outsider, c.id), ForbiddenException);
  await assert.rejects(() => svc.reject(outsider, c.id), ForbiddenException);
  await assert.rejects(() => svc.cancel(outsider, c.id), ForbiddenException);
});


void test("creates contract notification for recipient and not actor on send", async () => {
  const { prisma, svc } = make();
  const contract = await svc.create({ id: "free-1", role: UserRole.FREELANCER } as never, { bookingId: "b1", title: "Website contract", description: "Build a business website", scope: "Scope details", deliverables: ["Site"], totalAmountCents: 5000, currency: "BDT", startAt: "2026-12-10T00:00:00.000Z", dueAt: "2026-12-12T00:00:00.000Z", revisionLimit: 1, cancellationPolicy: "No refunds after start", terms: "Terms snapshot", termsAccepted: true } as never);
  await svc.send({ id: "free-1", role: UserRole.FREELANCER } as never, contract.id);
  assert.equal(prisma.notifications.length, 1);
  assert.equal((prisma.notifications[0] as any).type, "CONTRACT_SENT");
  assert.equal((prisma.notifications[0] as any).recipientId, "cust-1");
  assert.equal((prisma.notifications[0] as any).actorId, "free-1");
});
