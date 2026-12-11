import { Controller, Get, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import { UserRole } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MailService } from "./mail.service";

@ApiTags("admin-mail")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@Controller("admin/mail")
export class MailController {
  public constructor(
    private readonly mail: MailService,
    private readonly authService: AuthService,
  ) {}

  @Get("captures")
  @ApiOperation({ summary: "Admin: list captured (non-sent) email deliveries for staging verification" })
  public async captures(@CurrentUser() user: AuthenticatedUser, @Query("limit") limit?: string) {
    await this.authService.getAuthenticatedUser(user.id);
    return this.mail.listCaptured(limit ? Number(limit) : 20);
  }
}
