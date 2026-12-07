import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { NotificationType, Prisma, ReportStatus, ReportTargetType, UserRole } from "@skillbridge/prisma";
import type { ReportReason, User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

const reportInclude = {
  reporter: { select: { id: true, name: true, role: true } },
  resolvedBy: { select: { id: true, name: true, role: true } },
} satisfies Prisma.ReportInclude;

type ReportWithRelations = Prisma.ReportGetPayload<{ include: typeof reportInclude }>;

@Injectable()
export class ReportsService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly audit: AdminAuditService,
  ) {}

  public async create(user: Pick<User, "id" | "role">, dto: { targetType: ReportTargetType; targetId: string; reason: ReportReason; description?: string }): Promise<ReportWithRelations> {
    await this.validateTarget(user.id, dto.targetType, dto.targetId);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const existing = await tx.report.findFirst({
          where: { reporterId: user.id, targetType: dto.targetType, targetId: dto.targetId, status: { in: [ReportStatus.PENDING, ReportStatus.UNDER_REVIEW] } },
          select: { id: true },
        });
        if (existing) throw new ConflictException("You already have an active report for this target");

        return tx.report.create({
          data: {
            reporterId: user.id,
            targetType: dto.targetType,
            targetId: dto.targetId,
            reason: dto.reason,
            description: dto.description?.trim() || null,
          },
          include: reportInclude,
        });
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictException("You already have an active report for this target");
      }
      throw error;
    }
  }

  public async listMine(user: Pick<User, "id">, page = 1, limit = 20) {
    const safePage = Math.max(1, page); const safeLimit = Math.min(50, Math.max(1, limit));
    const where: Prisma.ReportWhereInput = { reporterId: user.id };
    const [items, total] = await Promise.all([
      this.prisma.report.findMany({ where, include: reportInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.report.count({ where }),
    ]);
    return { items, total, page: safePage, limit: safeLimit };
  }

  public async getById(user: Pick<User, "id" | "role">, id: string): Promise<ReportWithRelations> {
    const report = await this.prisma.report.findUnique({ where: { id }, include: reportInclude });
    if (!report) throw new NotFoundException("Report not found");
    if (report.reporterId !== user.id && user.role !== UserRole.ADMIN) {
      throw new ForbiddenException("You do not have access to this report");
    }
    return report;
  }

  public async adminList(_user: Pick<User, "id" | "role">, page = 1, limit = 20, status?: ReportStatus, targetType?: ReportTargetType) {
    const safePage = Math.max(1, page); const safeLimit = Math.min(50, Math.max(1, limit));
    const where: Prisma.ReportWhereInput = { ...(status ? { status } : {}), ...(targetType ? { targetType } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.report.findMany({ where, include: reportInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.report.count({ where }),
    ]);
    return { items, total, page: safePage, limit: safeLimit };
  }

  public async moderate(admin: Pick<User, "id" | "role">, reportId: string, status: ReportStatus, resolutionNote?: string): Promise<ReportWithRelations> {
    if (admin.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    const allowed = new Set<ReportStatus>([ReportStatus.UNDER_REVIEW, ReportStatus.RESOLVED, ReportStatus.DISMISSED]);
    if (!allowed.has(status)) throw new BadRequestException("Invalid report status transition");

    const note = resolutionNote?.trim() || null;
    if ((status === ReportStatus.RESOLVED || status === ReportStatus.DISMISSED) && !note) {
      throw new BadRequestException("Resolution note is required when resolving or dismissing a report");
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const report = await tx.report.findUnique({ where: { id: reportId }, include: reportInclude });
      if (!report) throw new NotFoundException("Report not found");

      const allowedTransitions: Record<ReportStatus, ReportStatus[]> = {
        [ReportStatus.PENDING]: [ReportStatus.UNDER_REVIEW, ReportStatus.RESOLVED, ReportStatus.DISMISSED],
        [ReportStatus.UNDER_REVIEW]: [ReportStatus.RESOLVED, ReportStatus.DISMISSED],
        [ReportStatus.RESOLVED]: [],
        [ReportStatus.DISMISSED]: [],
      };
      if (!allowedTransitions[report.status].includes(status)) {
        throw new ConflictException(`Cannot transition report from ${report.status} to ${status}`);
      }

      const updatedReport = await tx.report.update({
        where: { id: report.id },
        data: {
          status,
          resolvedById: admin.id,
          resolutionNote: note,
          resolvedAt: (status === ReportStatus.RESOLVED || status === ReportStatus.DISMISSED) ? new Date() : report.resolvedAt,
        },
        include: reportInclude,
      });
      await this.audit.log(tx, { actorId: admin.id, action: "REPORT_MODERATED", entityType: "REPORT", entityId: report.id, summary: `Report ${report.id} transitioned ${report.status} -> ${status}`, metadata: { fromStatus: report.status, toStatus: status, targetType: report.targetType, targetId: report.targetId } });
      return updatedReport;
    });

    if (updated.status === ReportStatus.RESOLVED || updated.status === ReportStatus.DISMISSED) {
      await this.notificationsService.create({
        recipientId: updated.reporterId,
        actorId: admin.id,
        type: updated.status === ReportStatus.RESOLVED ? NotificationType.REPORT_RESOLVED : NotificationType.REPORT_DISMISSED,
        title: updated.status === ReportStatus.RESOLVED ? "Report resolved" : "Report dismissed",
        body: `Your report was ${updated.status.toLowerCase()}.`,
        resourceType: "REPORT",
        resourceId: updated.id,
      }).catch(() => undefined);
    }

    return updated;
  }

  private async validateTarget(reporterId: string, targetType: ReportTargetType, targetId: string): Promise<void> {
    if (targetType === ReportTargetType.USER) {
      if (targetId === reporterId) throw new BadRequestException("You cannot report yourself");
      const user = await this.prisma.user.findUnique({ where: { id: targetId }, select: { id: true } });
      if (!user) throw new NotFoundException("Target user not found");
      return;
    }
    if (targetType === ReportTargetType.SERVICE) {
      const service = await this.prisma.service.findUnique({ where: { id: targetId }, select: { id: true } });
      if (!service) throw new NotFoundException("Target service not found");
      return;
    }
    if (targetType === ReportTargetType.REVIEW) {
      const review = await this.prisma.review.findUnique({ where: { id: targetId }, select: { id: true, reviewerId: true } });
      if (!review) throw new NotFoundException("Target review not found");
      if (review.reviewerId === reporterId) throw new BadRequestException("You cannot report your own review");
      return;
    }
    throw new BadRequestException("Unsupported report target type");
  }
}
