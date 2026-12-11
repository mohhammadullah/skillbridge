/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { MailService } from "./mail.service";

type Row = {
  id: string;
  notificationId: string | null;
  userId: string;
  recipientEmail: string;
  subject: string;
  notificationType: string;
  provider: string;
  status: string;
  providerMessageId: string | null;
  errorSummary: string | null;
};

class FakePrisma {
  public users = new Map<string, { id: string; email: string }>();
  public prefs = new Map<string, { emailEnabled: boolean; disabledEmailTypes: string[] }>();
  public deliveries: Row[] = [];
  private seq = 0;

  public user = {
    findUnique: async ({ where }: any) => this.users.get(where.id) ?? null,
  };
  public notificationPreference = {
    findUnique: async ({ where }: any) => this.prefs.get(where.userId) ?? null,
  };
  public emailDelivery = {
    create: async ({ data }: any) => {
      if (data.notificationId && this.deliveries.some((d) => d.notificationId === data.notificationId)) {
        const err: any = new Error("unique violation");
        err.code = "P2002";
        // MailService checks instanceof PrismaClientKnownRequestError; simulate via name in integration. Here we throw a marked error and expect propagation guard by code in service? Service checks instanceof, so this fake path is only for non-duplicate flows.
        throw err;
      }
      const row: Row = { id: `d-${++this.seq}`, providerMessageId: null, errorSummary: null, ...data };
      this.deliveries.push(row);
      return { id: row.id };
    },
    update: async ({ where, data }: any) => {
      const row = this.deliveries.find((d) => d.id === where.id);
      if (row) Object.assign(row, data);
      return row;
    },
  };
}

function make(provider = "captured") {
  const prisma = new FakePrisma();
  prisma.users.set("u1", { id: "u1", email: "u1@test.local" });
  const config = { get: (key: string) => (key === "MAIL_PROVIDER" ? provider : undefined) };
  const svc = new MailService(prisma as any, config as any);
  return { prisma, svc };
}

const input = { notificationId: "n1", userId: "u1", type: "NEW_MESSAGE", title: "New message", body: "hello" };

void test("captured provider (default): persists a captured row and sends nothing", async () => {
  const { prisma, svc } = make();
  await svc.dispatch(input);
  assert.equal(prisma.deliveries.length, 1);
  assert.equal(prisma.deliveries[0].status, "captured");
  assert.equal(prisma.deliveries[0].provider, "captured");
  assert.equal(prisma.deliveries[0].recipientEmail, "u1@test.local");
});

void test("explicit captured provider behaves the same", async () => {
  const { prisma, svc } = make("captured");
  await svc.dispatch(input);
  assert.equal(prisma.deliveries[0].status, "captured");
});

void test("preference opt-out suppresses dispatch (row recorded as suppressed)", async () => {
  const { prisma, svc } = make();
  prisma.prefs.set("u1", { emailEnabled: true, disabledEmailTypes: ["NEW_MESSAGE"] });
  await svc.dispatch(input);
  assert.equal(prisma.deliveries.length, 1);
  assert.equal(prisma.deliveries[0].status, "suppressed");
  assert.equal(prisma.deliveries[0].errorSummary, "preference-opt-out");
});

void test("emailEnabled=false suppresses all types", async () => {
  const { prisma, svc } = make();
  prisma.prefs.set("u1", { emailEnabled: false, disabledEmailTypes: [] });
  await svc.dispatch({ ...input, type: "BOOKING_ACCEPTED" });
  assert.equal(prisma.deliveries[0].status, "suppressed");
});

void test("unknown recipient is a no-op", async () => {
  const { prisma, svc } = make();
  await svc.dispatch({ ...input, userId: "ghost" });
  assert.equal(prisma.deliveries.length, 0);
});

void test("resend provider without config records failed-resend-not-configured (no network)", async () => {
  const { prisma, svc } = make("resend");
  await svc.dispatch(input);
  assert.equal(prisma.deliveries[0].provider, "resend");
  assert.equal(prisma.deliveries[0].status, "failed");
  assert.equal(prisma.deliveries[0].errorSummary, "resend-not-configured");
});
