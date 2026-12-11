import { ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import type { NotificationType, Prisma, User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MailService } from "../mail/mail.service";

export interface CreateNotificationInput {
  recipientId: string;
  actorId?: string | null;
  type: NotificationType;
  title: string;
  body: string;
  resourceType: string;
  resourceId: string;
}

const notificationSelect = {
  id: true,
  recipientId: true,
  actorId: true,
  type: true,
  title: true,
  body: true,
  resourceType: true,
  resourceId: true,
  readAt: true,
  createdAt: true,
  actor: { select: { id: true, name: true, role: true } },
} satisfies Prisma.NotificationSelect;

export type NotificationDto = Prisma.NotificationGetPayload<{ select: typeof notificationSelect }>;

@Injectable()
export class NotificationsService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly mail: MailService,
  ) {}

  private dispatchMail(notification: NotificationDto): void {
    // Fire-and-forget: email must never break or delay in-app notification creation.
    void this.mail
      .dispatch({
        notificationId: notification.id,
        userId: notification.recipientId,
        type: notification.type,
        title: notification.title,
        body: notification.body,
      })
      .catch(() => undefined);
  }

  public async create(input: CreateNotificationInput): Promise<NotificationDto | null> {
    if (input.actorId && input.actorId === input.recipientId) {
      return null;
    }
    const created = await this.prisma.notification.create({
      data: {
        recipientId: input.recipientId,
        actorId: input.actorId ?? null,
        type: input.type,
        title: input.title,
        body: input.body,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
      },
      select: notificationSelect,
    });
    this.dispatchMail(created);
    return created;
  }

  public async createMany(inputs: CreateNotificationInput[]): Promise<void> {
    const data = inputs.filter((i) => !i.actorId || i.actorId !== i.recipientId);
    if (data.length === 0) return;
    for (const input of data) {
      const created = await this.prisma.notification.create({
        data: {
          recipientId: input.recipientId,
          actorId: input.actorId ?? null,
          type: input.type,
          title: input.title,
          body: input.body,
          resourceType: input.resourceType,
          resourceId: input.resourceId,
        },
        select: notificationSelect,
      });
      this.dispatchMail(created);
    }
  }

  public async getPreferences(user: Pick<User, "id">) {
    const prefs = await this.prisma.notificationPreference.findUnique({ where: { userId: user.id } });
    return {
      emailEnabled: prefs?.emailEnabled ?? true,
      disabledEmailTypes: prefs?.disabledEmailTypes ?? [],
    };
  }

  public async upsertPreferences(user: Pick<User, "id">, input: { emailEnabled?: boolean; disabledEmailTypes?: string[] }) {
    const prefs = await this.prisma.notificationPreference.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        emailEnabled: input.emailEnabled ?? true,
        disabledEmailTypes: input.disabledEmailTypes ?? [],
      },
      update: {
        ...(input.emailEnabled !== undefined ? { emailEnabled: input.emailEnabled } : {}),
        ...(input.disabledEmailTypes !== undefined ? { disabledEmailTypes: input.disabledEmailTypes } : {}),
      },
    });
    return { emailEnabled: prefs.emailEnabled, disabledEmailTypes: prefs.disabledEmailTypes };
  }

  public async listForUser(user: Pick<User, "id">, cursor?: string, limit = 20) {
    const take = Math.min(Math.max(limit, 1), 50);
    const rows = await this.prisma.notification.findMany({
      where: { recipientId: user.id },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: notificationSelect,
    });
    const hasMore = rows.length > take;
    const items = hasMore ? rows.slice(0, take) : rows;
    return { items, nextCursor: hasMore ? items[items.length - 1]?.id ?? null : null };
  }

  public async unreadCount(user: Pick<User, "id">): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({ where: { recipientId: user.id, readAt: null } });
    return { count };
  }

  public async markRead(user: Pick<User, "id">, id: string): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findUnique({ where: { id }, select: { id: true, recipientId: true } });
    if (!existing) throw new NotFoundException("Notification not found");
    if (existing.recipientId !== user.id) throw new ForbiddenException("You do not have access to this notification");
    return this.prisma.notification.update({
      where: { id },
      data: { readAt: new Date() },
      select: notificationSelect,
    });
  }

  public async markAllRead(user: Pick<User, "id">): Promise<{ updated: number }> {
    const result = await this.prisma.notification.updateMany({
      where: { recipientId: user.id, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  public async delete(user: Pick<User, "id">, id: string): Promise<{ deleted: true }> {
    const existing = await this.prisma.notification.findUnique({ where: { id }, select: { id: true, recipientId: true } });
    if (!existing) throw new NotFoundException("Notification not found");
    if (existing.recipientId !== user.id) throw new ForbiddenException("You do not have access to this notification");
    await this.prisma.notification.delete({ where: { id } });
    return { deleted: true };
  }
}
