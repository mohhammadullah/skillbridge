import { Injectable } from "@nestjs/common";
import { Prisma } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { ConfigService } from "@nestjs/config";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";

export type MailDispatchInput = {
  notificationId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
};

/**
 * Transactional email dispatch (COMM-04).
 *
 * Provider-independent by design: the default transport is `captured`
 * (rows are persisted to `email_deliveries` and NOTHING is sent) — safe for
 * local dev and staging verification. Real sending requires an explicit
 * MAIL_PROVIDER=resend plus MAIL_API_KEY/MAIL_FROM on the server only.
 * Every dispatch is idempotent per notification (unique notificationId)
 * and respects per-user NotificationPreference opt-outs (COMM-05).
 * Failures are recorded as sanitized summaries — never bodies/secrets.
 */
@Injectable()
export class MailService {
  public constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {}

  public providerName(): string {
    const raw = (this.config.get<string>("MAIL_PROVIDER") ?? "").trim().toLowerCase();
    return raw === "resend" ? "resend" : "captured";
  }

  public async dispatch(input: MailDispatchInput): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: input.userId }, select: { email: true } });
    if (!user?.email) return;

    const prefs = await this.prisma.notificationPreference.findUnique({ where: { userId: input.userId } });
    const suppressed = Boolean(prefs && (!prefs.emailEnabled || prefs.disabledEmailTypes.includes(input.type)));
    const provider = this.providerName();

    let row: { id: string };
    try {
      row = await this.prisma.emailDelivery.create({
        data: {
          notificationId: input.notificationId,
          userId: input.userId,
          recipientEmail: user.email,
          subject: input.title,
          notificationType: input.type,
          provider,
          status: suppressed ? "suppressed" : "pending",
          errorSummary: suppressed ? "preference-opt-out" : null,
        },
        select: { id: true },
      });
    } catch (error: unknown) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return; // already dispatched
      throw error;
    }
    if (suppressed) return;

    if (provider === "captured") {
      await this.prisma.emailDelivery.update({ where: { id: row.id }, data: { status: "captured" } });
      return;
    }

    await this.sendWithResend(row.id, input, user.email);
  }

  private async sendWithResend(rowId: string, input: MailDispatchInput, recipientEmail: string): Promise<void> {
    const apiKey = (this.config.get<string>("MAIL_API_KEY") ?? "").trim();
    const from = (this.config.get<string>("MAIL_FROM") ?? "").trim();
    if (!apiKey || !from) {
      await this.prisma.emailDelivery.update({
        where: { id: rowId },
        data: { status: "failed", errorSummary: "resend-not-configured" },
      });
      return;
    }
    const linkBase = (this.config.get<string>("MAIL_LINK_BASE_URL") ?? "").trim().replace(/\/+$/, "");
    const text = linkBase ? `${input.body}\n\n${linkBase}/dashboard/notifications` : input.body;
    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          "idempotency-key": input.notificationId,
        },
        body: JSON.stringify({ from, to: [recipientEmail], subject: input.title, text }),
      });
    } catch {
      await this.prisma.emailDelivery.update({
        where: { id: rowId },
        data: { status: "failed", errorSummary: "resend-network-error" },
      });
      return;
    }
    if (!response.ok) {
      await this.prisma.emailDelivery.update({
        where: { id: rowId },
        data: { status: "failed", errorSummary: `resend status ${response.status}` },
      });
      return;
    }
    const payload = (await response.json().catch(() => null)) as { id?: string } | null;
    await this.prisma.emailDelivery.update({
      where: { id: rowId },
      data: { status: "sent", providerMessageId: payload?.id ?? null },
    });
  }

  /** Admin-only staging verification surface: latest captured deliveries. */
  public async listCaptured(limit = 20) {
    const take = Math.min(Math.max(limit, 1), 100);
    return this.prisma.emailDelivery.findMany({
      where: { status: "captured" },
      orderBy: { createdAt: "desc" },
      take,
      select: {
        id: true,
        notificationId: true,
        userId: true,
        recipientEmail: true,
        subject: true,
        notificationType: true,
        provider: true,
        status: true,
        createdAt: true,
      },
    });
  }
}
