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
import { PayoutsService } from "./payouts.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { RequestPayoutDto } from "./dto/request-payout.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminPayoutActionDto } from "./dto/admin-payout.dto";

@ApiTags("payouts")
@Controller("payouts")
export class PayoutsController {
  public constructor(
    private readonly payouts: PayoutsService,
    private readonly authService: AuthService,
  ) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("me")
  @ApiOperation({ summary: "List my payout requests" })
  public async listMine(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.listMine(u);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("balance")
  @ApiOperation({ summary: "Get my available payout balance" })
  public async balance(@CurrentUser() user: AuthenticatedUser, @Query("recipientType") recipientType = "FREELANCER", @Query("currency") currency = "BDT") {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.getMyBalance(u, recipientType, currency);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("request")
  @ApiOperation({ summary: "Request a payout (own balance only)" })
  public async request(@CurrentUser() user: AuthenticatedUser, @Body() dto: RequestPayoutDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.requestPayout(u, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: list payout requests" })
  public async adminList(@CurrentUser() user: AuthenticatedUser, @Query("status") status?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.adminList(u, status);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/:id")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: payout detail" })
  public async adminGet(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    this.payouts.requireAdmin(u);
    return this.payouts.adminGet(id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/:id/approve")
  @Roles(UserRole.ADMIN)
  public async approve(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: AdminPayoutActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.approve(u, id, dto.reason);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/:id/reject")
  @Roles(UserRole.ADMIN)
  public async reject(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: AdminPayoutActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.reject(u, id, dto.reason);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/:id/processing")
  @Roles(UserRole.ADMIN)
  public async processing(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: AdminPayoutActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.markProcessing(u, id, dto.reference);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/:id/paid")
  @Roles(UserRole.ADMIN)
  public async paid(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: AdminPayoutActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.markPaid(u, id, { evidenceNote: dto.evidenceNote, reference: dto.reference, reason: dto.reason });
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(":id/cancel")
  @ApiOperation({ summary: "Cancel own requested payout" })
  public async cancelOwn(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.cancelOwn(u, id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/:id/failed")
  @Roles(UserRole.ADMIN)
  public async failed(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: AdminPayoutActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.payouts.markFailed(u, id, dto.reason);
  }
}
