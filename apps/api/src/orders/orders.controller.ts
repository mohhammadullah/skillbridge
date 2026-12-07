import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, UseGuards } from "@nestjs/common";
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
import { OrderActionDto } from "./dto/order-action.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { OrdersService } from "./orders.service";

@ApiTags("orders")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("orders")
export class OrdersController {
  public constructor(
    private readonly ordersService: OrdersService,
    private readonly authService: AuthService,
  ) {}

  @Get("me")
  @ApiOperation({ summary: "List my orders" })
  public async listMine(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.listMine(u);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get order detail" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.getById(u, id);
  }

  @Get(":id/activities")
  @ApiOperation({ summary: "Get order activity timeline" })
  public async getActivities(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.getActivities(u, id);
  }

  @Patch(":id/start")
  @Roles(UserRole.FREELANCER)
  @ApiOperation({ summary: "Start order work (freelancer)" })
  public async start(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.start(u, id);
  }

  @Patch(":id/submit")
  @Roles(UserRole.FREELANCER)
  @ApiOperation({ summary: "Submit order work (freelancer)" })
  public async submit(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: OrderActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.submit(u, id, dto.message);
  }

  @Patch(":id/request-revision")
  @Roles(UserRole.CUSTOMER)
  @ApiOperation({ summary: "Request revision (customer)" })
  public async requestRevision(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: OrderActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.requestRevision(u, id, dto.message);
  }

  @Patch(":id/complete")
  @Roles(UserRole.CUSTOMER)
  @ApiOperation({ summary: "Complete order (customer)" })
  public async complete(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.complete(u, id);
  }

  @Patch(":id/cancel")
  @Roles(UserRole.CUSTOMER, UserRole.FREELANCER)
  @ApiOperation({ summary: "Cancel order" })
  public async cancel(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: OrderActionDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.ordersService.cancel(u, id, dto.message);
  }
}
