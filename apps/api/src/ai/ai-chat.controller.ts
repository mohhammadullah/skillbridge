import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, Req, Res, UseGuards } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../auth/auth.interfaces";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AuthService } from "../auth/auth.service";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AiChatService } from "./ai-chat.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { CreateAiConversationDto, RenameAiConversationDto, SendAiChatMessageDto } from "./dto/ai-chat.dto";

/**
 * Phase 10 AI chat endpoints. All queries are caller-scoped in AiChatService;
 * the message endpoint streams SSE (`data: {json}` lines) once pre-stream
 * checks pass — pre-stream failures return normal JSON HTTP errors.
 */
@ApiTags("ai")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller("ai/chat")
export class AiChatController {
  public constructor(
    private readonly chat: AiChatService,
    private readonly authService: AuthService,
  ) {}

  @Get("conversations")
  @ApiOperation({ summary: "List the caller's AI conversations" })
  public async list(@CurrentUser() user: AuthenticatedUser, @Query("limit") limit?: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chat.listConversations(u, limit ? Number(limit) : 50);
  }

  @Post("conversations")
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Create an AI conversation" })
  public async create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateAiConversationDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chat.createConversation(u, dto);
  }

  @Delete("conversations")
  @ApiOperation({ summary: "Delete (soft) all of the caller's AI conversations" })
  public async deleteAll(@CurrentUser() user: AuthenticatedUser) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chat.deleteAllMine(u);
  }

  @Get("conversations/:id")
  @ApiOperation({ summary: "Get one of the caller's AI conversations with messages" })
  public async getOne(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chat.getConversation(u, id);
  }

  @Patch("conversations/:id")
  @ApiOperation({ summary: "Rename one of the caller's AI conversations" })
  public async rename(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: RenameAiConversationDto) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chat.renameConversation(u, id, dto);
  }

  @Delete("conversations/:id")
  @ApiOperation({ summary: "Delete (soft) one of the caller's AI conversations" })
  public async remove(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string) {
    const u = await this.authService.getAuthenticatedUser(user.id);
    return this.chat.deleteConversation(u, id);
  }

  @Post("conversations/:id/messages")
  @ApiOperation({ summary: "Send a chat message; streams assistant deltas as SSE" })
  public async send(@CurrentUser() user: AuthenticatedUser, @Param("id", new ParseUUIDPipe()) id: string, @Body() dto: SendAiChatMessageDto, @Req() req: Request, @Res() res: Response): Promise<void> {
    const u = await this.authService.getAuthenticatedUser(user.id);
    let clientGone = false;
    req.on("close", () => {
      clientGone = true;
    });
    const stream = this.chat.streamChat(u, id, dto.content)[Symbol.asyncIterator]();
    // First advance runs all pre-stream checks; failures here are still JSON errors.
    const first = await stream.next();
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    try {
      let current = first;
      while (!current.done && !clientGone) {
        res.write(`data: ${JSON.stringify(current.value)}\n\n`);
        current = await stream.next();
      }
      if (clientGone) {
        // Stop consuming the provider stream promptly on disconnect.
        await stream.return?.();
      }
    } finally {
      res.end();
    }
  }
}
