import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { NotificationType, Prisma, ProviderVerificationStatus, UserRole } from "@skillbridge/prisma";
import type { ProviderVerificationType, User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "../admin-audit/admin-audit.service";

const verificationInclude = {
  applicant: { select: { id: true, name: true, email: true, role: true } },
  reviewedBy: { select: { id: true, name: true, role: true } },
} satisfies Prisma.ProviderVerificationInclude;

type Verification = Prisma.ProviderVerificationGetPayload<{ include: typeof verificationInclude }>;

const ACTIVE_STATUSES: ProviderVerificationStatus[] = [
  ProviderVerificationStatus.PENDING,
  ProviderVerificationStatus.UNDER_REVIEW,
  ProviderVerificationStatus.NEEDS_INFORMATION,
  ProviderVerificationStatus.APPROVED,
];

export interface VerificationInput {
  type: ProviderVerificationType;
  fullName: string;
  businessName?: string;
  professionalTitle?: string;
  bio: string;
  experienceSummary: string;
  skills: string[];
  serviceCategories: string[];
  portfolioUrl?: string;
  profileUrl?: string;
}

@Injectable()
export class ProviderVerificationService {
  public constructor(private readonly prisma: PrismaService, private readonly notificationsService: NotificationsService, private readonly audit: AdminAuditService) {}

  public async submit(user: Pick<User, "id" | "role">, dto: VerificationInput): Promise<Verification> {
    this.assertApplicantRole(user.role);
    this.validateUrls(dto);

    const created = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.providerVerification.findFirst({
        where: { applicantId: user.id, type: dto.type, status: { in: ACTIVE_STATUSES } },
        orderBy: { createdAt: "desc" },
      });
      if (existing) {
        if (existing.status === ProviderVerificationStatus.NEEDS_INFORMATION) {
          return tx.providerVerification.update({
            where: { id: existing.id },
            data: {
              ...this.dataFromDto(dto),
              status: ProviderVerificationStatus.PENDING,
              adminNote: null,
              rejectionReason: null,
              reviewedById: null,
              reviewedAt: null,
              submittedAt: new Date(),
            },
            include: verificationInclude,
          });
        }
        throw new ConflictException("An active or approved verification application already exists for this type");
      }

      try {
        return await tx.providerVerification.create({
          data: { applicantId: user.id, ...this.dataFromDto(dto), status: ProviderVerificationStatus.PENDING, submittedAt: new Date() },
          include: verificationInclude,
        });
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          throw new ConflictException("An active or approved verification application already exists for this type");
        }
        throw error;
      }
    });

    await this.notify(created.applicantId, created.applicantId, NotificationType.VERIFICATION_SUBMITTED, "Verification submitted", "Your provider verification application was submitted.", created.id).catch(() => undefined);
    return created;
  }

  public async listMine(user: Pick<User, "id">) {
    return this.prisma.providerVerification.findMany({ where: { applicantId: user.id }, include: verificationInclude, orderBy: { createdAt: "desc" } });
  }

  public async getMineById(user: Pick<User, "id" | "role">, id: string): Promise<Verification> {
    const row = await this.prisma.providerVerification.findUnique({ where: { id }, include: verificationInclude });
    if (!row) throw new NotFoundException("Verification application not found");
    if (row.applicantId !== user.id && user.role !== UserRole.ADMIN) throw new ForbiddenException("You do not have access to this application");
    return row;
  }

  public async adminList(admin: Pick<User, "role">, page = 1, limit = 20, status?: ProviderVerificationStatus, type?: ProviderVerificationType) {
    this.assertAdmin(admin.role);
    const safePage = Math.max(1, page); const safeLimit = Math.min(50, Math.max(1, limit));
    const where: Prisma.ProviderVerificationWhereInput = { ...(status ? { status } : {}), ...(type ? { type } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.providerVerification.findMany({ where, include: verificationInclude, orderBy: { createdAt: "desc" }, skip: (safePage - 1) * safeLimit, take: safeLimit }),
      this.prisma.providerVerification.count({ where }),
    ]);
    return { items, total, page: safePage, limit: safeLimit };
  }

  public async adminReview(admin: Pick<User, "id" | "role">, id: string, status: ProviderVerificationStatus, adminNote?: string, rejectionReason?: string): Promise<Verification> {
    this.assertAdmin(admin.role);
    const note = adminNote?.trim() || null;
    const reason = rejectionReason?.trim() || null;
    if ((status === ProviderVerificationStatus.REJECTED || status === ProviderVerificationStatus.NEEDS_INFORMATION) && !(reason || note)) {
      throw new BadRequestException("A reason or note is required when rejecting or requesting more information");
    }
    if (status === ProviderVerificationStatus.APPROVED && !note && !reason) {
      // approval note optional but encouraged; allow empty
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.providerVerification.findUnique({ where: { id }, include: verificationInclude });
      if (!row) throw new NotFoundException("Verification application not found");
      if (row.applicantId === admin.id) throw new ForbiddenException("You cannot review your own application");
      this.assertTransition(row.status, status);

      const updatedRow = await tx.providerVerification.update({
        where: { id: row.id },
        data: {
          status,
          adminNote: note,
          rejectionReason: status === ProviderVerificationStatus.REJECTED ? (reason ?? note) : reason,
          reviewedById: admin.id,
          reviewedAt: ([ProviderVerificationStatus.APPROVED, ProviderVerificationStatus.REJECTED, ProviderVerificationStatus.NEEDS_INFORMATION, ProviderVerificationStatus.UNDER_REVIEW] as ProviderVerificationStatus[]).includes(status) ? new Date() : row.reviewedAt,
        },
        include: verificationInclude,
      });
      await this.audit.log(tx, { actorId: admin.id, action: "PROVIDER_VERIFICATION_REVIEWED", entityType: "PROVIDER_VERIFICATION", entityId: row.id, summary: `Verification ${row.id} transitioned ${row.status} -> ${status}`, metadata: { fromStatus: row.status, toStatus: status, applicantId: row.applicantId, type: row.type } });
      return updatedRow;
    });

    await this.notifyForStatus(updated).catch(() => undefined);
    return updated;
  }

  public async getPublicStatus(applicantId: string, type?: ProviderVerificationType) {
    const where: Prisma.ProviderVerificationWhereInput = { applicantId, status: ProviderVerificationStatus.APPROVED, ...(type ? { type } : {}) };
    const approved = await this.prisma.providerVerification.findFirst({ where, orderBy: { reviewedAt: "desc" }, select: { id: true, applicantId: true, type: true, status: true, reviewedAt: true } });
    return { applicantId, verified: Boolean(approved), verification: approved };
  }

  private dataFromDto(dto: VerificationInput) {
    return {
      type: dto.type,
      fullName: dto.fullName.trim(),
      businessName: dto.businessName?.trim() || null,
      professionalTitle: dto.professionalTitle?.trim() || null,
      bio: dto.bio.trim(),
      experienceSummary: dto.experienceSummary.trim(),
      skills: dto.skills.map((s) => s.trim()).filter(Boolean),
      serviceCategories: dto.serviceCategories.map((s) => s.trim()).filter(Boolean),
      portfolioUrl: dto.portfolioUrl?.trim() || null,
      profileUrl: dto.profileUrl?.trim() || null,
    };
  }

  private validateUrls(dto: VerificationInput) {
    for (const url of [dto.portfolioUrl, dto.profileUrl]) {
      if (!url) continue;
      let parsed: URL;
      try { parsed = new URL(url); } catch { throw new BadRequestException("Invalid URL"); }
      if (parsed.protocol !== "https:") throw new BadRequestException("Only https URLs are allowed");
    }
  }

  private assertApplicantRole(role: UserRole) {
    if (role !== UserRole.FREELANCER && role !== UserRole.CUSTOMER) {
      throw new ForbiddenException("Only authenticated non-admin users can apply for provider verification");
    }
  }

  private assertAdmin(role: UserRole) {
    if (role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
  }

  private assertTransition(from: ProviderVerificationStatus, to: ProviderVerificationStatus) {
    const allowed: Record<ProviderVerificationStatus, ProviderVerificationStatus[]> = {
      [ProviderVerificationStatus.PENDING]: [ProviderVerificationStatus.UNDER_REVIEW, ProviderVerificationStatus.NEEDS_INFORMATION, ProviderVerificationStatus.APPROVED, ProviderVerificationStatus.REJECTED],
      [ProviderVerificationStatus.UNDER_REVIEW]: [ProviderVerificationStatus.NEEDS_INFORMATION, ProviderVerificationStatus.APPROVED, ProviderVerificationStatus.REJECTED],
      [ProviderVerificationStatus.NEEDS_INFORMATION]: [ProviderVerificationStatus.UNDER_REVIEW, ProviderVerificationStatus.APPROVED, ProviderVerificationStatus.REJECTED],
      [ProviderVerificationStatus.APPROVED]: [],
      [ProviderVerificationStatus.REJECTED]: [],
    };
    if (!allowed[from].includes(to)) throw new ConflictException(`Cannot transition verification from ${from} to ${to}`);
  }

  private async notifyForStatus(v: Verification) {
    const map: Partial<Record<ProviderVerificationStatus, { type: NotificationType; title: string; body: string }>> = {
      [ProviderVerificationStatus.UNDER_REVIEW]: { type: NotificationType.VERIFICATION_UNDER_REVIEW, title: "Verification under review", body: "Your verification application is under review." },
      [ProviderVerificationStatus.NEEDS_INFORMATION]: { type: NotificationType.VERIFICATION_NEEDS_INFORMATION, title: "Verification needs information", body: "Your verification application needs more information." },
      [ProviderVerificationStatus.APPROVED]: { type: NotificationType.VERIFICATION_APPROVED, title: "Verification approved", body: "Your provider verification application was approved." },
      [ProviderVerificationStatus.REJECTED]: { type: NotificationType.VERIFICATION_REJECTED, title: "Verification rejected", body: "Your verification application was rejected." },
    };
    const entry = map[v.status];
    if (!entry) return;
    await this.notify(v.applicantId, v.reviewedById ?? v.applicantId, entry.type, entry.title, entry.body, v.id);
  }

  private async notify(recipientId: string, actorId: string, type: NotificationType, title: string, body: string, resourceId: string) {
    return this.notificationsService.create({ recipientId, actorId, type, title, body, resourceType: "PROVIDER_VERIFICATION", resourceId });
  }
}
