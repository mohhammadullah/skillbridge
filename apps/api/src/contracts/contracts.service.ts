import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { BookingStatus, ContractStatus, NotificationType, OrderStatus, Prisma, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
import type { CreateContractDto } from "./dto/create-contract.dto";
import type { UpdateContractDto } from "./dto/update-contract.dto";

const contractInclude = {
  booking: { select: { id: true, status: true, startAt: true, endAt: true, serviceId: true } },
  proposal: { select: { id: true, projectId: true, status: true, proposedAmountCents: true, freelancerId: true } },
  customer: { select: { id: true, name: true, role: true } },
  freelancer: { select: { id: true, name: true, role: true } },
  order: { select: { id: true, orderNumber: true, status: true } },
} satisfies Prisma.ContractInclude;

type ContractWithRelations = Prisma.ContractGetPayload<{ include: typeof contractInclude }>;

export interface CreateContractFromProposalInput {
  proposalId: string;
  projectId: string;
  customerId: string;
  freelancerId: string;
  createdById: string;
  title: string;
  description: string;
  scope: string;
  deliverables: string[];
  totalAmountCents: number;
  currency?: string;
  startAt: Date;
  dueAt: Date;
  revisionLimit?: number;
  cancellationPolicy: string;
  terms: string;
}

@Injectable()
export class ContractsService {
  public constructor(private readonly prisma: PrismaService) {}

  public async create(user: Pick<User, "id" | "role">, dto: CreateContractDto): Promise<ContractWithRelations> {
    const booking = await this.prisma.booking.findUnique({ where: { id: dto.bookingId }, include: { service: true } });
    if (!booking) throw new NotFoundException("Booking not found");
    if (booking.status !== BookingStatus.ACCEPTED) throw new BadRequestException("Only accepted bookings can produce a contract");
    const isParty = booking.customerId === user.id || booking.freelancerId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this booking");
    if (user.role !== UserRole.FREELANCER || booking.freelancerId !== user.id) {
      throw new ForbiddenException("Only the booking freelancer can create a contract");
    }
    const existing = await this.prisma.contract.findUnique({ where: { bookingId: booking.id } });
    if (existing) throw new ConflictException("A contract already exists for this booking");

    const startAt = new Date(dto.startAt);
    const dueAt = new Date(dto.dueAt);
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime())) throw new BadRequestException("Invalid dates");
    if (dueAt < startAt) throw new BadRequestException("dueAt must be on or after startAt");

    const deliverables = this.normalizeDeliverables(dto.deliverables);
    const termsSnapshot = this.buildTermsSnapshot({ ...dto, deliverables, startAt, dueAt, currency: (dto.currency ?? "BDT").toUpperCase() });

    try {
      return await this.prisma.contract.create({
        data: {
          contractNumber: this.makeNumber("CTR"),
          bookingId: booking.id,
          customerId: booking.customerId,
          freelancerId: booking.freelancerId,
          createdById: user.id,
          title: dto.title.trim(),
          description: dto.description.trim(),
          scope: dto.scope.trim(),
          deliverables,
          totalAmountCents: dto.totalAmountCents,
          currency: (dto.currency ?? "BDT").toUpperCase(),
          startAt,
          dueAt,
          revisionLimit: dto.revisionLimit ?? 1,
          cancellationPolicy: dto.cancellationPolicy.trim(),
          termsSnapshot,
          status: ContractStatus.DRAFT,
        },
        include: contractInclude,
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("A contract already exists for this booking");
      }
      throw error;
    }
  }

  public async createFromAcceptedProposal(tx: Prisma.TransactionClient, input: CreateContractFromProposalInput): Promise<ContractWithRelations> {
    const startAt = input.startAt;
    const dueAt = input.dueAt;
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime()) || dueAt < startAt) throw new BadRequestException("Invalid contract dates");
    const deliverables = this.normalizeDeliverables(input.deliverables);
    const currency = (input.currency ?? "BDT").toUpperCase();
    const termsSnapshot = this.buildTermsSnapshot({ title: input.title, description: input.description, scope: input.scope, deliverables, totalAmountCents: input.totalAmountCents, currency, startAt, dueAt, revisionLimit: input.revisionLimit ?? 1, cancellationPolicy: input.cancellationPolicy, terms: input.terms });
    try {
      return await tx.contract.create({
        data: {
          contractNumber: this.makeNumber("CTR"),
          proposalId: input.proposalId,
          customerId: input.customerId,
          freelancerId: input.freelancerId,
          createdById: input.createdById,
          title: input.title.trim(),
          description: input.description.trim(),
          scope: input.scope.trim(),
          deliverables,
          totalAmountCents: input.totalAmountCents,
          currency,
          startAt,
          dueAt,
          revisionLimit: input.revisionLimit ?? 1,
          cancellationPolicy: input.cancellationPolicy.trim(),
          termsSnapshot,
          status: ContractStatus.PENDING_ACCEPTANCE,
          sentAt: new Date(),
        },
        include: contractInclude,
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("A contract already exists for this proposal");
      }
      throw error;
    }
  }

  public async listMine(user: Pick<User, "id" | "role">) {
    const where: Prisma.ContractWhereInput = user.role === UserRole.ADMIN ? {} : { OR: [{ customerId: user.id }, { freelancerId: user.id }] };
    return this.prisma.contract.findMany({ where, include: contractInclude, orderBy: { createdAt: "desc" } });
  }

  public async getById(user: Pick<User, "id" | "role">, id: string): Promise<ContractWithRelations> {
    const contract = await this.prisma.contract.findUnique({ where: { id }, include: contractInclude });
    if (!contract) throw new NotFoundException("Contract not found");
    this.assertPartyOrAdmin(contract, user);
    return contract;
  }

  public async update(user: Pick<User, "id" | "role">, id: string, dto: UpdateContractDto): Promise<ContractWithRelations> {
    const contract = await this.getById(user, id);
    if (contract.status !== ContractStatus.DRAFT) throw new ConflictException("Only draft contracts can be edited");
    if (contract.createdById !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("Only the contract creator can edit a draft");
    if (dto.bookingId && dto.bookingId !== contract.bookingId) throw new BadRequestException("Booking cannot be changed");

    const startAt = dto.startAt ? new Date(dto.startAt) : contract.startAt;
    const dueAt = dto.dueAt ? new Date(dto.dueAt) : contract.dueAt;
    if (Number.isNaN(startAt.getTime()) || Number.isNaN(dueAt.getTime()) || dueAt < startAt) throw new BadRequestException("Invalid contract dates");
    const deliverables = dto.deliverables ? this.normalizeDeliverables(dto.deliverables) : (contract.deliverables as unknown as string[]);

    const next = {
      title: dto.title?.trim() ?? contract.title,
      description: dto.description?.trim() ?? contract.description,
      scope: dto.scope?.trim() ?? contract.scope,
      deliverables,
      totalAmountCents: dto.totalAmountCents ?? contract.totalAmountCents,
      currency: (dto.currency ?? contract.currency).toUpperCase(),
      startAt,
      dueAt,
      revisionLimit: dto.revisionLimit ?? contract.revisionLimit,
      cancellationPolicy: dto.cancellationPolicy?.trim() ?? contract.cancellationPolicy,
      terms: dto.terms?.trim() ?? contract.termsSnapshot,
    };

    return this.prisma.contract.update({
      where: { id: contract.id },
      data: {
        title: next.title,
        description: next.description,
        scope: next.scope,
        deliverables: next.deliverables,
        totalAmountCents: next.totalAmountCents,
        currency: next.currency,
        startAt: next.startAt,
        dueAt: next.dueAt,
        revisionLimit: next.revisionLimit,
        cancellationPolicy: next.cancellationPolicy,
        termsSnapshot: this.buildTermsSnapshot({ ...next, startAt: next.startAt, dueAt: next.dueAt }),
      },
      include: contractInclude,
    });
  }

  public async send(user: Pick<User, "id" | "role">, id: string): Promise<ContractWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      const contract = await tx.contract.findUnique({ where: { id }, include: contractInclude });
      if (!contract) throw new NotFoundException("Contract not found");
      this.assertPartyOrAdmin(contract, user);
      if (contract.createdById !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("Only the contract creator can send the contract");
      if (contract.status !== ContractStatus.DRAFT) throw new ConflictException("Only draft contracts can be sent");
      const updated = await tx.contract.update({
        where: { id: contract.id },
        data: {
          status: ContractStatus.PENDING_ACCEPTANCE,
          sentAt: new Date(),
          freelancerAcceptedAt: contract.freelancerId === contract.createdById ? new Date() : contract.freelancerAcceptedAt,
        },
        include: contractInclude,
      });
      await tx.notification.create({ data: { recipientId: contract.customerId, actorId: user.id, type: NotificationType.CONTRACT_SENT, title: "Contract sent", body: `Contract "${contract.title}" was sent for your acceptance.`, resourceType: "CONTRACT", resourceId: contract.id } });
      return updated;
    });
  }

  public async accept(user: Pick<User, "id" | "role">, id: string): Promise<ContractWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "contracts" WHERE id = ${id} FOR UPDATE`;
      const contract = await tx.contract.findUnique({ where: { id }, include: contractInclude });
      if (!contract) throw new NotFoundException("Contract not found");
      this.assertPartyOrAdmin(contract, user);
      if (contract.status !== ContractStatus.PENDING_ACCEPTANCE) throw new ConflictException("Only pending contracts can be accepted");
      if (user.role === UserRole.ADMIN) throw new ForbiddenException("Admin cannot accept on behalf of a party");
      if (user.id !== contract.customerId && user.id !== contract.freelancerId) throw new ForbiddenException("Not authorized");

      const now = new Date();
      const customerAcceptedAt = user.id === contract.customerId ? (contract.customerAcceptedAt ?? now) : contract.customerAcceptedAt;
      const freelancerAcceptedAt = user.id === contract.freelancerId ? (contract.freelancerAcceptedAt ?? now) : contract.freelancerAcceptedAt;
      const data: Prisma.ContractUpdateInput = { customerAcceptedAt, freelancerAcceptedAt };

      if (customerAcceptedAt && freelancerAcceptedAt) {
        await tx.contract.update({
          where: { id: contract.id },
          data: { ...data, status: ContractStatus.ACTIVE, activatedAt: now },
        });

        const existingOrder = await tx.order.findUnique({ where: { contractId: contract.id } });
        if (!existingOrder) {
          try {
            const order = await tx.order.create({
              data: {
                orderNumber: this.makeNumber("ORD"),
                contractId: contract.id,
                customerId: contract.customerId,
                freelancerId: contract.freelancerId,
                status: OrderStatus.CREATED,
              },
            });
            await tx.orderActivity.create({
              data: {
                orderId: order.id,
                actorId: user.id,
                action: "ORDER_CREATED",
                previousStatus: null,
                newStatus: OrderStatus.CREATED,
                message: "Order created after both parties accepted the contract.",
                metadata: { contractId: contract.id, contractNumber: contract.contractNumber, bookingId: contract.bookingId, proposalId: contract.proposalId },
              },
            });
            const existingConversation = await tx.conversation.findUnique({ where: { orderId: order.id }, select: { id: true } });
            if (!existingConversation) {
              await tx.conversation.create({
                data: {
                  type: "ORDER",
                  orderId: order.id,
                  participants: { create: [{ userId: contract.customerId }, { userId: contract.freelancerId }] },
                },
              });
            }
            const otherParty = user.id === contract.customerId ? contract.freelancerId : contract.customerId;
            await tx.notification.create({ data: { recipientId: otherParty, actorId: user.id, type: NotificationType.CONTRACT_ACTIVATED, title: "Contract activated", body: `Contract "${contract.title}" was accepted and is now active.`, resourceType: "CONTRACT", resourceId: contract.id } });
          } catch (error: unknown) {
            if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
              // Concurrent accept created the order already; contract is already active.
            } else {
              throw error;
            }
          }
        }

        return tx.contract.findUniqueOrThrow({ where: { id: contract.id }, include: contractInclude });
      }

      const updated = await tx.contract.update({ where: { id: contract.id }, data, include: contractInclude });
      const otherParty = user.id === contract.customerId ? contract.freelancerId : contract.customerId;
      await tx.notification.create({ data: { recipientId: otherParty, actorId: user.id, type: NotificationType.CONTRACT_ACCEPTED, title: "Contract accepted", body: `Contract "${contract.title}" was accepted by the other party. Your acceptance is still required.`, resourceType: "CONTRACT", resourceId: contract.id } });
      return updated;
    });
  }

  public async reject(user: Pick<User, "id" | "role">, id: string): Promise<ContractWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      const contract = await tx.contract.findUnique({ where: { id }, include: contractInclude });
      if (!contract) throw new NotFoundException("Contract not found");
      this.assertPartyOrAdmin(contract, user);
      if (contract.status !== ContractStatus.PENDING_ACCEPTANCE) throw new ConflictException("Only pending contracts can be rejected");
      if (user.id !== contract.customerId && user.id !== contract.freelancerId && user.role !== UserRole.ADMIN) throw new ForbiddenException("Not authorized");
      if (user.role === UserRole.ADMIN) throw new ForbiddenException("Admin cannot reject on behalf of a party");
      const updated = await tx.contract.update({ where: { id: contract.id }, data: { status: ContractStatus.REJECTED, rejectedAt: new Date() }, include: contractInclude });
      const otherParty = user.id === contract.customerId ? contract.freelancerId : contract.customerId;
      await tx.notification.create({ data: { recipientId: otherParty, actorId: user.id, type: NotificationType.CONTRACT_REJECTED, title: "Contract rejected", body: `Contract "${contract.title}" was rejected.`, resourceType: "CONTRACT", resourceId: contract.id } });
      return updated;
    });
  }

  public async cancel(user: Pick<User, "id" | "role">, id: string): Promise<ContractWithRelations> {
    return this.prisma.$transaction(async (tx) => {
      const contract = await tx.contract.findUnique({ where: { id }, include: contractInclude });
      if (!contract) throw new NotFoundException("Contract not found");
      this.assertPartyOrAdmin(contract, user);
      if (contract.status !== ContractStatus.DRAFT && contract.status !== ContractStatus.PENDING_ACCEPTANCE) {
        throw new ConflictException("Only draft or pending contracts can be cancelled");
      }
      if (user.id !== contract.customerId && user.id !== contract.freelancerId && user.role !== UserRole.ADMIN) throw new ForbiddenException("Not authorized");
      const updated = await tx.contract.update({ where: { id: contract.id }, data: { status: ContractStatus.CANCELLED, cancelledAt: new Date() }, include: contractInclude });
      const otherParty = user.id === contract.customerId ? contract.freelancerId : contract.customerId;
      await tx.notification.create({ data: { recipientId: otherParty, actorId: user.id, type: NotificationType.CONTRACT_CANCELLED, title: "Contract cancelled", body: `Contract "${contract.title}" was cancelled.`, resourceType: "CONTRACT", resourceId: contract.id } });
      return updated;
    });
  }

  private assertPartyOrAdmin(contract: { customerId: string; freelancerId: string }, user: Pick<User, "id" | "role">): void {
    const isParty = contract.customerId === user.id || contract.freelancerId === user.id;
    if (!isParty && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this contract");
  }

  private normalizeDeliverables(items: string[]): string[] {
    const cleaned = items.map((i) => i.trim()).filter((i) => i.length > 0);
    if (cleaned.length === 0) throw new BadRequestException("At least one deliverable is required");
    return cleaned;
  }

  private buildTermsSnapshot(input: { title: string; description: string; scope: string; deliverables: string[]; totalAmountCents: number; currency: string; startAt: Date; dueAt: Date; revisionLimit?: number; cancellationPolicy: string; terms?: string }): string {
    return [
      `Title: ${input.title}`,
      `Description: ${input.description}`,
      `Scope: ${input.scope}`,
      `Deliverables: ${input.deliverables.join(" | ")}`,
      `Amount: ${input.totalAmountCents} ${input.currency}`,
      `Start: ${input.startAt.toISOString()}`,
      `Due: ${input.dueAt.toISOString()}`,
      `Revision limit: ${input.revisionLimit ?? 1}`,
      `Cancellation policy: ${input.cancellationPolicy}`,
      `Terms: ${input.terms ?? ""}`,
    ].join("\n");
  }

  private makeNumber(prefix: "CTR" | "ORD"): string {
    const d = new Date();
    const y = d.getUTCFullYear();
    const m = String(d.getUTCMonth() + 1).padStart(2, "0");
    const day = String(d.getUTCDate()).padStart(2, "0");
    const rand = Math.random().toString(36).toUpperCase().slice(2, 8);
    return `${prefix}-${y}${m}${day}-${rand}`;
  }
}
