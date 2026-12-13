import { Body, Controller, ForbiddenException, Get, Headers, Param, ParseUUIDPipe, Post, Query, Req, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { Request } from "express";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateChargebackDto } from "./dto/create-chargeback.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ResolveChargebackDto } from "./dto/resolve-chargeback.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateRefundDto } from "./dto/create-refund.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CompleteRefundDto } from "./dto/complete-refund.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { InitiatePaymentDto } from "./dto/initiate-payment.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PaymentsService } from "./payments.service";

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

@ApiTags("payments")
@Controller("payments")
export class PaymentsController {
  public constructor(
    private readonly paymentsService: PaymentsService,
    private readonly authService: AuthService,
  ) {}

  @Get("provider-status")
  @ApiOperation({ summary: "Get payment provider configuration status (no secrets)" })
  public getProviderStatus() {
    return this.paymentsService.getProviderStatus();
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("orders/:orderId/initiate")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  @ApiOperation({ summary: "Initiate payment for an eligible order (customer)" })
  public async initiate(
    @CurrentUser() user: AuthenticatedUser,
    @Param("orderId", new ParseUUIDPipe()) orderId: string,
    @Body() dto: InitiatePaymentDto,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.initiateOrderPayment(u, orderId, dto.description);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("product-orders/:productOrderId/initiate")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  @ApiOperation({ summary: "Initiate payment for an eligible product order (customer)" })
  public async initiateProductOrder(
    @CurrentUser() user: AuthenticatedUser,
    @Param("productOrderId", new ParseUUIDPipe()) productOrderId: string,
    @Body() dto: InitiatePaymentDto,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.initiateProductOrderPayment(u, productOrderId, dto.description);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("appointments/:appointmentBookingId/initiate")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  @ApiOperation({ summary: "Initiate payment for an eligible appointment booking (customer)" })
  public async initiateAppointment(
    @CurrentUser() user: AuthenticatedUser,
    @Param("appointmentBookingId", new ParseUUIDPipe()) appointmentBookingId: string,
    @Body() dto: InitiatePaymentDto,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.initiateAppointmentPayment(u, appointmentBookingId, dto.description);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("bookings/:bookingId/initiate")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  @ApiOperation({ summary: "Initiate payment for a completed service booking (customer)" })
  public async initiateBooking(
    @CurrentUser() user: AuthenticatedUser,
    @Param("bookingId", new ParseUUIDPipe()) bookingId: string,
    @Body() dto: InitiatePaymentDto,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.initiateBookingPayment(u, bookingId, dto.description, dto.returnBaseUrl);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("me")
  @ApiOperation({ summary: "List my payments" })
  public async listMine(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.listMine(u);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("earnings/me")
  @Roles(UserRole.FREELANCER, UserRole.ADMIN)
  @ApiOperation({ summary: "Get freelancer earnings summary" })
  public async earnings(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getEarningsSummary(u);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("seller-earnings/me")
  @ApiOperation({ summary: "Get seller earnings history" })
  public async sellerEarnings(@CurrentUser() user: AuthenticatedUser, @Query("page") page = "1", @Query("pageSize") pageSize = "20") {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getSellerEarnings(u, Number(page), Number(pageSize));
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("provider-earnings/me")
  @ApiOperation({ summary: "Get appointment provider earnings history" })
  public async providerEarnings(@CurrentUser() user: AuthenticatedUser, @Query("page") page = "1", @Query("pageSize") pageSize = "20") {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getProviderEarnings(u, Number(page), Number(pageSize));
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/payments")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: list payments" })
  public async adminPayments(@CurrentUser() user: AuthenticatedUser, @Query("status") status?: string, @Query("source") source?: string, @Query("provider") provider?: string, @Query("search") search?: string, @Query("from") from?: string, @Query("to") to?: string, @Query("page") page = "1", @Query("pageSize") pageSize = "20") {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.adminListPayments(u, { status, source, provider, search, from, to, page: Number(page), pageSize: Number(pageSize) });
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/expire-stale")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Expire pending checkouts older than 30 minutes (idempotent sweep; invoke operationally via external scheduler)" })
  public async expireStale(@CurrentUser() user: AuthenticatedUser, @Body() body: { limit?: number }) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    if (u.role !== UserRole.ADMIN) throw new ForbiddenException("Admin access required");
    return this.paymentsService.expireStalePayments(body?.limit ?? 100);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/summary")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin financial summary" })
  public async adminSummary(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getAdminSummary(u);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/analytics")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin financial analytics (daily real/test series, payout aging, stuck processing)" })
  public async adminAnalytics(@CurrentUser() user: AuthenticatedUser, @Query("days") days?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getAdminAnalytics(u, days ? Number(days) : 30);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get(":id/invoice")
  @Roles(UserRole.CUSTOMER, UserRole.FREELANCER, UserRole.ADMIN)
  @ApiOperation({ summary: "Invoice data for a captured payment (parties or admin; test payments flagged)" })
  public async getInvoice(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getInvoice(u, id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get(":id")
  @ApiOperation({ summary: "Get payment detail" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getById(u, id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post(":id/refunds")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  @ApiOperation({ summary: "Request refund for a successful payment" })
  public async requestRefund(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: CreateRefundDto,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.requestRefund(u, id, dto.amountCents, dto.reason);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("refunds/me")
  @ApiOperation({ summary: "List my refunds" })
  public async myRefunds(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.listMyRefunds(u);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/refunds")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: list refunds" })
  public async adminRefunds(@CurrentUser() user: AuthenticatedUser, @Query("status") status?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.adminListRefunds(u, status);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/refunds/:id")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: refund detail" })
  public async adminRefund(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.adminGetRefund(u, id);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/refunds/:id/reject")
  @Roles(UserRole.ADMIN)
  public async rejectRefund(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: CompleteRefundDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.adminRejectRefund(u, id, dto.reason);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/chargebacks")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: record a provider chargeback against a succeeded payment" })
  public async createChargeback(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateChargebackDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.createChargeback(u, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("admin/chargebacks")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: list chargebacks" })
  public async adminChargebacks(@CurrentUser() user: AuthenticatedUser, @Query("status") status?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.listAdminChargebacks(u, status);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/chargebacks/:id/resolve")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin: resolve a chargeback (payee won / payee lost / duplicate / invalid / under review)" })
  public async resolveChargeback(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: ResolveChargebackDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.resolveChargeback(u, id, dto);
  }

  @ApiBearerAuth()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("admin/refunds/:id/complete-manual")
  @Roles(UserRole.ADMIN)
  public async completeRefund(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: CompleteRefundDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.adminCompleteManualRefund(u, id, dto);
  }

  @Post("webhooks/:provider")
  @ApiOperation({ summary: "Payment provider webhook (signature verified, idempotent)" })
  public async webhook(
    @Param("provider") provider: string,
    @Req() req: RawBodyRequest,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() body: unknown,
  ) {
    const rawBody = req.rawBody ? req.rawBody.toString("utf8") : JSON.stringify(body ?? {});
    return this.paymentsService.handleWebhook(provider, rawBody, headers, body);
  }

  @Post("sslcommerz/success")
  @ApiOperation({ summary: "SSLCommerz browser success callback (NOT authoritative). Payment is finalized only after server-side validation/IPN." })
  public async sslSuccess(@Body() body: unknown) {
    // Do NOT mark paid here. Browser redirect is untrusted.
    return this.paymentsService.handleBrowserCallback("sslcommerz", "success", body);
  }

  @Post("sslcommerz/fail")
  @ApiOperation({ summary: "SSLCommerz browser fail callback (NOT authoritative)." })
  public async sslFail(@Body() body: unknown) {
    return this.paymentsService.handleBrowserCallback("sslcommerz", "fail", body);
  }

  @Post("sslcommerz/cancel")
  @ApiOperation({ summary: "SSLCommerz browser cancel callback (NOT authoritative)." })
  public async sslCancel(@Body() body: unknown) {
    return this.paymentsService.handleBrowserCallback("sslcommerz", "cancel", body);
  }
}
