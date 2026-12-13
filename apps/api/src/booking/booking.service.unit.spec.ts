/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import { BookingStatus, ServiceStatus, UserRole } from "@skillbridge/prisma";
import { BookingService } from "./booking.service";

type User = { id: string; role: UserRole; name: string | null };
type Service = { id: string; ownerId: string; status: ServiceStatus; isActive: boolean; type: string; deliveryMode: string; title: string; slug: string };
type Availability = { id: string; freelancerId: string; timezone: string; slotDurationMinutes: number; bufferMinutes: number };
type Rule = { id: string; availabilityId: string; dayOfWeek: number; startTime: string; endTime: string; isEnabled: boolean };
type ExceptionRow = { id: string; freelancerId: string; date: Date; isAvailable: boolean; startTime: string | null; endTime: string | null; reason: string | null; createdAt: Date };
type Booking = { id: string; customerId: string; freelancerId: string; serviceId: string; startAt: Date; endAt: Date; timezone: string; status: BookingStatus; customerNotes: string | null; freelancerNotes: string | null; createdAt: Date; updatedAt: Date };

class FakePrisma {
  public users: User[] = [
    { id: "cust-1", role: UserRole.CUSTOMER, name: "Cust" },
    { id: "free-1", role: UserRole.FREELANCER, name: "Free" },
    { id: "free-2", role: UserRole.FREELANCER, name: "Free2" },
  ];
  public services: Service[] = [{ id: "svc-1", ownerId: "free-1", status: ServiceStatus.APPROVED, isActive: true, type: "DIGITAL", deliveryMode: "REMOTE", title: "Svc", slug: "svc" }];
  public availabilities: Availability[] = [];
  public rules: Rule[] = [];
  public exceptions: ExceptionRow[] = [];
  public bookings: Booking[] = [];
  private seq = 1;

