import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { LedgerEntryType, PayoutRecipientType, PayoutStatus, Prisma, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

type AuthUser = Pick<User, "id" | "role">;

const RESERVE_STATUSES: PayoutStatus[] = [PayoutStatus.REQUESTED, PayoutStatus.APPROVED, PayoutStatus.PROCESSING, PayoutStatus.PAID];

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

  private async computeAvailable(tx: Prisma.TransactionClient, userId: string, recipientType: PayoutRecipientType, currency: string): Promise<{ totalEarnedCents: number; reversedCents: number; reservedCents: number; availableCents: number }> {
    let totalEarnedCents = 0;
    if (recipientType === PayoutRecipientType.FREELANCER) {
      const agg = await tx.freelancerEarning.aggregate({ where: { freelancerId: userId, currency }, _sum: { netAmountCents: true } });
      totalEarnedCents = agg._sum.netAmountCents ?? 0;
    } else if (recipientType === PayoutRecipientType.SELLER) {
      const agg = await tx.sellerEarning.aggregate({ where: { sellerId: userId, currency }, _sum: { netAmountCents: true } });
      totalEarnedCents = agg._sum.netAmountCents ?? 0;
    } else {
      const agg = await tx.appointmentProviderEarning.aggregate({ where: { providerUserId: userId, currency }, _sum: { netAmountCents: true } });
      totalEarnedCents = agg._sum.netAmountCents ?? 0;
    }

    // Subtract successful earning reversals (refund adjustments) from available balance.
    const reversalRefType = `EARNING_REVERSAL_${recipientType}`;
    const reversalAgg = await tx.ledgerEntry.aggregate({
      where: { freelancerId: userId, currency, type: LedgerEntryType.ADJUSTMENT, referenceType: reversalRefType },
      _sum: { amountCents: true },
    });
    const reversedCents = reversalAgg._sum.amountCents ?? 0;

    const reservedAgg = await tx.payout.aggregate({
      where: { freelancerId: userId, recipientType, currency, status: { in: RESERVE_STATUSES } },
      _sum: { amountCents: true },
    });
    const reservedCents = reservedAgg._sum.amountCents ?? 0;
    const availableCents = totalEarnedCents - reversedCents - reservedCents;
    return { totalEarnedCents, reversedCents, reservedCents, availableCents };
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
