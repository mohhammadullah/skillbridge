import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ChatService } from "./chat.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ListMessagesDto } from "./dto/list-messages.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { SendMessageDto } from "./dto/send-message.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ChatGateway } from "../realtime/chat.gateway";

@ApiTags("conversations")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller("conversations")
export class ChatController {
  public constructor(
    private readonly chatService: ChatService,
    private readonly authService: AuthService,
    private readonly chatGateway: ChatGateway,
  ) {}

  @Get()
  @ApiOperation({ summary: "List my conversations" })
  public async listMine(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.listForUser(u);
  }

  @Post("order/:orderId")
  @ApiOperation({ summary: "Get or create order conversation" })
  public async getOrCreateForOrder(@CurrentUser() user: AuthenticatedUser, @Param("orderId", new ParseUUIDPipe()) orderId: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.getOrCreateForOrder(u, orderId);
  }

  @Post("booking/:bookingId")
  @ApiOperation({ summary: "Get or create booking conversation" })
  public async getOrCreateForBooking(@CurrentUser() user: AuthenticatedUser, @Param("bookingId", new ParseUUIDPipe()) bookingId: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.getOrCreateForBooking(u, bookingId);
  }

  @Get(":id")
  @ApiOperation({ summary: "Get conversation detail" })
  public async getById(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.getByIdForUser(u, id);
  }

  @Get(":id/messages")
  @ApiOperation({ summary: "List conversation messages (cursor pagination)" })
  public async listMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Query() query: ListMessagesDto,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.listMessages(u, id, query.cursor, query.limit ?? 30);
  }

  @Post(":id/messages")
  @ApiOperation({ summary: "Send a message to a conversation" })
  public async sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Body() dto: SendMessageDto,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    const message = await this.chatService.sendMessage(u, id, dto.content);
    this.chatGateway.emitMessageCreated(id, message);
    await this.chatGateway.emitNotificationHintForConversation(id, u.id);
    return message;
  }

  @Patch(":id/read")
  @ApiOperation({ summary: "Mark conversation as read" })
  public async markRead(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    const result = await this.chatService.markRead(u, id);
    this.chatGateway.emitReadState(id, result);
    return result;
  }

  @Patch(":id/mute")
  @ApiOperation({ summary: "Mute conversation" })
  public async mute(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.setMuted(u, id, true);
  }

  @Patch(":id/unmute")
  @ApiOperation({ summary: "Unmute conversation" })
  public async unmute(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.setMuted(u, id, false);
  }
}
