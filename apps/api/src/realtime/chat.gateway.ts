import { Logger } from "@nestjs/common";
import {
  ConnectedSocket,
  MessageBody,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import type { OnGatewayConnection, OnGatewayDisconnect } from "@nestjs/websockets";
import type { Server, Socket } from "socket.io";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ChatService } from "../chat/chat.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { SocketTicketService } from "./socket-ticket.service";

interface AuthedSocket extends Socket {
  data: { userId?: string };
}

@WebSocketGateway({
  cors: { origin: (process.env.CORS_ORIGIN ?? "http://localhost:3000").split(",").map((s) => s.trim()), credentials: true },
})
export class ChatGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer()
  public server!: Server;

  private readonly logger = new Logger(ChatGateway.name);
  private readonly typingLastSeen = new Map<string, number>();

  public constructor(
    private readonly socketTicketService: SocketTicketService,
    private readonly chatService: ChatService,
  ) {}

  public async handleConnection(client: AuthedSocket): Promise<void> {
    try {
      const ticket = this.extractTicket(client);
      const { userId } = await this.socketTicketService.consume(ticket);
      client.data.userId = userId;
      await client.join(this.userRoom(userId));
      client.emit("connection:ready", { userId });
    } catch {
      client.emit("connection:error", { message: "Unauthorized" });
      client.disconnect(true);
    }
  }

  public handleDisconnect(client: AuthedSocket): void {
    // no-op; rooms cleaned up by socket.io
    if (client.data.userId) {
      this.logger.debug(`Socket disconnected for user ${client.data.userId}`);
    }
  }

  @SubscribeMessage("conversation:join")
  public async handleJoin(@ConnectedSocket() client: AuthedSocket, @MessageBody() payload: { conversationId?: string }) {
    const userId = this.requireUser(client);
    const conversationId = this.requireConversationId(payload?.conversationId);
    await this.chatService.assertCanAccessConversation(userId, conversationId);
    await client.join(this.conversationRoom(conversationId));
    return { ok: true, conversationId };
  }

  @SubscribeMessage("conversation:leave")
  public async handleLeave(@ConnectedSocket() client: AuthedSocket, @MessageBody() payload: { conversationId?: string }) {
    this.requireUser(client);
    const conversationId = this.requireConversationId(payload?.conversationId);
    await client.leave(this.conversationRoom(conversationId));
    return { ok: true, conversationId };
  }

  @SubscribeMessage("message:send")
  public async handleMessageSend(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() payload: { conversationId?: string; content?: string; clientMessageId?: string },
  ) {
    const userId = this.requireUser(client);
    const conversationId = this.requireConversationId(payload?.conversationId);
    const content = typeof payload?.content === "string" ? payload.content : "";
    const message = await this.chatService.sendMessage({ id: userId, name: null }, conversationId, content);
    this.emitMessageCreated(conversationId, { ...message, clientMessageId: payload?.clientMessageId ?? null });
    return { ok: true, message };
  }

  @SubscribeMessage("conversation:read")
  public async handleRead(@ConnectedSocket() client: AuthedSocket, @MessageBody() payload: { conversationId?: string }) {
    const userId = this.requireUser(client);
    const conversationId = this.requireConversationId(payload?.conversationId);
    const result = await this.chatService.markRead({ id: userId }, conversationId);
    this.emitReadState(conversationId, result);
    return { ok: true, ...result };
  }

  @SubscribeMessage("typing")
  public async handleTyping(
    @ConnectedSocket() client: AuthedSocket,
    @MessageBody() payload: { conversationId?: string; isTyping?: boolean },
  ) {
    const userId = this.requireUser(client);
    const conversationId = this.requireConversationId(payload?.conversationId);
    await this.chatService.assertCanAccessConversation(userId, conversationId);

    const key = `${userId}:${conversationId}`;
    const now = Date.now();
    const last = this.typingLastSeen.get(key) ?? 0;
    if (now - last < 750) return { ok: true, throttled: true };
    this.typingLastSeen.set(key, now);

    client.to(this.conversationRoom(conversationId)).emit("typing", {
      conversationId,
      userId,
      isTyping: Boolean(payload?.isTyping),
      at: new Date(now).toISOString(),
    });
    return { ok: true };
  }

  public emitMessageCreated(conversationId: string, message: unknown): void {
    this.server?.to(this.conversationRoom(conversationId)).emit("message:created", { conversationId, message });
  }

  public emitReadState(conversationId: string, state: unknown): void {
    this.server?.to(this.conversationRoom(conversationId)).emit("conversation:read", state);
  }

  public emitNotificationCreated(recipientId: string, notification: unknown): void {
    this.server?.to(this.userRoom(recipientId)).emit("notification:created", notification);
  }

  public emitNotificationCount(recipientId: string, count: number): void {
    this.server?.to(this.userRoom(recipientId)).emit("notification:count", { count });
  }

  public async emitNotificationHintForConversation(conversationId: string, actorUserId: string): Promise<void> {
    // Lightweight hint; clients refetch notifications/count via REST/BFF.
    const conversation = await this.chatService.getConversationParticipants(conversationId);
    for (const p of conversation.participants) {
      if (p.userId !== actorUserId) {
        this.server?.to(this.userRoom(p.userId)).emit("notification:created", { conversationId, type: "NEW_MESSAGE" });
      }
    }
  }

  private requireUser(client: AuthedSocket): string {
    const userId = client.data.userId;
    if (!userId) {
      throw new Error("Unauthorized");
    }
    return userId;
  }

  private requireConversationId(value: unknown): string {
    if (typeof value !== "string" || !/^[0-9a-f-]{36}$/i.test(value)) {
      throw new Error("Invalid conversationId");
    }
    return value;
  }

  private extractTicket(client: AuthedSocket): string {
    const auth = client.handshake.auth as Record<string, unknown> | undefined;
    const ticket = auth?.ticket;
    if (typeof ticket !== "string") return "";
    return ticket;
  }

  private conversationRoom(conversationId: string): string {
    return `conversation:${conversationId}`;
  }

  private userRoom(userId: string): string {
    return `user:${userId}`;
  }
}
