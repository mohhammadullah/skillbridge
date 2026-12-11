/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { BadRequestException, ForbiddenException } from "@nestjs/common";
import { ConversationType, MessageType, NotificationType } from "@skillbridge/prisma";
import { ChatService } from "./chat.service";

type Conversation = { id: string; type: ConversationType; orderId: string | null; bookingId: string | null; createdAt: Date; updatedAt: Date; lastMessageAt: Date | null };
type Participant = { id: string; conversationId: string; userId: string; joinedAt: Date; lastReadAt: Date | null; mutedAt: Date | null };
type Msg = { id: string; conversationId: string; senderId: string; content: string; messageType: MessageType; createdAt: Date; editedAt: Date | null; deletedAt: Date | null };

class FakePrisma {
  public orders = [{ id: "o1", customerId: "cust-1", freelancerId: "free-1", status: "CREATED", orderNumber: "ORD-1" }];
  public bookings = [{ id: "b1", customerId: "cust-1", freelancerId: "free-1", status: "ACCEPTED" }];
  public conversations: Conversation[] = [];
  public participants: Participant[] = [];
  public messages: Msg[] = [];
  public notifications: Array<Record<string, unknown>> = [];
  private seq = 1;

  public order = { findUnique: async ({ where }: { where: { id: string } }) => this.orders.find((o) => o.id === where.id) ?? null };
  public booking = { findUnique: async ({ where }: { where: { id: string } }) => this.bookings.find((b) => b.id === where.id) ?? null };
  public conversation = {
    findMany: async () => this.conversations.map((c) => this.hydrateConv(c)),
    findUnique: async ({ where }: { where: { id?: string; orderId?: string; bookingId?: string } }) => {
      const c = this.conversations.find((x) => x.id === where.id || (where.orderId && x.orderId === where.orderId) || (where.bookingId && x.bookingId === where.bookingId));
      if (!c) return null;
      // some calls want only id/participants
      if ((where as any).select === undefined) return this.hydrateConv(c);
      return this.hydrateConv(c);
    },
    create: async ({ data }: { data: any }) => {
      const row: Conversation = { id: `c-${++this.seq}`, type: data.type, orderId: data.orderId ?? null, bookingId: data.bookingId ?? null, createdAt: new Date(), updatedAt: new Date(), lastMessageAt: data.lastMessageAt ?? null };
      if (this.conversations.some((c) => (row.orderId && c.orderId === row.orderId) || (row.bookingId && c.bookingId === row.bookingId))) {
        const err = new Error("P2002") as Error & { code: string }; err.code = "P2002"; throw err;
      }
      this.conversations.push(row);
      for (const p of (data.participants?.create ?? [])) this.participants.push({ id: `p-${++this.seq}`, conversationId: row.id, userId: p.userId, joinedAt: new Date(), lastReadAt: null, mutedAt: null });
      return { id: row.id };
    },
    update: async ({ where, data }: { where: { id: string }; data: any }) => { const c = this.conversations.find((x) => x.id === where.id)!; Object.assign(c, data); return c; },
  };
  public conversationParticipant = {
    findUnique: async ({ where }: { where: { conversationId_userId: { conversationId: string; userId: string } } }) => this.participants.find((p) => p.conversationId === where.conversationId_userId.conversationId && p.userId === where.conversationId_userId.userId) ?? null,
    update: async ({ where, data }: { where: { conversationId_userId: { conversationId: string; userId: string } }; data: any }) => { const p = this.participants.find((x) => x.conversationId === where.conversationId_userId.conversationId && x.userId === where.conversationId_userId.userId)!; Object.assign(p, data); return p; },
  };
  public message = {
    findMany: async (args: any) => {
      let rows = this.messages.filter((m) => m.conversationId === args.where.conversationId && (args.where.deletedAt === null ? m.deletedAt === null : true));
      if (args.where.OR) {
        const before = args.where.OR[0].createdAt.lt as Date;
        const eqId = args.where.OR[1].id.lt as string;
        const eqDate = args.where.OR[1].createdAt as Date;
        rows = rows.filter((m) => m.createdAt < before || (m.createdAt.getTime() === eqDate.getTime() && m.id < eqId));
      }
      rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || b.id.localeCompare(a.id));
      return rows.slice(0, args.take ?? 30).map((m) => this.hydrateMsg(m));
    },
    findFirst: async (args: any) => {
      const rows = this.messages.filter((m) => m.conversationId === args.where.conversationId && m.deletedAt === null).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      return rows[0] ? this.hydrateMsg(rows[0]) : null;
    },
    findUnique: async ({ where }: { where: { id: string } }) => { const m = this.messages.find((x) => x.id === where.id); return m ? this.hydrateMsg(m) : null; },
    count: async ({ where }: any) => this.messages.filter((m) => {
      if (m.conversationId !== where.conversationId) return false;
      if (where.deletedAt === null && m.deletedAt !== null) return false;
      if (where.senderId?.not && m.senderId === where.senderId.not) return false;
      if (where.createdAt?.gt && !(m.createdAt > where.createdAt.gt)) return false;
      return true;
    }).length,
    create: async ({ data }: any) => { const row: Msg = { id: `m-${++this.seq}`, conversationId: data.conversationId, senderId: data.senderId, content: data.content, messageType: data.messageType ?? MessageType.TEXT, createdAt: new Date(`2026-12-07T00:00:${String(this.seq).padStart(2,"0")}Z`), editedAt: null, deletedAt: null }; this.messages.push(row); return this.hydrateMsg(row); },
  };
  public notification = { create: async ({ data }: any) => { this.notifications.push(data); return data; } };
  public async $transaction<T>(fn: (tx: this) => Promise<T>): Promise<T> { return fn(this); }
  private hydrateConv(c: Conversation) {
    return { ...c, participants: this.participants.filter((p) => p.conversationId === c.id).map((p) => ({ ...p, user: { id: p.userId, name: p.userId, role: p.userId.startsWith("cust") ? "CUSTOMER" : "FREELANCER" } })), order: c.orderId ? this.orders.find((o) => o.id === c.orderId) ?? null : null, booking: c.bookingId ? this.bookings.find((b) => b.id === c.bookingId) ?? null : null };
  }
  private hydrateMsg(m: Msg) { return { ...m, sender: { id: m.senderId, name: m.senderId, role: m.senderId.startsWith("cust") ? "CUSTOMER" : "FREELANCER" } }; }
}

