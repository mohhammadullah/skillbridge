import { createHash, randomBytes } from "node:crypto";
import { Injectable, UnauthorizedException } from "@nestjs/common";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";

const TICKET_TTL_MS = 60 * 1000; // 60 seconds, single-use

@Injectable()
export class SocketTicketService {
  public constructor(private readonly prisma: PrismaService) {}

  public async issue(userId: string): Promise<{ ticket: string; expiresAt: string }> {
    const ticket = randomBytes(32).toString("base64url");
    const tokenHash = this.hash(ticket);
    const expiresAt = new Date(Date.now() + TICKET_TTL_MS);
    await this.prisma.socketTicket.create({ data: { userId, tokenHash, expiresAt } });
    return { ticket, expiresAt: expiresAt.toISOString() };
  }

  public async consume(ticket: string): Promise<{ userId: string }> {
    if (!ticket || typeof ticket !== "string" || ticket.length < 20) {
      throw new UnauthorizedException("Invalid socket ticket");
    }
    const tokenHash = this.hash(ticket);
    const now = new Date();

    const result = await this.prisma.$transaction(async (tx) => {
      const found = await tx.socketTicket.findUnique({ where: { tokenHash }, select: { id: true, userId: true, expiresAt: true, usedAt: true } });
      if (!found) throw new UnauthorizedException("Invalid socket ticket");
      if (found.usedAt) throw new UnauthorizedException("Socket ticket already used");
      if (found.expiresAt.getTime() <= now.getTime()) throw new UnauthorizedException("Socket ticket expired");

      const updated = await tx.socketTicket.updateMany({
        where: { id: found.id, usedAt: null, expiresAt: { gt: now } },
        data: { usedAt: now },
      });
      if (updated.count !== 1) throw new UnauthorizedException("Socket ticket already used");
      return { userId: found.userId };
    });

    return result;
  }

  private hash(value: string): string {
    return createHash("sha256").update(value).digest("hex");
  }
}
