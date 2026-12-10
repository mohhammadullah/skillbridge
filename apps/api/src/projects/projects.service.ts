import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { NotificationType, Prisma, ProjectStatus, ProposalStatus, UserRole } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ContractsService } from "../contracts/contracts.service";
import type { CreateProjectDto } from "./dto/create-project.dto";
import type { UpdateProjectDto } from "./dto/update-project.dto";
import type { CreateProposalDto } from "./dto/create-proposal.dto";
import type { ListProjectsQueryDto } from "./dto/list-projects-query.dto";

const projectInclude = {
  owner: { select: { id: true, name: true, role: true } },
  category: { select: { id: true, name: true, slug: true } },
  _count: { select: { proposals: true } },
} satisfies Prisma.ProjectInclude;

const proposalInclude = {
  freelancer: { select: { id: true, name: true, role: true } },
  project: { select: { id: true, title: true, ownerId: true, status: true, currency: true } },
  contract: { select: { id: true, status: true } },
} satisfies Prisma.ProjectProposalInclude;

@Injectable()
export class ProjectsService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly contractsService: ContractsService,
  ) {}

  public async create(user: Pick<User, "id" | "role">, dto: CreateProjectDto) {
    if (user.role !== UserRole.CUSTOMER && user.role !== UserRole.ADMIN) throw new ForbiddenException("Only clients can create projects");
    this.validateBudget(dto.budgetMinCents, dto.budgetMaxCents);
    const slug = await this.uniqueSlug(dto.title);
    return this.prisma.project.create({
      data: {
        ownerId: user.id,
        title: dto.title.trim(),
        slug,
        description: dto.description.trim(),
        categoryId: dto.categoryId ?? null,
        requiredSkills: dto.requiredSkills.map((s) => s.trim()).filter(Boolean),
        budgetType: dto.budgetType,
        budgetMinCents: dto.budgetMinCents,
        budgetMaxCents: dto.budgetMaxCents,
        currency: (dto.currency ?? "BDT").toUpperCase(),
        estimatedDurationDays: dto.estimatedDurationDays ?? null,
        experienceLevel: dto.experienceLevel ?? undefined,
        proposalDeadline: dto.proposalDeadline ? new Date(dto.proposalDeadline) : null,
        status: ProjectStatus.DRAFT,
      },
      include: projectInclude,
    });
  }

  public async update(user: Pick<User, "id" | "role">, id: string, dto: UpdateProjectDto) {
    const project = await this.getOwnedOrThrow(user, id);
    if (project.status !== ProjectStatus.DRAFT && project.status !== ProjectStatus.PAUSED) throw new ConflictException("Only draft or paused projects can be edited");
    const min = dto.budgetMinCents ?? project.budgetMinCents;
    const max = dto.budgetMaxCents ?? project.budgetMaxCents;
    this.validateBudget(min, max);
    return this.prisma.project.update({
      where: { id: project.id },
      data: {
        ...(dto.title ? { title: dto.title.trim(), slug: await this.uniqueSlug(dto.title, project.id) } : {}),
        ...(dto.description ? { description: dto.description.trim() } : {}),
        ...(dto.categoryId !== undefined ? { categoryId: dto.categoryId || null } : {}),
        ...(dto.requiredSkills ? { requiredSkills: dto.requiredSkills.map((s) => s.trim()).filter(Boolean) } : {}),
        ...(dto.budgetType ? { budgetType: dto.budgetType } : {}),
        ...(dto.budgetMinCents !== undefined ? { budgetMinCents: dto.budgetMinCents } : {}),
        ...(dto.budgetMaxCents !== undefined ? { budgetMaxCents: dto.budgetMaxCents } : {}),
        ...(dto.currency ? { currency: dto.currency.toUpperCase() } : {}),
        ...(dto.estimatedDurationDays !== undefined ? { estimatedDurationDays: dto.estimatedDurationDays } : {}),
        ...(dto.experienceLevel ? { experienceLevel: dto.experienceLevel } : {}),
        ...(dto.proposalDeadline !== undefined ? { proposalDeadline: dto.proposalDeadline ? new Date(dto.proposalDeadline) : null } : {}),
      },
      include: projectInclude,
    });
  }

  public async publish(user: Pick<User, "id" | "role">, id: string) {
    const project = await this.getOwnedOrThrow(user, id);
    if (project.status !== ProjectStatus.DRAFT && project.status !== ProjectStatus.PAUSED) throw new ConflictException("Only draft or paused projects can be published");
    return this.prisma.project.update({ where: { id: project.id }, data: { status: ProjectStatus.PUBLISHED, publishedAt: project.publishedAt ?? new Date() }, include: projectInclude });
  }
  public async pause(user: Pick<User, "id" | "role">, id: string) {
    const project = await this.getOwnedOrThrow(user, id);
    if (project.status !== ProjectStatus.PUBLISHED) throw new ConflictException("Only published projects can be paused");
    return this.prisma.project.update({ where: { id: project.id }, data: { status: ProjectStatus.PAUSED }, include: projectInclude });
  }
  public async close(user: Pick<User, "id" | "role">, id: string) {
    const project = await this.getOwnedOrThrow(user, id);
    if (([ProjectStatus.COMPLETED, ProjectStatus.CANCELLED, ProjectStatus.CLOSED] as ProjectStatus[]).includes(project.status)) throw new ConflictException("Project is already closed");
    if (project.status === ProjectStatus.AWARDED || project.status === ProjectStatus.IN_PROGRESS) throw new ConflictException("Awarded/in-progress projects cannot be closed directly");
    return this.prisma.project.update({ where: { id: project.id }, data: { status: ProjectStatus.CLOSED }, include: projectInclude });
  }
  public async cancel(user: Pick<User, "id" | "role">, id: string) {
    const project = await this.getOwnedOrThrow(user, id);
    if (([ProjectStatus.COMPLETED, ProjectStatus.CANCELLED] as ProjectStatus[]).includes(project.status)) throw new ConflictException("Project cannot be cancelled");
    if (project.status === ProjectStatus.IN_PROGRESS || project.status === ProjectStatus.AWARDED) throw new ConflictException("Awarded/in-progress projects cannot be cancelled here");
    return this.prisma.project.update({ where: { id: project.id }, data: { status: ProjectStatus.CANCELLED }, include: projectInclude });
  }

  public async listPublic(q: ListProjectsQueryDto) {
    const page = Math.max(1, q.page ?? 1); const limit = Math.min(50, Math.max(1, q.limit ?? 20));
    const where: Prisma.ProjectWhereInput = {
      status: ProjectStatus.PUBLISHED,
      visibility: "PUBLIC",
      ...(q.q ? { OR: [{ title: { contains: q.q, mode: "insensitive" } }, { description: { contains: q.q, mode: "insensitive" } }] } : {}),
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(q.skill ? { requiredSkills: { has: q.skill } } : {}),
      ...(q.budgetType ? { budgetType: q.budgetType } : {}),
      ...(q.experienceLevel ? { experienceLevel: q.experienceLevel } : {}),
      ...(q.minBudgetCents !== undefined ? { budgetMaxCents: { gte: q.minBudgetCents } } : {}),
      ...(q.maxBudgetCents !== undefined ? { budgetMinCents: { lte: q.maxBudgetCents } } : {}),
    };
    const orderBy: Prisma.ProjectOrderByWithRelationInput =
      q.sort === "budget_asc" ? { budgetMinCents: "asc" } : q.sort === "budget_desc" ? { budgetMaxCents: "desc" } : { createdAt: "desc" };
    const [items, total] = await Promise.all([
      this.prisma.project.findMany({ where, include: projectInclude, orderBy, skip: (page - 1) * limit, take: limit }),
      this.prisma.project.count({ where }),
    ]);
    return { items, total, page, limit };
  }

  public async listMine(user: Pick<User, "id" | "role">) {
    const where: Prisma.ProjectWhereInput = user.role === UserRole.ADMIN ? {} : { ownerId: user.id };
    return this.prisma.project.findMany({ where, include: projectInclude, orderBy: { createdAt: "desc" } });
  }

  public async getByIdPublic(id: string) {
    const project = await this.prisma.project.findFirst({ where: { id, status: { in: [ProjectStatus.PUBLISHED, ProjectStatus.PAUSED, ProjectStatus.IN_REVIEW, ProjectStatus.AWARDED, ProjectStatus.IN_PROGRESS, ProjectStatus.COMPLETED, ProjectStatus.CANCELLED, ProjectStatus.CLOSED] } }, include: projectInclude });
    if (!project) throw new NotFoundException("Project not found");
    return project;
  }

  public async getByIdForOwner(user: Pick<User, "id" | "role">, id: string) {
    return this.getOwnedOrThrow(user, id);
  }

  public async submitProposal(user: Pick<User, "id" | "role">, projectId: string, dto: CreateProposalDto) {
    if (user.role !== UserRole.FREELANCER && user.role !== UserRole.ADMIN) throw new ForbiddenException("Only freelancers can submit proposals");
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException("Project not found");
    if (project.status !== ProjectStatus.PUBLISHED) throw new ConflictException("Project is not accepting proposals");
    if (project.ownerId === user.id) throw new BadRequestException("You cannot submit a proposal to your own project");
    if (project.proposalDeadline && project.proposalDeadline < new Date()) throw new ConflictException("Proposal deadline has passed");

    try {
      const proposal = await this.prisma.projectProposal.create({
        data: {
          projectId: project.id,
          freelancerId: user.id,
          coverLetter: dto.coverLetter.trim(),
          proposedAmountCents: dto.proposedAmountCents,
          proposedDurationDays: dto.proposedDurationDays ?? null,
        },
        include: proposalInclude,
      });
      await this.notifications.create({ recipientId: project.ownerId, actorId: user.id, type: NotificationType.CONTRACT_SENT /* fallback type not ideal */, title: "New proposal received", body: `A new proposal was submitted for "${project.title}".`, resourceType: "PROJECT", resourceId: project.id }).catch(() => undefined);
      return proposal;
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("You already have an active proposal for this project");
      }
      throw error;
    }
  }

  public async listProposalsForProject(user: Pick<User, "id" | "role">, projectId: string) {
    const project = await this.getOwnedOrThrow(user, projectId);
    return this.prisma.projectProposal.findMany({ where: { projectId: project.id }, include: proposalInclude, orderBy: { createdAt: "desc" } });
  }

  public async listMyProposals(user: Pick<User, "id" | "role">) {
    return this.prisma.projectProposal.findMany({ where: { freelancerId: user.id }, include: proposalInclude, orderBy: { createdAt: "desc" } });
  }

  public async getProposalById(user: Pick<User, "id" | "role">, proposalId: string) {
    const proposal = await this.prisma.projectProposal.findUnique({ where: { id: proposalId }, include: proposalInclude });
    if (!proposal) throw new NotFoundException("Proposal not found");
    if (proposal.freelancerId !== user.id && proposal.project.ownerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this proposal");
    return proposal;
  }

  public async shortlistProposal(user: Pick<User, "id" | "role">, proposalId: string) {
    return this.updateProposalStatusByOwner(user, proposalId, ProposalStatus.SHORTLISTED);
  }
  public async rejectProposal(user: Pick<User, "id" | "role">, proposalId: string) {
    return this.updateProposalStatusByOwner(user, proposalId, ProposalStatus.REJECTED);
  }

  public async withdrawProposal(user: Pick<User, "id" | "role">, proposalId: string) {
    const proposal = await this.prisma.projectProposal.findUnique({ where: { id: proposalId }, include: proposalInclude });
    if (!proposal) throw new NotFoundException("Proposal not found");
    if (proposal.freelancerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this proposal");
    if (!([ProposalStatus.PENDING, ProposalStatus.SHORTLISTED] as ProposalStatus[]).includes(proposal.status)) throw new ConflictException("Only pending or shortlisted proposals can be withdrawn");
    return this.prisma.projectProposal.update({ where: { id: proposal.id }, data: { status: ProposalStatus.WITHDRAWN }, include: proposalInclude });
  }

  public async acceptProposal(user: Pick<User, "id" | "role">, proposalId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const proposal = await tx.projectProposal.findUnique({ where: { id: proposalId }, include: { project: true, freelancer: true } });
      if (!proposal) throw new NotFoundException("Proposal not found");
      if (proposal.project.ownerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("Only the project owner can accept proposals");
      if (proposal.project.status !== ProjectStatus.PUBLISHED && proposal.project.status !== ProjectStatus.PAUSED) throw new ConflictException("Project is not in an awardable state");
      if (proposal.status !== ProposalStatus.PENDING && proposal.status !== ProposalStatus.SHORTLISTED) throw new ConflictException("Only pending/shortlisted proposals can be accepted");

      const acceptedExists = await tx.projectProposal.findFirst({ where: { projectId: proposal.projectId, status: ProposalStatus.ACCEPTED }, select: { id: true } });
      if (acceptedExists) throw new ConflictException("This project already has an accepted proposal");

      const updated = await tx.projectProposal.update({ where: { id: proposal.id }, data: { status: ProposalStatus.ACCEPTED }, include: proposalInclude });
      await tx.projectProposal.updateMany({ where: { projectId: proposal.projectId, id: { not: proposal.id }, status: { in: [ProposalStatus.PENDING, ProposalStatus.SHORTLISTED] } }, data: { status: ProposalStatus.REJECTED } });
      await tx.project.update({ where: { id: proposal.projectId }, data: { status: ProjectStatus.AWARDED, awardedAt: new Date() } });

      const dueAt = proposal.proposedDurationDays ? new Date(Date.now() + proposal.proposedDurationDays * 24 * 60 * 60 * 1000) : new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
      const contract = await this.contractsService.createFromAcceptedProposal(tx, {
        proposalId: proposal.id,
        projectId: proposal.projectId,
        customerId: proposal.project.ownerId,
        freelancerId: proposal.freelancerId,
        createdById: proposal.project.ownerId,
        title: `Project contract: ${proposal.project.title}`.slice(0, 120),
        description: proposal.project.description.slice(0, 4000),
        scope: proposal.project.description.slice(0, 4000),
        deliverables: ["Deliver project as agreed in accepted proposal"],
        totalAmountCents: proposal.proposedAmountCents,
        currency: proposal.project.currency,
        startAt: new Date(),
        dueAt,
        revisionLimit: 1,
        cancellationPolicy: "Either party may cancel before activation with written notice in-platform.",
        terms: `Accepted proposal ${proposal.id} for project ${proposal.project.id}. Cover letter snapshot: ${proposal.coverLetter}`.slice(0, 8000),
      });

      await tx.notification.create({ data: { recipientId: proposal.freelancerId, actorId: user.id, type: NotificationType.CONTRACT_SENT, title: "Proposal accepted", body: `Your proposal for "${proposal.project.title}" was accepted. A contract was created.`, resourceType: "PROPOSAL", resourceId: proposal.id } });
      return { proposal: updated, contract };
    });
    return result;
  }

  private async updateProposalStatusByOwner(user: Pick<User, "id" | "role">, proposalId: string, status: ProposalStatus) {
    const proposal = await this.prisma.projectProposal.findUnique({ where: { id: proposalId }, include: proposalInclude });
    if (!proposal) throw new NotFoundException("Proposal not found");
    if (proposal.project.ownerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("Only the project owner can manage proposals");
    if (!([ProposalStatus.PENDING, ProposalStatus.SHORTLISTED] as ProposalStatus[]).includes(proposal.status)) throw new ConflictException("Proposal cannot be updated in its current state");
    if (status === ProposalStatus.SHORTLISTED && proposal.status !== ProposalStatus.PENDING) throw new ConflictException("Only pending proposals can be shortlisted");
    const updated = await this.prisma.projectProposal.update({ where: { id: proposal.id }, data: { status }, include: proposalInclude });
    const type = status === ProposalStatus.SHORTLISTED ? NotificationType.CONTRACT_SENT : NotificationType.CONTRACT_REJECTED;
    const title = status === ProposalStatus.SHORTLISTED ? "Proposal shortlisted" : "Proposal rejected";
    await this.notifications.create({ recipientId: proposal.freelancerId, actorId: user.id, type, title, body: `Your proposal for "${proposal.project.title}" was ${status.toLowerCase()}.`, resourceType: "PROPOSAL", resourceId: proposal.id }).catch(() => undefined);
    return updated;
  }

  private async getOwnedOrThrow(user: Pick<User, "id" | "role">, id: string) {
    const project = await this.prisma.project.findUnique({ where: { id }, include: projectInclude });
    if (!project) throw new NotFoundException("Project not found");
    if (project.ownerId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this project");
    return project;
  }

  private validateBudget(min: number, max: number) {
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max < 0) throw new BadRequestException("Invalid budget");
    if (max < min) throw new BadRequestException("budgetMaxCents must be >= budgetMinCents");
  }

  private async uniqueSlug(title: string, ignoreId?: string): Promise<string> {
    const base = title.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "project";
    let slug = base; let n = 1;
    while (true) {
      const found = await this.prisma.project.findUnique({ where: { slug } });
      if (!found || found.id === ignoreId) return slug;
      n += 1; slug = `${base}-${n}`;
    }
  }
}
