import { Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ListServicesQueryDto } from "./dto/list-services-query.dto";
 
import { PaginatedServicesResponseDto, ServiceResponseDto } from "./dto/service-response.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MarketplaceService } from "./marketplace.service";
import { toServiceResponseDto } from "./marketplace.mapper";

@ApiTags("admin")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller("admin/services")
export class AdminServicesController {
  public constructor(
    private readonly marketplaceService: MarketplaceService,
    private readonly authService: AuthService,
  ) {}

  @Get("pending")
  @ApiOperation({ summary: "List services pending moderation (admin only)" })
  @ApiOkResponse({ type: PaginatedServicesResponseDto })
  public async listPending(@Query() query: ListServicesQueryDto): Promise<PaginatedServicesResponseDto> {
    const result = await this.marketplaceService.listPendingAdminServices(query);
    return { items: result.items.map((s) => toServiceResponseDto(s)), meta: result.meta };
  }

  @Patch(":id/approve")
  @ApiOperation({ summary: "Approve a service (admin only)" })
  @ApiOkResponse({ type: ServiceResponseDto })
  public async approve(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string): Promise<ServiceResponseDto> {
    const actor = await this.authService.getAuthenticatedUser(user.id);
    const service = await this.marketplaceService.approveService(actor, id);
    return toServiceResponseDto(service);
  }

  @Patch(":id/reject")
  @ApiOperation({ summary: "Reject a service (admin only)" })
  @ApiOkResponse({ type: ServiceResponseDto })
  public async reject(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string): Promise<ServiceResponseDto> {
    const actor = await this.authService.getAuthenticatedUser(user.id);
    const service = await this.marketplaceService.rejectService(actor, id);
    return toServiceResponseDto(service);
  }

}
