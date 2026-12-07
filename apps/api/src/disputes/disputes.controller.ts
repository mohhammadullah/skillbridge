import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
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
import { CreateDisputeDto } from "./dto/create-dispute.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { DisputeMessageDto } from "./dto/dispute-message.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { UpdateDisputeStatusDto } from "./dto/update-dispute-status.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { DisputesService } from "./disputes.service";

@ApiTags("disputes")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("disputes")
export class DisputesController {
  public constructor(private readonly disputesService: DisputesService, private readonly authService: AuthService) {}

  @Post()
  @ApiOperation({ summary: "Open a dispute for an eligible order (participant only)" })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateDisputeDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.disputesService.create(u, dto);
  }

  @Get("me")
  @ApiOperation({ summary: "List my disputes" })
  public async listMine(@CurrentUser() user: AuthenticatedUser, @Query("page") page?: string, @Query("limit") limit?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.disputesService.listMine(u, page ? Number(page) : 1, limit ? Number(limit) : 20);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get dispute detail (participant/admin)" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.disputesService.getById(u, id);
  }

  @Post(":id/messages")
  @ApiOperation({ summary: "Add dispute message (participant/admin)" })
  public async addMessage(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: DisputeMessageDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.disputesService.addMessage(u, id, dto.message);
  }

  @Patch(":id/status")
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: "Admin update dispute status" })
  public async updateStatus(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateDisputeStatusDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.disputesService.adminUpdateStatus(u, id, dto.status, dto.resolutionNote);
  }
}
