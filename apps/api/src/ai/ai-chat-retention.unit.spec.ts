import { strict as assert } from "node:assert";
import test from "node:test";
import { AiChatService } from "./ai-chat.service";
import type { PrismaService } from "../prisma/prisma.service";
import type { MarketplaceService } from "../marketplace/marketplace.service";
import type { AiUsageService } from "./ai-usage.service";

interface FakeRow {
  id: string;
  deletedAt: Date | null;
  updatedAt: Date;
}

class FakePrisma {
  public rows: FakeRow[] = [];
  public aiConversation = {
    deleteMany: async (args: { where: { deletedAt?: { not: null; lt: Date } | null; updatedAt?: { lt: Date } } }) => {
      const before = this.rows.length;
      this.rows = this.rows.filter((r) => {
        if (args.where.deletedAt) return !(r.deletedAt !== null && r.deletedAt < args.where.deletedAt.lt);
        if (args.where.updatedAt) return !(r.deletedAt === null && r.updatedAt < args.where.updatedAt.lt);
        return true;
      });
      return { count: before - this.rows.length };
    },
    count: async (args: { where: { deletedAt: null; updatedAt: { lt: Date } } }) =>
      this.rows.filter((r) => r.deletedAt === null && r.updatedAt < args.where.updatedAt.lt).length,
  };
}

const DAY = 24 * 60 * 60 * 1000;

function makeService(fake: FakePrisma): AiChatService {
  return new AiChatService(
    fake as unknown as PrismaService,
    {} as unknown as MarketplaceService,
    {} as unknown as AiUsageService,
  );
}

void test("retention purge hard-deletes expired soft-deleted chats but only counts stale active ones by default", async () => {
  const now = new Date("2026-12-13T00:00:00.000Z");
  const fake = new FakePrisma();
  fake.rows = [
    { id: "old-deleted", deletedAt: new Date(now.getTime() - 100 * DAY), updatedAt: new Date(now.getTime() - 100 * DAY) },
    { id: "recent-deleted", deletedAt: new Date(now.getTime() - 10 * DAY), updatedAt: new Date(now.getTime() - 10 * DAY) },
    { id: "stale-active", deletedAt: null, updatedAt: new Date(now.getTime() - 100 * DAY) },
    { id: "fresh-active", deletedAt: null, updatedAt: new Date(now.getTime() - 1 * DAY) },
  ];
  delete process.env.AI_CHAT_RETENTION_INCLUDE_ACTIVE;
  const svc = makeService(fake);
  const result = await svc.purgeExpiredConversations(now);
  assert.deepEqual(result, { purgedDeleted: 1, purgedActive: 0, staleActive: 1 });
  assert.deepEqual(fake.rows.map((r) => r.id).sort(), ["fresh-active", "recent-deleted", "stale-active"]);
});

void test("retention purge deletes stale active chats only when explicitly included", async () => {
  const now = new Date("2026-12-13T00:00:00.000Z");
  const fake = new FakePrisma();
  fake.rows = [
    { id: "stale-active", deletedAt: null, updatedAt: new Date(now.getTime() - 100 * DAY) },
    { id: "fresh-active", deletedAt: null, updatedAt: new Date() },
  ];
  process.env.AI_CHAT_RETENTION_INCLUDE_ACTIVE = "true";
  try {
    const svc = makeService(fake);
    const result = await svc.purgeExpiredConversations(now);
    assert.equal(result.purgedActive, 1);
    assert.equal(result.staleActive, 0);
    assert.deepEqual(fake.rows.map((r) => r.id), ["fresh-active"]);
  } finally {
    delete process.env.AI_CHAT_RETENTION_INCLUDE_ACTIVE;
  }
});
