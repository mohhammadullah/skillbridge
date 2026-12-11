import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { ConversationType, MessageType, NotificationType, Prisma } from "@skillbridge/prisma";
import type { User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { NotificationsService } from "../notifications/notifications.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { StorageService } from "../storage/storage.service";

const participantSelect = {
  id: true,
  userId: true,
  joinedAt: true,
  lastReadAt: true,
  mutedAt: true,
  user: { select: { id: true, name: true, role: true } },
} satisfies Prisma.ConversationParticipantSelect;

const messageSelect = {
  id: true,
  conversationId: true,
  senderId: true,
  content: true,
  messageType: true,
  createdAt: true,
  editedAt: true,
  deletedAt: true,
  sender: { select: { id: true, name: true, role: true } },
  // storageKey is deliberately never selected/exposed to clients.
  attachments: { select: { id: true, fileName: true, mimeType: true, sizeBytes: true, createdAt: true } },
} satisfies Prisma.MessageSelect;

const conversationSelect = {
  id: true,
  type: true,
  orderId: true,
  bookingId: true,
  appointmentBookingId: true,
  createdAt: true,
  updatedAt: true,
  lastMessageAt: true,
  participants: { select: participantSelect },
  order: { select: { id: true, orderNumber: true, status: true, customerId: true, freelancerId: true } },
  booking: { select: { id: true, status: true, customerId: true, freelancerId: true, serviceId: true } },
  appointmentBooking: { select: { id: true, bookingNumber: true, status: true, customerId: true, providerUserId: true, service: { select: { id: true, title: true } } } },
} satisfies Prisma.ConversationSelect;

export type ConversationSourceKind = "ORDER" | "BOOKING" | "APPOINTMENT";

export function sanitizeAttachmentFileName(name: string): string {
  const base = (name || "attachment").split(/[\\/]/).pop() || "attachment";
  const cleaned = base.replace(/[^A-Za-z0-9._-]+/g, "_").replace(/^\.+/, "").slice(0, 120);
  return cleaned || "attachment";
}

export type MessageDto = Prisma.MessageGetPayload<{ select: typeof messageSelect }>;
export type ConversationDto = Prisma.ConversationGetPayload<{ select: typeof conversationSelect }>;

@Injectable()
export class ChatService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly notificationsService: NotificationsService,
    private readonly storage: StorageService,
  ) {}

  public async listForUser(user: Pick<User, "id">) {
    const conversations = await this.prisma.conversation.findMany({
      where: { participants: { some: { userId: user.id } } },
      orderBy: [{ lastMessageAt: "desc" }, { createdAt: "desc" }],
      select: conversationSelect,
    });

    const results = await Promise.all(conversations.map(async (c) => {
      const [lastMessage, unreadCount] = await Promise.all([
        this.prisma.message.findFirst({
          where: { conversationId: c.id, deletedAt: null },
          orderBy: { createdAt: "desc" },
          select: messageSelect,
        }),
        this.countUnread(c.id, user.id),
      ]);
      return { ...c, sourceKind: c.type as ConversationSourceKind, lastMessage, unreadCount };
    }));
    return results;
  }

  public async getByIdForUser(user: Pick<User, "id">, conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({ where: { id: conversationId }, select: conversationSelect });
    if (!conversation) throw new NotFoundException("Conversation not found");
    this.assertParticipant(conversation, user.id);
    const unreadCount = await this.countUnread(conversationId, user.id);
    return { ...conversation, sourceKind: conversation.type as ConversationSourceKind, unreadCount };
  }

  public async getOrCreateForOrder(user: Pick<User, "id">, orderId: string) {
    return this.prisma.$transaction(async (tx) => {
      const order = await tx.order.findUnique({ where: { id: orderId }, select: { id: true, customerId: true, freelancerId: true, status: true, orderNumber: true } });
      if (!order) throw new NotFoundException("Order not found");
      if (order.customerId !== user.id && order.freelancerId !== user.id) {
        throw new ForbiddenException("You do not have access to this order");
      }

      const existing = await tx.conversation.findUnique({ where: { orderId: order.id }, select: { id: true } });
      if (existing) {
        return this.getByIdForUserTx(tx, user, existing.id);
      }

      try {
        const created = await tx.conversation.create({
          data: {
            type: ConversationType.ORDER,
            orderId: order.id,
            lastMessageAt: null,
            participants: {
              create: [{ userId: order.customerId }, { userId: order.freelancerId }],
            },
          },
          select: { id: true },
        });
        return this.getByIdForUserTx(tx, user, created.id);
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.conversation.findUnique({ where: { orderId: order.id }, select: { id: true } });
          if (raced) return this.getByIdForUserTx(tx, user, raced.id);
        }
        throw error;
      }
    });
  }

  public async getOrCreateForBooking(user: Pick<User, "id">, bookingId: string) {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.booking.findUnique({ where: { id: bookingId }, select: { id: true, customerId: true, freelancerId: true, status: true } });
      if (!booking) throw new NotFoundException("Booking not found");
      if (booking.customerId !== user.id && booking.freelancerId !== user.id) {
        throw new ForbiddenException("You do not have access to this booking");
      }

      const existing = await tx.conversation.findUnique({ where: { bookingId: booking.id }, select: { id: true } });
      if (existing) return this.getByIdForUserTx(tx, user, existing.id);

      try {
        const created = await tx.conversation.create({
          data: {
            type: ConversationType.BOOKING,
            bookingId: booking.id,
            lastMessageAt: null,
            participants: { create: [{ userId: booking.customerId }, { userId: booking.freelancerId }] },
          },
          select: { id: true },
        });
        return this.getByIdForUserTx(tx, user, created.id);
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.conversation.findUnique({ where: { bookingId: booking.id }, select: { id: true } });
          if (raced) return this.getByIdForUserTx(tx, user, raced.id);
        }
        throw error;
      }
    });
  }

  public async getOrCreateForAppointment(user: Pick<User, "id">, appointmentBookingId: string) {
    return this.prisma.$transaction(async (tx) => {
      const booking = await tx.appointmentBooking.findUnique({ where: { id: appointmentBookingId }, select: { id: true, customerId: true, providerUserId: true, status: true } });
      if (!booking) throw new NotFoundException("Appointment booking not found");
      if (booking.customerId !== user.id && booking.providerUserId !== user.id) {
        throw new ForbiddenException("You do not have access to this appointment");
      }

      const existing = await tx.conversation.findUnique({ where: { appointmentBookingId: booking.id }, select: { id: true } });
      if (existing) return this.getByIdForUserTx(tx, user, existing.id);

      try {
        const created = await tx.conversation.create({
          data: {
            type: ConversationType.APPOINTMENT,
            appointmentBookingId: booking.id,
            lastMessageAt: null,
            participants: { create: [{ userId: booking.customerId }, { userId: booking.providerUserId }] },
          },
          select: { id: true },
        });
        return this.getByIdForUserTx(tx, user, created.id);
      } catch (error: unknown) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          const raced = await tx.conversation.findUnique({ where: { appointmentBookingId: booking.id }, select: { id: true } });
          if (raced) return this.getByIdForUserTx(tx, user, raced.id);
        }
        throw error;
      }
    });
  }

  public async listMessages(user: Pick<User, "id">, conversationId: string, cursor?: string, limit = 30) {
    await this.getByIdForUser(user, conversationId); // auth + existence
    const take = Math.min(Math.max(limit, 1), 100);

    let where: Prisma.MessageWhereInput = { conversationId, deletedAt: null };
    if (cursor) {
      const cursorMsg = await this.prisma.message.findUnique({ where: { id: cursor }, select: { id: true, conversationId: true, createdAt: true } });
      if (!cursorMsg || cursorMsg.conversationId !== conversationId) {
        throw new BadRequestException("Invalid cursor");
      }
      where = {
        conversationId,
        deletedAt: null,
        OR: [
          { createdAt: { lt: cursorMsg.createdAt } },
          { createdAt: cursorMsg.createdAt, id: { lt: cursorMsg.id } },
        ],
      };
    }

    const rows = await this.prisma.message.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      select: messageSelect,
    });
    const hasMore = rows.length > take;
    const items = (hasMore ? rows.slice(0, take) : rows).reverse(); // chronological
    return { items, nextCursor: hasMore ? items[0]?.id ?? null : null };
  }

  public async sendMessage(user: Pick<User, "id" | "name">, conversationId: string, content: string, messageType: MessageType = MessageType.TEXT) {
    const trimmed = content.trim();
    if (!trimmed) throw new BadRequestException("Message content is required");
    if (trimmed.length > 4000) throw new BadRequestException("Message is too long");

    const result = await this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.findUnique({
        where: { id: conversationId },
        select: { id: true, type: true, orderId: true, bookingId: true, appointmentBookingId: true, participants: { select: { userId: true } } },
      });
      if (!conversation) throw new NotFoundException("Conversation not found");
      const isParticipant = conversation.participants.some((p) => p.userId === user.id);
      if (!isParticipant) throw new ForbiddenException("You do not have access to this conversation");

      const message = await tx.message.create({
        data: {
          conversationId: conversation.id,
          senderId: user.id, // identity from auth only
          content: trimmed,
          messageType,
        },
        select: messageSelect,
      });

      await tx.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.createdAt } });

      return { conversation, message };
    });

    await this.notifyMessageRecipients(result.conversation, result.message, user);
    return result.message;
  }

  /**
   * Upload an attachment into a conversation (COMM-03). Participant is
   * verified BEFORE any bytes are stored; type/size are enforced by the
   * storage sniff (JPEG/PNG/WEBP/PDF, 10 MB — client mimetype never trusted).
   * The stored object key never leaves the server; clients only ever see
   * attachment metadata + the participant-checked download endpoint.
   */
  public async uploadAttachmentMessage(
    user: Pick<User, "id" | "name">,
    conversationId: string,
    file: { buffer: Buffer; originalname: string },
    caption?: string,
  ) {
    const trimmedCaption = caption?.trim() ?? "";
    if (trimmedCaption.length > 4000) throw new BadRequestException("Message is too long");

    // Participant check before touching storage (no orphan objects on denial).
    const existing = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true, participants: { select: { userId: true } } },
    });
    if (!existing) throw new NotFoundException("Conversation not found");
    if (!existing.participants.some((p) => p.userId === user.id)) {
      throw new ForbiddenException("You do not have access to this conversation");
    }

    const stored = await this.storage.saveAttachment(file.buffer);
    const fileName = sanitizeAttachmentFileName(file.originalname);

    const result = await this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.findUnique({
        where: { id: conversationId },
        select: { id: true, type: true, orderId: true, bookingId: true, appointmentBookingId: true, participants: { select: { userId: true } } },
      });
      if (!conversation) throw new NotFoundException("Conversation not found");
      if (!conversation.participants.some((p) => p.userId === user.id)) {
        throw new ForbiddenException("You do not have access to this conversation");
      }
      const message = await tx.message.create({
        data: {
          conversationId: conversation.id,
          senderId: user.id, // identity from auth only
          content: trimmedCaption || null,
          messageType: MessageType.ATTACHMENT,
          attachments: {
            create: [{ storageKey: stored.key, fileName, mimeType: stored.mimeType, sizeBytes: stored.sizeBytes }],
          },
        },
        select: messageSelect,
      });
      await tx.conversation.update({ where: { id: conversation.id }, data: { lastMessageAt: message.createdAt } });
      return { conversation, message };
    });

    await this.notifyMessageRecipients(result.conversation, { id: result.message.id, content: trimmedCaption || "Sent an attachment" }, user);
    return result.message;
  }

  /** Participant-checked attachment download: streams bytes, never an object URL. */
  public async getAttachmentDownload(user: Pick<User, "id">, conversationId: string, attachmentId: string) {
    const attachment = await this.prisma.messageAttachment.findFirst({
      where: { id: attachmentId, message: { conversationId, deletedAt: null } },
      select: {
        storageKey: true,
        fileName: true,
        mimeType: true,
        message: { select: { conversation: { select: { participants: { select: { userId: true } } } } } },
      },
    });
    if (!attachment) throw new NotFoundException("Attachment not found");
    if (!attachment.message.conversation.participants.some((p) => p.userId === user.id)) {
      throw new ForbiddenException("You do not have access to this conversation");
    }
    const buffer = await this.storage.readObject(attachment.storageKey);
    return { buffer, mimeType: attachment.mimeType, fileName: attachment.fileName };
  }

  public async markRead(user: Pick<User, "id">, conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({ where: { id: conversationId }, select: { id: true, participants: { select: { userId: true } } } });
    if (!conversation) throw new NotFoundException("Conversation not found");
    if (!conversation.participants.some((p) => p.userId === user.id)) {
      throw new ForbiddenException("You do not have access to this conversation");
    }
    const now = new Date();
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: user.id } },
      data: { lastReadAt: now },
    });
    return { conversationId, userId: user.id, lastReadAt: now.toISOString() };
  }

  public async setMuted(user: Pick<User, "id">, conversationId: string, muted: boolean) {
    const conversation = await this.prisma.conversation.findUnique({ where: { id: conversationId }, select: { id: true, participants: { select: { userId: true } } } });
    if (!conversation) throw new NotFoundException("Conversation not found");
    if (!conversation.participants.some((p) => p.userId === user.id)) {
      throw new ForbiddenException("You do not have access to this conversation");
    }
    await this.prisma.conversationParticipant.update({
      where: { conversationId_userId: { conversationId, userId: user.id } },
      data: { mutedAt: muted ? new Date() : null },
    });
    return { conversationId, muted };
  }

  public async assertCanAccessConversation(userId: string, conversationId: string): Promise<void> {
    const participant = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { id: true },
    });
    if (!participant) throw new ForbiddenException("You do not have access to this conversation");
  }

  public async getConversationParticipants(conversationId: string) {
    const conversation = await this.prisma.conversation.findUnique({
      where: { id: conversationId },
      select: { id: true, participants: { select: { userId: true } } },
    });
    if (!conversation) throw new NotFoundException("Conversation not found");
    return conversation;
  }

  private async countUnread(conversationId: string, userId: string): Promise<number> {
    const participant = await this.prisma.conversationParticipant.findUnique({
      where: { conversationId_userId: { conversationId, userId } },
      select: { lastReadAt: true },
    });
    if (!participant) return 0;
    return this.prisma.message.count({
      where: {
        conversationId,
        deletedAt: null,
        senderId: { not: userId },
        ...(participant.lastReadAt ? { createdAt: { gt: participant.lastReadAt } } : {}),
      },
    });
  }

  private async getByIdForUserTx(tx: Prisma.TransactionClient, user: Pick<User, "id">, conversationId: string) {
    const conversation = await tx.conversation.findUnique({ where: { id: conversationId }, select: conversationSelect });
    if (!conversation) throw new NotFoundException("Conversation not found");
    this.assertParticipant(conversation, user.id);
    return { ...conversation, sourceKind: conversation.type as ConversationSourceKind, unreadCount: 0 };
  }

  private assertParticipant(conversation: { participants: Array<{ userId: string }> }, userId: string): void {
    if (!conversation.participants.some((p) => p.userId === userId)) {
      throw new ForbiddenException("You do not have access to this conversation");
    }
  }

  private async notifyMessageRecipients(
    conversation: { id: string; type: ConversationType; orderId: string | null; bookingId: string | null; appointmentBookingId?: string | null; participants: Array<{ userId: string }> },
    message: { id: string; content: string | null },
    actor: Pick<User, "id" | "name">,
  ): Promise<void> {
    const recipients = conversation.participants.filter((p) => p.userId !== actor.id);
    const text = message.content ?? "Sent an attachment";
    const body = text.length > 120 ? text.slice(0, 117) + "..." : text;
    const resourceType = conversation.type === ConversationType.ORDER ? "ORDER" : conversation.type === ConversationType.APPOINTMENT ? "APPOINTMENT" : "BOOKING";
    const resourceId = conversation.orderId ?? conversation.bookingId ?? conversation.appointmentBookingId ?? conversation.id;
    await this.notificationsService.createMany(recipients.map((r) => ({
      recipientId: r.userId,
      actorId: actor.id,
      type: NotificationType.NEW_MESSAGE,
      title: actor.name ? `New message from ${actor.name}` : "New message",
      body,
      resourceType,
      resourceId,
    })));
  }
}
