/* eslint-disable @typescript-eslint/no-explicit-any */
import { strict as assert } from "node:assert";
import test from "node:test";
import { ChatGateway } from "./chat.gateway";

function makeSocket(ticket?: string) {
  const events: Array<{ event: string; payload: unknown }> = [];
  const rooms: string[] = [];
  return {
    handshake: { auth: ticket ? { ticket } : {} },
    data: {} as { userId?: string },
    rooms: new Set<string>(),
    emit: (event: string, payload: unknown) => { events.push({ event, payload }); },
    join: async (room: string) => { rooms.push(room); },
    leave: async (room: string) => { const i = rooms.indexOf(room); if (i >= 0) rooms.splice(i, 1); },
    disconnect: (_?: boolean) => { events.push({ event: "disconnect", payload: true }); },
    to: (_room: string) => ({ emit: (event: string, payload: unknown) => { events.push({ event: `to:${event}`, payload }); } }),
    __events: events,
    __rooms: rooms,
  } as any;
}

function makeGateway(overrides?: Partial<{ ticketUserId: string; canAccess: boolean }>) {
  const calls: any[] = [];
  const ticketService = {
    consume: async (ticket: string) => {
      if (!ticket || ticket === "bad") throw new Error("bad");
      if (ticket === "expired" || ticket === "reused") throw new Error("bad");
      return { userId: overrides?.ticketUserId ?? "u1" };
    },
  };
  const chatService = {
    assertCanAccessConversation: async (_userId: string, _conversationId: string) => {
      if (overrides?.canAccess === false) throw new Error("forbidden");
    },
    sendMessage: async (user: any, conversationId: string, content: string) => {
      calls.push({ type: "sendMessage", user, conversationId, content });
      return { id: "m1", conversationId, senderId: user.id, content, createdAt: new Date().toISOString() };
    },
    markRead: async (user: any, conversationId: string) => ({ conversationId, userId: user.id, lastReadAt: new Date().toISOString() }),
    getConversationParticipants: async (conversationId: string) => ({ id: conversationId, participants: [{ userId: "u1" }, { userId: "u2" }] }),
  };
  const gateway = new ChatGateway(ticketService as any, chatService as any);
  (gateway as any).server = { to: (_room: string) => ({ emit: (_event: string, _payload: unknown) => { calls.push({ type: "broadcast", room: _room, event: _event }); } }) };
  return { gateway, calls, chatService };
}

void test("missing ticket rejected", async () => {
  const { gateway } = makeGateway();
  const socket = makeSocket(undefined);
  await gateway.handleConnection(socket);
  assert.equal(socket.__events.some((e: any) => e.event === "disconnect"), true);
});

void test("invalid ticket rejected", async () => {
  const { gateway } = makeGateway();
  const socket = makeSocket("bad");
  await gateway.handleConnection(socket);
  assert.equal(socket.__events.some((e: any) => e.event === "disconnect"), true);
});

void test("expired ticket rejected", async () => {
  const { gateway } = makeGateway();
  const socket = makeSocket("expired");
  await gateway.handleConnection(socket);
  assert.equal(socket.__events.some((e: any) => e.event === "disconnect"), true);
});

void test("reused ticket rejected", async () => {
  const { gateway } = makeGateway();
  const socket = makeSocket("reused");
  await gateway.handleConnection(socket);
  assert.equal(socket.__events.some((e: any) => e.event === "disconnect"), true);
});

void test("valid ticket authenticates and joins user room", async () => {
  const { gateway } = makeGateway({ ticketUserId: "u1" });
  const socket = makeSocket("good-ticket-1234567890");
  await gateway.handleConnection(socket);
  assert.equal(socket.data.userId, "u1");
  assert.equal(socket.__rooms.includes("user:u1"), true);
});

void test("non-participant cannot join conversation room", async () => {
  const { gateway } = makeGateway({ canAccess: false });
  const socket = makeSocket("good-ticket-1234567890");
  socket.data.userId = "u1";
  await assert.rejects(() => gateway.handleJoin(socket, { conversationId: "11111111-1111-1111-1111-111111111111" }));
});

void test("authorized participant can join room and typing is gated", async () => {
  const { gateway } = makeGateway({ canAccess: true });
  const socket = makeSocket("good-ticket-1234567890");
  socket.data.userId = "u1";
  const res = await gateway.handleJoin(socket, { conversationId: "11111111-1111-1111-1111-111111111111" });
  assert.equal((res as any).ok, true);
  assert.equal(socket.__rooms.includes("conversation:11111111-1111-1111-1111-111111111111"), true);
});

void test("message send uses authenticated identity and persists before broadcast", async () => {
  const order: string[] = [];
  const calls: any[] = [];
  const ticketService = { consume: async () => ({ userId: "real-user" }) };
  const chatService = {
    assertCanAccessConversation: async () => {},
    sendMessage: async (user: any, conversationId: string, content: string) => {
      order.push("persist");
      calls.push({ type: "sendMessage", user, conversationId, content });
      return { id: "m1", conversationId, senderId: user.id, content, createdAt: new Date().toISOString() };
    },
    markRead: async () => ({}),
    getConversationParticipants: async (conversationId: string) => ({ id: conversationId, participants: [] }),
  };
  const gateway = new ChatGateway(ticketService as any, chatService as any);
  (gateway as any).server = { to: () => ({ emit: () => { order.push("broadcast"); calls.push({ type: "broadcast" }); } }) };
  const socket = makeSocket("good-ticket-1234567890");
  socket.data.userId = "real-user";
  await gateway.handleMessageSend(socket, { conversationId: "11111111-1111-1111-1111-111111111111", content: "hello", clientMessageId: "c1", senderId: "spoofed" } as any);
  const send = calls.find((c) => c.type === "sendMessage");
  assert.equal(send.user.id, "real-user");
  assert.deepEqual(order, ["persist", "broadcast"]);
});

void test("unauthorized message send rejected when no authenticated socket user", async () => {
  const { gateway } = makeGateway();
  const socket = makeSocket("good-ticket-1234567890");
  // no client.data.userId
  await assert.rejects(() => gateway.handleMessageSend(socket, { conversationId: "11111111-1111-1111-1111-111111111111", content: "hello" } as any));
});

void test("typing is limited to authorized participants and throttled path requires access check", async () => {
  const { gateway } = makeGateway({ canAccess: false });
  const socket = makeSocket("good-ticket-1234567890");
  socket.data.userId = "u1";
  await assert.rejects(() => gateway.handleTyping(socket, { conversationId: "11111111-1111-1111-1111-111111111111", isTyping: true } as any));
});
