import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ReconciliationService } from "./reconciliation.service";

@ApiTags("reconciliation")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller("admin/reconciliation")
export class ReconciliationController {
  public constructor(private readonly reconciliation: ReconciliationService, private readonly authService: AuthService) {}

  @Post("run")
  @ApiOperation({ summary: "Run read-only financial reconciliation" })
  public async run(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reconciliation.run(u);
  }

  @Get("runs")
  @ApiOperation({ summary: "List reconciliation runs" })
  public async list(@CurrentUser() user: AuthenticatedUser, @Query("page") page = "1", @Query("pageSize") pageSize = "20") {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reconciliation.listRuns(u, Number(page), Number(pageSize));
  }

  @Get("runs/:id")
  @ApiOperation({ summary: "Get reconciliation run findings" })
  public async get(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Query("severity") severity?: string, @Query("category") category?: string, @Query("reviewed") reviewed?: string, @Query("page") page = "1", @Query("pageSize") pageSize = "50") {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reconciliation.getRun(u, id, { severity, category, reviewed, page: Number(page), pageSize: Number(pageSize) });
  }

  @Post("findings/:id/review")
  @ApiOperation({ summary: "Mark reconciliation finding as reviewed (no financial mutation)" })
  public async review(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: { note?: string }) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.reconciliation.markReviewed(u, id, body?.note);
  }
}