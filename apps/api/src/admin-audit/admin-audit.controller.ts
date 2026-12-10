import { Controller, Get, Param, ParseUUIDPipe, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { DisputeStatus, ProviderVerificationStatus, ReportStatus, ReviewStatus, UserRole } from "@skillbridge/prisma";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminAuditService } from "./admin-audit.service";
import { NotFoundException } from "@nestjs/common";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";

@ApiTags("admin-audit")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller("admin/audit-logs")
export class AdminAuditController {
  public constructor(private readonly audit: AdminAuditService, private readonly authService: AuthService, private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: "List admin audit logs" })
  public async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query("actorId") actorId?: string,
    @Query("action") action?: string,
    @Query("entityType") entityType?: string,
    @Query("entityId") entityId?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    await this.authService.getAuthenticatedUser(user.id);
    return this.audit.list({
      actorId: actorId || undefined,
      action: action || undefined,
      entityType: entityType || undefined,
      entityId: entityId || undefined,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
    });
  }

  @Get("entity/:entityType/:entityId")
  @ApiOperation({ summary: "List audit logs for an entity" })
  public async byEntity(@CurrentUser() user: AuthenticatedUser, @Param("entityType") entityType: string, @Param("entityId") entityId: string, @Query("page") page?: string, @Query("limit") limit?: string) {
    await this.authService.getAuthenticatedUser(user.id);
    return this.audit.listForEntity(entityType, entityId, page ? Number(page) : 1, limit ? Number(limit) : 20);
  }

  @Get("overview/summary")
  @ApiOperation({ summary: "Admin overview summary" })
  public async overview(@CurrentUser() user: AuthenticatedUser) {
    await this.authService.getAuthenticatedUser(user.id);
    const [usersTotal, customers, freelancers, admins, pendingVerifications, openReports, activeDisputes, publishedReviews, bookings, orders, payments, testPaymentsAgg] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { role: UserRole.CUSTOMER } }),
      this.prisma.user.count({ where: { role: UserRole.FREELANCER } }),
      this.prisma.user.count({ where: { role: UserRole.ADMIN } }),
      this.prisma.providerVerification.count({ where: { status: { in: [ProviderVerificationStatus.PENDING, ProviderVerificationStatus.UNDER_REVIEW, ProviderVerificationStatus.NEEDS_INFORMATION] } } }),
      this.prisma.report.count({ where: { status: { in: [ReportStatus.PENDING, ReportStatus.UNDER_REVIEW] } } }),
      this.prisma.dispute.count({ where: { status: { in: [DisputeStatus.OPEN, DisputeStatus.UNDER_REVIEW, DisputeStatus.AWAITING_CUSTOMER, DisputeStatus.AWAITING_PROVIDER] } } }),
      this.prisma.review.count({ where: { status: ReviewStatus.PUBLISHED } }),
      this.prisma.booking.groupBy({ by: ["status"], _count: { _all: true } }),
      this.prisma.order.groupBy({ by: ["status"], _count: { _all: true } }),
      this.prisma.payment.groupBy({ by: ["status"], where: { isTestMode: false }, _count: { _all: true }, _sum: { amountCents: true } }),
      this.prisma.payment.groupBy({ by: ["status"], where: { isTestMode: true }, _count: { _all: true }, _sum: { amountCents: true } }),
    ]);
    return {
      users: { total: usersTotal, customers, freelancers, admins },
      verifications: { pending: pendingVerifications },
      reports: { open: openReports },
      disputes: { active: activeDisputes },
      reviews: { published: publishedReviews },
      bookings: bookings.map((b) => ({ status: b.status, count: b._count._all })),
      orders: orders.map((o) => ({ status: o.status, count: o._count._all })),
      payments: payments.map((p) => ({ status: p.status, count: p._count._all, amountCents: p._sum.amountCents ?? 0 })),
      testPayments: testPaymentsAgg.map((p) => ({ status: p.status, count: p._count._all, amountCents: p._sum.amountCents ?? 0 })),
    };
  }

  @Get(":id")
  @ApiOperation({ summary: "Get audit log detail" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    await this.authService.getAuthenticatedUser(user.id);
    const row = await this.audit.getById(id);
    if (!row) throw new NotFoundException("Audit log not found");
    return row;
  }
}
