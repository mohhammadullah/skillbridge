/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { UnauthorizedException } from "@nestjs/common";
import { SocketTicketService } from "./socket-ticket.service";

type Ticket = { id: string; userId: string; tokenHash: string; expiresAt: Date; usedAt: Date | null; createdAt: Date };

class FakePrisma {
  public tickets: Ticket[] = [];
  private seq = 1;
  public socketTicket = {
    create: async ({ data }: any) => { const row: Ticket = { id: `t-${++this.seq}`, usedAt: null, createdAt: new Date(), ...data }; this.tickets.push(row); return row; },
    findUnique: async ({ where }: any) => this.tickets.find((t) => t.tokenHash === where.tokenHash) ?? null,
    updateMany: async ({ where, data }: any) => { let count = 0; for (const t of this.tickets) { if (t.id === where.id && t.usedAt === null && t.expiresAt > where.expiresAt.gt) { t.usedAt = data.usedAt; count++; } } return { count }; },
  };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
}

void test("issues ticket and consumes valid ticket once", async () => {
  const prisma = new FakePrisma();
  const svc = new SocketTicketService(prisma as any);
  const issued = await svc.issue("u1");
  assert.ok(issued.ticket.length > 20);
  const consumed = await svc.consume(issued.ticket);
  assert.equal(consumed.userId, "u1");
  await assert.rejects(() => svc.consume(issued.ticket), UnauthorizedException); // reused
});

void test("rejects missing/invalid ticket", async () => {
  const svc = new SocketTicketService(new FakePrisma() as any);
  await assert.rejects(() => svc.consume(""), UnauthorizedException);
  await assert.rejects(() => svc.consume("short"), UnauthorizedException);
  await assert.rejects(() => svc.consume("not-a-real-ticket-value-at-all"), UnauthorizedException);
});

void test("rejects expired ticket", async () => {
  const prisma = new FakePrisma();
  const svc = new SocketTicketService(prisma as any);
  const issued = await svc.issue("u1");
  // force expire
  prisma.tickets[0].expiresAt = new Date(Date.now() - 1000);
  await assert.rejects(() => svc.consume(issued.ticket), UnauthorizedException);
});
