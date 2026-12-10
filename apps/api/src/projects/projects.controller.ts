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
import { ProjectsService } from "./projects.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateProjectDto } from "./dto/create-project.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { UpdateProjectDto } from "./dto/update-project.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateProposalDto } from "./dto/create-proposal.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ListProjectsQueryDto } from "./dto/list-projects-query.dto";

@ApiTags("projects")
@Controller()
export class ProjectsController {
  public constructor(private readonly projects: ProjectsService, private readonly auth: AuthService) {}

  @Get("projects")
  @ApiOperation({ summary: "List public projects" })
  public listPublic(@Query() q: ListProjectsQueryDto) { return this.projects.listPublic(q); }

  @Get("projects/:id")
  @ApiOperation({ summary: "Get public project details" })
  public getPublic(@Param("id", new ParseUUIDPipe()) id: string) { return this.projects.getByIdPublic(id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("projects")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateProjectDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.create(u, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("projects/me/owner")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async mine(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.listMine(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("projects/:id/owner")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async getOwner(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.getByIdForOwner(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Patch("projects/:id")
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async update(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateProjectDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.update(u, id, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("projects/:id/publish") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async publish(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.publish(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("projects/:id/pause") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async pause(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.pause(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("projects/:id/close") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async close(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.close(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("projects/:id/cancel") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async cancel(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.cancel(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("projects/:id/proposals") @Roles(UserRole.FREELANCER, UserRole.ADMIN)
  public async submitProposal(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: CreateProposalDto) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.submitProposal(u, id, dto); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("projects/:id/proposals") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async listProposals(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.listProposalsForProject(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("proposals/me") @Roles(UserRole.FREELANCER, UserRole.ADMIN)
  public async myProposals(@CurrentUser() user: AuthenticatedUser) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.listMyProposals(u); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Get("proposals/:id") @Roles(UserRole.CUSTOMER, UserRole.FREELANCER, UserRole.ADMIN)
  public async getProposal(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.getProposalById(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("proposals/:id/shortlist") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async shortlist(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.shortlistProposal(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("proposals/:id/reject") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async reject(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.rejectProposal(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("proposals/:id/withdraw") @Roles(UserRole.FREELANCER, UserRole.ADMIN)
  public async withdraw(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.withdrawProposal(u, id); }

  @ApiBearerAuth() @UseGuards(JwtAuthGuard, RolesGuard)
  @Post("proposals/:id/accept") @Roles(UserRole.CUSTOMER, UserRole.ADMIN)
  public async accept(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) { const u = await this.auth.getAuthenticatedUser(user.id); return this.projects.acceptProposal(u, id); }
}
