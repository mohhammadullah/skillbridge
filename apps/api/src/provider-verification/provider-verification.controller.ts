import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { ProviderVerificationStatus, ProviderVerificationType, UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateProviderVerificationDto } from "./dto/create-provider-verification.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ReviewProviderVerificationDto } from "./dto/review-provider-verification.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ProviderVerificationService } from "./provider-verification.service";

@ApiTags("provider-verification")
@Controller("provider-verification")
export class ProviderVerificationController {
  public constructor(private readonly service: ProviderVerificationService, private readonly authService: AuthService) {}

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post()
  @ApiOperation({ summary: "Submit or resubmit (when allowed) a provider verification application" })
  public async submit(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProviderVerificationDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.service.submit(u, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("me")
  @ApiOperation({ summary: "List my verification applications" })
  public async mine(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.service.listMine(u);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin list verification applications" })
  public async adminList(
    @CurrentUser() user: AuthenticatedUser,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
    @Query("status") status?: ProviderVerificationStatus,
    @Query("type") type?: ProviderVerificationType,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    const safeStatus = status && Object.values(ProviderVerificationStatus).includes(status) ? status : undefined;
    const safeType = type && Object.values(ProviderVerificationType).includes(type) ? type : undefined;
    return this.service.adminList(u, page ? Number(page) : 1, limit ? Number(limit) : 20, safeStatus, safeType);
  }

  @Get("status/:applicantId")
  @ApiOperation({ summary: "Public trusted verification status for a provider" })
  public async publicStatus(@Param("applicantId", new ParseUUIDPipe()) applicantId: string, @Query("type") type?: ProviderVerificationType) {
    const safeType = type && Object.values(ProviderVerificationType).includes(type) ? type : undefined;
    return this.service.getPublicStatus(applicantId, safeType);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get(":id")
  @ApiOperation({ summary: "Get verification application detail (owner/admin)" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.service.getMineById(u, id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch(":id/review")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin review verification application" })
  public async review(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: ReviewProviderVerificationDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.service.adminReview(u, id, dto.status, dto.adminNote, dto.rejectionReason);
  }
}
