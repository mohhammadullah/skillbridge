import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { AppointmentBookingStatus, BookingStatus, ChargebackStatus, ContractStatus, LedgerEntryType, OrderStatus, PaymentStatus, PayoutRecipientType, PayoutStatus, Prisma, ProductOrderStatus, ProductStatus, RefundStatus, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";
import { createPaymentProvider } from "./providers";
import type { PaymentProvider } from "./providers";

const paymentInclude = {
  order: { select: { id: true, orderNumber: true, status: true, contract: { select: { id: true, title: true, totalAmountCents: true, currency: true } } } },
  productOrder: { select: { id: true, orderNumber: true, status: true, totalCents: true, currency: true, sellerId: true, customerId: true } },
  appointmentBooking: { select: { id: true, status: true, priceMinorSnapshot: true, currencySnapshot: true, providerUserId: true, customerId: true, service: { select: { title: true } } } },
  booking: { select: { id: true, status: true, serviceId: true, customerId: true, freelancerId: true } },
  customer: { select: { id: true, name: true, email: true } },
  freelancer: { select: { id: true, name: true } },
  refunds: { orderBy: { createdAt: "desc" as const } },
  earning: true,
  sellerEarning: true,
} satisfies Prisma.PaymentInclude;

type PaymentWithRelations = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

/** Approved platform fee (Phase 15B.1.2 policy, implemented 15C.1): 2% = 200 BPS,
 *  deducted from payee earnings only; customers never pay commission. */
export const APPROVED_PLATFORM_FEE_BPS = 200;

/**
 * Authoritative fee policy. Precedence: an explicitly set PLATFORM_FEE_BPS env
 * override (strictly validated) wins; when unset, the approved 200 BPS default
 * applies. There is no silent zero-fee fallback (zero only if explicitly set).
 */
export function getPlatformFeeBps(): number {
  const raw = process.env.PLATFORM_FEE_BPS ?? String(APPROVED_PLATFORM_FEE_BPS);
  if (raw.trim() === "") throw new ServiceUnavailableException("Invalid PLATFORM_FEE_BPS configuration");
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 10_000) {
    throw new ServiceUnavailableException("Invalid PLATFORM_FEE_BPS configuration");
  }
  return n;
}

/** P-07 checkout expiry (approved 15B.1.2, implemented 15C.7): a pending checkout
 *  expires 30 minutes after the persisted Payment creation instant. Boundary is
 *  inclusive: at exactly +30min the payment is expired. Absolute-ms arithmetic —
 *  timezone/DST independent; never client-supplied. */
export const PAYMENT_EXPIRY_MS = 30 * 60 * 1000;

export function isPaymentExpired(createdAt: Date, now: Date = new Date()): boolean {
  return now.getTime() - createdAt.getTime() >= PAYMENT_EXPIRY_MS;
}

/** Browser return origin for the isolated same-domain demo flow. The caller-supplied
 *  base must EXACT-match an origin in PAYMENT_RETURN_BASE_ALLOWLIST (comma-separated,
 *  env-configured on the test API only); otherwise null is returned and the caller
 *  rejects. This prevents open-redirect abuse via provider success/cancel URLs while
 *  letting the demo return to the exact frontend domain it was initiated from. */
export function resolvePaymentReturnBaseUrl(input: string | undefined): string | null {
  const base = (input ?? "").trim().replace(/\/+$/, "");
  if (!base) return null;
  const allowlist = (process.env.PAYMENT_RETURN_BASE_ALLOWLIST ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter((s) => s.length > 0);
  return allowlist.includes(base) ? base : null;
}

/** P-10 currency policy (approved 15B.1.2, implemented 15C.9): initial release is
 *  BDT-only. New payments/payouts in any other currency are rejected server-side;
 *  amounts are never silently converted. Historical non-BDT records (if any) keep
 *  their original currency for refunds/chargebacks and are never rewritten. */
export const SUPPORTED_PAYMENT_CURRENCY = "BDT";

export function assertBdtCurrency(currency: string): void {
  if ((currency ?? "").trim().toUpperCase() !== SUPPORTED_PAYMENT_CURRENCY) {
    throw new BadRequestException("Only BDT payments are supported");
  }
}

export function calculatePlatformFee(amountCents: number, feeBps: number): { grossAmountCents: number; platformFeeCents: number; netAmountCents: number; platformFeeBps: number } {
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new BadRequestException("Invalid amount");
  if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 10_000) throw new BadRequestException("Invalid fee config");
  // Integer arithmetic: round half up.
  const platformFeeCents = Math.floor((amountCents * feeBps + 5_000) / 10_000);
  const netAmountCents = amountCents - platformFeeCents;
  if (platformFeeCents < 0 || netAmountCents < 0) throw new BadRequestException("Invalid fee calculation");
  return { grossAmountCents: amountCents, platformFeeCents, netAmountCents, platformFeeBps: feeBps };
}

@Injectable()
export class PaymentsService {
  private readonly provider: PaymentProvider;

  public constructor(
    private readonly prisma: PrismaService,
    private readonly adminAudit?: AdminAuditService,
  ) {
    this.provider = createPaymentProvider(process.env);
  }

  private requireAdminAudit(): AdminAuditService {
    if (!this.adminAudit) throw new Error("AdminAuditService is required for refund admin actions");
    return this.adminAudit;
  }

  public getProviderStatus() {
    return { provider: this.provider.name, configured: this.provider.isConfigured(), testMode: this.provider.isTestMode?.() ?? false, platformFeeBps: getPlatformFeeBps() };
  }

  private providerIsTestMode(): boolean {
    return this.provider.isTestMode?.() ?? false;
  }

  public async initiateOrderPayment(user: Pick<User, "id" | "role" | "email" | "name">, orderId: string, description?: string) {
    if (user.role !== UserRole.CUSTOMER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException("Only customers can initiate payments");
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { contract: { select: { id: true, title: true, totalAmountCents: true, currency: true, status: true, customerId: true, freelancerId: true } }, customer: { select: { id: true, email: true, name: true } } },
      });
      if (!order) throw new NotFoundException("Order not found");
      if (order.customerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this order");
      // P-03 eligibility (15C.2): contract must be ACTIVE, parties must match the order,
      // and payment must be initiated before work starts (order CREATED + not started).
      await tx.$queryRaw`SELECT id FROM "contracts" WHERE id = ${order.contractId} FOR UPDATE`;
      if (order.contract.customerId !== order.customerId || order.contract.freelancerId !== order.freelancerId) {
        throw new ConflictException("Order/contract party mismatch");
      }
      if (order.contract.status !== ContractStatus.ACTIVE) {
        throw new ConflictException("Contract must be ACTIVE before payment initiation");
      }
      if (order.status !== OrderStatus.CREATED || order.startedAt !== null) {
        throw new ConflictException("Payment must be initiated before work starts");
      }

      const amountCents = order.contract.totalAmountCents;
      const currency = order.contract.currency;
      if (!Number.isInteger(amountCents) || amountCents <= 0) throw new ConflictException("Order has invalid payable amount");
      assertBdtCurrency(currency);

      const existing = await tx.payment.findUnique({ where: { orderId: order.id }, include: paymentInclude });
      if (existing) {
        if (existing.status === PaymentStatus.SUCCEEDED) throw new ConflictException("Payment already completed for this order");
        if (existing.status === PaymentStatus.EXPIRED || isPaymentExpired(existing.createdAt)) throw new ConflictException("Payment has expired; a new checkout cannot reuse this payment");
        if (existing.amountCents !== amountCents || existing.currency !== currency) throw new ConflictException("Stored payment amount does not match order amount");
        return existing;
      }

      const idempotencyKey = createHash("sha256").update(`order:${order.id}:payment:v1`).digest("hex");
      try {
        return await tx.payment.create({
          data: {
            orderId: order.id,
            customerId: order.customerId,
            freelancerId: order.freelancerId,
            amountCents,
            currency,
            status: PaymentStatus.PENDING,
            provider: this.provider.name,
            isTestMode: this.providerIsTestMode(),
            idempotencyKey,
            description: description?.trim() || `Payment for order ${order.orderNumber}`,
          },
          include: paymentInclude,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.payment.findUnique({ where: { orderId: order.id }, include: paymentInclude });
          if (raced) return raced;
        }
        throw error;
      }
    });

