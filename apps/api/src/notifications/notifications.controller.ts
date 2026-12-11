import { Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Put, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ListNotificationsDto } from "./dto/list-notifications.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { UpdateNotificationPreferencesDto } from "./dto/update-preferences.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "./notifications.service";

@ApiTags("notifications")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("notifications")
export class NotificationsController {
  public constructor(
    private readonly notificationsService: NotificationsService,
    private readonly authService: AuthService,
  ) {}

  @Get()
  @ApiOperation({ summary: "List my notifications" })
  public async list(@CurrentUser() user: AuthenticatedUser, @Query() query: ListNotificationsDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.notificationsService.listForUser(u, query.cursor, query.limit ?? 20);
  }

  @Get("preferences")
  @ApiOperation({ summary: "Get my notification (email) preferences" })
  public async getPreferences(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.notificationsService.getPreferences(u);
  }

  @Put("preferences")
  @ApiOperation({ summary: "Update my notification (email) preferences" })
  public async updatePreferences(@CurrentUser() user: AuthenticatedUser, @Body() dto: UpdateNotificationPreferencesDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.notificationsService.upsertPreferences(u, dto);
  }

  @Get("unread-count")
  @ApiOperation({ summary: "Get unread notification count" })
  public async unreadCount(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.notificationsService.unreadCount(u);
  }

  @Patch("read-all")
  @ApiOperation({ summary: "Mark all notifications as read" })
  public async markAllRead(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.notificationsService.markAllRead(u);
  }

  @Patch(":id/read")
  @ApiOperation({ summary: "Mark a notification as read" })
  public async markRead(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.notificationsService.markRead(u, id);
  }

  @Delete(":id")
  @ApiOperation({ summary: "Delete a notification" })
  public async delete(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.notificationsService.delete(u, id);
  }
}
