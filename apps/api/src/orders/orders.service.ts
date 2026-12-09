import { ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ContractStatus, NotificationType, OrderStatus, PaymentStatus, UserRole } from "@skillbridge/prisma";
import type { Prisma } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";

const orderInclude = {
  contract: { select: { id: true, contractNumber: true, title: true, revisionLimit: true, status: true } },
  customer: { select: { id: true, name: true, role: true } },
  freelancer: { select: { id: true, name: true, role: true } },
  payment: { select: { status: true } },
} satisfies Prisma.OrderInclude;

type OrderWithRelations = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

@Injectable()
export class OrdersService {
  public constructor(private readonly prisma: PrismaService) {}

  public async listMine(user: Pick<User, "id" | "role">) {
    const where: Prisma.OrderWhereInput = user.role === UserRole.ADMIN ? {} : { OR: [{ customerId: user.id }, { freelancerId: user.id }] };
    return this.prisma.order.findMany({ where, include: orderInclude, orderBy: { createdAt: "desc" } });
  }

  public async getById(user: Pick<User, "id" | "role">, id: string): Promise<OrderWithRelations> {
    const order = await this.prisma.order.findUnique({ where: { id }, include: orderInclude });
    if (!order) throw new NotFoundException("Order not found");
    this.assertPartyOrAdmin(order, user);
    return order;
  }

  public async getActivities(user: Pick<User, "id" | "role">, id: string) {
    await this.getById(user, id);
    return this.prisma.orderActivity.findMany({
      where: { orderId: id },
      orderBy: { createdAt: "asc" },
      include: { actor: { select: { id: true, name: true, role: true } } },
    });
  }

  public async start(user: Pick<User, "id" | "role">, id: string) {
    return this.transition(user, id, { from: [OrderStatus.CREATED, OrderStatus.REVISION_REQUESTED], to: OrderStatus.IN_PROGRESS, allowedRole: UserRole.FREELANCER, ownerField: "freelancerId", action: "ORDER_STARTED" });
  }

  public async submit(user: Pick<User, "id" | "role">, id: string, message?: string) {
    return this.transition(user, id, { from: [OrderStatus.IN_PROGRESS], to: OrderStatus.SUBMITTED, allowedRole: UserRole.FREELANCER, ownerField: "freelancerId", action: "WORK_SUBMITTED", message });
  }

  public async requestRevision(user: Pick<User, "id" | "role">, id: string, message?: string) {
    return this.transition(user, id, { from: [OrderStatus.SUBMITTED], to: OrderStatus.REVISION_REQUESTED, allowedRole: UserRole.CUSTOMER, ownerField: "customerId", action: "REVISION_REQUESTED", message, checkRevisionLimit: true });
  }

  public async complete(user: Pick<User, "id" | "role">, id: string) {
    return this.transition(user, id, { from: [OrderStatus.SUBMITTED], to: OrderStatus.COMPLETED, allowedRole: UserRole.CUSTOMER, ownerField: "customerId", action: "ORDER_COMPLETED" });
  }

  public async cancel(user: Pick<User, "id" | "role">, id: string, message?: string) {
    return this.transition(user, id, { from: [OrderStatus.CREATED, OrderStatus.IN_PROGRESS, OrderStatus.REVISION_REQUESTED, OrderStatus.SUBMITTED], to: OrderStatus.CANCELLED, allowedRole: null, ownerField: "either", action: "ORDER_CANCELLED", message });
  }