function make() {
  const prisma = new FakePrisma();
  const notifications = { createMany: async (items: any[]) => { prisma.notifications.push(...items); }, create: async (i: any) => { prisma.notifications.push(i); return i; } };
  const svc = new ChatService(prisma as any, notifications as any, { saveAttachment: async () => { throw new Error("not used in unit spec"); } } as any);
  return { prisma, svc };
}

void test("participant can access conversation and non-participant cannot", async () => {
  const { svc } = make();
  const conv = await svc.getOrCreateForOrder({ id: "cust-1" }, "o1");
  const got = await svc.getByIdForUser({ id: "cust-1" }, conv.id);
  assert.equal(got.id, conv.id);
  await assert.rejects(() => svc.getByIdForUser({ id: "other-1" }, conv.id), ForbiddenException);
});

void test("non-participant cannot send or read messages", async () => {
  const { svc } = make();
  const conv = await svc.getOrCreateForOrder({ id: "cust-1" }, "o1");
  await assert.rejects(() => svc.sendMessage({ id: "other-1", name: "X" }, conv.id, "hi"), ForbiddenException);
  await assert.rejects(() => svc.listMessages({ id: "other-1" }, conv.id), ForbiddenException);
});

void test("duplicate order conversation creation returns same conversation", async () => {
  const { svc, prisma } = make();
  const a = await svc.getOrCreateForOrder({ id: "cust-1" }, "o1");
  const b = await svc.getOrCreateForOrder({ id: "free-1" }, "o1");
  assert.equal(a.id, b.id);
  assert.equal(prisma.conversations.length, 1);
});

