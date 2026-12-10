import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { LedgerEntryType, PaymentStatus, PayoutStatus, RefundStatus, UserRole } from "@skillbridge/prisma";
import type { Prisma, User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

type AuthUser = Pick<User, "id" | "role">;
type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
type FindingInput = { code: string; severity: Severity; category: string; entityType: string; entityId?: string | null; paymentId?: string | null; amountCents?: number | null; currency?: string | null; message: string; details?: Record<string, unknown> | null; manualReviewRequired?: boolean };
function sum(nums: number[]) { return nums.reduce((a, b) => a + b, 0); }

@Injectable()
export class ReconciliationService {
  public constructor(private readonly prisma: PrismaService, private readonly adminAudit: AdminAuditService) {}
  private requireAdmin(user: AuthUser) { if (user.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required"); }

  public async run(user: AuthUser) {
    this.requireAdmin(user);
    const startedAt = new Date();
    const findings: FindingInput[] = [];

    const [payments, freelancerEarnings, sellerEarnings, providerEarnings, ledger, refunds, payouts, productOrders, apptBookings] = await Promise.all([
      this.prisma.payment.findMany({ orderBy: { id: "asc" } }),
      this.prisma.freelancerEarning.findMany({ orderBy: { id: "asc" } }),
      this.prisma.sellerEarning.findMany({ orderBy: { id: "asc" } }),
      this.prisma.appointmentProviderEarning.findMany({ orderBy: { id: "asc" } }),
      this.prisma.ledgerEntry.findMany({ orderBy: { id: "asc" } }),
      this.prisma.refund.findMany({ orderBy: { id: "asc" } }),
      this.prisma.payout.findMany({ orderBy: { id: "asc" } }),
      this.prisma.productOrder.findMany({ select: { id: true, totalCents: true, currency: true } }),
      this.prisma.appointmentBooking.findMany({ select: { id: true, priceMinorSnapshot: true, currencySnapshot: true } }),
    ]);

    const paymentById = new Map(payments.map(p => [p.id, p]));
    const poById = new Map(productOrders.map(o => [o.id, o]));
    const apptById = new Map(apptBookings.map(a => [a.id, a]));
    const ledgerByPayment = new Map<string, typeof ledger>();
    for (const l of ledger) { if (!l.paymentId) continue; const arr = ledgerByPayment.get(l.paymentId) ?? []; arr.push(l); ledgerByPayment.set(l.paymentId, arr); }
    const earningsByPayment = new Map<string, { type: string; gross: number; net: number; currency: string; id: string; ownerId: string }[]>();
    for (const e of freelancerEarnings) { const arr = earningsByPayment.get(e.paymentId) ?? []; arr.push({ type: "FREELANCER", gross: e.grossAmountCents, net: e.netAmountCents, currency: e.currency, id: e.id, ownerId: e.freelancerId }); earningsByPayment.set(e.paymentId, arr); }
    for (const e of sellerEarnings) { const arr = earningsByPayment.get(e.paymentId) ?? []; arr.push({ type: "SELLER", gross: e.grossAmountCents, net: e.netAmountCents, currency: e.currency, id: e.id, ownerId: e.sellerId }); earningsByPayment.set(e.paymentId, arr); }
    for (const e of providerEarnings) { const arr = earningsByPayment.get(e.paymentId) ?? []; arr.push({ type: "APPOINTMENT_PROVIDER", gross: e.grossAmountCents, net: e.netAmountCents, currency: e.currency, id: e.id, ownerId: e.providerUserId }); earningsByPayment.set(e.paymentId, arr); }

    for (const p of payments) {
      const sourceCount = [p.orderId, p.productOrderId, p.appointmentBookingId, p.bookingId].filter(Boolean).length;
      if (sourceCount !== 1) findings.push({ code: "PAYMENT_INVALID_SOURCE", severity: "CRITICAL", category: "payment", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: p.amountCents, currency: p.currency, message: "Payment must reference exactly one source." });
      if (p.productOrderId && !poById.has(p.productOrderId)) findings.push({ code: "PAYMENT_BROKEN_SOURCE", severity: "CRITICAL", category: "payment", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, message: "Payment references missing product order source." });
      if (p.appointmentBookingId && !apptById.has(p.appointmentBookingId)) findings.push({ code: "PAYMENT_BROKEN_SOURCE", severity: "CRITICAL", category: "payment", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, message: "Payment references missing appointment booking source." });

      const po = p.productOrderId ? poById.get(p.productOrderId) : undefined;
      const appt = p.appointmentBookingId ? apptById.get(p.appointmentBookingId) : undefined;
      const expectedAmount = po?.totalCents ?? appt?.priceMinorSnapshot ?? null;
      const expectedCurrency = po?.currency ?? appt?.currencySnapshot ?? null;
      if (expectedAmount !== null && expectedAmount !== p.amountCents) findings.push({ code: "PAYMENT_AMOUNT_MISMATCH", severity: "HIGH", category: "payment", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: p.amountCents, currency: p.currency, message: "Payment amount does not match source amount.", details: { expectedAmount, actualAmount: p.amountCents } });
      if (expectedCurrency !== null && expectedCurrency !== p.currency) findings.push({ code: "PAYMENT_CURRENCY_MISMATCH", severity: "HIGH", category: "payment", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, currency: p.currency, message: "Payment currency does not match source currency.", details: { expectedCurrency, actualCurrency: p.currency } });

      const paymentLedger = ledgerByPayment.get(p.id) ?? [];
      const captured = paymentLedger.filter(l => l.type === LedgerEntryType.PAYMENT_CAPTURED);
      const fee = paymentLedger.filter(l => l.type === LedgerEntryType.PLATFORM_FEE);
      const earningLedger = paymentLedger.filter(l => l.type === LedgerEntryType.FREELANCER_EARNING || l.type === LedgerEntryType.SELLER_EARNING || l.type === LedgerEntryType.APPOINTMENT_PROVIDER_EARNING);
      const earnings = earningsByPayment.get(p.id) ?? [];

      if (p.status === PaymentStatus.SUCCEEDED) {
        if (captured.length === 0) findings.push({ code: "PAID_MISSING_CAPTURE_LEDGER", severity: "CRITICAL", category: "ledger", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: p.amountCents, currency: p.currency, message: "Succeeded payment is missing PAYMENT_CAPTURED ledger entry." });
        if (fee.length === 0) findings.push({ code: "PAID_MISSING_FEE_LEDGER", severity: "HIGH", category: "ledger", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: p.amountCents, currency: p.currency, message: "Succeeded payment is missing PLATFORM_FEE ledger entry." });
        if (earnings.length === 0) findings.push({ code: "PAID_MISSING_EARNING", severity: "CRITICAL", category: "earning", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: p.amountCents, currency: p.currency, message: "Succeeded payment is missing earning record." });
        if (earningLedger.length === 0) findings.push({ code: "PAID_MISSING_EARNING_LEDGER", severity: "HIGH", category: "ledger", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: p.amountCents, currency: p.currency, message: "Succeeded payment is missing earning ledger entry." });
        if (!p.paidAt) findings.push({ code: "PAID_MISSING_PAID_AT", severity: "MEDIUM", category: "payment", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, message: "Succeeded payment is missing paidAt timestamp." });
      }
      if (captured.length > 1) findings.push({ code: "DUPLICATE_CAPTURE_LEDGER", severity: "HIGH", category: "ledger", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, message: "Payment has duplicate PAYMENT_CAPTURED ledger entries.", details: { count: captured.length } });
      if (earnings.length > 1) findings.push({ code: "DUPLICATE_EARNING", severity: "HIGH", category: "earning", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, message: "Payment has duplicate earning records.", details: { count: earnings.length } });
      if (earningLedger.length > 1) findings.push({ code: "DUPLICATE_EARNING_LEDGER", severity: "HIGH", category: "ledger", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, message: "Payment has duplicate earning ledger entries.", details: { count: earningLedger.length } });
      for (const e of earnings) {
        if (e.currency !== p.currency) findings.push({ code: "EARNING_CURRENCY_MISMATCH", severity: "HIGH", category: "earning", entityType: "EARNING", entityId: e.id, paymentId: p.id, currency: e.currency, message: "Earning currency does not match payment currency.", details: { paymentCurrency: p.currency, earningCurrency: e.currency } });
        if (e.gross !== p.amountCents) findings.push({ code: "EARNING_GROSS_MISMATCH", severity: "HIGH", category: "earning", entityType: "EARNING", entityId: e.id, paymentId: p.id, amountCents: e.gross, currency: e.currency, message: "Earning gross does not match payment amount.", details: { paymentAmount: p.amountCents, gross: e.gross } });
        if (e.net > e.gross || e.net < 0) findings.push({ code: "EARNING_NET_INVALID", severity: "HIGH", category: "earning", entityType: "EARNING", entityId: e.id, paymentId: p.id, amountCents: e.net, currency: e.currency, message: "Earning net amount is invalid." });
      }
      if (p.status !== PaymentStatus.SUCCEEDED && earnings.length > 0) findings.push({ code: "EARNING_WITHOUT_SETTLED_PAYMENT", severity: "CRITICAL", category: "earning", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, message: "Earning exists for a payment that is not succeeded." });
    }

    for (const r of refunds) {
      const p = paymentById.get(r.paymentId);
      if (!p) { findings.push({ code: "REFUND_BROKEN_PAYMENT", severity: "CRITICAL", category: "refund", entityType: "REFUND", entityId: r.id, paymentId: r.paymentId, message: "Refund references missing payment." }); continue; }
      if (r.currency !== p.currency) findings.push({ code: "REFUND_CURRENCY_MISMATCH", severity: "HIGH", category: "refund", entityType: "REFUND", entityId: r.id, paymentId: r.paymentId, currency: r.currency, message: "Refund currency does not match payment currency." });
      if (r.amountCents > p.amountCents) findings.push({ code: "REFUND_EXCEEDS_PAYMENT", severity: "HIGH", category: "refund", entityType: "REFUND", entityId: r.id, paymentId: r.paymentId, amountCents: r.amountCents, currency: r.currency, message: "Refund amount exceeds payment amount." });
      const paymentLedger = ledgerByPayment.get(p.id) ?? [];
      const reversalType = p.orderId || p.bookingId ? "EARNING_REVERSAL_FREELANCER" : p.productOrderId ? "EARNING_REVERSAL_SELLER" : p.appointmentBookingId ? "EARNING_REVERSAL_APPOINTMENT_PROVIDER" : null;
      const reversalEntries = reversalType ? paymentLedger.filter(l => l.type === LedgerEntryType.ADJUSTMENT && l.referenceType === reversalType && l.referenceId === r.id) : [];
      const refundDebit = paymentLedger.filter(l => l.type === LedgerEntryType.REFUND_DEBIT && l.referenceType === "REFUND" && l.referenceId === r.id);
      if (r.status === RefundStatus.SUCCEEDED) {
        if (refundDebit.length === 0) findings.push({ code: "REFUND_MISSING_DEBIT_LEDGER", severity: "HIGH", category: "refund", entityType: "REFUND", entityId: r.id, paymentId: p.id, amountCents: r.amountCents, currency: r.currency, message: "Succeeded refund is missing REFUND_DEBIT ledger entry." });
        if (reversalType && reversalEntries.length === 0) findings.push({ code: "REFUND_MISSING_REVERSAL", severity: "HIGH", category: "refund", entityType: "REFUND", entityId: r.id, paymentId: p.id, amountCents: r.amountCents, currency: r.currency, message: "Succeeded refund has no earning reversal ledger entry (manual review if original net was zero)." });
      }
      if (refundDebit.length > 1) findings.push({ code: "DUPLICATE_REFUND_DEBIT", severity: "HIGH", category: "refund", entityType: "REFUND", entityId: r.id, paymentId: p.id, message: "Refund has duplicate debit ledger entries." });
      if (reversalEntries.length > 1) findings.push({ code: "DUPLICATE_REFUND_REVERSAL", severity: "HIGH", category: "refund", entityType: "REFUND", entityId: r.id, paymentId: p.id, message: "Refund has duplicate earning reversal entries." });
    }

    for (const p of payments) {
      const earnings = earningsByPayment.get(p.id) ?? [];
      const paymentLedger = ledgerByPayment.get(p.id) ?? [];
      const net = earnings.length === 1 ? earnings[0].net : sum(earnings.map(e => e.net));
      const revType = p.orderId || p.bookingId ? "EARNING_REVERSAL_FREELANCER" : p.productOrderId ? "EARNING_REVERSAL_SELLER" : p.appointmentBookingId ? "EARNING_REVERSAL_APPOINTMENT_PROVIDER" : null;
      if (!revType) continue;
      const reversed = sum(paymentLedger.filter(l => l.type === LedgerEntryType.ADJUSTMENT && l.referenceType === revType).map(l => l.amountCents));
      if (reversed > net) findings.push({ code: "REVERSAL_EXCEEDS_NET", severity: "CRITICAL", category: "earning", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: reversed, currency: p.currency, message: "Cumulative earning reversals exceed original net earning.", details: { reversedCents: reversed, netCents: net } });
      const succeededRefunds = refunds.filter(r => r.paymentId === p.id && r.status === RefundStatus.SUCCEEDED);
      const refundedAmount = sum(succeededRefunds.map(r => r.amountCents));
      if (refundedAmount > p.amountCents) findings.push({ code: "REFUNDS_EXCEED_PAYMENT", severity: "CRITICAL", category: "refund", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: refundedAmount, currency: p.currency, message: "Succeeded refunds exceed captured payment amount." });
    }

    // Provider evidence cross-checks (evidence-backed only)
    const refMap = new Map<string, string[]>();
    for (const p of payments) {
      if (p.providerReference && p.providerReference.trim()) {
        const key = `${p.provider}::${p.providerReference.trim()}`;
        const arr = refMap.get(key) ?? [];
        arr.push(p.id);
        refMap.set(key, arr);
      }
      if (p.status === PaymentStatus.SUCCEEDED && p.provider === "sslcommerz" && !p.providerReference) {
        findings.push({ code: "SUCCEEDED_MISSING_PROVIDER_REFERENCE", severity: "HIGH", category: "payment", entityType: "PAYMENT", entityId: p.id, paymentId: p.id, amountCents: p.amountCents, currency: p.currency, message: "Succeeded SSLCommerz payment is missing provider reference." });
      }
    }
    for (const [key, ids] of refMap.entries()) {
      if (ids.length > 1) {
        for (const id of ids) findings.push({ code: "DUPLICATE_PROVIDER_REFERENCE", severity: "HIGH", category: "payment", entityType: "PAYMENT", entityId: id, paymentId: id, message: "Provider reference is reused by multiple payments.", details: { providerReferenceKey: key, paymentIds: ids } });
      }
    }

    for (const po of payouts) {
      const debits = ledger.filter(l => l.type === LedgerEntryType.PAYOUT_DEBIT && l.referenceType === "PAYOUT" && l.referenceId === po.id);
      if (po.status === PayoutStatus.PAID && debits.length === 0) findings.push({ code: "PAID_PAYOUT_MISSING_DEBIT", severity: "CRITICAL", category: "payout", entityType: "PAYOUT", entityId: po.id, amountCents: po.amountCents, currency: po.currency, message: "Paid payout is missing PAYOUT_DEBIT ledger entry." });
      if (debits.length > 1) findings.push({ code: "DUPLICATE_PAYOUT_DEBIT", severity: "HIGH", category: "payout", entityType: "PAYOUT", entityId: po.id, amountCents: po.amountCents, currency: po.currency, message: "Payout has duplicate PAYOUT_DEBIT ledger entries.", details: { count: debits.length } });
      for (const d of debits) {
        if (d.amountCents !== po.amountCents || d.currency !== po.currency) findings.push({ code: "PAYOUT_DEBIT_MISMATCH", severity: "HIGH", category: "payout", entityType: "PAYOUT", entityId: po.id, amountCents: po.amountCents, currency: po.currency, message: "Payout debit ledger amount/currency does not match payout.", details: { payoutAmount: po.amountCents, payoutCurrency: po.currency, ledgerAmount: d.amountCents, ledgerCurrency: d.currency } });
        if (d.freelancerId !== po.freelancerId) findings.push({ code: "PAYOUT_DEBIT_RECIPIENT_MISMATCH", severity: "HIGH", category: "payout", entityType: "PAYOUT", entityId: po.id, message: "Payout debit recipient does not match payout recipient." });
      }
    }

    const testPaymentsList = payments.filter(p => p.isTestMode);
    const summary = {
      totalPayments: payments.length, totalRefunds: refunds.length, totalPayouts: payouts.length, findingsCount: findings.length,
      testMode: {
        payments: testPaymentsList.length,
        succeededPayments: testPaymentsList.filter(p => p.status === PaymentStatus.SUCCEEDED).length,
        succeededGrossCents: sum(testPaymentsList.filter(p => p.status === PaymentStatus.SUCCEEDED).map(p => p.amountCents)),
        realPayments: payments.length - testPaymentsList.length,
      },
      bySeverity: { CRITICAL: findings.filter(f => f.severity === "CRITICAL").length, HIGH: findings.filter(f => f.severity === "HIGH").length, MEDIUM: findings.filter(f => f.severity === "MEDIUM").length, LOW: findings.filter(f => f.severity === "LOW").length },
      categories: Array.from(new Set(findings.map(f => f.category))).sort(),
    };

    const run = await this.prisma.$transaction(async (tx) => {
      const created = await tx.reconciliationRun.create({
        data: { triggeredById: user.id, status: "COMPLETED", startedAt, completedAt: new Date(), summary: summary as unknown as Prisma.InputJsonValue, findings: { create: findings.map(f => ({ code: f.code, severity: f.severity, category: f.category, entityType: f.entityType, entityId: f.entityId ?? null, paymentId: f.paymentId ?? null, amountCents: f.amountCents ?? null, currency: f.currency ?? null, message: f.message, details: (f.details ?? null) as unknown as Prisma.InputJsonValue, manualReviewRequired: f.manualReviewRequired ?? true })) } },
        include: { _count: { select: { findings: true } } },
      });
      await this.adminAudit.log(tx, { actorId: user.id, action: "RECONCILIATION_RUN_CREATED", entityType: "RECONCILIATION_RUN", entityId: created.id, summary: `Reconciliation run ${created.id} completed with ${findings.length} findings`, metadata: summary });
      return created;
    });
    return { run, summary };
  }

  public async listRuns(user: AuthUser, page = 1, pageSize = 20) {
    this.requireAdmin(user);
    const take = Math.min(100, Math.max(1, Math.floor(pageSize)));
    const skip = (Math.max(1, Math.floor(page)) - 1) * take;
    const [items, total] = await Promise.all([
      this.prisma.reconciliationRun.findMany({ orderBy: { startedAt: "desc" }, skip, take, include: { triggeredBy: { select: { id: true, name: true, email: true } }, _count: { select: { findings: true } } } }),
      this.prisma.reconciliationRun.count(),
    ]);
    return { items, total, page: Math.max(1, Math.floor(page)), pageSize: take };
  }

  public async getRun(user: AuthUser, id: string, q?: { severity?: string; category?: string; reviewed?: string; page?: number; pageSize?: number }) {
    this.requireAdmin(user);
    const run = await this.prisma.reconciliationRun.findUnique({ where: { id }, include: { triggeredBy: { select: { id: true, name: true, email: true } } } });
    if (!run) throw new NotFoundException("Reconciliation run not found");
    const where: Prisma.ReconciliationFindingWhereInput = { runId: id };
    if (q?.severity && ["CRITICAL","HIGH","MEDIUM","LOW"].includes(q.severity)) where.severity = q.severity as Severity;
    if (q?.category && /^[a-z_]{1,40}$/.test(q.category)) where.category = q.category;
    if (q?.reviewed === "true") where.reviewedAt = { not: null };
    if (q?.reviewed === "false") where.reviewedAt = null;
    const take = Math.min(100, Math.max(1, Math.floor(q?.pageSize ?? 50)));
    const page = Math.max(1, Math.floor(q?.page ?? 1));
    const skip = (page - 1) * take;
    const [findings, total] = await Promise.all([
      this.prisma.reconciliationFinding.findMany({ where, orderBy: [{ severity: "asc" }, { createdAt: "asc" }, { id: "asc" }], skip, take }),
      this.prisma.reconciliationFinding.count({ where }),
    ]);
    return { run, findings, total, page, pageSize: take };
  }

  public async markReviewed(user: AuthUser, findingId: string, note?: string) {
    this.requireAdmin(user);
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.reconciliationFinding.findUnique({ where: { id: findingId } });
      if (!existing) throw new NotFoundException("Finding not found");
      if (existing.reviewedAt) return existing;
      const updated = await tx.reconciliationFinding.updateMany({
        where: { id: findingId, reviewedAt: null },
        data: { reviewedAt: new Date(), reviewedById: user.id, reviewNote: note?.trim().slice(0, 500) || null },
      });
      if (updated.count !== 1) {
        const current = await tx.reconciliationFinding.findUnique({ where: { id: findingId } });
        if (!current) throw new NotFoundException("Finding not found");
        return current;
      }
      const reviewed = await tx.reconciliationFinding.findUnique({ where: { id: findingId } });
      if (!reviewed) throw new NotFoundException("Finding not found");
      await this.adminAudit.log(tx, { actorId: user.id, action: "RECONCILIATION_FINDING_REVIEWED", entityType: "RECONCILIATION_FINDING", entityId: reviewed.id, summary: `Finding ${reviewed.code} marked reviewed`, metadata: { runId: reviewed.runId, code: reviewed.code, severity: reviewed.severity } });
      return reviewed;
    });
  }
}