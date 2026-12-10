import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { LocalBusinessStatus } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Public } from "../auth/decorators/public.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { LocalMarketplaceService } from "./local-marketplace.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { BusinessHourOverrideDto, CreateBusinessInquiryDto, CreateLocalBusinessDto, ModerateBusinessDto, UpdateInquiryStatusDto, UpdateLocalBusinessDto, UpsertBusinessHourDto } from "./dto/local-business.dto";

@ApiTags("local-marketplace")
@Controller()
export class LocalMarketplaceController {
  public constructor(private readonly svc: LocalMarketplaceService, private readonly auth: AuthService) {}

  @Public() @Get("local-business-categories")
  public categories() { return this.svc.listCategories(); }

  @Public() @Get("local-businesses")
  public search(@Query("q") q?: string, @Query("category") category?: string, @Query("division") division?: string, @Query("district") district?: string, @Query("upazila") upazila?: string, @Query("area") area?: string, @Query("page") page?: string, @Query("limit") limit?: string, @Query("lat") lat?: string, @Query("lng") lng?: string, @Query("radiusKm") radiusKm?: string) {
    return this.svc.searchPublic({ q, category, division, district, upazila, area, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined, lat: lat ? Number(lat) : undefined, lng: lng ? Number(lng) : undefined, radiusKm: radiusKm ? Number(radiusKm) : undefined });
  }

  @Public() @Get("local-businesses/slug/:slug")
  public getBySlug(@Param("slug") slug: string) { return this.svc.getPublicBySlug(slug); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("local-businesses")
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateLocalBusinessDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.create(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("local-businesses/me")
  public async mine(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.listMine(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("local-businesses/:id")
  public async update(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateLocalBusinessDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.update(u, id, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("local-businesses/:id/submit")
  public async submit(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.submitForReview(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("local-businesses/:id/archive")
  public async archive(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.archive(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Put("local-businesses/me/hours")
  public async upsertHours(@CurrentUser() user: AuthenticatedUser, @Body() body: { rules: UpsertBusinessHourDto[] }) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.upsertHours(u, body.rules ?? []); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("local-businesses/me/hours/overrides")
  public async addOverride(@CurrentUser() user: AuthenticatedUser, @Body() dto: BusinessHourOverrideDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.addHourOverride(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("local-businesses/me/hours/overrides/:id")
  public async removeOverride(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.removeHourOverride(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("local-businesses/:id/hours")
  public async getHours(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.getHours(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Put("local-businesses/:id/hours")
  public async upsertHoursForBusiness(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: { rules: UpsertBusinessHourDto[] }) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.upsertHours(u, body.rules ?? [], id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("local-businesses/:id/hours/overrides")
  public async addOverrideForBusiness(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: BusinessHourOverrideDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.addHourOverride(u, dto, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("local-businesses/:id/hours/overrides/:overrideId")
  public async removeOverrideForBusiness(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Param("overrideId", new ParseUUIDPipe()) overrideId: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.removeHourOverride(u, overrideId, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("local-businesses/:id/inquiries")
  public async createInquiry(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: CreateBusinessInquiryDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.createInquiry(u, id, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("local-businesses/me/inquiries")
  public async myInquiries(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.listMyInquiries(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("local-businesses/:id/inquiries")
  public async businessInquiries(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.listBusinessInquiries(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("local-business-inquiries/:id/status")
  public async updateInquiry(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: UpdateInquiryStatusDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.updateInquiryStatus(u, id, body.status, body.ownerNote); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("local-businesses/:id/members")
  public async members(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.listMembers(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("local-businesses/:id/invitations")
  public async invitations(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.listInvitations(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("local-businesses/:id/invitations")
  public async invite(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: { email: string; role: "MANAGER" | "STAFF"; canManageInquiries?: boolean }) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.inviteMember(u, id, body); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("local-businesses/:id/invitations/:invitationId")
  public async revokeInvitation(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Param("invitationId", new ParseUUIDPipe()) invitationId: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.revokeInvitation(u, id, invitationId); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("local-businesses/:id/members/:memberId/role")
  public async changeRole(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Param("memberId", new ParseUUIDPipe()) memberId: string, @Body() body: { role: "MANAGER" | "STAFF"; canManageInquiries?: boolean }) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.changeMemberRole(u, id, memberId, body.role, body.canManageInquiries); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("local-businesses/:id/members/:memberId")
  public async removeMember(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Param("memberId", new ParseUUIDPipe()) memberId: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.removeMember(u, id, memberId); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("business-invitations/accept")
  public async acceptInvitation(@CurrentUser() user: AuthenticatedUser, @Body() body: { token: string }) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.acceptInvitation(u, body.token); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/local-businesses")
  @Roles(UserRole.ADMIN)
  public async adminList(@CurrentUser() user: AuthenticatedUser, @Query("status") status?: LocalBusinessStatus) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.adminList(u, status); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/local-businesses/:id/approve")
  @Roles(UserRole.ADMIN)
  public async approve(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ModerateBusinessDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.adminModerate(u, id, "approve", body.reason ?? body.note); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/local-businesses/:id/reject")
  @Roles(UserRole.ADMIN)
  public async reject(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ModerateBusinessDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.adminModerate(u, id, "reject", body.reason ?? body.note); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/local-businesses/:id/suspend")
  @Roles(UserRole.ADMIN)
  public async suspend(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: ModerateBusinessDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.svc.adminModerate(u, id, "suspend", body.reason ?? body.note); }
}
