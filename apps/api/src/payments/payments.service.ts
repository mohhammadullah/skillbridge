import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { LedgerEntryType, OrderStatus, PaymentStatus, Prisma, RefundStatus, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
import { createPaymentProvider } from "./providers";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import type { PaymentProvider } from "./providers";

const paymentInclude = {
  order: { select: { id: true, orderNumber: true, status: true, contract: { select: { id: true, title: true, totalAmountCents: true, currency: true } } } },
  customer: { select: { id: true, name: true, email: true } },
  freelancer: { select: { id: true, name: true } },
  refunds: { orderBy: { createdAt: "desc" as const } },
  earning: true,
} satisfies Prisma.PaymentInclude;

type PaymentWithRelations = Prisma.PaymentGetPayload<{ include: typeof paymentInclude }>;

function getPlatformFeeBps(): number {
  const raw = process.env.PLATFORM_FEE_BPS ?? "0";
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0 || n > 10_000) {
    throw new ServiceUnavailableException("Invalid PLATFORM_FEE_BPS configuration");
  }
  return n;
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

  public constructor(private readonly prisma: PrismaService) {
    this.provider = createPaymentProvider(process.env);
  }

  public getProviderStatus() {
    return { provider: this.provider.name, configured: this.provider.isConfigured(), platformFeeBps: getPlatformFeeBps() };
  }

  public async initiateOrderPayment(user: Pick<User, "id" | "role" | "email" | "name">, orderId: string, description?: string) {
    if (user.role !== UserRole.CUSTOMER && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException("Only customers can initiate payments");
    }

    const payment = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${orderId} FOR UPDATE`;
      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: { contract: { select: { id: true, title: true, totalAmountCents: true, currency: true } }, customer: { select: { id: true, email: true, name: true } } },
      });
      if (!order) throw new NotFoundException("Order not found");
      if (order.customerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this order");
      if (order.status === OrderStatus.CANCELLED) throw new ConflictException("Cancelled orders cannot be paid");

      const amountCents = order.contract.totalAmountCents;
      const currency = order.contract.currency;
      if (!Number.isInteger(amountCents) || amountCents <= 0) throw new ConflictException("Order has invalid payable amount");

      const existing = await tx.payment.findUnique({ where: { orderId: order.id }, include: paymentInclude });
      if (existing) {
        if (existing.status === PaymentStatus.SUCCEEDED) throw new ConflictException("Payment already completed for this order");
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

    // Provider initiation outside the DB lock/tx. No fake success.
    if (!this.provider.isConfigured()) {
      throw new ServiceUnavailableException("Payment provider is not configured. Set PAYMENT_PROVIDER and provider credentials before initiating payments.");
    }

    const initiated = await this.provider.initiatePayment({
      paymentId: payment.id,
      orderId: payment.orderId,
      amountCents: payment.amountCents,
      currency: payment.currency,
      description: payment.description ?? `Payment for order ${payment.order.orderNumber}`,
      customerEmail: payment.customer.email,
      customerName: payment.customer.name,
      idempotencyKey: payment.idempotencyKey,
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
    const [items, totals] = await Promise.all([
      this.prisma.freelancerEarning.findMany({ where, orderBy: { createdAt: "desc" }, include: { order: { select: { id: true, orderNumber: true } } } }),
      this.prisma.freelancerEarning.aggregate({ where, _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
    ]);
    return {
      items,
      totals: {
        count: totals._count,
        grossAmountCents: totals._sum.grossAmountCents ?? 0,
        platformFeeCents: totals._sum.platformFeeCents ?? 0,
        netAmountCents: totals._sum.netAmountCents ?? 0,
      },
      platformFeeBps: getPlatformFeeBps(),
    };
  }

  public async getAdminSummary(user: Pick<User, "id" | "role">) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const [payments, refunds, earnings] = await Promise.all([
      this.prisma.payment.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.refund.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.freelancerEarning.aggregate({ _sum: { grossAmountCents: true, platformFeeCents: true, netAmountCents: true }, _count: true }),
    ]);
    return { provider: this.getProviderStatus(), payments, refunds, earnings };
  }

  public async handleWebhook(providerName: string, rawBody: string, headers: Record<string, string | string[] | undefined>, payload: unknown) {
    const provider = this.provider.name === providerName ? this.provider : (providerName === "sslcommerz" ? createPaymentProvider({ ...process.env, PAYMENT_PROVIDER: "sslcommerz" }) : null);
    if (!provider) throw new BadRequestException("Unsupported payment provider");

    const verification = await provider.verifyWebhook({ rawBody, headers, payload });
    if (!verification.valid || !verification.eventId) {
      // Never mark payment successful from unverified webhook.
      throw new BadRequestException("Invalid webhook signature or payload");
    }

    try {
    return await this.prisma.$transaction(async (tx) => {
      const payment = verification.providerReference
        ? await tx.payment.findFirst({ where: { providerReference: verification.providerReference, provider: provider.name }, include: paymentInclude })
        : null;

      const event = await tx.webhookEvent.upsert({
        where: { provider_eventId: { provider: provider.name, eventId: verification.eventId } },
        create: {
          provider: provider.name,
          eventId: verification.eventId,
          paymentId: payment?.id ?? null,
          eventType: verification.eventType,
          payload: (payload as Prisma.InputJsonValue) ?? {},
          signatureValid: true,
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

      // Amount/currency sanity check when provided
      if (typeof verification.amountCents === "number" && verification.amountCents !== payment.amountCents) {
        await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, processingError: "Amount mismatch" } });
        throw new ConflictException("Webhook amount mismatch");
      }
      if (verification.currency && verification.currency !== payment.currency) {
        await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: payment.id, processingError: "Currency mismatch" } });
        throw new ConflictException("Webhook currency mismatch");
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
        if (locked.status === PaymentStatus.FAILED || locked.status === PaymentStatus.CANCELLED) {
          await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processingError: `Cannot transition from ${locked.status} to SUCCEEDED` } });
          throw new ConflictException(`Cannot transition payment from ${locked.status} to SUCCEEDED`);
        }
        const fee = calculatePlatformFee(locked.amountCents, getPlatformFeeBps());
        await tx.payment.update({ where: { id: locked.id }, data: { status: PaymentStatus.SUCCEEDED, paidAt: new Date(), failureReason: null } });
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
        await tx.webhookEvent.update({ where: { id: event.id }, data: { paymentId: locked.id, processedAt: new Date(), processingError: null } });
        return { ok: true, status: "SUCCEEDED" };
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
        const existing = await this.prisma.webhookEvent.findUnique({ where: { provider_eventId: { provider: provider.name, eventId: verification.eventId } } });
        if (existing) return { ok: true, duplicate: true, processed: Boolean(existing.processedAt) };
      }
      throw error;
    }
  }

  public async requestRefund(user: Pick<User, "id" | "role">, paymentId: string, amountCents: number, reason?: string) {
    if (!Number.isInteger(amountCents) || amountCents <= 0) throw new BadRequestException("Invalid refund amount");
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "payments" WHERE id = ${paymentId} FOR UPDATE`;
      const payment = await tx.payment.findUnique({ where: { id: paymentId }, include: { refunds: true, order: { select: { id: true, orderNumber: true } } } });
      if (!payment) throw new NotFoundException("Payment not found");
      if (payment.customerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this payment");
      if (payment.status !== PaymentStatus.SUCCEEDED) throw new ConflictException("Only successful payments can be refunded");

      const refundedSoFar = payment.refunds.filter((r) => r.status === RefundStatus.SUCCEEDED || r.status === RefundStatus.REQUESTED || r.status === RefundStatus.PROCESSING).reduce((s, r) => s + r.amountCents, 0);
      if (amountCents > payment.amountCents - refundedSoFar) throw new ConflictException("Refund amount exceeds refundable balance");

      const idempotencyKey = createHash("sha256").update(`refund:${payment.id}:${amountCents}:${(reason ?? "").trim().toLowerCase()}`).digest("hex");
      try {
        return await tx.refund.create({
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
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const existing = await tx.refund.findUnique({ where: { idempotencyKey } });
          if (existing) return existing;
        }
        throw error;
      }
    });
  }
}
