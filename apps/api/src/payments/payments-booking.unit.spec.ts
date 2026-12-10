/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { BookingStatus, PaymentStatus, UserRole } from "@skillbridge/prisma";
import { PaymentsService, resolvePaymentReturnBaseUrl } from "./payments.service";

type BookingRow = {
  id: string; status: BookingStatus; customerId: string; freelancerId: string; serviceId: string;
  priceCentsSnapshot: number | null; currencySnapshot: string | null;
  service: { id: string; title: string; priceCents: number; currency: string };
  customer: { id: string; email: string; name: string | null };
};
type PaymentRow = { id: string; bookingId: string | null; customerId: string; freelancerId: string; amountCents: number; currency: string; status: PaymentStatus; provider: string; isTestMode: boolean; idempotencyKey: string; createdAt: Date };

class FakePrisma {
  public bookings: BookingRow[] = [];
  public payments: PaymentRow[] = [];
  public booking = {
    findUnique: async ({ where }: any) => this.bookings.find((b) => b.id === where.id) ?? null,
  };
  public payment = {
    findUnique: async ({ where }: any) => this.payments.find((p) => p.bookingId === where.bookingId) ?? null,
    create: async ({ data }: any) => {
      const row: PaymentRow = {
        id: `pay-${this.payments.length + 1}`,
        bookingId: data.bookingId ?? null,
        customerId: data.customerId,
        freelancerId: data.freelancerId,
        amountCents: data.amountCents,
        currency: data.currency,
        status: data.status,
        provider: data.provider,
        isTestMode: data.isTestMode ?? false,
        idempotencyKey: data.idempotencyKey,
        createdAt: new Date(),
      };
      this.payments.push(row);
      return { ...row, customer: { id: row.customerId, email: "cust@example.com", name: "Cust" }, order: null, productOrder: null, appointmentBooking: null, booking: null, refunds: [], earning: null, sellerEarning: null };
    },
    update: async ({ where, data }: any) => {
      const row = this.payments.find((p) => p.id === where.id);
      if (!row) throw new Error("payment not found");
      Object.assign(row, data);
      return { ...row, customer: { id: row.customerId, email: "cust@example.com", name: "Cust" }, order: null, productOrder: null, appointmentBooking: null, booking: null, refunds: [], earning: null, sellerEarning: null };
    },
  };
  public $queryRaw = async () => [];
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
}

function makeService() {
  const saved = process.env.PAYMENT_PROVIDER;
  process.env.PAYMENT_PROVIDER = "none"; // provider intentionally not configured: initiation must fail AFTER payment creation
  const prisma = new FakePrisma();
  prisma.bookings.push({
    id: "b1", status: BookingStatus.COMPLETED, customerId: "cust-1", freelancerId: "free-1", serviceId: "svc-1",
    priceCentsSnapshot: 5000, currencySnapshot: "BDT",
    service: { id: "svc-1", title: "Test service", priceCents: 9999, currency: "BDT" },
    customer: { id: "cust-1", email: "cust@example.com", name: "Cust" },
  });
  const svc = new PaymentsService(prisma as any);
  return { prisma, svc, restore: () => { if (saved === undefined) delete process.env.PAYMENT_PROVIDER; else process.env.PAYMENT_PROVIDER = saved; } };
}

const CUSTOMER = { id: "cust-1", role: UserRole.CUSTOMER, email: "cust@example.com", name: "Cust" };

void test("completed booking: creates payment from snapshot amount, then fails closed at provider (none)", async () => {
  const ctx = makeService();
  try {
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "b1"), ServiceUnavailableException);
    assert.equal(ctx.prisma.payments.length, 1);
    const p = ctx.prisma.payments[0];
    assert.equal(p.bookingId, "b1");
    assert.equal(p.amountCents, 5000, "snapshot price wins over current service price");
    assert.equal(p.currency, "BDT");
    assert.equal(p.freelancerId, "free-1");
    assert.equal(p.customerId, "cust-1");
    assert.equal(p.status, PaymentStatus.PENDING);
    assert.equal(p.isTestMode, false, "provider none is not test-mode flagged");
  } finally { ctx.restore(); }
});

