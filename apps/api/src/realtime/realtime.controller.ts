import { Controller, Post, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { SocketTicketService } from "./socket-ticket.service";

@ApiTags("realtime")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("realtime")
export class RealtimeController {
  public constructor(
    private readonly authService: AuthService,
    private readonly socketTicketService: SocketTicketService,
  ) {}

  @Post("socket-ticket")
  @ApiOperation({ summary: "Issue a short-lived single-use socket ticket (for authenticated BFF bridge)" })
  public async issueSocketTicket(@CurrentUser() user: AuthenticatedUser) {
    await this.authService.getAuthenticatedUser(user.id);
    return this.socketTicketService.issue(user.id);
  }
}
