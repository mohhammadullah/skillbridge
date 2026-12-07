import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ReportStatus, ReportTargetType, UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateReportDto } from "./dto/create-report.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ResolveReportDto } from "./dto/resolve-report.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ReportsService } from "./reports.service";

@ApiTags("reports")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("reports")
export class ReportsController {
  public constructor(
    private readonly reportsService: ReportsService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @ApiOperation({ summary: "Submit a report" })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateReportDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reportsService.create(u, dto);
  }

  @Get("me")
  @ApiOperation({ summary: "List my reports" })
  public async listMine(@CurrentUser() user: AuthenticatedUser, @Query("page") page?: string, @Query("limit") limit?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reportsService.listMine(u, page ? Number(page) : 1, limit ? Number(limit) : 20);
  }

  @Get("admin")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin report queue" })
  public async adminList(
    @CurrentUser() user: AuthenticatedUser,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("status") status?: ReportStatus,
    @Query("targetType") targetType?: ReportTargetType,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    const safeStatus = status && Object.values(ReportStatus).includes(status) ? status : undefined;
    const safeTarget = targetType && Object.values(ReportTargetType).includes(targetType) ? targetType : undefined;
    return this.reportsService.adminList(u, page ? Number(page) : 1, limit ? Number(limit) : 20, safeStatus, safeTarget);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get report detail (owner or admin)" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reportsService.getById(u, id);
  }

  @Patch(":id/moderate")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin moderate report" })
  public async moderate(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: ResolveReportDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reportsService.moderate(u, id, dto.status, dto.resolutionNote);
  }
}