void test("Stripe test-mode provider flags created payments isTestMode=true (separation from real records)", async () => {
  const saved = { p: process.env.PAYMENT_PROVIDER, k: process.env.STRIPE_SECRET_KEY, w: process.env.STRIPE_WEBHOOK_SECRET, s: process.env.STRIPE_SUCCESS_URL, c: process.env.STRIPE_CANCEL_URL };
  process.env.PAYMENT_PROVIDER = "stripe";
  process.env.STRIPE_SECRET_KEY = "sk_test_fake";
  delete process.env.STRIPE_WEBHOOK_SECRET; // not configured -> fail closed AFTER payment creation, no network call
  delete process.env.STRIPE_SUCCESS_URL;
  delete process.env.STRIPE_CANCEL_URL;
  const prisma = new FakePrisma();
  prisma.bookings.push({
    id: "b1", status: BookingStatus.COMPLETED, customerId: "cust-1", freelancerId: "free-1", serviceId: "svc-1",
    priceCentsSnapshot: 5000, currencySnapshot: "BDT",
    service: { id: "svc-1", title: "Test service", priceCents: 9999, currency: "BDT" },
    customer: { id: "cust-1", email: "cust@example.com", name: "Cust" },
  });
  try {
    const svc = new PaymentsService(prisma as any);
    assert.equal(svc.getProviderStatus().testMode, true);
    await assert.rejects(() => svc.initiateBookingPayment(CUSTOMER, "b1"), ServiceUnavailableException);
    assert.equal(prisma.payments.length, 1);
    assert.equal(prisma.payments[0].provider, "stripe");
    assert.equal(prisma.payments[0].isTestMode, true);
  } finally {
    if (saved.p === undefined) delete process.env.PAYMENT_PROVIDER; else process.env.PAYMENT_PROVIDER = saved.p;
    if (saved.k === undefined) delete process.env.STRIPE_SECRET_KEY; else process.env.STRIPE_SECRET_KEY = saved.k;
    if (saved.w === undefined) delete process.env.STRIPE_WEBHOOK_SECRET; else process.env.STRIPE_WEBHOOK_SECRET = saved.w;
    if (saved.s === undefined) delete process.env.STRIPE_SUCCESS_URL; else process.env.STRIPE_SUCCESS_URL = saved.s;
    if (saved.c === undefined) delete process.env.STRIPE_CANCEL_URL; else process.env.STRIPE_CANCEL_URL = saved.c;
  }
});

void test("legacy booking without snapshot falls back to current service price", async () => {
  const ctx = makeService();
  try {
    ctx.prisma.bookings[0].priceCentsSnapshot = null;
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "b1"), ServiceUnavailableException);
    assert.equal(ctx.prisma.payments[0].amountCents, 9999);
  } finally { ctx.restore(); }
});

void test("incomplete booking is rejected before any payment creation", async () => {
  const ctx = makeService();
  try {
    ctx.prisma.bookings[0].status = BookingStatus.REQUESTED;
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "b1"), ConflictException);
    assert.equal(ctx.prisma.payments.length, 0);
  } finally { ctx.restore(); }
});

void test("wrong customer and non-customer roles are rejected (IDOR/role guards)", async () => {
  const ctx = makeService();
  try {
    await assert.rejects(() => ctx.svc.initiateBookingPayment({ ...CUSTOMER, id: "other-1" }, "b1"), ForbiddenException);
    await assert.rejects(() => ctx.svc.initiateBookingPayment({ id: "free-1", role: UserRole.FREELANCER, email: "f@example.com", name: "Free" }, "b1"), ForbiddenException);
    assert.equal(ctx.prisma.payments.length, 0);
  } finally { ctx.restore(); }
});

void test("already-succeeded booking payment blocks duplicate initiation", async () => {
  const ctx = makeService();
  try {
    ctx.prisma.payments.push({ id: "pay-done", bookingId: "b1", customerId: "cust-1", freelancerId: "free-1", amountCents: 5000, currency: "BDT", status: PaymentStatus.SUCCEEDED, provider: "stripe", isTestMode: true, idempotencyKey: "k1", createdAt: new Date() });
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "b1"), ConflictException);
    assert.equal(ctx.prisma.payments.length, 1);
  } finally { ctx.restore(); }
});

