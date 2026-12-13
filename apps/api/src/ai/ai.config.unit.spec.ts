import { strict as assert } from "node:assert";
import test from "node:test";
import { estimateCostCents, mockAllowed, readAiConfig } from "./ai.config";
import { createAiProvider } from "./ai-provider.factory";
import { AiProviderUnavailableError } from "./ai-provider.interface";
import { MockAiProvider } from "./mock-ai.provider";
import type { AiFeature } from "@skillbridge/prisma";

void test("readAiConfig: AI disabled by default with safe defaults", () => {
  const cfg = readAiConfig({} as NodeJS.ProcessEnv);
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.provider, "openai");
  assert.equal(cfg.apiKey, null);
  assert.equal(cfg.dailyLimitPerUser, 20);
  assert.equal(cfg.monthlyBudgetCents, 0);
  (Object.keys(cfg.features) as AiFeature[]).forEach((f) => assert.equal(cfg.features[f], false));
});

void test("readAiConfig: enabled + per-feature kill switches", () => {
  const cfg = readAiConfig({ AI_ENABLED: "true", AI_PROVIDER: "openai", OPENAI_API_KEY: "sk-test-x", AI_FEATURE_DRAFT_ENABLED: "false" } as NodeJS.ProcessEnv);
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.apiKey, "sk-test-x");
  assert.equal(cfg.features.DRAFT, false);
  assert.equal(cfg.features.SEARCH, true);
  assert.equal(cfg.features.RECOMMENDATIONS, true);
});

void test("readAiConfig: invalid booleans/numbers fall back safely", () => {
  const cfg = readAiConfig({ AI_ENABLED: "yes-please", AI_TIMEOUT_MS: "-5", AI_RATE_LIMIT_PER_USER_DAY: "abc" } as NodeJS.ProcessEnv);
  assert.equal(cfg.enabled, false);
  assert.equal(cfg.timeoutMs, 15000);
  assert.equal(cfg.dailyLimitPerUser, 20);
});

void test("mock provider is never selectable in production", () => {
  assert.equal(mockAllowed({ NODE_ENV: "production" } as NodeJS.ProcessEnv), false);
  assert.equal(mockAllowed({ NODE_ENV: "test" } as NodeJS.ProcessEnv), true);
  const cfg = readAiConfig({ NODE_ENV: "production", AI_ENABLED: "true", AI_PROVIDER: "mock" } as NodeJS.ProcessEnv);
  assert.throws(() => createAiProvider(cfg, { NODE_ENV: "production" } as NodeJS.ProcessEnv), AiProviderUnavailableError);
});

void test("openai provider without a key is unavailable (never fabricates)", async () => {
  const cfg = readAiConfig({ AI_ENABLED: "true", AI_PROVIDER: "openai" } as NodeJS.ProcessEnv);
  assert.throws(() => createAiProvider(cfg), AiProviderUnavailableError);
  assert.equal(cfg.apiKey, null);
});

void test("estimateCostCents uses configured per-1k rates only", () => {
  const noRates = readAiConfig({} as NodeJS.ProcessEnv);
  assert.equal(estimateCostCents(noRates, 1000, 1000), null);
  const withRates = readAiConfig({ AI_INPUT_COST_CENTS_PER_1K: "1", AI_OUTPUT_COST_CENTS_PER_1K: "4" } as NodeJS.ProcessEnv);
  assert.equal(estimateCostCents(withRates, 2000, 500), 4);
});

void test("MockAiProvider: recommendations derive only from serialized candidates", async () => {
  const mock = new MockAiProvider();
  const input = `BEGIN DATA\nCANDIDATES_JSON:\n${JSON.stringify({ candidates: [{ id: "s1", title: "One", categorySlug: "design" }, { id: "s2", title: "Two", categorySlug: "design" }] })}\nEND DATA`;
  const out = await mock.complete({ feature: "RECOMMENDATIONS", instructions: "", input, maxOutputTokens: 100, model: "mock" });
  const parsed = JSON.parse(out.text) as { items: Array<{ id: string }> };
  assert.deepEqual(parsed.items.map((i) => i.id), ["s2", "s1"]);
});

void test("MockAiProvider: search extraction maps units to cents and known values only", async () => {
  const mock = new MockAiProvider();
  const input = `BEGIN DATA\nQUERY_JSON:\n${JSON.stringify({ query: "digital logo design in Dhaka under 20000", categories: [{ slug: "design", name: "Design" }], cities: ["Dhaka"] })}\nEND DATA`;
  const out = await mock.complete({ feature: "SEARCH", instructions: "", input, maxOutputTokens: 100, model: "mock" });
  const parsed = JSON.parse(out.text) as Record<string, unknown>;
  assert.equal(parsed.category, "design");
  assert.equal(parsed.city, "Dhaka");
  assert.equal(parsed.type, "DIGITAL");
  assert.equal(parsed.maxPriceCents, 2000000);
});
