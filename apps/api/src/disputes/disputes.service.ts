import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { DisputeStatus, NotificationType, OrderStatus, Prisma, UserRole } from "@skillbridge/prisma";
import type { DisputeReason, User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

const disputeInclude = {
  order: { select: { id: true, orderNumber: true, status: true, customerId: true, freelancerId: true } },
  openedBy: { select: { id: true, name: true, role: true } },
  againstUser: { select: { id: true, name: true, role: true } },
  messages: { orderBy: { createdAt: "asc" as const }, include: { author: { select: { id: true, name: true, role: true } } } },
} satisfies Prisma.DisputeInclude;
type DisputeWithRelations = Prisma.DisputeGetPayload<{ include: typeof disputeInclude }>;

const ELIGIBLE_ORDER_STATUSES: OrderStatus[] = [OrderStatus.IN_PROGRESS, OrderStatus.SUBMITTED, OrderStatus.REVISION_REQUESTED, OrderStatus.COMPLETED];
const ACTIVE_DISPUTE_STATUSES: DisputeStatus[] = [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW, DisputeStatus.AWAITING_CUSTOMER, DisputeStatus.AWAITING_PROVIDER];

@Injectable()
export class DisputesService {
  public constructor(private readonly prisma: PrismaService, private readonly notificationsService: NotificationsService, private readonly audit: AdminAuditService) {}

  public async create(user: Pick<User, "id" | "role">, dto: { orderId: string; reason: DisputeReason; description: string }): Promise<DisputeWithRelations> {
    const dispute = await this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: dto.orderId }, select: { id: true, orderNumber: true, status: true, customerId: true, freelancerId: true, contract: { select: { currency: true } } } });
      if (!order) throw new NotFoundException("Order not found");
      const isParty = order.customerId === user.id || order.freelancerId === user.id;
      if (!isParty) throw new ForbiddenException("Only order participants can open disputes");
      if (!ELIGIBLE_ORDER_STATUSES.includes(order.status)) throw new ConflictException("Order is not eligible for dispute in its current state");
      const againstUserId = order.customerId === user.id ? order.freelancerId : order.customerId;
      if (againstUserId === user.id) throw new BadRequestException("Cannot open dispute against yourself");

      // Serialize with payout allocation (same advisory lock PayoutsService uses for
      // FREELANCER balances): a payout request either commits before this dispute opens
      // (admin review handles the reservation) or observes the dispute freeze afterwards.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"payout:" + order.freelancerId + ":FREELANCER:" + order.contract.currency}))`;

      const existing = await tx.dispute.findFirst({ where: { orderId: order.id, status: { in: ACTIVE_DISPUTE_STATUSES } }, select: { id: true } });
      if (existing) throw new ConflictException("An active dispute already exists for this order");

      try {
        return await tx.dispute.create({
          data: { orderId: order.id, openedById: user.id, againstUserId, reason: dto.reason, description: dto.description.trim(), status: DisputeStatus.OPEN },
          include: disputeInclude,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictException("An active dispute already exists for this order");
        }
        throw error;
      }
    });

    await this.notify(dispute.againstUserId, dispute.openedById, "Dispute opened", `A dispute was opened for order ${dispute.order.orderNumber}.`, dispute.id).catch(() => undefined);
    return dispute;
  }

  public async listMine(user: Pick<User, "id" | "role">, page = 1, limit = 20) {
    const safePage = Math.max(1, page); const safeLimit = Math.min(50, Math.max(1, limit));
    const where: Prisma.DisputeWhereInput = user.role === UserRole.ADMIN ? {} : { OR: [{ openedById: user.id }, { againstUserId: user.id }] };
    const [items, total] = await Promise.all([
      this.prisma.dispute.findMany({ where, include: disputeInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.dispute.count({ where }),
    ]);
    return { items, total, page: safePage, limit: safeLimit };
  }

  public async getById(user: Pick<User, "id" | "role">, id: string): Promise<DisputeWithRelations> {
    const dispute = await this.prisma.dispute.findUnique({ where: { id }, include: disputeInclude });
    if (!dispute) throw new NotFoundException("Dispute not found");
    const isParty = dispute.openedById === user.id || dispute.againstUserId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this dispute");
    return dispute;
  }

  public async addMessage(user: Pick<User, "id" | "role">, disputeId: string, message: string): Promise<DisputeWithRelations> {
    const dispute = await this.getById(user, disputeId);
    if (([DisputeStatus.RESOLVED, DisputeStatus.REJECTED, DisputeStatus.CLOSED] as DisputeStatus[]).includes(dispute.status) && user.role !== UserRole.ADMIN) {
      throw new ConflictException("Cannot add messages to a closed dispute");
    }
    await this.prisma.disputeMessage.create({ data: { disputeId: dispute.id, authorId: user.id, message: message.trim() } });
    const updated = await this.getById(user, disputeId);
    const recipient = dispute.openedById === user.id ? dispute.againstUserId : dispute.openedById;
    if (recipient !== user.id) await this.notify(recipient, user.id, "Dispute update", `New message on dispute for order ${dispute.order.orderNumber}.`, dispute.id).catch(() => undefined);
    return updated;
  }

  public async adminUpdateStatus(admin: Pick<User, "id" | "role">, disputeId: string, status: DisputeStatus, resolutionNote?: string): Promise<DisputeWithRelations> {
    if (admin.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const note = resolutionNote?.trim() || null;
    if ((status === DisputeStatus.RESOLVED || status === DisputeStatus.REJECTED) && !note) throw new BadRequestException("Resolution note is required");
    const transitions: Record<DisputeStatus, DisputeStatus[]> = {
      [DisputeStatus.OPEN]: [DisputeStatus.UNDER_REVIEW, DisputeStatus.AWAITING_CUSTOMER, DisputeStatus.AWAITING_PROVIDER, DisputeStatus.RESOLVED, DisputeStatus.REJECTED],
      [DisputeStatus.UNDER_REVIEW]: [DisputeStatus.AWAITING_CUSTOMER, DisputeStatus.AWAITING_PROVIDER, DisputeStatus.RESOLVED, DisputeStatus.REJECTED],
      [DisputeStatus.AWAITING_CUSTOMER]: [DisputeStatus.UNDER_REVIEW, DisputeStatus.AWAITING_PROVIDER, DisputeStatus.RESOLVED, DisputeStatus.REJECTED],
      [DisputeStatus.AWAITING_PROVIDER]: [DisputeStatus.UNDER_REVIEW, DisputeStatus.AWAITING_CUSTOMER, DisputeStatus.RESOLVED, DisputeStatus.REJECTED],
      [DisputeStatus.RESOLVED]: [DisputeStatus.CLOSED],
      [DisputeStatus.REJECTED]: [DisputeStatus.CLOSED],
      [DisputeStatus.CLOSED]: [],
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const dispute = await tx.dispute.findUnique({ where: { id: disputeId }, include: disputeInclude });
      if (!dispute) throw new NotFoundException("Dispute not found");
      if (!transitions[dispute.status].includes(status)) throw new ConflictException(`Cannot transition dispute from ${dispute.status} to ${status}`);
      const updatedDispute = await tx.dispute.update({
        where: { id: dispute.id },
        data: { status, resolutionNote: note ?? dispute.resolutionNote, resolvedById: admin.id, resolvedAt: (status === DisputeStatus.RESOLVED || status === DisputeStatus.REJECTED || status === DisputeStatus.CLOSED) ? new Date() : dispute.resolvedAt },
        include: disputeInclude,
      });
      await this.audit.log(tx, { actorId: admin.id, action: "DISPUTE_STATUS_UPDATED", entityType: "DISPUTE", entityId: dispute.id, summary: `Dispute ${dispute.id} transitioned ${dispute.status} -> ${status}`, metadata: { fromStatus: dispute.status, toStatus: status, orderId: dispute.orderId } });
      return updatedDispute;
    });

    const body = `Dispute for order ${updated.order.orderNumber} is now ${updated.status.toLowerCase()}.`;
    await Promise.allSettled([
      this.notify(updated.openedById, admin.id, "Dispute status updated", body, updated.id),
      this.notify(updated.againstUserId, admin.id, "Dispute status updated", body, updated.id),
    ]);
    return updated;
  }

  private async notify(recipientId: string, actorId: string, title: string, body: string, resourceId: string) {
    return this.notificationsService.create({ recipientId, actorId, type: NotificationType.DISPUTE_STATUS_CHANGED, title, body, resourceType: "DISPUTE", resourceId });
  }
}
