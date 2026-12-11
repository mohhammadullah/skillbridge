import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { AppointmentMode, AppointmentServiceStatus, UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Public } from "../auth/decorators/public.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AppointmentsService } from "./appointments.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AvailabilityOverrideDto, BlockedPeriodDto, BookAppointmentDto, CancelAppointmentDto, CreateAppointmentServiceDto, RegisterAppointmentProviderDto, RescheduleAppointmentDto, UpdateAppointmentServiceDto, UpsertAvailabilityRuleDto } from "./dto/appointment.dto";

@ApiTags("appointments")
@Controller()
export class AppointmentsController {
  public constructor(private readonly appointments: AppointmentsService, private readonly auth: AuthService) {}

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER, UserRole.ADMIN)
  @Post("appointment-providers/register")
  public async register(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegisterAppointmentProviderDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.registerProvider(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("appointment-providers/me")
  public async me(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.getMyProvider(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("appointment-providers/me")
  public async updateMe(@CurrentUser() user: AuthenticatedUser, @Body() dto: RegisterAppointmentProviderDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.updateMyProvider(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointment-services")
  public async createService(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAppointmentServiceDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.createService(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("appointment-services/me")
  public async myServices(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.listMyServices(u); }

  @Public() @Get("appointment-services")
  public listServices(@Query("q") q?: string, @Query("category") category?: string, @Query("mode") mode?: string, @Query("city") city?: string, @Query("district") district?: string, @Query("page") page?: string, @Query("limit") limit?: string) { const safeMode = mode && Object.values(AppointmentMode).includes(mode as AppointmentMode) ? (mode as AppointmentMode) : undefined; return this.appointments.listPublic({ q, category, mode: safeMode, city, district, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined }); }

  @Public() @Get("appointment-services/:id")
  public getService(@Param("id", new ParseUUIDPipe()) id: string) { return this.appointments.getPublic(id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("appointment-services/:id")
  public async updateService(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateAppointmentServiceDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.updateService(u, id, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointment-services/:id/activate")
  public async activate(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.setServiceStatus(u, id, AppointmentServiceStatus.ACTIVE); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointment-services/:id/deactivate")
  public async deactivate(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.setServiceStatus(u, id, AppointmentServiceStatus.INACTIVE); }

  @Public() @Get("appointment-services/:id/availability")
  @ApiOperation({ summary: "Get available slots for a service on a date (YYYY-MM-DD)" })
  public getSlots(@Param("id", new ParseUUIDPipe()) id: string, @Query("date") date: string) { return this.appointments.getAvailableSlots(id, date); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("appointment-providers/me/availability")
  public async getAvailability(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.getMyAvailability(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Put("appointment-providers/me/availability")
  public async putAvailability(@CurrentUser() user: AuthenticatedUser, @Body() body: { rules: UpsertAvailabilityRuleDto[] }) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.upsertAvailability(u, body.rules ?? []); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointment-providers/me/availability/overrides")
  public async addOverride(@CurrentUser() user: AuthenticatedUser, @Body() dto: AvailabilityOverrideDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.addOverride(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("appointment-providers/me/availability/overrides/:id")
  public async removeOverride(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.removeOverride(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointment-providers/me/blocked-periods")
  public async addBlocked(@CurrentUser() user: AuthenticatedUser, @Body() dto: BlockedPeriodDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.addBlockedPeriod(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Delete("appointment-providers/me/blocked-periods/:id")
  public async removeBlocked(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.removeBlockedPeriod(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments")
  public async book(@CurrentUser() user: AuthenticatedUser, @Body() dto: BookAppointmentDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.book(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("appointments/me")
  public async myAppointments(@CurrentUser() user: AuthenticatedUser, @Query("role") role?: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.listMyAppointments(u, role === "provider" ? "provider" : "customer"); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("appointment-providers/me/appointments")
  public async providerAppointments(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.listMyAppointments(u, "provider"); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("appointments/:id")
  public async getAppointment(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.getAppointment(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:id/confirm") public async confirm(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.confirm(u, id); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:id/reject") public async reject(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: CancelAppointmentDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.reject(u, id, body.reason); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:id/cancel") public async cancel(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: CancelAppointmentDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.cancel(u, id, body.reason); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:id/reschedule") public async reschedule(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() body: RescheduleAppointmentDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.reschedule(u, id, body.startAt, body.note); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:id/reschedule/accept") public async acceptReschedule(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.acceptReschedule(u, id); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:id/complete") public async complete(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.complete(u, id); }
  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:id/no-show") public async noShow(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.appointments.noShow(u, id); }
}
