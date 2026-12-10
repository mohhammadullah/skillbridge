import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { ChargebackStatus, DisputeStatus, LedgerEntryType, PayoutRecipientType, PayoutStatus, Prisma, RefundStatus, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

type AuthUser = Pick<User, "id" | "role">;

const RESERVE_STATUSES: PayoutStatus[] = [PayoutStatus.REQUESTED, PayoutStatus.APPROVED, PayoutStatus.PROCESSING, PayoutStatus.PAID];

/** P-06 minimum payout (approved 15B.1.2, implemented 15C.6): BDT 500 = 50000 minor
 *  units. Applies to BDT payout requests only; non-BDT requests keep prior behavior
 *  (P-10 BDT-only enforcement is a separate future phase). */
export const MINIMUM_PAYOUT_CENTS_BDT = 50000;

/** P-04 earnings hold (approved 15B.1.2, implemented 15C.4): earnings become
 *  payout-available 7 calendar days after verified completion. Absolute-millisecond
 *  arithmetic on persisted completion instants — timezone/DST independent. */
export const EARNING_HOLD_MS = 7 * 24 * 60 * 60 * 1000;

export function earningReleaseAt(completionAt: Date | null): Date | null {
  return completionAt ? new Date(completionAt.getTime() + EARNING_HOLD_MS) : null;
}

export function isEarningReleased(completionAt: Date | null, now: Date = new Date()): boolean {
  const release = earningReleaseAt(completionAt);
  return release !== null && now.getTime() >= release.getTime();
}

const UNRESOLVED_DISPUTE_STATUSES: DisputeStatus[] = [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW, DisputeStatus.AWAITING_CUSTOMER, DisputeStatus.AWAITING_PROVIDER];

/** P-08 (15C.8): chargebacks in these statuses freeze the affected earning portion. */
export const UNRESOLVED_CHARGEBACK_STATUSES: ChargebackStatus[] = [ChargebackStatus.OPEN, ChargebackStatus.UNDER_REVIEW];

/** Prorated freeze portion (net terms) of a gross disputed/refunded amount against an
 *  earning snapshot. Capped to [0, net]; gross<=0 freezes the full net (defensive). */
export function proratedFreezePortion(amountCents: number, grossAmountCents: number, netAmountCents: number): number {
  if (!amountCents || amountCents <= 0) return 0;
  if (grossAmountCents <= 0) return Math.max(0, netAmountCents);
  const portion = Math.floor((amountCents * netAmountCents) / grossAmountCents);
  return Math.min(netAmountCents, Math.max(0, portion));
}

function normalizeCurrency(currency?: string): string {
  const c = (currency ?? "BDT").trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(c)) throw new BadRequestException("Invalid currency");
  return c;
}