    return this.initiateProviderCheckout(payment);
  }

  public async initiateProductOrderPayment(user: Pick<User, "id" | "role" | "email" | "name">, productOrderId: string, description?: string) {
    if (user.role !== UserRole.CUSTOMER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException("Only customers can initiate payments");
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "product_orders" WHERE id = ${productOrderId} FOR UPDATE`;
      const po = await tx.productOrder.findUnique({
        where: { id: productOrderId },
        include: { customer: { select: { id: true, email: true, name: true } } },
      });
      if (!po) throw new NotFoundException("Product order not found");
      if (po.customerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this product order");
      if (po.status !== ProductOrderStatus.PENDING_PAYMENT) throw new ConflictException("Only pending unpaid product orders can be paid");

      const amountCents = po.totalCents;
      const currency = po.currency;
      if (!Number.isInteger(amountCents) || amountCents <= 0) throw new ConflictException("Product order has invalid payable amount");
      assertBdtCurrency(currency);

      const existing = await tx.payment.findUnique({ where: { productOrderId: po.id }, include: paymentInclude });
      if (existing) {
        if (existing.status === PaymentStatus.SUCCEEDED) throw new ConflictException("Payment already completed for this product order");
        if (existing.status === PaymentStatus.EXPIRED || isPaymentExpired(existing.createdAt)) throw new ConflictException("Payment has expired; a new checkout cannot reuse this payment");
        if (existing.amountCents !== amountCents || existing.currency !== currency) throw new ConflictException("Stored payment amount does not match product order amount");
        return existing;
      }

      const idempotencyKey = createHash("sha256").update(`product_order:${po.id}:payment:v1`).digest("hex");
      try {
        return await tx.payment.create({
          data: {
            productOrderId: po.id,
            customerId: po.customerId,
            freelancerId: po.sellerId, // payee user id (seller)
            amountCents,
            currency,
            status: PaymentStatus.PENDING,
            provider: this.provider.name,
            isTestMode: this.providerIsTestMode(),
            idempotencyKey,
            description: description?.trim() || `Payment for product order ${po.orderNumber}`,
          },
          include: paymentInclude,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.payment.findUnique({ where: { productOrderId: po.id }, include: paymentInclude });
          if (raced) return raced;
        }
        throw error;
      }
    });

    return this.initiateProviderCheckout(payment);
  }


  public async initiateAppointmentPayment(user: Pick<User, "id" | "role" | "email" | "name">, appointmentBookingId: string, description?: string) {
    if (user.role !== UserRole.CUSTOMER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException("Only customers can initiate payments");
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "appointment_bookings" WHERE id = ${appointmentBookingId} FOR UPDATE`;
      const appt = await tx.appointmentBooking.findUnique({ where: { id: appointmentBookingId }, include: { customer: { select: { id: true, email: true, name: true } } } });
      if (!appt) throw new NotFoundException("Appointment booking not found");
      if (appt.customerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this appointment");
      // Eligibility (P-02, approved 15B.1.2 / implemented 15C.2): payable only after the
      // provider has CONFIRMED and strictly before the appointment start instant.
      // appt.startAt is a persisted timestamptz instant, so this comparison is timezone-safe.
      if (appt.status !== AppointmentBookingStatus.CONFIRMED) {
        throw new ConflictException("Only confirmed appointments can be paid");
      }
      if (appt.startAt.getTime() <= Date.now()) {
        throw new ConflictException("Appointment has already started; payment must be completed before the appointment begins");
      }

      const amountCents = appt.priceMinorSnapshot;
      const currency = appt.currencySnapshot;
      if (!Number.isInteger(amountCents) || amountCents <= 0) throw new ConflictException("Appointment has invalid payable amount");
      assertBdtCurrency(currency);

      const existing = await tx.payment.findUnique({ where: { appointmentBookingId: appt.id }, include: paymentInclude });
      if (existing) {
        if (existing.status === PaymentStatus.SUCCEEDED) throw new ConflictException("Payment already completed for this appointment");
        if (existing.status === PaymentStatus.EXPIRED || isPaymentExpired(existing.createdAt)) throw new ConflictException("Payment has expired; a new checkout cannot reuse this payment");
        if (existing.amountCents !== amountCents || existing.currency !== currency) throw new ConflictException("Stored payment amount does not match appointment amount");
        return existing;
      }

      const idempotencyKey = createHash("sha256").update(`appointment:${appt.id}:payment:v1`).digest("hex");
      try {
        return await tx.payment.create({
          data: {
            appointmentBookingId: appt.id,
            customerId: appt.customerId,
            freelancerId: appt.providerUserId, // payee user id (provider)
            amountCents,
            currency,
            status: PaymentStatus.PENDING,
            provider: this.provider.name,
            isTestMode: this.providerIsTestMode(),
            idempotencyKey,
            description: description?.trim() || `Payment for appointment ${appt.bookingNumber}`,
          },
          include: paymentInclude,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.payment.findUnique({ where: { appointmentBookingId: appt.id }, include: paymentInclude });
          if (raced) return raced;
        }
        throw error;
      }
    });

    return this.initiateProviderCheckout(payment);
  }

  public async initiateBookingPayment(user: Pick<User, "id" | "role" | "email" | "name">, bookingId: string, description?: string, returnBaseUrl?: string) {
    if (user.role !== UserRole.CUSTOMER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException("Only customers can initiate payments");
    }

    // Browser return routing: validate BEFORE any payment row is touched.
    let returnUrls: { successUrl: string; cancelUrl: string } | undefined;
    if (returnBaseUrl !== undefined) {
      const base = resolvePaymentReturnBaseUrl(returnBaseUrl);
      if (!base) throw new BadRequestException("Invalid payment return URL");
      returnUrls = {
        successUrl: `${base}/dashboard/customer/bookings?payment=success&bookingId=${bookingId}`,
        cancelUrl: `${base}/dashboard/customer/bookings?payment=cancelled&bookingId=${bookingId}`,
      };
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${bookingId} FOR UPDATE`;
      const booking = await tx.booking.findUnique({
        where: { id: bookingId },
        include: { customer: { select: { id: true, email: true, name: true } }, service: { select: { id: true, title: true, priceCents: true, currency: true } } },
      });
      if (!booking) throw new NotFoundException("Booking not found");
      if (booking.customerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this booking");
      // Pay-after-completion eligibility: only a genuinely COMPLETED booking whose
      // customer is the caller can be paid. Amount/currency derive server-side from
      // the booking-time snapshot (legacy bookings without a snapshot fall back to
      // the service's current price) — never from client input.
      if (booking.status !== BookingStatus.COMPLETED) {
        throw new ConflictException("Only completed bookings can be paid");
      }
      const amountCents = booking.priceCentsSnapshot ?? booking.service.priceCents;
      const currency = booking.currencySnapshot ?? booking.service.currency;
      if (!Number.isInteger(amountCents) || amountCents <= 0) throw new ConflictException("Booking has invalid payable amount");
      assertBdtCurrency(currency);

      const existing = await tx.payment.findUnique({ where: { bookingId: booking.id }, include: paymentInclude });
      if (existing) {
        if (existing.amountCents !== amountCents || existing.currency !== currency) throw new ConflictException("Stored payment amount does not match booking amount");
        if (existing.status === PaymentStatus.SUCCEEDED) throw new ConflictException("Payment already completed for this booking");
        if (existing.status === PaymentStatus.EXPIRED || isPaymentExpired(existing.createdAt)) {
          // 30-min expiry ends a checkout session, not the booking's payability:
          // bookingId is unique on payments, so reset the single row in place
          // (fresh idempotency key, fresh expiry window) instead of dead-ending.
          return await tx.payment.update({
            where: { id: existing.id },
            data: {
              status: PaymentStatus.PENDING,
              provider: this.provider.name,
              isTestMode: this.providerIsTestMode(),
              providerReference: null,
              failureReason: null,
              paidAt: null,
              createdAt: new Date(),
              idempotencyKey: createHash("sha256").update(`booking:${booking.id}:payment:retry:${Date.now()}:${Math.random()}`).digest("hex"),
            },
            include: paymentInclude,
          });
        }
        return existing;
      }

      const idempotencyKey = createHash("sha256").update(`booking:${booking.id}:payment:v1`).digest("hex");
      try {
        return await tx.payment.create({
          data: {
            bookingId: booking.id,
            customerId: booking.customerId,
            freelancerId: booking.freelancerId, // payee user id (service owner)
            amountCents,
            currency,
            status: PaymentStatus.PENDING,
            provider: this.provider.name,
            isTestMode: this.providerIsTestMode(),
            idempotencyKey,
            description: description?.trim() || `Payment for booking ${booking.service.title}`,
          },
          include: paymentInclude,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.payment.findUnique({ where: { bookingId: booking.id }, include: paymentInclude });
          if (raced) return raced;
        }
        throw error;
      }
    });

    return this.initiateProviderCheckout(payment, returnUrls);
  }
  private async initiateProviderCheckout(payment: PaymentWithRelations, returnUrls?: { successUrl: string; cancelUrl: string }) {

    // Provider initiation outside the DB lock/tx. No fake success.
    if (!this.provider.isConfigured()) {
      throw new ServiceUnavailableException("Payment provider is not configured. Set PAYMENT_PROVIDER and provider credentials before initiating payments.");
    }

    assertBdtCurrency(payment.currency);
    const orderRef = payment.orderId ?? payment.productOrderId ?? payment.appointmentBookingId ?? payment.bookingId ?? "";
    const displayNumber = payment.order?.orderNumber ?? payment.productOrder?.orderNumber ?? payment.booking?.id ?? (payment.appointmentBookingId ? payment.appointmentBookingId : "payment");
    const initiated = await this.provider.initiatePayment({
      paymentId: payment.id,
      orderId: orderRef,
      amountCents: payment.amountCents,
      currency: payment.currency,
      description: payment.description ?? `Payment for ${displayNumber}`,
      customerEmail: payment.customer.email,
      customerName: payment.customer.name,
      idempotencyKey: payment.idempotencyKey,
      successUrl: returnUrls?.successUrl,
      cancelUrl: returnUrls?.cancelUrl,
    });

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.paymentAttempt.create({
        data: {
          paymentId: payment.id,
          provider: initiated.provider,
          providerSessionId: initiated.providerSessionId ?? null,
          status: PaymentStatus.PROCESSING,
          amountCents: payment.amountCents,
          currency: payment.currency,
          checkoutUrl: initiated.checkoutUrl ?? null,
          providerResponse: (initiated.raw as Prisma.InputJsonValue | undefined) ?? undefined,
        },
      });
      return tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.PROCESSING,
          provider: initiated.provider,
          isTestMode: payment.isTestMode || this.providerIsTestMode(),
          providerReference: initiated.providerReference ?? payment.providerReference,
        },
        include: paymentInclude,
      });
    });

    return { payment: updated, checkoutUrl: initiated.checkoutUrl ?? null };
  }

  public async listMine(user: Pick<User, "id" | "role">) {
    const where: Prisma.PaymentWhereInput = user.role === UserRole.ADMIN
      ? {}
      : user.role === UserRole.FREELANCER
        ? { freelancerId: user.id }
        : { customerId: user.id };
    return this.prisma.payment.findMany({ where, include: paymentInclude, orderBy: { createdAt: "desc" } });
  }

  public async getById(user: Pick<User, "id" | "role">, id: string): Promise<PaymentWithRelations> {
    const payment = await this.prisma.payment.findUnique({ where: { id }, include: paymentInclude });
    if (!payment) throw new NotFoundException("Payment not found");
    const isParty = payment.customerId === user.id || payment.freelancerId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this payment");
    return payment;
  }

  public async getEarningsSummary(user: Pick<User, "id" | "role">) {
    if (user.role !== UserRole.FREELANCER && user.role !== UserRole.ADMIN) throw new ForbiddenException("Only freelancers can view earnings");
    const where: Prisma.FreelancerEarningWhereInput = user.role === UserRole.ADMIN ? {} : { freelancerId: user.id };
    const [items, totals, testTotals] = await Promise.all([
      this.prisma.freelancerEarning.findMany({ where, orderBy: { createdAt: "desc" }, include: { order: { select: { id: true, orderNumber: true } }, payment: { select: { isTestMode: true } } } }),
      this.prisma.freelancerEarning.aggregate({ where: { ...where, payment: { isTestMode: false } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
      this.prisma.freelancerEarning.aggregate({ where: { ...where, payment: { isTestMode: true } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
    ]);
    const paymentIds = items.map(i => i.paymentId);
    const reversals = paymentIds.length ? await this.prisma.ledgerEntry.groupBy({ by: ["paymentId"], where: { paymentId: { in: paymentIds }, type: LedgerEntryType.ADJUSTMENT, referenceType: "EARNING_REVERSAL_FREELANCER" }, _sum: { amountCents: true }, _count: { _all: true } }) : [];
    const revMap = new Map(reversals.map(r => [r.paymentId ?? "", { reversedCents: r._sum.amountCents ?? 0, reversalCount: r._count._all }]));
    const itemsWithReversal = items.map(i => { const r = revMap.get(i.paymentId); const reversedCents = r?.reversedCents ?? 0; return { ...i, isTestMode: i.payment?.isTestMode ?? false, reversedCents, reversalCount: r?.reversalCount ?? 0, reversalStatus: reversedCents <= 0 ? "NONE" : reversedCents >= i.netAmountCents ? "FULL" : "PARTIAL" }; });
    return {
      items: itemsWithReversal,
      totals: {
        count: totals._count,
        grossAmountCents: totals._sum.grossAmountCents ?? 0,
        platformFeeCents: totals._sum.platformFeeCents ?? 0,
        netAmountCents: totals._sum.netAmountCents ?? 0,
      },
      testModeTotals: {
        count: testTotals._count,
        grossAmountCents: testTotals._sum.grossAmountCents ?? 0,
        platformFeeCents: testTotals._sum.platformFeeCents ?? 0,
        netAmountCents: testTotals._sum.netAmountCents ?? 0,
      },
      platformFeeBps: getPlatformFeeBps(),
    };
  }

  public async getSellerEarnings(user: Pick<User, "id" | "role">, page = 1, pageSize = 20) {
    if (user.role !== UserRole.FREELANCER && user.role !== UserRole.ADMIN) throw new ForbiddenException("Seller access required");
    const take = Math.min(100, Math.max(1, Math.floor(pageSize)));
    const skip = (Math.max(1, Math.floor(page)) - 1) * take;
    const where: Prisma.SellerEarningWhereInput = user.role === UserRole.ADMIN ? {} : { sellerId: user.id };
    const [items, total, totals, testTotals] = await Promise.all([
      this.prisma.sellerEarning.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { productOrder: { select: { id: true, orderNumber: true, status: true } }, payment: { select: { isTestMode: true } } } }),
      this.prisma.sellerEarning.count({ where }),
      this.prisma.sellerEarning.aggregate({ where: { ...where, payment: { isTestMode: false } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true } }),
      this.prisma.sellerEarning.aggregate({ where: { ...where, payment: { isTestMode: true } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true } }),
    ]);
    const paymentIds = items.map(i => i.paymentId);
    const reversals = paymentIds.length ? await this.prisma.ledgerEntry.groupBy({ by: ["paymentId"], where: { paymentId: { in: paymentIds }, type: LedgerEntryType.ADJUSTMENT, referenceType: "EARNING_REVERSAL_SELLER" }, _sum: { amountCents: true }, _count: { _all: true } }) : [];
    const revMap = new Map(reversals.map(r => [r.paymentId ?? "", { reversedCents: r._sum.amountCents ?? 0, reversalCount: r._count._all }]));
    const itemsWithReversal = items.map(i => { const r = revMap.get(i.paymentId); const reversedCents = r?.reversedCents ?? 0; return { ...i, isTestMode: i.payment?.isTestMode ?? false, reversedCents, reversalCount: r?.reversalCount ?? 0, reversalStatus: reversedCents <= 0 ? "NONE" : reversedCents >= i.netAmountCents ? "FULL" : "PARTIAL" }; });
    return { items: itemsWithReversal, total, page: Math.max(1, Math.floor(page)), pageSize: take, totals: { grossAmountCents: totals._sum.grossAmountCents ?? 0, platformFeeCents: totals._sum.platformFeeCents ?? 0, netAmountCents: totals._sum.netAmountCents ?? 0 }, testModeTotals: { grossAmountCents: testTotals._sum.grossAmountCents ?? 0, platformFeeCents: testTotals._sum.platformFeeCents ?? 0, netAmountCents: testTotals._sum.netAmountCents ?? 0 } };
  }

  public async getProviderEarnings(user: Pick<User, "id" | "role">, page = 1, pageSize = 20) {
    if (user.role !== UserRole.FREELANCER && user.role !== UserRole.ADMIN) throw new ForbiddenException("Provider access required");
    const take = Math.min(100, Math.max(1, Math.floor(pageSize)));
    const skip = (Math.max(1, Math.floor(page)) - 1) * take;
    const where: Prisma.AppointmentProviderEarningWhereInput = user.role === UserRole.ADMIN ? {} : { providerUserId: user.id };
    const [items, total, totals, testTotals] = await Promise.all([
      this.prisma.appointmentProviderEarning.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { appointmentBooking: { select: { id: true, bookingNumber: true, status: true } }, payment: { select: { isTestMode: true } } } }),
      this.prisma.appointmentProviderEarning.count({ where }),
      this.prisma.appointmentProviderEarning.aggregate({ where: { ...where, payment: { isTestMode: false } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true } }),
      this.prisma.appointmentProviderEarning.aggregate({ where: { ...where, payment: { isTestMode: true } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true } }),
    ]);
    const paymentIds = items.map(i => i.paymentId);
    const reversals = paymentIds.length ? await this.prisma.ledgerEntry.groupBy({ by: ["paymentId"], where: { paymentId: { in: paymentIds }, type: LedgerEntryType.ADJUSTMENT, referenceType: "EARNING_REVERSAL_APPOINTMENT_PROVIDER" }, _sum: { amountCents: true }, _count: { _all: true } }) : [];
    const revMap = new Map(reversals.map(r => [r.paymentId ?? "", { reversedCents: r._sum.amountCents ?? 0, reversalCount: r._count._all }]));
    const itemsWithReversal = items.map(i => { const r = revMap.get(i.paymentId); const reversedCents = r?.reversedCents ?? 0; return { ...i, isTestMode: i.payment?.isTestMode ?? false, reversedCents, reversalCount: r?.reversalCount ?? 0, reversalStatus: reversedCents <= 0 ? "NONE" : reversedCents >= i.netAmountCents ? "FULL" : "PARTIAL" }; });
    return { items: itemsWithReversal, total, page: Math.max(1, Math.floor(page)), pageSize: take, totals: { grossAmountCents: totals._sum.grossAmountCents ?? 0, platformFeeCents: totals._sum.platformFeeCents ?? 0, netAmountCents: totals._sum.netAmountCents ?? 0 }, testModeTotals: { grossAmountCents: testTotals._sum.grossAmountCents ?? 0, platformFeeCents: testTotals._sum.platformFeeCents ?? 0, netAmountCents: testTotals._sum.netAmountCents ?? 0 } };
  }

  public async adminListPayments(user: Pick<User, "id" | "role">, q: { status?: string; source?: string; provider?: string; search?: string; from?: string; to?: string; page?: number; pageSize?: number }) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const take = Math.min(100, Math.max(1, Math.floor(q.pageSize ?? 20)));
    const page = Math.max(1, Math.floor(q.page ?? 1));
    const skip = (page - 1) * take;
    const where: Prisma.PaymentWhereInput = {};
    if (q.status && ["INITIATED","PROCESSING","SUCCEEDED","FAILED","CANCELLED","REFUNDED","PARTIALLY_REFUNDED"].includes(q.status)) where.status = q.status as PaymentStatus;
    if (q.source === "ORDER") where.orderId = { not: null };
    if (q.source === "PRODUCT_ORDER") where.productOrderId = { not: null };
    if (q.source === "APPOINTMENT_BOOKING") where.appointmentBookingId = { not: null };
    if (q.source === "BOOKING") where.bookingId = { not: null };
    if (q.provider && /^[a-z0-9_-]{1,40}$/i.test(q.provider)) where.provider = q.provider;
    if (q.from || q.to) {
      const createdAt: Prisma.DateTimeFilter = {};
      if (q.from) { const d = new Date(q.from); if (!Number.isNaN(d.getTime())) createdAt.gte = d; }
      if (q.to) { const d = new Date(q.to); if (!Number.isNaN(d.getTime())) createdAt.lte = d; }
      if (Object.keys(createdAt).length) where.createdAt = createdAt;
    }
    if (q.search && q.search.trim()) {
      const s = q.search.trim().slice(0, 80);
      where.OR = [
        { id: s.match(/^[0-9a-f-]{36}$/i) ? s : undefined },
        { providerReference: { contains: s, mode: "insensitive" } },
        { order: { orderNumber: { contains: s, mode: "insensitive" } } },
        { productOrder: { orderNumber: { contains: s, mode: "insensitive" } } },
        { appointmentBooking: { bookingNumber: { contains: s, mode: "insensitive" } } },
        { booking: { id: s.match(/^[0-9a-f-]{36}$/i) ? s : undefined } },
      ].filter((x) => Object.values(x)[0] !== undefined) as Prisma.PaymentWhereInput[];
      if (!where.OR.length) delete where.OR;
    }
    const [items, total] = await Promise.all([
      this.prisma.payment.findMany({ where, orderBy: { createdAt: "desc" }, skip, take, include: { order: { select: { id: true, orderNumber: true } }, productOrder: { select: { id: true, orderNumber: true } }, appointmentBooking: { select: { id: true, bookingNumber: true } }, refunds: { select: { id: true, amountCents: true, status: true } } } }),
      this.prisma.payment.count({ where }),
    ]);
    return { items, total, page, pageSize: take };
  }

  public async getAdminSummary(user: Pick<User, "id" | "role">) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const [payments, testPayments, refunds, testRefunds, earnings, sellerEarnings, providerEarnings, testEarnings, testSellerEarnings, testProviderEarnings, payouts, reversals, testReversals] = await Promise.all([
      this.prisma.payment.groupBy({ by: ["status"], where: { isTestMode: false }, _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.payment.groupBy({ by: ["status"], where: { isTestMode: true }, _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.refund.groupBy({ by: ["status"], where: { payment: { isTestMode: false } }, _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.refund.groupBy({ by: ["status"], where: { payment: { isTestMode: true } }, _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.freelancerEarning.aggregate({ where: { payment: { isTestMode: false } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
      this.prisma.sellerEarning.aggregate({ where: { payment: { isTestMode: false } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
      this.prisma.appointmentProviderEarning.aggregate({ where: { payment: { isTestMode: false } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
      this.prisma.freelancerEarning.aggregate({ where: { payment: { isTestMode: true } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
      this.prisma.sellerEarning.aggregate({ where: { payment: { isTestMode: true } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
      this.prisma.appointmentProviderEarning.aggregate({ where: { payment: { isTestMode: true } }, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
      this.prisma.payout.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.ledgerEntry.groupBy({ by: ["referenceType"], where: { type: LedgerEntryType.ADJUSTMENT, payment: { isTestMode: false }, referenceType: { in: ["EARNING_REVERSAL_FREELANCER","EARNING_REVERSAL_SELLER","EARNING_REVERSAL_APPOINTMENT_PROVIDER"] } }, _sum: { amountCents: true }, _count: { _all: true } }),
      this.prisma.ledgerEntry.groupBy({ by: ["referenceType"], where: { type: LedgerEntryType.ADJUSTMENT, payment: { isTestMode: true }, referenceType: { in: ["EARNING_REVERSAL_FREELANCER","EARNING_REVERSAL_SELLER","EARNING_REVERSAL_APPOINTMENT_PROVIDER"] } }, _sum: { amountCents: true }, _count: { _all: true } }),
    ]);
    const revMap = new Map(reversals.map(r => [r.referenceType, r._sum.amountCents ?? 0]));
    const testRevMap = new Map(testReversals.map(r => [r.referenceType, r._sum.amountCents ?? 0]));
    const payoutSum = (statuses: PayoutStatus[]) => payouts.filter(p => statuses.includes(p.status as PayoutStatus)).reduce((s,p) => s + (p._sum.amountCents ?? 0), 0);
    return {
      provider: this.getProviderStatus(),
      payments,
      testPayments,
      refunds,
      testRefunds,
      earnings,
      sellerEarnings,
      providerEarnings,
      testEarnings,
      testSellerEarnings,
      testProviderEarnings,
      payouts,
      earningReversals: {
        freelancerReversedCents: revMap.get("EARNING_REVERSAL_FREELANCER") ?? 0,
        sellerReversedCents: revMap.get("EARNING_REVERSAL_SELLER") ?? 0,
        appointmentProviderReversedCents: revMap.get("EARNING_REVERSAL_APPOINTMENT_PROVIDER") ?? 0,
      },
      testEarningReversals: {
        freelancerReversedCents: testRevMap.get("EARNING_REVERSAL_FREELANCER") ?? 0,
        sellerReversedCents: testRevMap.get("EARNING_REVERSAL_SELLER") ?? 0,
        appointmentProviderReversedCents: testRevMap.get("EARNING_REVERSAL_APPOINTMENT_PROVIDER") ?? 0,
      },
      payoutLiabilities: {
        // Outstanding = money still potentially owed/blocked for payout processing (REQUESTED+APPROVED+PROCESSING). PAID reported separately. FAILED/REJECTED/CANCELLED excluded.
        outstandingCents: payoutSum([PayoutStatus.REQUESTED, PayoutStatus.APPROVED, PayoutStatus.PROCESSING]),
        requestedCents: payoutSum([PayoutStatus.REQUESTED]),
        approvedCents: payoutSum([PayoutStatus.APPROVED]),
        processingCents: payoutSum([PayoutStatus.PROCESSING]),
        paidCents: payoutSum([PayoutStatus.PAID]),
      },
    };
  }

  /**
   * ADM-02 time-series analytics (admin only). Daily buckets are UTC days over
   * the last `days` days (7/30/90). Real and test-mode money are ALWAYS split
   * via Payment.isTestMode and never summed together. Rates:
   * declineRate = FAILED / (SUCCEEDED + FAILED), expiryRate = EXPIRED /
   * (SUCCEEDED + EXPIRED), computed over the window per mode.
   * Also surfaces FIN-02 visibility: PROCESSING payments older than the
   * 30-minute expiry window ("stuck") — the Stripe path has no risk-hold
   * state; stuck rows are exactly what the expire-stale sweep transitions.
   */
  public async getAdminAnalytics(user: Pick<User, "id" | "role">, daysInput = 30) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const days = [7, 30, 90].includes(daysInput) ? daysInput : 30;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    since.setUTCHours(0, 0, 0, 0);

    type PayRow = { day: string; isTestMode: boolean; status: string; count: number; amountCents: number };
    type FeeRow = { day: string; isTestMode: boolean; feeCents: number };
    const [payRows, feeRows, agingPayouts, stuckReal, stuckTest] = await Promise.all([
      this.prisma.$queryRaw<PayRow[]>(Prisma.sql`
        SELECT (date_trunc('day', "createdAt" AT TIME ZONE 'UTC'))::date::text AS day,
               "isTestMode", status::text AS status, COUNT(*)::int AS count, COALESCE(SUM("amountCents"), 0)::int AS "amountCents"
        FROM "payments"
        WHERE "createdAt" >= ${since}
        GROUP BY 1, 2, 3
      `),
      this.prisma.$queryRaw<FeeRow[]>(Prisma.sql`
        SELECT day, "isTestMode", SUM("platformFeeCents")::int AS "feeCents" FROM (
          SELECT (date_trunc('day', p."createdAt" AT TIME ZONE 'UTC'))::date::text AS day, p."isTestMode", e."platformFeeCents"
          FROM "freelancer_earnings" e JOIN "payments" p ON p.id = e."paymentId" WHERE p."createdAt" >= ${since}
          UNION ALL
          SELECT (date_trunc('day', p."createdAt" AT TIME ZONE 'UTC'))::date::text AS day, p."isTestMode", e."platformFeeCents"
          FROM "seller_earnings" e JOIN "payments" p ON p.id = e."paymentId" WHERE p."createdAt" >= ${since}
          UNION ALL
          SELECT (date_trunc('day', p."createdAt" AT TIME ZONE 'UTC'))::date::text AS day, p."isTestMode", e."platformFeeCents"
          FROM "appointment_provider_earnings" e JOIN "payments" p ON p.id = e."paymentId" WHERE p."createdAt" >= ${since}
        ) fee_events
        GROUP BY 1, 2
      `),
      this.prisma.payout.findMany({
        where: { status: { in: [PayoutStatus.REQUESTED, PayoutStatus.APPROVED, PayoutStatus.PROCESSING] } },
        select: { createdAt: true, amountCents: true },
      }),
      this.prisma.payment.aggregate({
        where: { isTestMode: false, status: PaymentStatus.PROCESSING, createdAt: { lt: new Date(Date.now() - PAYMENT_EXPIRY_MS) } },
        _count: { _all: true },
        _sum: { amountCents: true },
      }),
      this.prisma.payment.aggregate({
        where: { isTestMode: true, status: PaymentStatus.PROCESSING, createdAt: { lt: new Date(Date.now() - PAYMENT_EXPIRY_MS) } },
        _count: { _all: true },
        _sum: { amountCents: true },
      }),
    ]);

    const dayKeys: string[] = [];
    for (let i = 0; i < days; i++) {
      const d = new Date(since.getTime() + i * 24 * 60 * 60 * 1000);
      dayKeys.push(d.toISOString().slice(0, 10));
    }
    const byDay = new Map<string, { realCount: number; realGrossCents: number; realSucceeded: number; realFailed: number; realExpired: number; testCount: number; testGrossCents: number; testSucceeded: number; testFailed: number; testExpired: number; feeCentsReal: number; feeCentsTest: number }>();
    for (const day of dayKeys) {
      byDay.set(day, { realCount: 0, realGrossCents: 0, realSucceeded: 0, realFailed: 0, realExpired: 0, testCount: 0, testGrossCents: 0, testSucceeded: 0, testFailed: 0, testExpired: 0, feeCentsReal: 0, feeCentsTest: 0 });
    }
    for (const r of payRows) {
      const bucket = byDay.get(r.day);
      if (!bucket) continue;
      if (r.isTestMode) {
        bucket.testCount += r.count;
        bucket.testGrossCents += r.amountCents;
        if (r.status === "SUCCEEDED") bucket.testSucceeded += r.count;
        if (r.status === "FAILED") bucket.testFailed += r.count;
        if (r.status === "EXPIRED") bucket.testExpired += r.count;
      } else {
        bucket.realCount += r.count;
        bucket.realGrossCents += r.amountCents;
        if (r.status === "SUCCEEDED") bucket.realSucceeded += r.count;
        if (r.status === "FAILED") bucket.realFailed += r.count;
        if (r.status === "EXPIRED") bucket.realExpired += r.count;
      }
    }
    for (const r of feeRows) {
      const bucket = byDay.get(r.day);
      if (!bucket) continue;
      if (r.isTestMode) bucket.feeCentsTest += r.feeCents;
      else bucket.feeCentsReal += r.feeCents;
    }
    const series = dayKeys.map((date) => ({ date, ...(byDay.get(date) as NonNullable<ReturnType<typeof byDay.get>>) }));
    const sum = (pick: (row: (typeof series)[number]) => number) => series.reduce((acc, row) => acc + pick(row), 0);
    const rate = (num: number, den: number) => (den > 0 ? Math.round((num / den) * 10000) / 10000 : null);

    const aging = { under1d: { count: 0, cents: 0 }, d1to3: { count: 0, cents: 0 }, d3to7: { count: 0, cents: 0 }, over7d: { count: 0, cents: 0 } };
    const now = Date.now();
    for (const p of agingPayouts) {
      const ageMs = now - p.createdAt.getTime();
      const bucket = ageMs < 86_400_000 ? aging.under1d : ageMs < 3 * 86_400_000 ? aging.d1to3 : ageMs < 7 * 86_400_000 ? aging.d3to7 : aging.over7d;
      bucket.count += 1;
      bucket.cents += p.amountCents;
    }

    return {
      days,
      generatedAt: new Date().toISOString(),
      definitions: {
        declineRate: "FAILED / (SUCCEEDED + FAILED) over the window, per mode",
        expiryRate: "EXPIRED / (SUCCEEDED + EXPIRED) over the window, per mode",
        stuckProcessing: "PROCESSING payments older than the 30-minute expiry window (what the expire-stale sweep transitions)",
      },
      series,
      totals: {
        real: {
          count: sum((r) => r.realCount),
          grossCents: sum((r) => r.realGrossCents),
          feeCents: sum((r) => r.feeCentsReal),
          succeeded: sum((r) => r.realSucceeded),
          failed: sum((r) => r.realFailed),
          expired: sum((r) => r.realExpired),
          declineRate: rate(sum((r) => r.realFailed), sum((r) => r.realSucceeded) + sum((r) => r.realFailed)),
          expiryRate: rate(sum((r) => r.realExpired), sum((r) => r.realSucceeded) + sum((r) => r.realExpired)),
        },
        test: {
          count: sum((r) => r.testCount),
          grossCents: sum((r) => r.testGrossCents),
          feeCents: sum((r) => r.feeCentsTest),
          succeeded: sum((r) => r.testSucceeded),
          failed: sum((r) => r.testFailed),
          expired: sum((r) => r.testExpired),
          declineRate: rate(sum((r) => r.testFailed), sum((r) => r.testSucceeded) + sum((r) => r.testFailed)),
          expiryRate: rate(sum((r) => r.testExpired), sum((r) => r.testSucceeded) + sum((r) => r.testExpired)),
        },
      },
      payoutAging: aging,
      stuckProcessing: {
        real: { count: stuckReal._count._all, amountCents: stuckReal._sum.amountCents ?? 0 },
        test: { count: stuckTest._count._all, amountCents: stuckTest._sum.amountCents ?? 0 },
      },
    };
  }

  /**
   * ADM-03 invoice data for a captured payment. Access: the paying customer,
   * the payee freelancer, or an admin. Test-mode payments are always flagged
   * (isTestMode) so they can never be mistaken for real invoices. Fee/net
   * come from the settled earning row for the payment (single source of truth).
   */
  public async getInvoice(user: Pick<User, "id" | "role">, paymentId: string) {
    const payment = await this.prisma.payment.findUnique({
      where: { id: paymentId },
      select: {
        id: true, customerId: true, freelancerId: true, amountCents: true, currency: true,
        status: true, isTestMode: true, provider: true, createdAt: true,
        customer: { select: { id: true, name: true, email: true } },
        freelancer: { select: { id: true, name: true, email: true } },
        refunds: { select: { id: true, amountCents: true, status: true, createdAt: true } },
      },
    });
    if (!payment) throw new NotFoundException("Payment not found");
    const isParty = payment.customerId === user.id || payment.freelancerId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this invoice");
    if (!["SUCCEEDED", "PARTIALLY_REFUNDED", "REFUNDED"].includes(payment.status)) {
      throw new ConflictException("Invoice is available only for captured payments");
    }
    const [freelancerEarning, sellerEarning, providerEarning] = await Promise.all([
      this.prisma.freelancerEarning.findFirst({ where: { paymentId: payment.id }, select: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true, platformFeeBps: true } }),
      this.prisma.sellerEarning.findFirst({ where: { paymentId: payment.id }, select: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true, platformFeeBps: true } }),
      this.prisma.appointmentProviderEarning.findFirst({ where: { paymentId: payment.id }, select: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true, platformFeeBps: true } }),
    ]);
    const earning = freelancerEarning ?? sellerEarning ?? providerEarning;
    return {
      invoiceNumber: `INV-${payment.id.slice(0, 8).toUpperCase()}`,
      issuedAt: payment.createdAt.toISOString(),
      isTestMode: payment.isTestMode,
      watermark: payment.isTestMode ? "TEST MODE — NOT A REAL INVOICE" : null,
      paymentId: payment.id,
      provider: payment.provider,
      status: payment.status,
      currency: payment.currency,
      grossCents: earning?.grossAmountCents ?? payment.amountCents,
      platformFeeCents: earning?.platformFeeCents ?? null,
      platformFeeBps: earning?.platformFeeBps ?? null,
      netCents: earning?.netAmountCents ?? null,
      buyer: payment.customer,
      payee: payment.freelancer,
      refunds: payment.refunds.map((r) => ({ id: r.id, amountCents: r.amountCents, status: r.status, createdAt: r.createdAt.toISOString() })),
    };
  }

  /**
   * P-07 idempotent expiry sweep (15C.7). Transitions PENDING/PROCESSING payments aged
   * >= 30 minutes to EXPIRED under the payment row lock; safe to run concurrently and
   * repeatedly (each payment transitions at most once). For product orders still
   * PENDING_PAYMENT, expiry also cancels the order and restores stock exactly once
   * (order row locked after the payment row, mirroring settlement lock order; later
   * cancel attempts see CANCELLED and cannot restore again). Appointment bookings and
   * contract orders are not auto-cancelled — their slots/work remain governed by their
   * own lifecycles, and the 15C.2/15C.3 gates already block payment/fulfillment.
   * No scheduler is assumed: invoke operationally (e.g. external cron) via the admin
   * endpoint; correctness never depends on the sweep having run (initiation and
   * settlement enforce the same boundary independently).
   */
  public async expireStalePayments(limit = 100) {
    const take = Math.min(500, Math.max(1, Math.floor(limit) || 100));
    const cutoff = new Date(Date.now() - PAYMENT_EXPIRY_MS);
    const stale = await this.prisma.payment.findMany({
      where: { status: { in: [PaymentStatus.PENDING, PaymentStatus.PROCESSING] }, createdAt: { lte: cutoff } },
      orderBy: { createdAt: "asc" },
      take,
      select: { id: true },
    });
    let expiredCount = 0;
    let stockRestoredOrderCount = 0;
    for (const candidate of stale) {
      const outcome = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${candidate.id} FOR UPDATE`;
        const payment = await tx.payment.findUnique({ where: { id: candidate.id } });
        if (!payment) return "skip";
        if (payment.status !== PaymentStatus.PENDING && payment.status !== PaymentStatus.PROCESSING) return "skip";
        if (!isPaymentExpired(payment.createdAt)) return "skip";
        await tx.payment.update({ where: { id: payment.id }, data: { status: PaymentStatus.EXPIRED, failureReason: "Expired: checkout exceeded 30-minute limit" } });
        if (payment.productOrderId) {
          await tx.$queryRaw`SELECT id FROM "product_orders" WHERE id = ${payment.productOrderId} FOR UPDATE`;
          const po = await tx.productOrder.findUnique({ where: { id: payment.productOrderId }, include: { items: true } });
          if (po && po.status === ProductOrderStatus.PENDING_PAYMENT) {
            await tx.productOrder.update({ where: { id: po.id }, data: { status: ProductOrderStatus.CANCELLED, cancelledAt: new Date() } });
            for (const item of po.items) {
              const product = await tx.product.findUnique({ where: { id: item.productId } });
              if (!product) continue;
              const next = product.stockQuantity + item.quantity;
              await tx.product.update({ where: { id: product.id }, data: { stockQuantity: next, status: product.status === ProductStatus.ARCHIVED ? ProductStatus.ARCHIVED : next > 0 ? ProductStatus.ACTIVE : ProductStatus.OUT_OF_STOCK } });
            }
            return "expired+stock";
          }
        }
        return "expired";
      });
      if (outcome === "expired" || outcome === "expired+stock") expiredCount += 1;
      if (outcome === "expired+stock") stockRestoredOrderCount += 1;
    }
    return { expiredCount, stockRestoredOrderCount, cutoff: cutoff.toISOString(), scanned: stale.length };
  }

  public async handleBrowserCallback(providerName: string, outcome: "success" | "fail" | "cancel", payload: unknown) {
    // Browser redirect is not authoritative. Never trust browser-supplied status/amount/currency as authoritative.
    const provider = this.provider.name === providerName ? this.provider : (providerName === "sslcommerz" ? createPaymentProvider({ ...process.env, PAYMENT_PROVIDER: "sslcommerz" }) : null);
    if (!provider) throw new BadRequestException("Unsupported payment provider");
    const body = (payload ?? {}) as Record<string, unknown>;
    const tranId = typeof body["tran_id"] === "string" ? body["tran_id"].trim() : "";
    const valId = typeof body["val_id"] === "string" ? body["val_id"].trim() : "";

    try {
      if (!tranId) return { ok: true, authoritative: false, outcome, paymentId: null, status: null };
      const payment = await this.prisma.payment.findFirst({ where: { providerReference: tranId, provider: provider.name }, select: { id: true, status: true } });
      if (!payment) return { ok: true, authoritative: false, outcome, paymentId: null, status: null };

      // Fail/cancel callbacks must not mark payment as paid or overwrite an already successful payment.
      if (outcome !== "success") {
        return { ok: true, authoritative: false, outcome, paymentId: payment.id, status: payment.status };
      }

      if (!valId) return { ok: false, authoritative: false, outcome, paymentId: payment.id, status: payment.status, error: "Missing val_id" };

      // Resolve persisted payment and validate server-to-server against trusted DB values.
      const validation = await provider.validateTransaction({ valId, tranId });
      if (!validation.valid || !validation.eventId) {
        return { ok: false, authoritative: false, outcome, paymentId: payment.id, status: payment.status, error: "Invalid validation" };
      }
      return await this.applyVerifiedPaymentTransition(provider.name, validation, payload);
    } catch {
      return { ok: false, authoritative: false, outcome };
    }
  }

  public async handleWebhook(providerName: string, rawBody: string, headers: Record<string, string | string[] | undefined>, payload: unknown) {
    const provider = this.provider.name === providerName ? this.provider : (providerName === "sslcommerz" ? createPaymentProvider({ ...process.env, PAYMENT_PROVIDER: "sslcommerz" }) : null);
    if (!provider) throw new BadRequestException("Unsupported payment provider");

    const verification = await provider.verifyWebhook({ rawBody, headers, payload });
    if (!verification.valid || !verification.eventId) {
      // Never mark payment successful from unverified webhook.
      throw new BadRequestException("Invalid webhook signature or payload");
    }

    return this.applyVerifiedPaymentTransition(provider.name, verification, payload);
  }

  private async applyVerifiedPaymentTransition(providerName: string, verification: { valid: boolean; eventId: string; eventType: string; providerReference?: string; status?: "SUCCEEDED" | "FAILED" | "CANCELLED"; amountCents?: number; currency?: string; riskLevel?: string; riskTitle?: string; verifySignValid?: boolean; }, payload: unknown) {
    try {
    return await this.prisma.$transaction(async (tx) => {
      const payment = verification.providerReference
        ? await tx.payment.findFirst({ where: { providerReference: verification.providerReference, provider: providerName }, include: paymentInclude })
        : null;

      const event = await tx.webhookEvent.upsert({
        where: { provider_eventId: { provider: providerName, eventId: verification.eventId } },
        create: {
          provider: providerName,
          eventId: verification.eventId,
          paymentId: payment?.id ?? null,
          eventType: verification.eventType,
          payload: (payload as Prisma.InputJsonValue) ?? {},
          signatureValid: verification.verifySignValid !== false,
        },
        update: {},
      });
      if (event.processedAt) {
        return { ok: true, duplicate: true };
      }

      if (!payment) {
        await tx.webhookEvent.update({ where: { id: event.id }, data: { processingError: "Payment not found for provider reference", processedAt: new Date() } });
        return { ok: true, ignored: true };
      }

      // Amount/currency must match trusted DB values when validation reports success.
      if (verification.status === "SUCCEEDED") {
        if (typeof verification.amountCents !== "number" || verification.amountCents !== payment.amountCents) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, processingError: "Amount mismatch" } });
          throw new ConflictException("Webhook amount mismatch");
        }
        if (!verification.currency || verification.currency !== payment.currency) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, processingError: "Currency mismatch" } });
          throw new ConflictException("Webhook currency mismatch");
        }
      } else {
        if (typeof verification.amountCents === "number" && verification.amountCents !== payment.amountCents) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, processingError: "Amount mismatch" } });
          throw new ConflictException("Webhook amount mismatch");
        }
        if (verification.currency && verification.currency !== payment.currency) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, processingError: "Currency mismatch" } });
          throw new ConflictException("Webhook currency mismatch");
        }
      }

      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${payment.id} FOR UPDATE`;
      const locked = await tx.payment.findUnique({ where: { id: payment.id }, include: paymentInclude });
      if (!locked) throw new NotFoundException("Payment not found");

      // Idempotent state handling
      if (locked.status === PaymentStatus.SUCCEEDED) {
        await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: new Date(), processingError: null } });
        return { ok: true, duplicate: true };
      }

      if (verification.status === "SUCCEEDED") {
        // Durable hold: a previously risk-held payment cannot be auto-finalized by later callbacks.
        // Explicit authorized review flow is required (not implemented in this slice).
        if (locked.status === PaymentStatus.PROCESSING && (locked.failureReason ?? "").startsWith("Risk hold:")) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: new Date(), processingError: "Blocked: payment is on risk hold pending manual review" } });
          return { ok: true, status: "PROCESSING", riskHold: true, blocked: true };
        }
        // Official SSLCOMMERZ guidance: risk_level=1 requires holding/verifying customer. Do not finalize as paid.
        if (verification.riskLevel === "1") {
          await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.PROCESSING, failureReason: `Risk hold: ${verification.riskTitle ?? "high risk"}` } });
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: new Date(), processingError: "Held for risk review" } });
          return { ok: true, status: "PROCESSING", riskHold: true };
        }
        if (locked.status === PaymentStatus.FAILED || locked.status === PaymentStatus.CANCELLED) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processingError: `Cannot transition from ${locked.status} to SUCCEEDED` } });
          throw new ConflictException(`Cannot transition payment from ${locked.status} to SUCCEEDED`);
        }

        const fee = calculatePlatformFee(locked.amountCents, getPlatformFeeBps());
        const now = new Date();

        // P-10 (15C.9): BDT-only settlement. A persisted non-BDT payment (legacy or
        // otherwise) can never settle under the BDT-only policy; no earning/ledger writes.
        if ((locked.currency ?? "").trim().toUpperCase() !== SUPPORTED_PAYMENT_CURRENCY) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processingError: "Non-BDT payment cannot settle under BDT-only policy" } });
          throw new ConflictException("Non-BDT payments cannot be settled");
        }

        // P-07 (15C.7): a verified success arriving at/after the 30-minute expiry must
        // never silently revive an expired payment or create earnings. Route to the
        // durable manual-review hold (same pattern as risk/ineligible holds): the payment
        // is marked/stays EXPIRED, no ledger or earning rows are created, and the webhook
        // event is recorded as processed with the hold reason. Duplicate late callbacks
        // re-enter here idempotently with the same outcome.
        if (locked.status === PaymentStatus.EXPIRED || isPaymentExpired(locked.createdAt, now)) {
          if (locked.status !== PaymentStatus.EXPIRED) {
            await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.EXPIRED, failureReason: "Expired: verified payment arrived after 30-minute checkout window; manual review required" } });
          }
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: "Manual review: verified payment arrived after expiry" } });
          return { ok: true, status: PaymentStatus.EXPIRED, manualReview: true };
        }

        if (locked.orderId) {
          // Existing contract/service Order settlement (preserved).
          await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.SUCCEEDED, paidAt: now, failureReason: null } });
          await tx.ledgerEntry.createMany({
            data: [
              { paymentId: locked.id, orderId: locked.orderId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PAYMENT_CAPTURED, amountCents: locked.amountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
              { paymentId: locked.id, orderId: locked.orderId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PLATFORM_FEE, amountCents: fee.platformFeeCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id, metadata: { platformFeeBps: fee.platformFeeBps } as Prisma.InputJsonValue },
              { paymentId: locked.id, orderId: locked.orderId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.FREELANCER_EARNING, amountCents: fee.netAmountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
            ],
          });
          await tx.freelancerEarning.upsert({
            where: { paymentId: locked.id },
            create: {
              paymentId: locked.id,
              orderId: locked.orderId,
              freelancerId: locked.freelancerId,
              grossAmountCents: fee.grossAmountCents,
              platformFeeCents: fee.platformFeeCents,
              netAmountCents: fee.netAmountCents,
              currency: locked.currency,
              platformFeeBps: fee.platformFeeBps,
            },
            update: {}, // immutable snapshot; no double-counting
          });
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: null } });
          return { ok: true, status: "SUCCEEDED" };
        }

        if (locked.productOrderId) {
          // ProductOrder settlement (no manual paid transition).
          await tx.$queryRaw`SELECT id FROM "product_orders" WHERE id = ${locked.productOrderId} FOR UPDATE`;
          const po = await tx.productOrder.findUnique({ where: { id: locked.productOrderId } });
          if (!po) throw new NotFoundException("Product order not found");
          if (po.customerId !== locked.customerId || po.sellerId !== locked.freelancerId) throw new ConflictException("Payment/product order party mismatch");
          if (po.totalCents !== locked.amountCents || po.currency !== locked.currency) throw new ConflictException("Product order amount mismatch");
          if (po.status === ProductOrderStatus.CANCELLED || po.status === ProductOrderStatus.REFUNDED) {
            await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processingError: `Cannot settle cancelled/refunded product order (${po.status})` } });
            throw new ConflictException("Cannot settle a cancelled or refunded product order");
          }
          if (po.status === ProductOrderStatus.PENDING_PAYMENT) {
            await tx.productOrder.update({ where: { id: po.id }, data: { status: ProductOrderStatus.PAID, paidAt: po.paidAt ?? now } });
          } else if (po.status !== ProductOrderStatus.PAID && po.status !== ProductOrderStatus.PROCESSING && po.status !== ProductOrderStatus.SHIPPED && po.status !== ProductOrderStatus.DELIVERED) {
            throw new ConflictException(`Cannot settle product order in status ${po.status}`);
          }

          await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.SUCCEEDED, paidAt: locked.paidAt ?? now, failureReason: null } });
          await tx.ledgerEntry.createMany({
            data: [
              { paymentId: locked.id, productOrderId: locked.productOrderId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PAYMENT_CAPTURED, amountCents: locked.amountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
              { paymentId: locked.id, productOrderId: locked.productOrderId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PLATFORM_FEE, amountCents: fee.platformFeeCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id, metadata: { platformFeeBps: fee.platformFeeBps } as Prisma.InputJsonValue },
              { paymentId: locked.id, productOrderId: locked.productOrderId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.SELLER_EARNING, amountCents: fee.netAmountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
            ],
          });
          await tx.sellerEarning.upsert({
            where: { paymentId: locked.id },
            create: {
              paymentId: locked.id,
              productOrderId: locked.productOrderId,
              sellerId: locked.freelancerId,
              grossAmountCents: fee.grossAmountCents,
              platformFeeCents: fee.platformFeeCents,
              netAmountCents: fee.netAmountCents,
              currency: locked.currency,
              platformFeeBps: fee.platformFeeBps,
            },
            update: {}, // immutable snapshot; no double-counting
          });
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: null } });
          return { ok: true, status: "SUCCEEDED" };
        }

        if (locked.appointmentBookingId) {
          // AppointmentBooking settlement.
          await tx.$queryRaw`SELECT id FROM "appointment_bookings" WHERE id = ${locked.appointmentBookingId} FOR UPDATE`;
          const appt = await tx.appointmentBooking.findUnique({ where: { id: locked.appointmentBookingId } });
          if (!appt) throw new NotFoundException("Appointment booking not found");
          if (appt.customerId !== locked.customerId || appt.providerUserId !== locked.freelancerId) throw new ConflictException("Payment/appointment party mismatch");
          if (appt.priceMinorSnapshot !== locked.amountCents || appt.currencySnapshot !== locked.currency) throw new ConflictException("Appointment amount mismatch");

          // P-02 completion cutoff (15C.2): payment must complete before the appointment
          // begins. A verified payment settling at/after start is held for manual review
          // (same durable hold as ineligible statuses below; no earning is created).
          if (Date.now() >= appt.startAt.getTime()) {
            await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.PROCESSING, failureReason: "Manual review required: verified payment arrived at/after appointment start" } });
            await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: "Manual review: payment completed at/after appointment start" } });
            return { ok: true, status: "PROCESSING", manualReview: true };
          }

          const ineligible: AppointmentBookingStatus[] = [AppointmentBookingStatus.CANCELLED, AppointmentBookingStatus.REJECTED, AppointmentBookingStatus.NO_SHOW, AppointmentBookingStatus.COMPLETED];
          if (ineligible.includes(appt.status)) {
            // Captured/verified payment but appointment no longer eligible: preserve financial record and route to manual review.
            await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.PROCESSING, failureReason: `Manual review required: verified payment but appointment is ${appt.status}` } });
            await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: `Manual review: appointment ${appt.status}` } });
            return { ok: true, status: "PROCESSING", manualReview: true };
          }

          // Eligible settlement statuses: PENDING or CONFIRMED (explicit).
          if (appt.status !== AppointmentBookingStatus.PENDING && appt.status !== AppointmentBookingStatus.CONFIRMED) {
            await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processingError: `Cannot settle appointment in status ${appt.status}` } });
            throw new ConflictException(`Cannot settle appointment in status ${appt.status}`);
          }

          await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.SUCCEEDED, paidAt: locked.paidAt ?? now, failureReason: null } });
          await tx.ledgerEntry.createMany({
            data: [
              { paymentId: locked.id, appointmentBookingId: locked.appointmentBookingId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PAYMENT_CAPTURED, amountCents: locked.amountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
              { paymentId: locked.id, appointmentBookingId: locked.appointmentBookingId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PLATFORM_FEE, amountCents: fee.platformFeeCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id, metadata: { platformFeeBps: fee.platformFeeBps } as Prisma.InputJsonValue },
              { paymentId: locked.id, appointmentBookingId: locked.appointmentBookingId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.APPOINTMENT_PROVIDER_EARNING, amountCents: fee.netAmountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
            ],
          });
          await tx.appointmentProviderEarning.upsert({
            where: { paymentId: locked.id },
            create: {
              paymentId: locked.id,
              appointmentBookingId: locked.appointmentBookingId,
              providerUserId: locked.freelancerId,
              grossAmountCents: fee.grossAmountCents,
              platformFeeCents: fee.platformFeeCents,
              netAmountCents: fee.netAmountCents,
              currency: locked.currency,
              platformFeeBps: fee.platformFeeBps,
            },
            update: {}, // immutable snapshot; no double-counting
          });
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: null } });
          return { ok: true, status: "SUCCEEDED" };
        }

        if (locked.bookingId) {
          // Service booking settlement (pay-after-completion): the booking must be
          // genuinely COMPLETED in persisted state, parties/amount derive from the
          // booking + its service price snapshot — never from the webhook payload.
          await tx.$queryRaw`SELECT id FROM "bookings" WHERE id = ${locked.bookingId} FOR UPDATE`;
          const booking = await tx.booking.findUnique({
            where: { id: locked.bookingId },
            include: { service: { select: { id: true, priceCents: true, currency: true } } },
          });
          if (!booking) throw new NotFoundException("Booking not found");
          if (booking.customerId !== locked.customerId || booking.freelancerId !== locked.freelancerId) throw new ConflictException("Payment/booking party mismatch");
          const expectedAmountCents = booking.priceCentsSnapshot ?? booking.service.priceCents;
          const expectedCurrency = booking.currencySnapshot ?? booking.service.currency;
          if (expectedAmountCents !== locked.amountCents || expectedCurrency !== locked.currency) throw new ConflictException("Booking amount mismatch");
          if (booking.status !== BookingStatus.COMPLETED) {
            await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.PROCESSING, failureReason: `Manual review required: verified payment but booking is ${booking.status}` } });
            await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: `Manual review: booking ${booking.status}` } });
            return { ok: true, status: "PROCESSING", manualReview: true };
          }

          await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.SUCCEEDED, paidAt: locked.paidAt ?? now, failureReason: null } });
          await tx.ledgerEntry.createMany({
            data: [
              { paymentId: locked.id, bookingId: locked.bookingId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PAYMENT_CAPTURED, amountCents: locked.amountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
              { paymentId: locked.id, bookingId: locked.bookingId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.PLATFORM_FEE, amountCents: fee.platformFeeCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id, metadata: { platformFeeBps: fee.platformFeeBps } as Prisma.InputJsonValue },
              { paymentId: locked.id, bookingId: locked.bookingId, customerId: locked.customerId, freelancerId: locked.freelancerId, type: LedgerEntryType.FREELANCER_EARNING, amountCents: fee.netAmountCents, currency: locked.currency, referenceType: "PAYMENT", referenceId: locked.id },
            ],
          });
          await tx.freelancerEarning.upsert({
            where: { paymentId: locked.id },
            create: {
              paymentId: locked.id,
              bookingId: locked.bookingId,
              freelancerId: locked.freelancerId,
              grossAmountCents: fee.grossAmountCents,
              platformFeeCents: fee.platformFeeCents,
              netAmountCents: fee.netAmountCents,
              currency: locked.currency,
              platformFeeBps: fee.platformFeeBps,
            },
            update: {}, // immutable snapshot; no double-counting
          });
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: now, processingError: null } });
          return { ok: true, status: "SUCCEEDED" };
        }

        await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processingError: "Unsupported payment source for settlement" } });
        throw new ConflictException("Unsupported payment source for settlement");
      }

      if (verification.status === "FAILED" || verification.status === "CANCELLED") {
        const next = verification.status === "FAILED" ? PaymentStatus.FAILED : PaymentStatus.CANCELLED;
        await tx.payment.update({ where: { id: locked.id }, data: { status: next, failureReason: verification.eventType } });
        await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: new Date(), processingError: null } });
        return { ok: true, status: next };
      }

      await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: new Date(), processingError: "Unhandled event type" } });
      return { ok: true, ignored: true };
    });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const existing = await this.prisma.webhookEvent.findUnique({ where: { provider_eventId: { provider: providerName, eventId: verification.eventId } } });
        if (existing) return { ok: true, duplicate: true, processed: Boolean(existing.processedAt) };
      }
      throw error;
    }
  }

  /**
   * P-05 lifecycle tier for a payment's source resource (authoritative persisted state):
   * PRE_START (full refund generally available via manual review), STARTED (work in
   * progress — admin-reviewed partial only), COMPLETED (accepted work — no automatic
   * refund; documented admin review only). Source-specific by construction.
   */
  private async refundTierForPayment(tx: Prisma.TransactionClient, payment: { orderId: string | null; productOrderId: string | null; appointmentBookingId: string | null; bookingId: string | null }): Promise<"PRE_START" | "STARTED" | "COMPLETED"> {
    if (payment.orderId) {
      const order = await tx.order.findUnique({ where: { id: payment.orderId }, select: { status: true, startedAt: true } });
      if (!order) throw new NotFoundException("Order not found");
      if (order.status === OrderStatus.COMPLETED) return "COMPLETED";
      return order.startedAt !== null ? "STARTED" : "PRE_START";
    }
    if (payment.productOrderId) {
      const po = await tx.productOrder.findUnique({ where: { id: payment.productOrderId }, select: { status: true } });
      if (!po) throw new NotFoundException("Product order not found");
      if (po.status === ProductOrderStatus.DELIVERED) return "COMPLETED";
      return po.status === ProductOrderStatus.PROCESSING || po.status === ProductOrderStatus.SHIPPED ? "STARTED" : "PRE_START";
    }
    if (payment.bookingId) {
      const booking = await tx.booking.findUnique({ where: { id: payment.bookingId }, select: { status: true } });
      if (!booking) throw new NotFoundException("Booking not found");
      if (booking.status === BookingStatus.COMPLETED) return "COMPLETED";
      return booking.status === BookingStatus.ACCEPTED ? "STARTED" : "PRE_START";
    }
    if (payment.appointmentBookingId) {
      const appt = await tx.appointmentBooking.findUnique({ where: { id: payment.appointmentBookingId }, select: { status: true, startAt: true } });
      if (!appt) throw new NotFoundException("Appointment booking not found");
      if (appt.status === AppointmentBookingStatus.COMPLETED || appt.status === AppointmentBookingStatus.NO_SHOW) return "COMPLETED";
      return Date.now() >= appt.startAt.getTime() ? "STARTED" : "PRE_START";
    }
    throw new ConflictException("Unsupported payment source for refund");
  }

  /**
   * P-08 chargeback recording (15C.8). Admin-recorded from an externally supplied
   * provider event — no gateway API is called and no provider payload is trusted as
   * authoritative beyond the recorded identifiers. The payment row lock serializes
   * against settlement/payout accounting; duplicate (provider, providerEventId)
   * returns the existing case. Currency/amount ceilings come from the persisted
   * payment, never from the caller.
   */
  public async createChargeback(user: Pick<User, "id" | "role">, dto: { paymentId: string; amountCents: number; providerEventId?: string; providerReference?: string; reason?: string; evidenceNote?: string }) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    if (!Number.isInteger(dto.amountCents) || dto.amountCents <= 0) throw new BadRequestException("Invalid chargeback amount");
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${dto.paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { id: dto.paymentId }, select: { id: true, status: true, amountCents: true, currency: true, provider: true, providerReference: true } });
      if (!payment) throw new NotFoundException("Payment not found");
      const providerEventId = dto.providerEventId?.trim() || null;
      if (providerEventId) {
        const existing = await tx.chargeback.findUnique({ where: { provider_providerEventId: { provider: payment.provider, providerEventId } } });
        if (existing) {
          if (existing.paymentId !== payment.id) throw new ConflictException("Provider event already recorded for a different payment");
          return existing;
        }
      }
      if (payment.status !== PaymentStatus.SUCCEEDED) throw new ConflictException("Only succeeded payments can be charged back");
      if (dto.amountCents > payment.amountCents) throw new ConflictException("Chargeback amount exceeds payment amount");
      const created = await tx.chargeback.create({
        data: {
          paymentId: payment.id,
          provider: payment.provider,
          providerEventId,
          providerReference: dto.providerReference?.trim() || payment.providerReference || null,
          amountCents: dto.amountCents,
          currency: payment.currency,
          status: ChargebackStatus.OPEN,
          reason: dto.reason?.trim() || null,
          evidenceNote: dto.evidenceNote?.trim() || null,
        },
      });
      await this.requireAdminAudit().log(tx, { actorId: user.id, action: "CHARGEBACK_CREATED", entityType: "CHARGEBACK", entityId: created.id, summary: `Chargeback recorded ${created.id} for payment ${payment.id}`, metadata: { chargebackId: created.id, paymentId: payment.id, provider: payment.provider, providerEventId, amountCents: dto.amountCents, currency: payment.currency, hasEvidence: Boolean(dto.evidenceNote?.trim()) } });
      return created;
    });
  }

  public async listAdminChargebacks(user: Pick<User, "id" | "role">, status?: string) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const where: Prisma.ChargebackWhereInput = {};
    if (status && Object.values(ChargebackStatus).includes(status as ChargebackStatus)) where.status = status as ChargebackStatus;
    return this.prisma.chargeback.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { payment: { select: { id: true, amountCents: true, currency: true, status: true, provider: true, providerReference: true, customerId: true, freelancerId: true } } },
    });
  }

  /**
   * P-08 admin resolution (15C.8). PAYEE_WON/DUPLICATE/INVALID lift the derived freeze
   * with no accounting. PAYEE_LOST records a capped CHARGEBACK_DEBIT plus the prorated
   * earning reversal — never duplicating a completed refund's reversal (amounts are
   * bounded by the payment's remaining unrefunded/un-debited balance and the earning's
   * remaining net, under payment + payout locks). Terminal resolutions are idempotent.
   */
  public async resolveChargeback(user: Pick<User, "id" | "role">, id: string, dto: { outcome: string; resolutionNote?: string; evidenceNote?: string }) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const note = (dto.resolutionNote ?? "").trim();
    const evidence = (dto.evidenceNote ?? "").trim();
    const outcome = dto.outcome;
    if (outcome !== "UNDER_REVIEW" && !note && !evidence) throw new BadRequestException("Resolution note or evidence is required");

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"chargeback-resolve:" + id}))`;
      await tx.$queryRaw`SELECT id FROM "chargebacks" WHERE id = ${id} FOR UPDATE`;
      const cb = await tx.chargeback.findUnique({ where: { id } });
      if (!cb) throw new NotFoundException("Chargeback not found");
      const terminal: ChargebackStatus[] = [ChargebackStatus.RESOLVED_PAYEE, ChargebackStatus.RESOLVED_CUSTOMER, ChargebackStatus.CLOSED_DUPLICATE, ChargebackStatus.CLOSED_INVALID];
      if (terminal.includes(cb.status)) return cb; // idempotent: never re-apply accounting

      if (outcome === "UNDER_REVIEW") {
        const updated = await tx.chargeback.update({ where: { id: cb.id }, data: { status: ChargebackStatus.UNDER_REVIEW, reviewedById: user.id, reviewedAt: new Date(), resolutionNote: note || cb.resolutionNote, evidenceNote: evidence || cb.evidenceNote } });
        await this.requireAdminAudit().log(tx, { actorId: user.id, action: "CHARGEBACK_UNDER_REVIEW", entityType: "CHARGEBACK", entityId: cb.id, summary: `Chargeback ${cb.id} moved to under review`, metadata: { chargebackId: cb.id, paymentId: cb.paymentId, from: cb.status, to: ChargebackStatus.UNDER_REVIEW, amountCents: cb.amountCents, currency: cb.currency } });
        return updated;
      }

      if (outcome === "PAYEE_WON" || outcome === "DUPLICATE" || outcome === "INVALID") {
        const next = outcome === "PAYEE_WON" ? ChargebackStatus.RESOLVED_PAYEE : outcome === "DUPLICATE" ? ChargebackStatus.CLOSED_DUPLICATE : ChargebackStatus.CLOSED_INVALID;
        const updated = await tx.chargeback.update({ where: { id: cb.id }, data: { status: next, resolvedAt: new Date(), reviewedById: user.id, reviewedAt: new Date(), resolutionNote: note || cb.resolutionNote, evidenceNote: evidence || cb.evidenceNote } });
        await this.requireAdminAudit().log(tx, { actorId: user.id, action: "CHARGEBACK_RESOLVED", entityType: "CHARGEBACK", entityId: cb.id, summary: `Chargeback ${cb.id} resolved (${outcome})`, metadata: { chargebackId: cb.id, paymentId: cb.paymentId, from: cb.status, to: next, amountCents: cb.amountCents, currency: cb.currency, hasEvidence: Boolean(evidence) } });
        return updated;
      }

      if (outcome !== "PAYEE_LOST") throw new BadRequestException("Invalid chargeback resolution outcome");

      // PAYEE_LOST accounting (mirrors manual refund completion guards).
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${cb.paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { id: cb.paymentId }, include: { refunds: true } });
      if (!payment) throw new NotFoundException("Payment not found");
      if (payment.status !== PaymentStatus.SUCCEEDED) throw new ConflictException("Only succeeded payments can be charged back");
      if (payment.currency !== cb.currency) throw new ConflictException("Chargeback currency mismatch");

      const recipientType: PayoutRecipientType | null = (payment.orderId || payment.bookingId) ? PayoutRecipientType.FREELANCER : payment.productOrderId ? PayoutRecipientType.SELLER : payment.appointmentBookingId ? PayoutRecipientType.APPOINTMENT_PROVIDER : null;
      if (!recipientType) throw new ConflictException("Unsupported payment source for chargeback");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payout:" + payment.freelancerId + ":" + recipientType + ":" + payment.currency}))`;

      const otherRefunded = payment.refunds.filter((r) => r.status === RefundStatus.SUCCEEDED).reduce((s, r) => s + r.amountCents, 0);
      const priorDebitAgg = await tx.ledgerEntry.aggregate({ where: { paymentId: payment.id, type: LedgerEntryType.CHARGEBACK_DEBIT }, _sum: { amountCents: true } });
      const priorDebits = priorDebitAgg._sum.amountCents ?? 0;
      const remainingGross = payment.amountCents - otherRefunded - priorDebits;
      const effectiveDebit = Math.min(cb.amountCents, Math.max(0, remainingGross));

      let originalNet = 0;
      let originalGross = 0;
      if (payment.orderId || payment.bookingId) {
        const e = await tx.freelancerEarning.findUnique({ where: { paymentId: payment.id } });
        if (!e) throw new ConflictException("Earning snapshot not found for chargeback");
        originalNet = e.netAmountCents; originalGross = e.grossAmountCents;
      } else if (payment.productOrderId) {
        const e = await tx.sellerEarning.findUnique({ where: { paymentId: payment.id } });
        if (!e) throw new ConflictException("Earning snapshot not found for chargeback");
        originalNet = e.netAmountCents; originalGross = e.grossAmountCents;
      } else if (payment.appointmentBookingId) {
        const e = await tx.appointmentProviderEarning.findUnique({ where: { paymentId: payment.id } });
        if (!e) throw new ConflictException("Earning snapshot not found for chargeback");
        originalNet = e.netAmountCents; originalGross = e.grossAmountCents;
      }
      if (originalGross !== payment.amountCents) throw new ConflictException("Earning/payment amount mismatch");

      const reversalRefType = `EARNING_REVERSAL_${recipientType}`;
      const priorRevAgg = await tx.ledgerEntry.aggregate({ where: { paymentId: payment.id, type: LedgerEntryType.ADJUSTMENT, referenceType: reversalRefType }, _sum: { amountCents: true } });
      const priorReversals = priorRevAgg._sum.amountCents ?? 0;
      const remainingNet = originalNet - priorReversals;
      if (remainingNet < 0) throw new ConflictException("Earning reversal state is inconsistent");

      const isFullRemaining = effectiveDebit > 0 && effectiveDebit === remainingGross;
      let reversalCents = effectiveDebit === 0 ? 0 : isFullRemaining ? remainingNet : Math.floor((effectiveDebit * originalNet) / originalGross);
      if (reversalCents < 0) reversalCents = 0;
      if (reversalCents > remainingNet) reversalCents = remainingNet;

      const reserveStatuses = [PayoutStatus.REQUESTED, PayoutStatus.APPROVED, PayoutStatus.PROCESSING, PayoutStatus.PAID] as const;
      let allEarned = 0;
      if (recipientType === "FREELANCER") { const a = await tx.freelancerEarning.aggregate({ where: { freelancerId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode } }, _sum: { netAmountCents: true } }); allEarned = a._sum.netAmountCents ?? 0; }
      else if (recipientType === "SELLER") { const a = await tx.sellerEarning.aggregate({ where: { sellerId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode } }, _sum: { netAmountCents: true } }); allEarned = a._sum.netAmountCents ?? 0; }
      else { const a = await tx.appointmentProviderEarning.aggregate({ where: { providerUserId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode } }, _sum: { netAmountCents: true } }); allEarned = a._sum.netAmountCents ?? 0; }
      const allReversals = await tx.ledgerEntry.aggregate({ where: { freelancerId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode }, type: LedgerEntryType.ADJUSTMENT, referenceType: reversalRefType }, _sum: { amountCents: true } });
      const allReserved = await tx.payout.aggregate({ where: { freelancerId: payment.freelancerId, recipientType: recipientType as PayoutRecipientType, currency: payment.currency, status: { in: [...reserveStatuses] } }, _sum: { amountCents: true } });
      const availableBefore = allEarned - (allReversals._sum.amountCents ?? 0) - (allReserved._sum.amountCents ?? 0);
      if (availableBefore - reversalCents < 0) {
        throw new ConflictException("Chargeback resolution would make payout-reserved balance negative. Resolve outstanding payouts first.");
      }

      if (effectiveDebit > 0) {
        await tx.ledgerEntry.create({
          data: {
            paymentId: payment.id,
            orderId: payment.orderId,
            productOrderId: payment.productOrderId,
            appointmentBookingId: payment.appointmentBookingId, bookingId: payment.bookingId,
            customerId: payment.customerId,
            freelancerId: payment.freelancerId,
            type: LedgerEntryType.CHARGEBACK_DEBIT,
            amountCents: effectiveDebit,
            currency: cb.currency,
            referenceType: "CHARGEBACK",
            referenceId: cb.id,
            metadata: { chargebackId: cb.id, requestedAmountCents: cb.amountCents, provider: cb.provider, providerEventId: cb.providerEventId, recipientType } as Prisma.InputJsonValue,
          },
        });
      }
      if (reversalCents > 0) {
        const existingRev = await tx.ledgerEntry.findFirst({ where: { referenceType: reversalRefType, referenceId: cb.id, type: LedgerEntryType.ADJUSTMENT } });
        if (!existingRev) {
          await tx.ledgerEntry.create({
            data: {
              paymentId: payment.id,
              orderId: payment.orderId,
              productOrderId: payment.productOrderId,
              appointmentBookingId: payment.appointmentBookingId, bookingId: payment.bookingId,
              customerId: payment.customerId,
              freelancerId: payment.freelancerId,
              type: LedgerEntryType.ADJUSTMENT,
              amountCents: reversalCents,
              currency: cb.currency,
              referenceType: reversalRefType,
              referenceId: cb.id,
              metadata: { kind: "CHARGEBACK_REVERSAL", refundAmountCents: effectiveDebit, requestedAmountCents: cb.amountCents, originalNetCents: originalNet, originalGrossCents: originalGross, recipientType } as Prisma.InputJsonValue,
            },
          });
        }
      }

      const updated = await tx.chargeback.update({ where: { id: cb.id }, data: { status: ChargebackStatus.RESOLVED_CUSTOMER, resolvedAt: new Date(), reviewedById: user.id, reviewedAt: new Date(), resolutionNote: note || cb.resolutionNote, evidenceNote: evidence || cb.evidenceNote } });
      await this.requireAdminAudit().log(tx, { actorId: user.id, action: "CHARGEBACK_RESOLVED_CUSTOMER", entityType: "CHARGEBACK", entityId: cb.id, summary: `Chargeback ${cb.id} resolved against payee (debit ${effectiveDebit}, reversal ${reversalCents})`, metadata: { chargebackId: cb.id, paymentId: payment.id, from: cb.status, to: ChargebackStatus.RESOLVED_CUSTOMER, amountCents: cb.amountCents, effectiveDebitCents: effectiveDebit, reversalCents, currency: cb.currency, recipientType, hasEvidence: Boolean(evidence) } });
      return updated;
    });
  }

  public async requestRefund(user: Pick<User, "id" | "role">, paymentId: string, amountCents: number, reason?: string) {
    if (!Number.isInteger(amountCents) || amountCents <= 0) throw new BadRequestException("Invalid refund amount");
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"refund:" + paymentId}))`;
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { refunds: true, order: { select: { id: true, orderNumber: true } } } });
      if (!payment) throw new NotFoundException("Payment not found");
      if (payment.customerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this payment");
      if (payment.status !== PaymentStatus.SUCCEEDED) throw new ConflictException("Only successful payments can be refunded");
      // P-05 (15C.5): refund requests for work that has started or completed must state
      // a reason (the basis for admin review); pre-start requests may omit it.
      const tier = await this.refundTierForPayment(tx, payment);
      if (tier !== "PRE_START" && !(reason ?? "").trim()) {
        throw new BadRequestException("A reason is required to request a refund after work has started");
      }

      const idempotencyKey = createHash("sha256").update(`refund:${payment.id}:${amountCents}:${(reason ?? "").trim().toLowerCase()}`).digest("hex");
      const existingByKey = await tx.refund.findUnique({ where: { idempotencyKey } });
      if (existingByKey) {
        if (existingByKey.paymentId !== payment.id) throw new ConflictException("Idempotency key conflict");
        return existingByKey;
      }

      const refundedSoFar = payment.refunds.filter((r) => r.status === RefundStatus.SUCCEEDED || r.status === RefundStatus.REQUESTED || r.status === RefundStatus.PROCESSING).reduce((s, r) => s + r.amountCents, 0);
      if (amountCents > payment.amountCents - refundedSoFar) throw new ConflictException("Refund amount exceeds refundable balance");

      try {
        const created = await tx.refund.create({
          data: {
            paymentId: payment.id,
            requestedById: user.id,
            amountCents,
            currency: payment.currency,
            reason: reason?.trim() || null,
            status: RefundStatus.REQUESTED,
            idempotencyKey,
          },
        });
        const resourceType = payment.orderId ? "ORDER" : payment.bookingId ? "BOOKING" : payment.productOrderId ? "PRODUCT_ORDER" : payment.appointmentBookingId ? "APPOINTMENT_BOOKING" : "UNKNOWN";
        await this.requireAdminAudit().log(tx, { actorId: user.id, action: "REFUND_REQUESTED", entityType: "REFUND", entityId: created.id, summary: `Refund requested ${created.id} for payment ${payment.id}`, metadata: { refundId: created.id, paymentId: payment.id, resourceType, amountCents, currency: payment.currency, from: null, to: RefundStatus.REQUESTED } });
        return created;
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const existing = await tx.refund.findUnique({ where: { idempotencyKey } });
          if (existing) return existing;
        }
        throw error;
      }
    });
  }

  public async listMyRefunds(user: Pick<User, "id" | "role">) {
    const where: Prisma.RefundWhereInput = user.role === UserRole.ADMIN ? {} : { OR: [{ requestedById: user.id }, { payment: { customerId: user.id } }] };
    return this.prisma.refund.findMany({ where, orderBy: { createdAt: "desc" }, include: { payment: { select: { id: true, amountCents: true, currency: true, status: true, orderId: true, productOrderId: true, appointmentBookingId: true, bookingId: true } } } });
  }

  public async adminListRefunds(user: Pick<User, "id" | "role">, status?: string) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const where: Prisma.RefundWhereInput = {};
    if (status && ["REQUESTED","PROCESSING","SUCCEEDED","FAILED","CANCELLED"].includes(status)) where.status = status as RefundStatus;
    return this.prisma.refund.findMany({ where, orderBy: { createdAt: "desc" }, include: { payment: { select: { id: true, amountCents: true, currency: true, status: true, orderId: true, productOrderId: true, appointmentBookingId: true, bookingId: true, customerId: true, freelancerId: true } }, requestedBy: { select: { id: true, name: true, email: true } } } });
  }

  public async adminGetRefund(user: Pick<User, "id" | "role">, id: string) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const refund = await this.prisma.refund.findUnique({ where: { id }, include: { payment: { select: { id: true, amountCents: true, currency: true, status: true, orderId: true, productOrderId: true, appointmentBookingId: true, bookingId: true, customerId: true, freelancerId: true } }, requestedBy: { select: { id: true, name: true, email: true } } } });
    if (!refund) throw new NotFoundException("Refund not found");
    return refund;
  }

  public async adminRejectRefund(user: Pick<User, "id" | "role">, id: string, reason?: string) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    return this.prisma.$transaction(async (tx) => {
      const refund = await tx.refund.findUnique({ where: { id }, include: { payment: { select: { id: true, orderId: true, productOrderId: true, appointmentBookingId: true, bookingId: true } } } });
      if (!refund) throw new NotFoundException("Refund not found");
      if (refund.status !== RefundStatus.REQUESTED && refund.status !== RefundStatus.PROCESSING) throw new ConflictException(`Cannot reject refund in status ${refund.status}`);
      const next = RefundStatus.FAILED;
      const updated = await tx.refund.update({ where: { id }, data: { status: next, failureReason: (reason ?? "Rejected by admin").trim().slice(0,500), reviewedById: user.id, reviewedAt: new Date(), processedAt: new Date() } });
      const resourceType = refund.payment.orderId ? "ORDER" : refund.payment.bookingId ? "BOOKING" : refund.payment.productOrderId ? "PRODUCT_ORDER" : refund.payment.appointmentBookingId ? "APPOINTMENT_BOOKING" : "UNKNOWN";
      await this.requireAdminAudit().log(tx, { actorId: user.id, action: "REFUND_REJECTED", entityType: "REFUND", entityId: refund.id, summary: `Refund ${refund.id} ${refund.status} -> ${next}`, metadata: { refundId: refund.id, paymentId: refund.paymentId, resourceType, from: refund.status, to: next, amountCents: refund.amountCents, currency: refund.currency, reason: (reason ?? "Rejected by admin").trim().slice(0,200), hasEvidence: false } });
      return updated;
    });
  }

  public async adminCompleteManualRefund(user: Pick<User, "id" | "role">, id: string, dto: { evidenceNote?: string; manualReference?: string; reason?: string; approvedAmountCents?: number }) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const evidenceNote = (dto.evidenceNote ?? "").trim();
    const manualReference = (dto.manualReference ?? "").trim();
    if (!evidenceNote || !manualReference) throw new BadRequestException("Manual refund completion requires evidenceNote and manualReference");

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"refund-complete:" + id}))`;
      const refund = await tx.refund.findUnique({ where: { id } });
      if (!refund) throw new NotFoundException("Refund not found");
      if (refund.status === RefundStatus.SUCCEEDED) return refund; // idempotent
      if (refund.status !== RefundStatus.REQUESTED && refund.status !== RefundStatus.PROCESSING) throw new ConflictException(`Cannot complete refund in status ${refund.status}`);

      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${refund.paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { id: refund.paymentId }, include: { refunds: true } });
      if (!payment) throw new NotFoundException("Payment not found");
      if (payment.status !== PaymentStatus.SUCCEEDED) throw new ConflictException("Only successful payments can be refunded");
      if (payment.currency !== refund.currency) throw new ConflictException("Refund currency mismatch");

      // P-05 completion gate (15C.5): tier is re-evaluated at completion time from
      // authoritative persisted state. After work has started, the admin must state an
      // explicit reviewed amount (only the undelivered/deficient portion may be approved);
      // pre-start completions default to the requested amount.
      const tier = await this.refundTierForPayment(tx, payment);
      if (tier !== "PRE_START" && dto.approvedAmountCents === undefined) {
        throw new BadRequestException("Explicit approvedAmountCents is required to complete a refund after work has started");
      }
      const approvedAmountCents = dto.approvedAmountCents ?? refund.amountCents;
      if (!Number.isInteger(approvedAmountCents) || approvedAmountCents <= 0) throw new BadRequestException("Invalid approved refund amount");
      if (approvedAmountCents > refund.amountCents) throw new ConflictException("Approved refund amount exceeds requested amount");

      // Lock payout balance for this payee/source to prevent concurrent overspend.
      const recipientType: PayoutRecipientType | null = (payment.orderId || payment.bookingId) ? PayoutRecipientType.FREELANCER : payment.productOrderId ? PayoutRecipientType.SELLER : payment.appointmentBookingId ? PayoutRecipientType.APPOINTMENT_PROVIDER : null;
      if (!recipientType) throw new ConflictException("Unsupported payment source for refund");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payout:" + payment.freelancerId + ":" + recipientType + ":" + payment.currency}))`;

      const otherRefunded = payment.refunds.filter((r) => r.id !== refund.id && (r.status === RefundStatus.SUCCEEDED || r.status === RefundStatus.PROCESSING)).reduce((s, r) => s + r.amountCents, 0);
      const remainingRefundable = payment.amountCents - otherRefunded;
      if (approvedAmountCents > remainingRefundable) throw new ConflictException("Refund amount exceeds remaining refundable balance");

      // Determine earning snapshot and prior reversals.
      let originalNet = 0;
      let originalGross = 0;
      if (payment.orderId || payment.bookingId) {
        const e = await tx.freelancerEarning.findUnique({ where: { paymentId: payment.id } });
        if (!e) throw new ConflictException("Earning snapshot not found for refund");
        originalNet = e.netAmountCents; originalGross = e.grossAmountCents;
      } else if (payment.productOrderId) {
        const e = await tx.sellerEarning.findUnique({ where: { paymentId: payment.id } });
        if (!e) throw new ConflictException("Earning snapshot not found for refund");
        originalNet = e.netAmountCents; originalGross = e.grossAmountCents;
      } else if (payment.appointmentBookingId) {
        const e = await tx.appointmentProviderEarning.findUnique({ where: { paymentId: payment.id } });
        if (!e) throw new ConflictException("Earning snapshot not found for refund");
        originalNet = e.netAmountCents; originalGross = e.grossAmountCents;
      }
      if (originalGross !== payment.amountCents) throw new ConflictException("Earning/payment amount mismatch");

      const reversalRefType = `EARNING_REVERSAL_${recipientType}`;
      const prior = await tx.ledgerEntry.aggregate({ where: { paymentId: payment.id, type: LedgerEntryType.ADJUSTMENT, referenceType: reversalRefType }, _sum: { amountCents: true } });
      const reversedSoFar = prior._sum.amountCents ?? 0;
      const remainingNet = originalNet - reversedSoFar;
      if (remainingNet < 0) throw new ConflictException("Earning reversal state is inconsistent");

      const isFullRemainingRefund = approvedAmountCents === remainingRefundable;
      let reversalCents = isFullRemainingRefund ? remainingNet : Math.floor((approvedAmountCents * originalNet) / originalGross);
      if (reversalCents < 0) reversalCents = 0;
      if (reversalCents > remainingNet) reversalCents = remainingNet;
      // If this completes the full refund of gross, ensure net is fully reversed.
      if (isFullRemainingRefund && otherRefunded + approvedAmountCents === payment.amountCents) {
        reversalCents = remainingNet;
      }

      // Ensure outstanding payout reservations would not go negative.
      const reserveStatuses = [PayoutStatus.REQUESTED, PayoutStatus.APPROVED, PayoutStatus.PROCESSING, PayoutStatus.PAID] as const;
      // compute total earned from all earnings for this payee/type
      let allEarned = 0;
      if (recipientType === "FREELANCER") { const a = await tx.freelancerEarning.aggregate({ where: { freelancerId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode } }, _sum: { netAmountCents: true } }); allEarned = a._sum.netAmountCents ?? 0; }
      else if (recipientType === "SELLER") { const a = await tx.sellerEarning.aggregate({ where: { sellerId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode } }, _sum: { netAmountCents: true } }); allEarned = a._sum.netAmountCents ?? 0; }
      else { const a = await tx.appointmentProviderEarning.aggregate({ where: { providerUserId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode } }, _sum: { netAmountCents: true } }); allEarned = a._sum.netAmountCents ?? 0; }
      const allReversals = await tx.ledgerEntry.aggregate({ where: { freelancerId: payment.freelancerId, currency: payment.currency, payment: { isTestMode: payment.isTestMode }, type: LedgerEntryType.ADJUSTMENT, referenceType: reversalRefType }, _sum: { amountCents: true } });
      const allReserved = await tx.payout.aggregate({ where: { freelancerId: payment.freelancerId, recipientType: recipientType as PayoutRecipientType, currency: payment.currency, status: { in: [...reserveStatuses] } }, _sum: { amountCents: true } });
      const availableBefore = allEarned - (allReversals._sum.amountCents ?? 0) - (allReserved._sum.amountCents ?? 0);
      if (availableBefore - reversalCents < 0) {
        throw new ConflictException("Refund would make payout-reserved balance negative. Resolve outstanding payouts before completing this refund.");
      }

      const updated = await tx.refund.update({ where: { id: refund.id }, data: { status: RefundStatus.SUCCEEDED, amountCents: approvedAmountCents, reviewedById: user.id, reviewedAt: new Date(), processedAt: new Date(), evidenceNote, manualReference, failureReason: null } });

      // Immutable ledger entries
      await tx.ledgerEntry.create({
        data: {
          paymentId: payment.id,
          orderId: payment.orderId,
          productOrderId: payment.productOrderId,
          appointmentBookingId: payment.appointmentBookingId, bookingId: payment.bookingId,
          customerId: payment.customerId,
          freelancerId: payment.freelancerId,
          type: LedgerEntryType.REFUND_DEBIT,
          amountCents: approvedAmountCents,
          currency: refund.currency,
          referenceType: "REFUND",
          referenceId: refund.id,
          metadata: { manualReference, evidenceNote, recipientType, requestedAmountCents: refund.amountCents, refundTier: tier } as Prisma.InputJsonValue,
        },
      });
      if (reversalCents > 0) {
        const existingRev = await tx.ledgerEntry.findFirst({ where: { referenceType: reversalRefType, referenceId: refund.id, type: LedgerEntryType.ADJUSTMENT } });
        if (!existingRev) {
          await tx.ledgerEntry.create({
            data: {
              paymentId: payment.id,
              orderId: payment.orderId,
              productOrderId: payment.productOrderId,
              appointmentBookingId: payment.appointmentBookingId, bookingId: payment.bookingId,
              customerId: payment.customerId,
              freelancerId: payment.freelancerId,
              type: LedgerEntryType.ADJUSTMENT,
              amountCents: reversalCents,
              currency: refund.currency,
              referenceType: reversalRefType,
              referenceId: refund.id,
              metadata: { kind: "EARNING_REVERSAL", refundAmountCents: approvedAmountCents, requestedAmountCents: refund.amountCents, refundTier: tier, originalNetCents: originalNet, originalGrossCents: originalGross, recipientType } as Prisma.InputJsonValue,
            },
          });
        }
      }

      const resourceType = payment.orderId ? "ORDER" : payment.bookingId ? "BOOKING" : payment.productOrderId ? "PRODUCT_ORDER" : "APPOINTMENT_BOOKING";
      await this.requireAdminAudit().log(tx, { actorId: user.id, action: "REFUND_COMPLETED_MANUAL", entityType: "REFUND", entityId: refund.id, summary: `Refund ${refund.id} ${refund.status} -> ${RefundStatus.SUCCEEDED}`, metadata: { refundId: refund.id, paymentId: payment.id, resourceType, from: refund.status, to: RefundStatus.SUCCEEDED, amountCents: approvedAmountCents, requestedAmountCents: refund.amountCents, refundTier: tier, currency: refund.currency, reversalCents, recipientType, reason: (dto.reason ?? "").trim().slice(0,200) || null, hasEvidence: true, hasManualReference: true } });
      return updated;
    });
  }
}
