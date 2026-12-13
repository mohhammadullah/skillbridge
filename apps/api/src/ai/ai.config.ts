import type { AiFeature } from "@skillbridge/prisma";

/**
 * AI-01 configuration (Phase 8). Read from server-side env on EVERY call so
 * the kill-switch semantics are testable and a restart is the only operation
 * needed to change values. Defaults are safe: AI is DISABLED unless
 * AI_ENABLED=true, and the OpenAI key (OPENAI_API_KEY) exists only here on
 * the server — it is never serialized into any response or bundle.
 */
export type AiProviderName = "openai" | "mock" | "groq";

export interface AiConfig {
  enabled: boolean;
  provider: AiProviderName;
  apiKey: string | null;
  groqApiKey: string | null;
  chatEnabled: boolean;
  chatModel: string;
  chatDailyLimit: number;
  chatHistoryMessages: number;
  chatMaxOutputTokens: number;
  chatMaxInputTokens: number;
  chatRetentionDays: number;
  chatRetentionIncludeActive: boolean;
  chatRetentionSweepOnBoot: boolean;
  baseUrl: string | null;
  modelDefault: string;
  modelCheap: string | null;
  timeoutMs: number;
  dailyLimitPerUser: number;
  monthlyBudgetCents: number;
  monthlyTokenBudget: number;
  inputCostCentsPer1k: number | null;
  outputCostCentsPer1k: number | null;
  features: Record<AiFeature, boolean>;
}

const FEATURE_ENV: Record<AiFeature, string> = {
  RECOMMENDATIONS: "AI_FEATURE_RECOMMENDATIONS_ENABLED",
  SEARCH: "AI_FEATURE_SEARCH_ENABLED",
  DRAFT: "AI_FEATURE_DRAFT_ENABLED",
  SUPPORT: "AI_FEATURE_SUPPORT_ENABLED",
  CHAT: "AI_FEATURE_CHAT_ENABLED",
};

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw === undefined) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === "true" || v === "1") return true;
  if (v === "false" || v === "0") return false;
  return fallback;
}

function parsePositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.min(Math.floor(n), max);
}

function parseCostPer1k(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return null;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function readAiConfig(env: NodeJS.ProcessEnv = process.env): AiConfig {
  const enabled = parseBool(env.AI_ENABLED, false);
  const providerRaw = (env.AI_PROVIDER ?? "openai").trim().toLowerCase();
  const provider: AiProviderName = providerRaw === "mock" ? "mock" : providerRaw === "groq" ? "groq" : "openai";
  const apiKey = (env.OPENAI_API_KEY ?? "").trim() || null;
  const features = {} as Record<AiFeature, boolean>;
  (Object.keys(FEATURE_ENV) as AiFeature[]).forEach((f) => {
    features[f] = enabled && parseBool(env[FEATURE_ENV[f]], true);
  });
  return {
    enabled,
    provider,
    apiKey,
    groqApiKey: (env.GROQ_API_KEY ?? "").trim() || null,
    chatEnabled: parseBool(env.AI_CHAT_ENABLED, false),
    chatModel: (env.AI_CHAT_MODEL ?? "").trim() || "openai/gpt-oss-20b",
    chatDailyLimit: parsePositiveInt(env.AI_CHAT_DAILY_LIMIT, 50, 10000),
    chatHistoryMessages: Math.min(Math.max(parsePositiveInt(env.AI_CHAT_HISTORY_MESSAGES, 20, 200), 1), 100),
    chatMaxOutputTokens: Math.min(Math.max(parsePositiveInt(env.AI_CHAT_MAX_OUTPUT_TOKENS, 1024, 16000), 64), 16000),
    chatMaxInputTokens: parsePositiveInt(env.AI_CHAT_MAX_INPUT_TOKENS, 12000, 200000),
    chatRetentionDays: Math.min(Math.max(parsePositiveInt(env.AI_CHAT_RETENTION_DAYS, 90, 3650), 1), 3650),
    chatRetentionIncludeActive: parseBool(env.AI_CHAT_RETENTION_INCLUDE_ACTIVE, false),
    chatRetentionSweepOnBoot: parseBool(env.AI_CHAT_RETENTION_SWEEP_ON_BOOT, false),
    baseUrl: (env.OPENAI_BASE_URL ?? "").trim() || null,
    modelDefault: (env.AI_MODEL_DEFAULT ?? "").trim() || "gpt-5-mini",
    modelCheap: (env.AI_MODEL_CHEAP ?? "").trim() || null,
    timeoutMs: Math.min(Math.max(parsePositiveInt(env.AI_TIMEOUT_MS, 15000, 120000), 1000), 60000),
    dailyLimitPerUser: parsePositiveInt(env.AI_RATE_LIMIT_PER_USER_DAY, 20, 10000),
    monthlyBudgetCents: parsePositiveInt(env.AI_MONTHLY_BUDGET_CENTS, 0, 100000000),
    monthlyTokenBudget: parsePositiveInt(env.AI_MONTHLY_TOKEN_BUDGET, 0, 1000000000),
    inputCostCentsPer1k: parseCostPer1k(env.AI_INPUT_COST_CENTS_PER_1K),
    outputCostCentsPer1k: parseCostPer1k(env.AI_OUTPUT_COST_CENTS_PER_1K),
    features,
  };
}

/** The mock provider is a test/dev double only — never selectable in production. */
export function mockAllowed(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.NODE_ENV ?? "").trim().toLowerCase() !== "production";
}

export function estimateCostCents(cfg: AiConfig, inputTokens: number | null, outputTokens: number | null): number | null {
  if (cfg.inputCostCentsPer1k === null && cfg.outputCostCentsPer1k === null) return null;
  const inCost = inputTokens !== null && cfg.inputCostCentsPer1k !== null ? (inputTokens / 1000) * cfg.inputCostCentsPer1k : 0;
  const outCost = outputTokens !== null && cfg.outputCostCentsPer1k !== null ? (outputTokens / 1000) * cfg.outputCostCentsPer1k : 0;
  return Math.round(inCost + outCost);
}
