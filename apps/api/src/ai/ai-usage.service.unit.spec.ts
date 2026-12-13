import { strict as assert } from "node:assert";
import test from "node:test";
import { HttpException } from "@nestjs/common";
import { AiFeature, AiUsageStatus } from "@skillbridge/prisma";
import type { PrismaService } from "../prisma/prisma.service";
import { readAiConfig } from "./ai.config";
import { AiUsageService } from "./ai-usage.service";

interface FakeRow {
  userId: string;
  feature: string;
  status: string;
  promptVersion: string;
  provider: string;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostCents: number | null;
  latencyMs: number | null;
  createdAt: Date;
}

class FakePrisma {
  public rows: FakeRow[] = [];
  public aiUsageEvent = {
    count: async (args: { where: { userId: string; status: { in: string[] } } }) =>
      this.rows.filter((r) => r.userId === args.where.userId && args.where.status.in.includes(r.status)).length,
    aggregate: async () => ({
      _sum: {
        estimatedCostCents: this.rows.reduce((n, r) => n + (r.estimatedCostCents ?? 0), 0),
        inputTokens: this.rows.reduce((n, r) => n + (r.inputTokens ?? 0), 0),
        outputTokens: this.rows.reduce((n, r) => n + (r.outputTokens ?? 0), 0),
      },
      _count: { _all: this.rows.length },
    }),
    create: async (args: { data: Omit<FakeRow, "createdAt"> }) => {
      const row = { ...args.data, createdAt: new Date() };
      this.rows.push(row);
      return row;
    },
  };
}

function makeService(fake: FakePrisma): AiUsageService {
  return new AiUsageService(fake as unknown as PrismaService);
}

function seedRow(fake: FakePrisma, userId: string, overrides: Partial<FakeRow> = {}): void {
  fake.rows.push({
    userId,
    feature: "DRAFT",
    status: "SUCCEEDED",
    promptVersion: "phase8-v1",
    provider: "mock",
    model: "mock",
    inputTokens: 10,
    outputTokens: 10,
    estimatedCostCents: 1,
    latencyMs: 5,
    createdAt: new Date(),
    ...overrides,
  });
}

void test("daily per-user limit blocks at cap with 429", async () => {
  const fake = new FakePrisma();
  seedRow(fake, "u1");
  seedRow(fake, "u1");
  seedRow(fake, "other-user");
  const svc = makeService(fake);
  const cfg = readAiConfig({ AI_RATE_LIMIT_PER_USER_DAY: "2" } as NodeJS.ProcessEnv);
  await assert.rejects(
    () => svc.assertWithinLimits("u1", cfg),
    (err: unknown) => err instanceof HttpException && err.getStatus() === 429,
  );
  // other user unaffected (2 rows but different userId)
  await svc.assertWithinLimits("other-user", cfg);
});

void test("monthly budget hard-stops at cap with 503", async () => {
  const fake = new FakePrisma();
  seedRow(fake, "u1", { estimatedCostCents: 900 });
  seedRow(fake, "u2", { estimatedCostCents: 200 });
  const svc = makeService(fake);
  const cfg = readAiConfig({ AI_MONTHLY_BUDGET_CENTS: "1000" } as NodeJS.ProcessEnv);
  await assert.rejects(
    () => svc.assertWithinLimits("u3", cfg),
    (err: unknown) => err instanceof HttpException && err.getStatus() === 503,
  );
});

void test("record stores metadata only and estimates cost from configured rates", async () => {
  const fake = new FakePrisma();
  const svc = makeService(fake);
  const cfg = readAiConfig({ AI_INPUT_COST_CENTS_PER_1K: "2", AI_OUTPUT_COST_CENTS_PER_1K: "8" } as NodeJS.ProcessEnv);
  await svc.record(cfg, {
    userId: "u1",
    feature: AiFeature.DRAFT,
    status: AiUsageStatus.SUCCEEDED,
    provider: "openai",
    model: "gpt-5-mini",
    inputTokens: 1000,
    outputTokens: 500,
    latencyMs: 123,
  });
  assert.equal(fake.rows.length, 1);
  const row = fake.rows[0];
  assert.equal(row.promptVersion, "phase8-v1");
  assert.equal(row.estimatedCostCents, 6);
  assert.deepEqual(Object.keys(row).sort(), ["createdAt", "estimatedCostCents", "feature", "inputTokens", "latencyMs", "model", "outputTokens", "promptVersion", "provider", "status", "userId"].sort());
});
