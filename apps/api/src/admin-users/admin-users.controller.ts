import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole, UserStatus } from "@skillbridge/prisma";
import { IsEnum } from "class-validator";
import { ApiProperty } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AdminUsersService } from "./admin-users.service";

export class UpdateUserStatusDto {
  @ApiProperty({ enum: UserStatus })
  @IsEnum(UserStatus)
  public status!: UserStatus;
}

@ApiTags("admin-users")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller("admin/users")
export class AdminUsersController {
  public constructor(
    private readonly adminUsers: AdminUsersService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: "Admin: list users (search, role/status filters)" })
  public async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query("q") q?: string,
    @Query("role") role?: string,
    @Query("status") status?: string,
    @Query("page") page?: string,
    @Query("limit") limit?: string,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.adminUsers.list(u, { q, role, status, page: page ? Number(page) : undefined, limit: limit ? Number(limit) : undefined });
  }

  @Get(":id")
  @ApiOperation({ summary: "Admin: user detail with activity counts" })
  public async detail(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.adminUsers.detail(u, id);
  }

  @Patch(":id/status")
  @ApiOperation({ summary: "Admin: suspend or reactivate a user (audited)" })
  public async setStatus(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: UpdateUserStatusDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.adminUsers.setStatus(u, id, dto.status);
  }
}