  public freelancerAvailability = {
    findUnique: async (args: { where: { freelancerId: string }; include?: { weeklyRules?: unknown } }) => {
      const row = this.availabilities.find((a) => a.freelancerId === args.where.freelancerId);
      if (!row) return null;
      return { ...row, weeklyRules: args.include?.weeklyRules ? this.rules.filter((r) => r.availabilityId === row.id) : undefined };
    },
    upsert: async (args: { where: { freelancerId: string }; create: any; update: any; include?: { weeklyRules?: unknown } }) => {
      let row = this.availabilities.find((a) => a.freelancerId === args.where.freelancerId);
      if (!row) {
        row = { id: `av-${++this.seq}`, freelancerId: args.create.freelancerId, timezone: args.create.timezone, slotDurationMinutes: args.create.slotDurationMinutes, bufferMinutes: args.create.bufferMinutes };
        this.availabilities.push(row);
        for (const r of args.create.weeklyRules.create as Array<{ dayOfWeek: number; startTime: string; endTime: string; isEnabled?: boolean }>) this.rules.push({ id: `r-${++this.seq}`, availabilityId: row.id, dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isEnabled: r.isEnabled ?? true });
      } else {
        row.timezone = args.update.timezone; row.slotDurationMinutes = args.update.slotDurationMinutes; row.bufferMinutes = args.update.bufferMinutes;
        this.rules = this.rules.filter((r) => r.availabilityId !== row!.id);
        for (const r of args.update.weeklyRules.create as Array<{ dayOfWeek: number; startTime: string; endTime: string; isEnabled?: boolean }>) this.rules.push({ id: `r-${++this.seq}`, availabilityId: row.id, dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime, isEnabled: r.isEnabled ?? true });
      }
      return { ...row, weeklyRules: args.include?.weeklyRules ? this.rules.filter((r) => r.availabilityId === row!.id) : undefined };
    },
  };
  public freelancerAvailabilityException = {
    findMany: async (args: { where: { freelancerId: string; date?: Date | { gte?: Date } } }) => this.exceptions.filter((e) => {
      if (e.freelancerId !== args.where.freelancerId) return false;
      const d = args.where.date;
      if (d instanceof Date) return e.date.getTime() === d.getTime();
      if (d && typeof d === "object" && "gte" in d && d.gte) return e.date >= d.gte;
      return true;
    }).sort((a, b) => a.date.getTime() - b.date.getTime()),
    findUnique: async ({ where }: { where: { id: string } }) => this.exceptions.find((e) => e.id === where.id) ?? null,
    create: async ({ data }: { data: Omit<ExceptionRow, "id" | "createdAt"> }) => { const row = { id: `ex-${++this.seq}`, createdAt: new Date(), ...data }; this.exceptions.push(row); return row; },
    delete: async ({ where }: { where: { id: string } }) => { const i = this.exceptions.findIndex((e) => e.id === where.id); const [r] = this.exceptions.splice(i, 1); return r; },
  };
  public service = { findUnique: async ({ where }: { where: { id: string } }) => this.services.find((s) => s.id === where.id) ?? null };
  public booking = {
    findMany: async (args: { where?: any; skip?: number; take?: number }) => this.filterBookings(args.where).sort((a, b) => b.startAt.getTime() - a.startAt.getTime()).slice(args.skip ?? 0, (args.skip ?? 0) + (args.take ?? 20)).map((b) => this.hydrateBooking(b)),
    findFirst: async (args: { where?: any }) => { const b = this.filterBookings(args.where)[0]; return b ? this.hydrateBooking(b) : null; },
    findUnique: async ({ where }: { where: { id: string } }) => { const b = this.bookings.find((x) => x.id === where.id); return b ? this.hydrateBooking(b) : null; },
    count: async (args: { where?: any }) => this.filterBookings(args.where).length,
    create: async ({ data }: { data: any }) => { const row: Booking = { id: `bk-${++this.seq}`, createdAt: new Date(), updatedAt: new Date(), freelancerNotes: null, ...data }; this.bookings.push(row); return this.hydrateBooking(row); },
    update: async ({ where, data }: { where: { id: string }; data: any }) => { const row = this.bookings.find((b) => b.id === where.id)!; Object.assign(row, data); row.updatedAt = new Date(); return this.hydrateBooking(row); },
  };
  public async $transaction<T>(arg: ((tx: FakePrisma) => Promise<T>) | Array<Promise<unknown>>): Promise<T> {
    if (Array.isArray(arg)) return Promise.all(arg) as Promise<T>;
    return arg(this);
  }
  public notifications: Array<Record<string, unknown>> = [];
  public notification = { create: async ({ data }: { data: Record<string, unknown> }) => { const row = { id: `n-${++this.seq}`, ...data }; this.notifications.push(row); return row; } };
  public $queryRaw = async () => [1];
  private filterBookings(where: any): Booking[] {
    if (!where) return [...this.bookings];
    return this.bookings.filter((b) => {
      if (where.id?.not && b.id === where.id.not) return false;
      if (where.freelancerId && b.freelancerId !== where.freelancerId) return false;
      if (where.customerId && b.customerId !== where.customerId) return false;
      if (where.serviceId && b.serviceId !== where.serviceId) return false;
      if (where.status?.in && !where.status.in.includes(b.status)) return false;
      if (where.status && !where.status.in && b.status !== where.status) return false;
      if (where.startAt?.lt && !(b.startAt < where.startAt.lt)) return false;
      if (where.endAt?.gt && !(b.endAt > where.endAt.gt)) return false;
      return true;
    });
  }
  private hydrateBooking(b: Booking) {
    return {
      ...b,
      service: { id: "svc-1", title: "Svc", slug: "svc", ownerId: "free-1", type: "DIGITAL", deliveryMode: "REMOTE" },
      customer: this.users.find((u) => u.id === b.customerId) ?? { id: b.customerId, name: null, role: UserRole.CUSTOMER },
      freelancer: this.users.find((u) => u.id === b.freelancerId) ?? { id: b.freelancerId, name: null, role: UserRole.FREELANCER },
    };
  }
}

function make() { const prisma = new FakePrisma(); const svc = new BookingService(prisma as unknown as ConstructorParameters<typeof BookingService>[0]); return { prisma, svc }; }