  private async transition(
    user: Pick<User, "id" | "role">,
    id: string,
    opts: { from: OrderStatus[]; to: OrderStatus; allowedRole: UserRole | null; ownerField: "freelancerId" | "customerId" | "either"; action: string; message?: string; checkRevisionLimit?: boolean },
  ): Promise<OrderWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "orders" WHERE id = ${id} FOR UPDATE`;
      const order = await tx.order.findUnique({ where: { id }, include: orderInclude });
      if (!order) throw new NotFoundException("Order not found");
      this.assertPartyOrAdmin(order, user);

      if (opts.allowedRole && user.role !== opts.allowedRole && user.role !== UserRole.ADMIN) {
        throw new ForbiddenException("You are not allowed to perform this action");
      }
      const isOwner = opts.ownerField === "either" ? (order.customerId === user.id || order.freelancerId === user.id) : order[opts.ownerField] === user.id;
      if (!isOwner && user.role !== UserRole.ADMIN) throw new ForbiddenException("You are not allowed to perform this action");

      if (!opts.from.includes(order.status)) {
        throw new ConflictException(`Cannot transition order from ${order.status} to ${opts.to}`);
      }

      // P-03 fulfillment gate (15C.3): every Order is contract-linked (contractId is required).
      // Start/submit/revise/complete require an ACTIVE contract and a payment whose persisted
      // status is SUCCEEDED (verified settlement) — PENDING/PROCESSING/FAILED/EXPIRED/absent or
      // manual-review holds do not count. Cancel remains available while unpaid.
      // The order row is locked above, so this check cannot race initiation/settlement state reads.
      if (opts.to !== OrderStatus.CANCELLED) {
        if (order.contract.status !== ContractStatus.ACTIVE) {
          throw new ConflictException("Contract must be ACTIVE before fulfillment");
        }
        const payment = await tx.payment.findUnique({ where: { orderId: order.id }, select: { status: true } });
        if (!payment || payment.status !== PaymentStatus.SUCCEEDED) {
          throw new ConflictException("Contract order payment must be successfully settled before work can proceed");
        }
      }

      if (opts.checkRevisionLimit) {
        const revisionsUsed = await tx.orderActivity.count({ where: { orderId: order.id, action: "REVISION_REQUESTED" } });
        if (revisionsUsed >= order.contract.revisionLimit) {
          throw new ConflictException("Revision limit has been reached");
        }
      }

      if (opts.to === OrderStatus.CANCELLED && order.status === OrderStatus.COMPLETED) {
        throw new ConflictException("Completed orders cannot be cancelled");
      }

      const now = new Date();
      const data: Prisma.OrderUpdateInput = { status: opts.to };
      if (opts.to === OrderStatus.IN_PROGRESS && !order.startedAt) data.startedAt = now;
      if (opts.to === OrderStatus.SUBMITTED) data.submittedAt = now;
      if (opts.to === OrderStatus.COMPLETED) data.completedAt = now;
      if (opts.to === OrderStatus.CANCELLED) data.cancelledAt = now;

      const updated = await tx.order.update({ where: { id: order.id }, data, include: orderInclude });
      await tx.orderActivity.create({
        data: {
          orderId: order.id,
          actorId: user.id,
          action: opts.action,
          previousStatus: order.status,
          newStatus: opts.to,
          message: opts.message?.trim() || null,
        },
      });

      const typeMap: Partial<Record<string, NotificationType>> = {
        ORDER_STARTED: NotificationType.ORDER_STARTED,
        WORK_SUBMITTED: NotificationType.WORK_SUBMITTED,
        REVISION_REQUESTED: NotificationType.REVISION_REQUESTED,
        ORDER_COMPLETED: NotificationType.ORDER_COMPLETED,
        ORDER_CANCELLED: NotificationType.ORDER_CANCELLED,
      };
      const notificationType = typeMap[opts.action];
      if (notificationType) {
        const recipientId = user.id === order.customerId ? order.freelancerId : order.customerId;
        await tx.notification.create({
          data: {
            recipientId,
            actorId: user.id,
            type: notificationType,
            title: `Order ${opts.to.toLowerCase().replace(/_/g, " ")}`,
            body: `Order ${order.orderNumber}: ${opts.action.toLowerCase().replace(/_/g, " ")}.`,
            resourceType: "ORDER",
            resourceId: order.id,
          },
        });
      }
      return updated;
    });
  }

  private assertPartyOrAdmin(order: { customerId: string; freelancerId: string }, user: Pick<User, "id" | "role">): void {
    const isParty = order.customerId === user.id || order.freelancerId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this order");
  }
}
