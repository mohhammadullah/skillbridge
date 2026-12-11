/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { AppointmentsService } from "./appointments.service";

function fakePrisma() {
  const deleted: any[] = [];
  const created: any[] = [];
  const profile = { id: "profile-1", userId: "free-1", isActive: true };
  const prisma: any = {
    appointmentProviderProfile: { findUnique: async () => profile },
    appointmentAvailabilityOverride: {
      deleteMany: async (args: any) => {
        deleted.push(args);
        return { count: 1 };
      },
      create: async (args: any) => {
        created.push(args);
        return { id: "ov-1", ...args.data };
      },
    },
    $transaction: async (fn: any) => fn(prisma),
  };
  return { prisma, deleted, created };
}

test("addOverride replaces any existing override for the same date", async () => {
  const { prisma, deleted, created } = fakePrisma();
  const svc = new AppointmentsService(prisma);
  const row = await svc.addOverride({ id: "free-1" }, { date: "2026-12-21", isAvailable: false, reason: "Holiday" });
  assert.equal(deleted.length, 1);
  assert.equal(deleted[0].where.providerProfileId, "profile-1");
  assert.equal(deleted[0].where.date.toISOString(), "2026-12-21T00:00:00.000Z");
  assert.equal(created.length, 1);
  assert.equal(created[0].data.isAvailable, false);
  assert.equal((row as any).reason, "Holiday");
});

test("addOverride validates available windows", async () => {
  const { prisma } = fakePrisma();
  const svc = new AppointmentsService(prisma);
  await assert.rejects(() => svc.addOverride({ id: "free-1" }, { date: "2026-12-21", isAvailable: true }), BadRequestException);
  await assert.rejects(
    () => svc.addOverride({ id: "free-1" }, { date: "2026-12-21", isAvailable: true, startTime: "17:00", endTime: "09:00" }),
    BadRequestException,
  );
});

test("addBlockedPeriod rejects end before start", async () => {
  const { prisma } = fakePrisma();
  const svc = new AppointmentsService(prisma);
  await assert.rejects(
    () => svc.addBlockedPeriod({ id: "free-1" }, { startAt: "2026-12-22T10:00:00.000Z", endAt: "2026-12-22T09:00:00.000Z" }),
    BadRequestException,
  );
});
