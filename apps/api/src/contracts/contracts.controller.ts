import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, UseGuards } from "@nestjs/common";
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
import { ContractsService } from "./contracts.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateContractDto } from "./dto/create-contract.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { UpdateContractDto } from "./dto/update-contract.dto";

@ApiTags("contracts")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("contracts")
export class ContractsController {
  public constructor(
    private readonly contractsService: ContractsService,
    private readonly authService: AuthService,
  ) {}

  @Post()
  @Roles(UserRole.FREELANCER)
  @ApiOperation({ summary: "Create a contract draft from an accepted booking (freelancer)" })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateContractDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.create(u, dto);
  }

  @Get("me")
  @ApiOperation({ summary: "List my contracts" })
  public async listMine(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.listMine(u);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get contract detail" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.getById(u, id);
  }

  @Patch(":id")
  @Roles(UserRole.FREELANCER)
  @ApiOperation({ summary: "Update a draft contract (creator only)" })
  public async update(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateContractDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.update(u, id, dto);
  }

  @Patch(":id/send")
  @Roles(UserRole.FREELANCER)
  @ApiOperation({ summary: "Send contract for acceptance" })
  public async send(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.send(u, id);
  }

  @Patch(":id/accept")
  @Roles(UserRole.CUSTOMER, UserRole.FREELANCER)
  @ApiOperation({ summary: "Accept contract terms" })
  public async accept(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.accept(u, id);
  }

  @Patch(":id/reject")
  @Roles(UserRole.CUSTOMER, UserRole.FREELANCER)
  @ApiOperation({ summary: "Reject pending contract" })
  public async reject(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.reject(u, id);
  }

  @Patch(":id/cancel")
  @Roles(UserRole.CUSTOMER, UserRole.FREELANCER)
  @ApiOperation({ summary: "Cancel draft/pending contract" })
  public async cancel(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.contractsService.cancel(u, id);
  }
}
