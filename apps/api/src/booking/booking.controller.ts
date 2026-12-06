import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Public } from "../auth/decorators/public.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { BookingService } from "./booking.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateAvailabilityExceptionDto, UpsertAvailabilityDto } from "./dto/availability.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateBookingDto, ListBookingsQueryDto, ListSlotsQueryDto } from "./dto/booking.dto";

@ApiTags("booking")
@Controller()
export class BookingController {
  public constructor(
    private readonly bookingService: BookingService,
    private readonly authService: AuthService,
  ) {}

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @ApiBearerAuth()
  @Get("availability/me")
  @ApiOperation({ summary: "Get my availability and exceptions (freelancer)" })
  public async getMine(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.getMyAvailability(u);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @ApiBearerAuth()
  @Put("availability/me")
  @ApiOperation({ summary: "Create/update my availability (freelancer)" })
  public async upsertMine(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpsertAvailabilityDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.upsertMyAvailability(u, dto);
  }

  @Public()
  @Get("freelancers/:id/availability")
  @ApiOperation({ summary: "Get freelancer public availability" })
  public async getFreelancerAvailability(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.bookingService.getFreelancerAvailability(id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @ApiBearerAuth()
  @Post("availability/exceptions")
  @ApiOperation({ summary: "Create availability exception (freelancer)" })
  public async createException(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAvailabilityExceptionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.createException(u, dto);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @ApiBearerAuth()
  @Delete("availability/exceptions/:id")
  @ApiOperation({ summary: "Delete availability exception (freelancer)" })
  public async deleteException(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    await this.bookingService.deleteException(u, id);
    return { ok: true };
  }

  @Public()
  @Get("services/:serviceId/available-slots")
  @ApiOperation({ summary: "Get available booking slots for a service" })
  public async getSlots(@Param("serviceId", new ParseUUIDPipe()) serviceId: string, @Query() query: ListSlotsQueryDto) {
    return this.bookingService.getAvailableSlots(serviceId, query.date, query.timezone);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.CUSTOMER)
  @ApiBearerAuth()
  @Post("bookings")
  @ApiOperation({ summary: "Create a booking request (customer)" })
  public async createBooking(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateBookingDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.createBooking(u, dto);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get("bookings/me")
  @ApiOperation({ summary: "List my bookings" })
  public async listMine(@CurrentUser() user: AuthenticatedUser, @Query() query: ListBookingsQueryDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.listMyBookings(u, query);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Get("bookings/:id")
  @ApiOperation({ summary: "Get booking detail" })
  public async getOne(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.getBooking(u, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @ApiBearerAuth()
  @Patch("bookings/:id/accept")
  @ApiOperation({ summary: "Accept booking (freelancer)" })
  public async accept(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.acceptBooking(u, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @ApiBearerAuth()
  @Patch("bookings/:id/reject")
  @ApiOperation({ summary: "Reject booking (freelancer)" })
  public async reject(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.rejectBooking(u, id);
  }

  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @Patch("bookings/:id/cancel")
  @ApiOperation({ summary: "Cancel booking (customer or freelancer party)" })
  public async cancel(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.cancelBooking(u, id);
  }

  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(UserRole.FREELANCER)
  @ApiBearerAuth()
  @Patch("bookings/:id/complete")
  @ApiOperation({ summary: "Complete booking (freelancer)" })
  public async complete(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.bookingService.completeBooking(u, id);
  }
}