void test("expired booking payment is reset in place (no duplicate row, fresh expiry window)", async () => {
  const ctx = makeService();
  try {
    const oldCreatedAt = new Date(Date.now() - 31 * 60 * 1000);
    ctx.prisma.payments.push({ id: "pay-old", bookingId: "b1", customerId: "cust-1", freelancerId: "free-1", amountCents: 5000, currency: "BDT", status: PaymentStatus.EXPIRED, provider: "stripe", isTestMode: true, idempotencyKey: "old-key", createdAt: oldCreatedAt });
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "b1"), ServiceUnavailableException);
    assert.equal(ctx.prisma.payments.length, 1, "unique booking payment row is reused, not duplicated");
    const p = ctx.prisma.payments[0];
    assert.equal(p.id, "pay-old");
    assert.equal(p.status, PaymentStatus.PENDING);
    assert.notEqual(p.idempotencyKey, "old-key");
    assert.ok(p.createdAt.getTime() > oldCreatedAt.getTime(), "expiry window restarts");
  } finally { ctx.restore(); }
});

void test("resolvePaymentReturnBaseUrl: exact allowlist match only (no open redirect)", () => {
  const saved = process.env.PAYMENT_RETURN_BASE_ALLOWLIST;
  try {
    process.env.PAYMENT_RETURN_BASE_ALLOWLIST = "https://skillbridge-eight-umber.vercel.app, https://skillbridge-6sal.vercel.app/";
    assert.equal(resolvePaymentReturnBaseUrl("https://skillbridge-eight-umber.vercel.app"), "https://skillbridge-eight-umber.vercel.app");
    assert.equal(resolvePaymentReturnBaseUrl("https://skillbridge-eight-umber.vercel.app/"), "https://skillbridge-eight-umber.vercel.app");
    assert.equal(resolvePaymentReturnBaseUrl("https://skillbridge-6sal.vercel.app"), "https://skillbridge-6sal.vercel.app");
    assert.equal(resolvePaymentReturnBaseUrl("https://evil.example.com"), null);
    assert.equal(resolvePaymentReturnBaseUrl("https://skillbridge-eight-umber.vercel.app.evil.example.com"), null);
    assert.equal(resolvePaymentReturnBaseUrl("https://skillbridge-eight-umber.vercel.app/phish"), null);
    assert.equal(resolvePaymentReturnBaseUrl("http://skillbridge-eight-umber.vercel.app"), null);
    assert.equal(resolvePaymentReturnBaseUrl(undefined), null);
    assert.equal(resolvePaymentReturnBaseUrl(""), null);
    delete process.env.PAYMENT_RETURN_BASE_ALLOWLIST;
    assert.equal(resolvePaymentReturnBaseUrl("https://skillbridge-eight-umber.vercel.app"), null, "no allowlist configured = fail closed");
  } finally {
    if (saved === undefined) delete process.env.PAYMENT_RETURN_BASE_ALLOWLIST;
    else process.env.PAYMENT_RETURN_BASE_ALLOWLIST = saved;
  }
});

void test("invalid demo returnBaseUrl is rejected before any payment creation", async () => {
  const ctx = makeService();
  const saved = process.env.PAYMENT_RETURN_BASE_ALLOWLIST;
  process.env.PAYMENT_RETURN_BASE_ALLOWLIST = "https://skillbridge-eight-umber.vercel.app";
  try {
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "b1", undefined, "https://evil.example.com"), BadRequestException);
    assert.equal(ctx.prisma.payments.length, 0);
  } finally {
    if (saved === undefined) delete process.env.PAYMENT_RETURN_BASE_ALLOWLIST;
    else process.env.PAYMENT_RETURN_BASE_ALLOWLIST = saved;
    ctx.restore();
  }
});

void test("allowlisted demo returnBaseUrl passes validation (then fails closed at provider none)", async () => {
  const ctx = makeService();
  const saved = process.env.PAYMENT_RETURN_BASE_ALLOWLIST;
  process.env.PAYMENT_RETURN_BASE_ALLOWLIST = "https://skillbridge-eight-umber.vercel.app";
  try {
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "b1", undefined, "https://skillbridge-eight-umber.vercel.app"), ServiceUnavailableException);
    assert.equal(ctx.prisma.payments.length, 1);
  } finally {
    if (saved === undefined) delete process.env.PAYMENT_RETURN_BASE_ALLOWLIST;
    else process.env.PAYMENT_RETURN_BASE_ALLOWLIST = saved;
    ctx.restore();
  }
});

void test("missing booking yields 404 semantics", async () => {
  const ctx = makeService();
  try {
    await assert.rejects(() => ctx.svc.initiateBookingPayment(CUSTOMER, "missing"), /Booking not found/);
    assert.equal(ctx.prisma.payments.length, 0);
  } finally { ctx.restore(); }
});