@Injectable()
export class PayoutsService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly adminAudit: AdminAuditService,
  ) {}

  private assertRecipientType(type: string): PayoutRecipientType {
    if (type === "FREELANCER" || type === "SELLER" || type === "APPOINTMENT_PROVIDER") return type;
    throw new BadRequestException("Invalid recipient type");
  }

  /**
   * Payout-available balance with the P-04 seven-day hold (15C.4).
   * Hold start is each earning's authoritative persisted completion instant
   * (Order.completedAt / ProductOrder.deliveredAt / AppointmentBooking.completedAt);
   * settlement time alone never releases an earning. Unreleased earnings are held.
   * Released earnings are frozen (excluded) while an unresolved refund
   * (REQUESTED/PROCESSING, prorated to the net portion) or an unresolved dispute
   * (contract orders; full earning) affects them. Completed reversals are then
   * subtracted once via ledger ADJUSTMENT entries (no double-count with freezes,
   * which only cover not-yet-completed refunds). Runs inside the caller's
   * advisory-locked transaction, so payout decisions cannot race refund completion.
   */
  private async computeAvailable(tx: Prisma.TransactionClient, userId: string, recipientType: PayoutRecipientType, currency: string): Promise<{ totalEarnedCents: number; reversedCents: number; reservedCents: number; availableCents: number; heldCents: number; frozenCents: number }> {
    type EarningRef = { paymentId: string; grossAmountCents: number; netAmountCents: number; completionAt: Date | null; orderId: string | null };
    let earnings: EarningRef[] = [];
    if (recipientType === PayoutRecipientType.FREELANCER) {
      const rows = await tx.freelancerEarning.findMany({ where: { freelancerId: userId, currency }, select: { paymentId: true, grossAmountCents: true, netAmountCents: true, orderId: true, order: { select: { completedAt: true } }, booking: { select: { completedAt: true } }, payment: { select: { isTestMode: true } } } });
      // Test-mode settlements never enter real payout balances.
      earnings = rows.filter((r) => !(r.payment?.isTestMode ?? false)).map((r) => ({ paymentId: r.paymentId, grossAmountCents: r.grossAmountCents, netAmountCents: r.netAmountCents, completionAt: r.order?.completedAt ?? r.booking?.completedAt ?? null, orderId: r.orderId }));
    } else if (recipientType === PayoutRecipientType.SELLER) {
      const rows = await tx.sellerEarning.findMany({ where: { sellerId: userId, currency }, select: { paymentId: true, grossAmountCents: true, netAmountCents: true, productOrder: { select: { deliveredAt: true } }, payment: { select: { isTestMode: true } } } });
      earnings = rows.filter((r) => !(r.payment?.isTestMode ?? false)).map((r) => ({ paymentId: r.paymentId, grossAmountCents: r.grossAmountCents, netAmountCents: r.netAmountCents, completionAt: r.productOrder.deliveredAt, orderId: null }));
    } else {
      const rows = await tx.appointmentProviderEarning.findMany({ where: { providerUserId: userId, currency }, select: { paymentId: true, grossAmountCents: true, netAmountCents: true, appointmentBooking: { select: { completedAt: true } }, payment: { select: { isTestMode: true } } } });
      earnings = rows.filter((r) => !(r.payment?.isTestMode ?? false)).map((r) => ({ paymentId: r.paymentId, grossAmountCents: r.grossAmountCents, netAmountCents: r.netAmountCents, completionAt: r.appointmentBooking.completedAt, orderId: null }));
    }
    const totalEarnedCents = earnings.reduce((s, e) => s + e.netAmountCents, 0);

    // Unresolved refund freeze: prorated to the net portion of the affected earning.
    const unresolvedByPayment = new Map<string, number>();
    if (earnings.length > 0) {
      const refunds = await tx.refund.findMany({ where: { paymentId: { in: earnings.map((e) => e.paymentId) }, status: { in: [RefundStatus.REQUESTED, RefundStatus.PROCESSING] } }, select: { paymentId: true, amountCents: true } });
      for (const r of refunds) unresolvedByPayment.set(r.paymentId, (unresolvedByPayment.get(r.paymentId) ?? 0) + r.amountCents);
    }
    // Unresolved chargeback freeze (P-08, 15C.8): same prorated treatment per payment.
    const chargebackByPayment = new Map<string, number>();
    if (earnings.length > 0) {
      const chargebacks = await tx.chargeback.findMany({ where: { paymentId: { in: earnings.map((e) => e.paymentId) }, status: { in: UNRESOLVED_CHARGEBACK_STATUSES } }, select: { paymentId: true, amountCents: true } });
      for (const c of chargebacks) chargebackByPayment.set(c.paymentId, (chargebackByPayment.get(c.paymentId) ?? 0) + c.amountCents);
    }
    // Unresolved dispute freeze (contract orders only — Dispute links via Order).
    const disputedOrderIds = new Set<string>();
    const orderIds = earnings.map((e) => e.orderId).filter((x): x is string => x !== null);
    if (orderIds.length > 0) {
      const disputes = await tx.dispute.findMany({ where: { orderId: { in: orderIds }, status: { in: UNRESOLVED_DISPUTE_STATUSES } }, select: { orderId: true } });
      for (const d of disputes) disputedOrderIds.add(d.orderId);
    }

    const now = new Date();
    let heldCents = 0;
    let frozenCents = 0;
    let releasedNetCents = 0;
    for (const e of earnings) {
      if (!isEarningReleased(e.completionAt, now)) {
        heldCents += e.netAmountCents;
        continue;
      }
      releasedNetCents += e.netAmountCents;
      if (e.orderId !== null && disputedOrderIds.has(e.orderId)) {
        frozenCents += e.netAmountCents;
        continue;
      }
      // Refund and chargeback freezes cover the same funds: freeze the larger portion only.
      const refundPortion = proratedFreezePortion(unresolvedByPayment.get(e.paymentId) ?? 0, e.grossAmountCents, e.netAmountCents);
      const chargebackPortion = proratedFreezePortion(chargebackByPayment.get(e.paymentId) ?? 0, e.grossAmountCents, e.netAmountCents);
      frozenCents += Math.max(refundPortion, chargebackPortion);
    }

    // Subtract successful earning reversals (refund adjustments) from available balance.
    const reversalRefType = `EARNING_REVERSAL_${recipientType}`;
    const reversalAgg = await tx.ledgerEntry.aggregate({
      where: { freelancerId: userId, currency, payment: { isTestMode: false }, type: LedgerEntryType.ADJUSTMENT, referenceType: reversalRefType },
      _sum: { amountCents: true },
    });
    const reversedCents = reversalAgg._sum.amountCents ?? 0;

    const reservedAgg = await tx.payout.aggregate({
      where: { freelancerId: userId, recipientType, currency, status: { in: RESERVE_STATUSES } },
      _sum: { amountCents: true },
    });
    const reservedCents = reservedAgg._sum.amountCents ?? 0;
    const availableCents = releasedNetCents - frozenCents - reversedCents - reservedCents;
    return { totalEarnedCents, reversedCents, reservedCents, availableCents, heldCents, frozenCents };
  }

  /**
   * Idempotent hold-release evaluation (15C.4 Phase 6): availability is derived from
   * persisted completion timestamps, so there is no mutable release state to transition
   * and no release ledger entries to duplicate. Safe to invoke repeatedly (e.g. from a
   * future scheduler for reporting); payout creation re-evaluates independently inside
   * its own locked transaction, so correctness never depends on this having run.
   */
  public async evaluateReleasedBalance(user: AuthUser, recipientTypeRaw: string, currencyRaw?: string) {
    return this.getMyBalance(user, recipientTypeRaw, currencyRaw);
  }

  public async getMyBalance(user: AuthUser, recipientTypeRaw: string, currencyRaw?: string) {
    const recipientType = this.assertRecipientType(recipientTypeRaw);
    const currency = normalizeCurrency(currencyRaw);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:${user.id}:${recipientType}:${currency}`}))`;
      return { recipientType, currency, ...(await this.computeAvailable(tx, user.id, recipientType, currency)) };
    });
  }

  public async requestPayout(user: AuthUser, dto: { recipientType: string; amountCents: number; currency?: string; idempotencyKey?: string; notes?: string }) {
    const recipientType = this.assertRecipientType(dto.recipientType);
    const currency = normalizeCurrency(dto.currency);
    if (!Number.isInteger(dto.amountCents) || dto.amountCents <= 0) throw new BadRequestException("Invalid payout amount");
    const idempotencyKey = (dto.idempotencyKey?.trim() || createHash("sha256").update(`payout:${user.id}:${recipientType}:${currency}:${dto.amountCents}:${(dto.notes ?? "").trim()}`).digest("hex")).slice(0, 120);

    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout:${user.id}:${recipientType}:${currency}`}))`;

      const existing = await tx.payout.findUnique({ where: { idempotencyKey } });
      if (existing) {
        if (existing.freelancerId !== user.id) throw new ConflictException("Idempotency key conflict");
        return existing;
      }

      const balance = await this.computeAvailable(tx, user.id, recipientType, currency);
      if (dto.amountCents > balance.availableCents) {
        throw new ConflictException("Payout amount exceeds available balance");
      }
      // P-10 (15C.9): BDT-only payout requests. Non-BDT balances remain readable via
      // getMyBalance (historical records untouched); only new requests are rejected.
      if (currency !== "BDT") {
        throw new BadRequestException("Payouts must be in BDT");
      }
      // P-06 minimum (15C.6): after the balance check (so insufficient-fund errors keep
      // precedence) and inside the advisory lock with the server-calculated balance.
      if (currency === "BDT" && dto.amountCents < MINIMUM_PAYOUT_CENTS_BDT) {
        throw new BadRequestException("Minimum payout amount is BDT 500");
      }

      try {
        return await tx.payout.create({
          data: {
            freelancerId: user.id,
            recipientType,
            amountCents: dto.amountCents,
            currency,
            status: PayoutStatus.REQUESTED,
            idempotencyKey,
            notes: dto.notes?.trim() || null,
          },
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.payout.findUnique({ where: { idempotencyKey } });
          if (raced && raced.freelancerId === user.id) return raced;
        }
        throw error;
      }
    });
  }

  public async listMine(user: AuthUser) {
    return this.prisma.payout.findMany({ where: { freelancerId: user.id }, orderBy: { createdAt: "desc" } });
  }

  public async adminList(_user: AuthUser, status?: string) {
    const where: Prisma.PayoutWhereInput = {};
    if (status && ["REQUESTED","APPROVED","REJECTED","PROCESSING","PAID","FAILED","CANCELLED","PENDING"].includes(status)) {
      where.status = status as PayoutStatus;
    }
    return this.prisma.payout.findMany({ where, orderBy: { createdAt: "desc" }, include: { freelancer: { select: { id: true, name: true, email: true } }, reviewedBy: { select: { id: true, name: true, email: true } } } });
  }

  public async adminGet(id: string) {
    const payout = await this.prisma.payout.findUnique({ where: { id }, include: { freelancer: { select: { id: true, name: true, email: true } }, reviewedBy: { select: { id: true, name: true, email: true } } } });
    if (!payout) throw new NotFoundException("Payout not found");
    return payout;
  }

  public requireAdmin(user: AuthUser) {
    if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
  }

  private async transition(admin: AuthUser, payoutId: string, expected: PayoutStatus[], next: PayoutStatus, opts?: { reason?: string; evidenceNote?: string; reference?: string; markPaid?: boolean }) {
    this.requireAdmin(admin);
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`payout-row:${payoutId}`}))`;
      const payout = await tx.payout.findUnique({ where: { id: payoutId } });
      if (!payout) throw new NotFoundException("Payout not found");
      if (!expected.includes(payout.status)) throw new ConflictException(`Cannot transition payout from ${payout.status} to ${next}`);

      if (next === PayoutStatus.PAID) {
        const evidence = (opts?.evidenceNote ?? "").trim();
        const reference = (opts?.reference ?? "").trim();
        if (!evidence || !reference) throw new BadRequestException("Manual payout confirmation requires evidence note and transfer reference");
      }

      const data: Prisma.PayoutUpdateInput = { status: next, reviewedBy: { connect: { id: admin.id } }, reviewedAt: new Date() };
      if (opts?.reason !== undefined) data.failureReason = opts.reason.trim() || null;
      if (opts?.evidenceNote !== undefined) data.evidenceNote = opts.evidenceNote.trim() || null;
      if (opts?.reference !== undefined) data.reference = opts.reference.trim() || null;
      if (next === PayoutStatus.PROCESSING) data.processedAt = new Date();
      if (next === PayoutStatus.PAID) { data.paidAt = new Date(); data.processedAt = payout.processedAt ?? new Date(); }
      if (next === PayoutStatus.FAILED || next === PayoutStatus.REJECTED || next === PayoutStatus.CANCELLED) data.processedAt = payout.processedAt ?? null;

      const updated = await tx.payout.update({ where: { id: payout.id }, data });

      // Ledger entry for confirmed payout (immutable). Reservation is represented by REQUESTED/APPROVED/PROCESSING payout rows.
      if (next === PayoutStatus.PAID) {
        const existing = await tx.ledgerEntry.findFirst({ where: { referenceType: "PAYOUT", referenceId: payout.id, type: LedgerEntryType.PAYOUT_DEBIT } });
        if (!existing) {
          await tx.ledgerEntry.create({
            data: {
              paymentId: null,
              orderId: null,
              productOrderId: null,
              appointmentBookingId: null,
              customerId: null,
              freelancerId: payout.freelancerId,
              type: LedgerEntryType.PAYOUT_DEBIT,
              amountCents: payout.amountCents,
              currency: payout.currency,
              referenceType: "PAYOUT",
              referenceId: payout.id,
              metadata: { recipientType: payout.recipientType, reference: updated.reference ?? null, evidenceNote: updated.evidenceNote ?? null } as Prisma.InputJsonValue,
            },
          });
        }
      }

      await this.adminAudit.log(tx, { actorId: admin.id, action: "PAYOUT_STATUS_CHANGED", entityType: "PAYOUT", entityId: payout.id, summary: `Payout ${payout.id} ${payout.status} -> ${next}`, metadata: { from: payout.status, to: next, reason: opts?.reason ?? null, reference: opts?.reference ?? null, hasEvidence: Boolean(opts?.evidenceNote?.trim()) } });

      return updated;
    });
  }

  public approve(admin: AuthUser, id: string, reason?: string) { return this.transition(admin, id, [PayoutStatus.REQUESTED], PayoutStatus.APPROVED, { reason }); }
  public reject(admin: AuthUser, id: string, reason?: string) { return this.transition(admin, id, [PayoutStatus.REQUESTED, PayoutStatus.APPROVED], PayoutStatus.REJECTED, { reason }); }
  public markProcessing(admin: AuthUser, id: string, reference?: string) { return this.transition(admin, id, [PayoutStatus.APPROVED], PayoutStatus.PROCESSING, { reference }); }
  public markPaid(admin: AuthUser, id: string, dto: { evidenceNote?: string; reference?: string; reason?: string }) { return this.transition(admin, id, [PayoutStatus.PROCESSING, PayoutStatus.APPROVED], PayoutStatus.PAID, { evidenceNote: dto.evidenceNote, reference: dto.reference, reason: dto.reason, markPaid: true }); }
  public markFailed(admin: AuthUser, id: string, reason?: string) { return this.transition(admin, id, [PayoutStatus.PROCESSING, PayoutStatus.APPROVED], PayoutStatus.FAILED, { reason }); }

  public async cancelOwn(user: AuthUser, id: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payout-row:" + id}))`;
      const payout = await tx.payout.findUnique({ where: { id } });
      if (!payout) throw new NotFoundException("Payout not found");
      if (payout.freelancerId !== user.id) throw new ForbiddenException("You do not have access to this payout");
      if (payout.status !== PayoutStatus.REQUESTED) throw new ConflictException(`Cannot cancel payout in status ${payout.status}`);
      const updated = await tx.payout.update({ where: { id }, data: { status: PayoutStatus.CANCELLED, failureReason: "Cancelled by requester" } });
      await this.adminAudit.log(tx, { actorId: user.id, action: "PAYOUT_CANCELLED", entityType: "PAYOUT", entityId: payout.id, summary: `Payout ${payout.id} REQUESTED -> CANCELLED`, metadata: { from: payout.status, to: PayoutStatus.CANCELLED } });
      return updated;
    });
  }
}