// Future-relative Monday (weekly rule below is Mondays 09:00-12:00 UTC) so the
// spec never time-bombs when the run date passes a hard-coded fixture date.
function nextMondayStr(): string {
  const now = new Date();
  const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  let add = (8 - d.getUTCDay()) % 7;
  if (add === 0) add = 7;
  d.setUTCDate(d.getUTCDate() + add);
  return d.toISOString().slice(0, 10);
}
const MONDAY_STR = nextMondayStr();
async function seedAvailability(svc: BookingService) {
  await svc.upsertMyAvailability({ id: "free-1", role: UserRole.FREELANCER } as never, { timezone: "UTC", slotDurationMinutes: 60, bufferMinutes: 0, weeklyRules: [{ dayOfWeek: 1, startTime: "09:00", endTime: "12:00", isEnabled: true }] } as never);
}

void test("customer can create a valid booking and unauthorized role is blocked", async () => {
  const { svc } = make(); await seedAvailability(svc);
  await assert.rejects(() => svc.createBooking({ id: "free-1", role: UserRole.FREELANCER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never), ForbiddenException);
  const booking = await svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never);
  assert.equal(booking.status, BookingStatus.REQUESTED);
  assert.equal(booking.freelancerId, "free-1");
});

void test("rejects invalid/outside-schedule/unavailable/past bookings", async () => {
  const { svc } = make(); await seedAvailability(svc);
  await assert.rejects(() => svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "08:00", timezone: "UTC" } as never), BadRequestException);
  await assert.rejects(() => svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: "2020-01-01", startTime: "09:00", timezone: "UTC" } as never), BadRequestException);
  await svc.createException({ id: "free-1", role: UserRole.FREELANCER } as never, { date: MONDAY_STR, isAvailable: false } as never);
  await assert.rejects(() => svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never), BadRequestException);
});

void test("prevents double booking and supports accept transition", async () => {
  const { svc } = make(); await seedAvailability(svc);
  const b = await svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never);
  await assert.rejects(() => svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never), ConflictException);
  const accepted = await svc.acceptBooking({ id: "free-1", role: UserRole.FREELANCER } as never, b.id);
  assert.equal(accepted.status, BookingStatus.ACCEPTED);
});

void test("invalid status transitions are rejected", async () => {
  const { svc } = make(); await seedAvailability(svc);
  const b = await svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never);
  await svc.rejectBooking({ id: "free-1", role: UserRole.FREELANCER } as never, b.id);
  await assert.rejects(() => svc.acceptBooking({ id: "free-1", role: UserRole.FREELANCER } as never, b.id), BadRequestException);
});

void test("ownership and role checks are enforced", async () => {
  const { svc } = make(); await seedAvailability(svc);
  const b = await svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: "2026-12-28", startTime: "09:00", timezone: "UTC" } as never);
  await assert.rejects(() => svc.acceptBooking({ id: "free-2", role: UserRole.FREELANCER } as never, b.id), ForbiddenException);
  await assert.rejects(() => svc.getBooking({ id: "free-2", role: UserRole.FREELANCER } as never, b.id), ForbiddenException);
  const cancelled = await svc.cancelBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, b.id);
  assert.equal(cancelled.status, BookingStatus.CANCELLED);
});


void test("creates notification for other party on accept and not for actor", async () => {
  const { prisma, svc } = make(); await seedAvailability(svc);
  const booking = await svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never);
  await svc.acceptBooking({ id: "free-1", role: UserRole.FREELANCER } as never, booking.id);
  assert.equal(prisma.notifications.length, 1);
  assert.equal((prisma.notifications[0] as any).recipientId, "cust-1");
  assert.equal((prisma.notifications[0] as any).actorId, "free-1");
  assert.equal((prisma.notifications[0] as any).type, "BOOKING_ACCEPTED");
});

void test("failed transition does not create notification", async () => {
  const { prisma, svc } = make(); await seedAvailability(svc);
  const booking = await svc.createBooking({ id: "cust-1", role: UserRole.CUSTOMER } as never, { serviceId: "svc-1", date: MONDAY_STR, startTime: "09:00", timezone: "UTC" } as never);
  await svc.acceptBooking({ id: "free-1", role: UserRole.FREELANCER } as never, booking.id);
  const before = prisma.notifications.length;
  await assert.rejects(() => svc.acceptBooking({ id: "free-1", role: UserRole.FREELANCER } as never, booking.id));
  assert.equal(prisma.notifications.length, before);
});
