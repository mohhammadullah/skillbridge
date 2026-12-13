import { HttpException, HttpStatus, Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { AiUsageStatus, type AiFeature } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
import { estimateCostCents, type AiConfig } from "./ai.config";
import { PROMPT_VERSION } from "./ai-prompts";

export interface AiUsageRecordInput {
  userId: string;
  feature: AiFeature;
  status: AiUsageStatus;
  provider: string;
  model: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  latencyMs: number | null;
  promptVersion?: string;
}

function startOfUtcDay(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
}

function startOfUtcMonth(d: Date): Date {
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
}

/**
 * AI-01 usage ledger + cost controls. The ledger stores metadata only
 * (feature, tokens, estimated cost, latency) — never prompt/output content.
 * Per-user daily caps and optional monthly budget/token hard-stops are
 * enforced BEFORE any provider call.
 */
@Injectable()
export class AiUsageService {
  private readonly logger = new Logger(AiUsageService.name);

  public constructor(private readonly prisma: PrismaService) {}

  public async assertWithinLimits(userId: string, cfg: AiConfig): Promise<void> {
    const now = new Date();
    if (cfg.dailyLimitPerUser <= 0) {
      throw new HttpException("AI daily limit reached for your account. Please try again tomorrow.", HttpStatus.TOO_MANY_REQUESTS);
    }
    const todayCount = await this.prisma.aiUsageEvent.count({
      where: { userId, createdAt: { gte: startOfUtcDay(now) }, status: { in: [AiUsageStatus.SUCCEEDED, AiUsageStatus.FAILED] } },
    });
    if (todayCount >= cfg.dailyLimitPerUser) {
      throw new HttpException("AI daily limit reached for your account. Please try again tomorrow.", HttpStatus.TOO_MANY_REQUESTS);
    }
    await this.assertMonthlyWithinLimits(cfg, now);
  }

  /** Monthly budget/token hard-stops shared by Phase 8 features and Phase 10 chat. */
  public async assertMonthlyWithinLimits(cfg: AiConfig, now: Date = new Date()): Promise<void> {
    const monthStart = startOfUtcMonth(now);
    if (cfg.monthlyBudgetCents > 0) {
      const agg = await this.prisma.aiUsageEvent.aggregate({
        where: { createdAt: { gte: monthStart }, estimatedCostCents: { not: null } },
        _sum: { estimatedCostCents: true },
      });
      if ((agg._sum.estimatedCostCents ?? 0) >= cfg.monthlyBudgetCents) {
        throw new ServiceUnavailableException("AI monthly budget reached. AI features are temporarily unavailable.");
      }
    }
    if (cfg.monthlyTokenBudget > 0) {
      const agg = await this.prisma.aiUsageEvent.aggregate({
        where: { createdAt: { gte: monthStart } },
        _sum: { inputTokens: true, outputTokens: true },
      });
      const used = (agg._sum.inputTokens ?? 0) + (agg._sum.outputTokens ?? 0);
      if (used >= cfg.monthlyTokenBudget) {
        throw new ServiceUnavailableException("AI monthly budget reached. AI features are temporarily unavailable.");
      }
    }
  }

  public async record(cfg: AiConfig, input: AiUsageRecordInput): Promise<void> {
    try {
      await this.prisma.aiUsageEvent.create({
        data: {
          userId: input.userId,
          feature: input.feature,
          status: input.status,
          promptVersion: input.promptVersion ?? PROMPT_VERSION,
          provider: input.provider,
          model: input.model,
          inputTokens: input.inputTokens,
          outputTokens: input.outputTokens,
          estimatedCostCents: estimateCostCents(cfg, input.inputTokens, input.outputTokens),
          latencyMs: input.latencyMs,
        },
      });
    } catch (error) {
      // Ledger failure must not mask the AI result, but is never silent.
      this.logger.warn(`AI usage ledger write failed feature=${input.feature} err=${error instanceof Error ? error.name : "unknown"}`);
    }
  }

  public async adminSummary() {
    const grouped = await this.prisma.aiUsageEvent.groupBy({
      by: ["feature", "status"],
      _count: { _all: true },
      _sum: { inputTokens: true, outputTokens: true, estimatedCostCents: true },
    });
    const monthStart = startOfUtcMonth(new Date());
    const [monthAgg, recent] = await Promise.all([
      this.prisma.aiUsageEvent.aggregate({
        where: { createdAt: { gte: monthStart } },
        _count: { _all: true },
        _sum: { inputTokens: true, outputTokens: true, estimatedCostCents: true },
      }),
      this.prisma.aiUsageEvent.findMany({
        orderBy: { createdAt: "desc" },
        take: 50,
        select: { id: true, userId: true, feature: true, status: true, promptVersion: true, provider: true, model: true, inputTokens: true, outputTokens: true, estimatedCostCents: true, latencyMs: true, createdAt: true },
      }),
    ]);
    return {
      promptVersion: PROMPT_VERSION,
      groups: grouped.map((g) => ({
        feature: g.feature,
        status: g.status,
        count: g._count._all,
        inputTokens: g._sum.inputTokens ?? 0,
        outputTokens: g._sum.outputTokens ?? 0,
        estimatedCostCents: g._sum.estimatedCostCents ?? 0,
      })),
      monthToDate: {
        count: monthAgg._count._all,
        inputTokens: monthAgg._sum.inputTokens ?? 0,
        outputTokens: monthAgg._sum.outputTokens ?? 0,
        estimatedCostCents: monthAgg._sum.estimatedCostCents ?? 0,
      },
      recent,
    };
  }
}
