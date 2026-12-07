import { Body, Controller, Get, Headers, Param, ParseUUIDPipe, Post, Req, UseGuards } from "@nestjs/common";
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
import { CreateRefundDto } from "./dto/create-refund.dto";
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
  @Get("admin/summary")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin financial summary" })
  public async adminSummary(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.paymentsService.getAdminSummary(u);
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
}
