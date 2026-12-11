import { BadRequestException, Body, Catch, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query, Res, UploadedFile, UseFilters, UseGuards, UseInterceptors, type ExceptionFilter } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Response } from "express";
import { memoryStorage, MulterError } from "multer";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ChatService, sanitizeAttachmentFileName } from "./chat.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ListMessagesDto } from "./dto/list-messages.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { SendMessageDto } from "./dto/send-message.dto";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ChatGateway } from "../realtime/chat.gateway";
import { MAX_ATTACHMENT_BYTES } from "../storage/attachment-sniff";

type UploadedAttachmentFile = { buffer: Buffer; originalname: string; mimetype: string; size: number };

@Catch(MulterError)
export class ChatUploadExceptionFilter implements ExceptionFilter {
  public catch(exception: MulterError) {
    if (exception.code === "LIMIT_FILE_SIZE") {
      throw new BadRequestException(`Attachment exceeds the ${MAX_ATTACHMENT_BYTES / (1024 * 1024)} MB limit`);
    }
    if (exception.code === "LIMIT_UNEXPECTED_FILE") {
      throw new BadRequestException("Unexpected file field; send the attachment as form field 'file'");
    }
    throw new BadRequestException("Invalid file upload");
  }
}

@ApiTags("conversations")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@UseFilters(ChatUploadExceptionFilter)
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

  @Post("appointment/:appointmentBookingId")
  @ApiOperation({ summary: "Get or create appointment conversation" })
  public async getOrCreateForAppointment(@CurrentUser() user: AuthenticatedUser, @Param("appointmentBookingId", new ParseUUIDPipe()) appointmentBookingId: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chatService.getOrCreateForAppointment(u, appointmentBookingId);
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

  @Post(":id/attachments")
  @ApiOperation({ summary: "Upload a chat attachment (JPEG/PNG/WebP/PDF, participants only)" })
  @UseInterceptors(FileInterceptor("file", { storage: memoryStorage(), limits: { fileSize: MAX_ATTACHMENT_BYTES } }))
  public async uploadAttachment(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @UploadedFile() file?: UploadedAttachmentFile,
    @Body("caption") caption?: string,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    if (!file?.buffer || file.buffer.length === 0) throw new BadRequestException("A file is required");
    const message = await this.chatService.uploadAttachmentMessage(u, id, { buffer: file.buffer, originalname: file.originalname || "attachment" }, caption);
    this.chatGateway.emitMessageCreated(id, message);
    await this.chatGateway.emitNotificationHintForConversation(id, u.id);
    return message;
  }

  @Get(":id/attachments/:attachmentId/download")
  @ApiOperation({ summary: "Download a chat attachment (participants only; streams bytes, never an object URL)" })
  public async downloadAttachment(
    @CurrentUser() user: AuthenticatedUser,
    @Param("id", new ParseUUIDPipe()) id: string,
    @Param("attachmentId", new ParseUUIDPipe()) attachmentId: string,
    @Res() res: Response,
  ) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    const { buffer, mimeType, fileName } = await this.chatService.getAttachmentDownload(u, id, attachmentId);
    res.setHeader("Content-Type", mimeType);
    res.setHeader("Content-Disposition", `attachment; filename="${sanitizeAttachmentFileName(fileName).replace(/"/g, "")}"`);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Length", String(buffer.byteLength));
    res.send(buffer);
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