void test("sender identity comes from authenticated user and message is validated", async () => {
  const { svc, prisma } = make();
  const conv = await svc.getOrCreateForOrder({ id: "cust-1" }, "o1");
  await assert.rejects(() => svc.sendMessage({ id: "cust-1", name: "C" }, conv.id, "   "), BadRequestException);
  const msg = await svc.sendMessage({ id: "cust-1", name: "C" }, conv.id, "hello");
  assert.equal(msg.senderId, "cust-1");
  assert.equal(msg.content, "hello");
  // notification created for other participant only
  assert.equal(prisma.notifications.length, 1);
  assert.equal((prisma.notifications[0] as any).recipientId, "free-1");
  assert.equal((prisma.notifications[0] as any).type, NotificationType.NEW_MESSAGE);
});

void test("read state and mute are participant-only", async () => {
  const { svc } = make();
  const conv = await svc.getOrCreateForOrder({ id: "cust-1" }, "o1");
  await assert.rejects(() => svc.markRead({ id: "other-1" }, conv.id), ForbiddenException);
  await assert.rejects(() => svc.setMuted({ id: "other-1" }, conv.id, true), ForbiddenException);
  const read = await svc.markRead({ id: "cust-1" }, conv.id);
  assert.equal(read.userId, "cust-1");
  const muted = await svc.setMuted({ id: "cust-1" }, conv.id, true);
  assert.equal(muted.muted, true);
});


void test("booking conversation ownership is enforced", async () => {
  const { svc, prisma } = make();
  const conv = await svc.getOrCreateForBooking({ id: "cust-1" }, "b1");
  assert.equal(conv.type, ConversationType.BOOKING);
  await assert.rejects(() => svc.getOrCreateForBooking({ id: "other-1" }, "b1"), ForbiddenException);
  const same = await svc.getOrCreateForBooking({ id: "free-1" }, "b1");
  assert.equal(same.id, conv.id);
  assert.equal(prisma.conversations.length, 1);
});


void test("identical timestamps have deterministic pagination order by id desc", async () => {
  const { svc, prisma } = make();
  const conv = await svc.getOrCreateForOrder({ id: "cust-1" }, "o1");
  const fixed = new Date("2026-12-07T00:00:10.000Z");
  // inject 3 messages same createdAt, ids m-2,m-3,m-4 in insertion order
  prisma.messages.push({ id: "m-a", conversationId: conv.id, senderId: "cust-1", content: "a", messageType: MessageType.TEXT, createdAt: fixed, editedAt: null, deletedAt: null });
  prisma.messages.push({ id: "m-b", conversationId: conv.id, senderId: "cust-1", content: "b", messageType: MessageType.TEXT, createdAt: fixed, editedAt: null, deletedAt: null });
  prisma.messages.push({ id: "m-c", conversationId: conv.id, senderId: "cust-1", content: "c", messageType: MessageType.TEXT, createdAt: fixed, editedAt: null, deletedAt: null });
  const page = await svc.listMessages({ id: "cust-1" }, conv.id, undefined, 2);
  assert.deepEqual(page.items.map((m: any) => m.id), ["m-b", "m-c"]); // desc by id => c,b,a then reversed for chronological => b,c
  const page2 = await svc.listMessages({ id: "cust-1" }, conv.id, page.nextCursor ?? undefined, 2);
  assert.deepEqual(page2.items.map((m: any) => m.id), ["m-a"]);
});

void test("soft-deleted messages are not returned", async () => {
  const { svc, prisma } = make();
  const conv = await svc.getOrCreateForOrder({ id: "cust-1" }, "o1");
  const msg = await svc.sendMessage({ id: "cust-1", name: "C" }, conv.id, "hello");
  const stored = prisma.messages.find((m) => m.id === msg.id)!;
  stored.deletedAt = new Date();
  const list = await svc.listMessages({ id: "cust-1" }, conv.id);
  assert.equal(list.items.length, 0);
});
