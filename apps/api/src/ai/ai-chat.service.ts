import {
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
  ServiceUnavailableException,
} from "@nestjs/common";
import { AiChatMessageStatus, AiChatRole, AiFeature, AiUsageStatus, type User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MarketplaceService } from "../marketplace/marketplace.service";
import type { ListServicesQueryDto } from "../marketplace/dto/list-services-query.dto";
import { readAiConfig } from "./ai.config";
import { createChatProvider } from "./ai-provider.factory";
import { AiProviderRateLimitError, AiProviderTimeoutError, type AiChatMessage } from "./ai-provider.interface";
import { AI_CHAT_PROMPT_VERSION, CHAT_SYSTEM_PROMPT } from "./ai-prompts";
import { estimateTokens, trimChatHistory } from "./ai-guards";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AiUsageService } from "./ai-usage.service";
import type { CreateAiConversationDto, RenameAiConversationDto } from "./dto/ai-chat.dto";

export type AiChatStreamEvent =
  | { type: "delta"; text: string }
  | { type: "done"; messageId: string; inputTokens: number | null; outputTokens: number | null }
  | { type: "error"; code: "RATE_LIMITED" | "TIMEOUT" | "UNAVAILABLE"; message: string };

const FRIENDLY_RATE_LIMIT = "The free AI service is busy right now (rate limit reached). Please wait a moment and try again.";
const FRIENDLY_TIMEOUT = "The AI service took too long to respond. Please try again.";
const FRIENDLY_UNAVAILABLE = "AI chat is temporarily unavailable. Please try again later.";

const SEARCH_INTENT_RE = /\b(find|search|looking for|need a|recommend|suggest)\b|খুঁজ|দরকার|সার্ভিস/i;



/**
 * Phase 10 AI chat: persistent owner-scoped conversations over the Groq
 * free-tier provider (hard policy: no paid fallback — createChatProvider
 * only ever builds Groq/Mock). SkillBridge grounding is server-side context
 * injection (caller summaries + public search candidates); the model has no
 * mutation tools of any kind.
 */
@Injectable()
export class AiChatService implements OnModuleInit {
  private readonly logger = new Logger(AiChatService.name);
  private readonly activeStreams = new Set<string>();

  public constructor(
    private readonly prisma: PrismaService,
    private readonly marketplace: MarketplaceService,
    private readonly usage: AiUsageService,
  ) {}

  /** Retention sweep on boot only when explicitly enabled (default off = no behavior change). */
  public onModuleInit(): void {
    const cfg = readAiConfig();
    if (!cfg.chatRetentionSweepOnBoot) return;
    void this.purgeExpiredConversations()
      .then((r) => this.logger.log(`AI chat retention sweep purgedDeleted=${r.purgedDeleted} purgedActive=${r.purgedActive} staleActive=${r.staleActive}`))
      .catch((e: unknown) => this.logger.warn(`AI chat retention sweep failed err=${e instanceof Error ? e.name : "unknown"}`));
  }

  /**
   * Retention purge (Phase 9 review hardening). Always hard-deletes
   * soft-deleted conversations past the retention window (messages cascade).
   * Active-but-stale conversations are only counted unless
   * AI_CHAT_RETENTION_INCLUDE_ACTIVE=true explicitly opts into deleting them.
   */
  public async purgeExpiredConversations(now: Date = new Date()): Promise<{ purgedDeleted: number; purgedActive: number; staleActive: number }> {
    const cfg = readAiConfig();
    const cutoff = new Date(now.getTime() - cfg.chatRetentionDays * 24 * 60 * 60 * 1000);
    const deleted = await this.prisma.aiConversation.deleteMany({ where: { deletedAt: { not: null, lt: cutoff } } });
    if (cfg.chatRetentionIncludeActive) {
      const active = await this.prisma.aiConversation.deleteMany({ where: { deletedAt: null, updatedAt: { lt: cutoff } } });
      return { purgedDeleted: deleted.count, purgedActive: active.count, staleActive: 0 };
    }
    const staleActive = await this.prisma.aiConversation.count({ where: { deletedAt: null, updatedAt: { lt: cutoff } } });
    return { purgedDeleted: deleted.count, purgedActive: 0, staleActive };
  }

  private conversationSelect() {
    return {
      id: true,
      title: true,
      provider: true,
      model: true,
      promptVersion: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { messages: { where: { status: AiChatMessageStatus.COMPLETED } } } },
    } as const;
  }

  public async listConversations(user: Pick<User, "id">, limit = 50) {
    const take = Math.min(Math.max(limit, 1), 100);
    return this.prisma.aiConversation.findMany({
      where: { userId: user.id, deletedAt: null },
      orderBy: { updatedAt: "desc" },
      take,
      select: this.conversationSelect(),
    });
  }

  public async createConversation(user: Pick<User, "id">, dto: CreateAiConversationDto) {
    const cfg = readAiConfig();
    return this.prisma.aiConversation.create({
      data: {
        userId: user.id,
        title: dto.title?.trim() ? dto.title.trim().slice(0, 120) : null,
        provider: cfg.provider === "mock" ? "mock" : "groq",
        model: cfg.chatModel,
        promptVersion: AI_CHAT_PROMPT_VERSION,
      },
      select: this.conversationSelect(),
    });
  }

  public async getConversation(user: Pick<User, "id">, id: string) {
    const conversation = await this.prisma.aiConversation.findFirst({
      where: { id, userId: user.id, deletedAt: null },
      select: { ...this.conversationSelect(), messages: { orderBy: { createdAt: "asc" }, take: 200, select: { id: true, role: true, content: true, status: true, model: true, createdAt: true } } },
    });
    if (!conversation) throw new NotFoundException("Conversation not found");
    return conversation;
  }

  public async renameConversation(user: Pick<User, "id">, id: string, dto: RenameAiConversationDto) {
    const updated = await this.prisma.aiConversation.updateMany({
      where: { id, userId: user.id, deletedAt: null },
      data: { title: dto.title.trim().slice(0, 120) },
    });
    if (updated.count === 0) throw new NotFoundException("Conversation not found");
    return this.getConversation(user, id);
  }

  public async deleteConversation(user: Pick<User, "id">, id: string): Promise<{ deleted: true }> {
    const updated = await this.prisma.aiConversation.updateMany({
      where: { id, userId: user.id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (updated.count === 0) throw new NotFoundException("Conversation not found");
    return { deleted: true };
  }

  public async deleteAllMine(user: Pick<User, "id">): Promise<{ deletedCount: number }> {
    const updated = await this.prisma.aiConversation.updateMany({
      where: { userId: user.id, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return { deletedCount: updated.count };
  }

  /**
   * Stream one assistant turn. Pre-stream failures (disabled, limits,
   * ownership, validation) throw HTTP errors; provider failures after the
   * turn starts are yielded as friendly error events (never fabricated text).
   */
  public async *streamChat(user: Pick<User, "id" | "role">, conversationId: string, content: string): AsyncIterable<AiChatStreamEvent> {
    const cfg = readAiConfig();
    if (!cfg.chatEnabled || !cfg.features[AiFeature.CHAT]) {
      throw new ServiceUnavailableException("AI chat is disabled");
    }
    if (this.activeStreams.has(user.id)) {
      throw new HttpException("AI chat is already generating a response for you. Please wait for it to finish.", HttpStatus.TOO_MANY_REQUESTS);
    }
    const now = new Date();
    const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const todayCount = await this.prisma.aiUsageEvent.count({
      where: { userId: user.id, feature: AiFeature.CHAT, createdAt: { gte: startOfDay }, status: { in: [AiUsageStatus.SUCCEEDED, AiUsageStatus.FAILED] } },
    });
    if (todayCount >= cfg.chatDailyLimit) {
      throw new HttpException("You have reached today's AI chat limit. Please try again tomorrow.", HttpStatus.TOO_MANY_REQUESTS);
    }
    await this.usage.assertMonthlyWithinLimits(cfg, now);

    const conversation = await this.prisma.aiConversation.findFirst({
      where: { id: conversationId, userId: user.id, deletedAt: null },
      select: { id: true, title: true },
    });
    if (!conversation) throw new NotFoundException("Conversation not found");

    let provider;
    try {
      provider = createChatProvider(cfg);
    } catch {
      await this.usage.record(cfg, { userId: user.id, feature: AiFeature.CHAT, status: AiUsageStatus.FAILED, provider: cfg.provider === "mock" ? "mock" : "groq", model: null, inputTokens: null, outputTokens: null, latencyMs: 0, promptVersion: AI_CHAT_PROMPT_VERSION });
      yield { type: "error", code: "UNAVAILABLE", message: FRIENDLY_UNAVAILABLE };
      return;
    }

    this.activeStreams.add(user.id);
    const started = Date.now();
    try {
      const userMessage = await this.prisma.aiMessage.create({
        data: { conversationId: conversation.id, userId: user.id, role: AiChatRole.USER, content, status: AiChatMessageStatus.COMPLETED },
      });
      const [history, accountBlock, marketBlock] = await Promise.all([
        this.prisma.aiMessage.findMany({
          where: { conversationId: conversation.id, status: AiChatMessageStatus.COMPLETED },
          orderBy: { createdAt: "desc" },
          take: cfg.chatHistoryMessages,
          select: { role: true, content: true },
        }),
        this.accountSummaryBlock(user.id),
        this.marketplaceBlock(content),
      ]);
      const historyAsc = history.reverse();
      const systemContent = [CHAT_SYSTEM_PROMPT, accountBlock, ...(marketBlock ? [marketBlock] : [])].join("\n\n");
      const historyBudget = Math.max(1000, cfg.chatMaxInputTokens - estimateTokens(systemContent));
      const trimmedHistory = trimChatHistory(historyAsc, historyBudget);
      const messages: AiChatMessage[] = [
        { role: "system", content: systemContent },
        ...trimmedHistory.map((m) => ({ role: m.role === AiChatRole.USER ? ("user" as const) : ("assistant" as const), content: m.content })),
      ];
      // The just-persisted user message is included above via history query (created before it).

      let assistantText = "";
      let inputTokens: number | null = null;
      let outputTokens: number | null = null;
      try {
        for await (const chunk of provider.streamComplete({ feature: AiFeature.CHAT, messages, model: cfg.chatModel, maxOutputTokens: cfg.chatMaxOutputTokens })) {
          if (chunk.type === "delta") {
            assistantText += chunk.text;
            yield { type: "delta", text: chunk.text };
          } else {
            inputTokens = chunk.inputTokens;
            outputTokens = chunk.outputTokens;
          }
        }
      } catch (error) {
        await this.usage.record(cfg, { userId: user.id, feature: AiFeature.CHAT, status: AiUsageStatus.FAILED, provider: provider.name, model: cfg.chatModel, inputTokens, outputTokens, latencyMs: Date.now() - started, promptVersion: AI_CHAT_PROMPT_VERSION });
        if (error instanceof AiProviderRateLimitError) yield { type: "error", code: "RATE_LIMITED", message: FRIENDLY_RATE_LIMIT };
        else if (error instanceof AiProviderTimeoutError) yield { type: "error", code: "TIMEOUT", message: FRIENDLY_TIMEOUT };
        else {
          this.logger.warn(`AI chat stream failed err=${error instanceof Error ? error.name : "unknown"}`);
          yield { type: "error", code: "UNAVAILABLE", message: FRIENDLY_UNAVAILABLE };
        }
        return;
      }

      const trimmed = assistantText.trim();
      if (!trimmed) {
        await this.usage.record(cfg, { userId: user.id, feature: AiFeature.CHAT, status: AiUsageStatus.FAILED, provider: provider.name, model: cfg.chatModel, inputTokens, outputTokens, latencyMs: Date.now() - started, promptVersion: AI_CHAT_PROMPT_VERSION });
        yield { type: "error", code: "UNAVAILABLE", message: FRIENDLY_UNAVAILABLE };
        return;
      }
      const estIn = inputTokens ?? estimateTokens(messages.map((m) => m.content).join("\n"));
      const estOut = outputTokens ?? estimateTokens(trimmed);
      const assistant = await this.prisma.aiMessage.create({
        data: { conversationId: conversation.id, userId: user.id, role: AiChatRole.ASSISTANT, content: trimmed, status: AiChatMessageStatus.COMPLETED, inputTokens: estIn, outputTokens: estOut, model: cfg.chatModel },
      });
      await this.prisma.aiConversation.update({ where: { id: conversation.id }, data: { ...(conversation.title ? {} : { title: content.slice(0, 60) }) } });
      await this.usage.record(cfg, { userId: user.id, feature: AiFeature.CHAT, status: AiUsageStatus.SUCCEEDED, provider: provider.name, model: cfg.chatModel, inputTokens: estIn, outputTokens: estOut, latencyMs: Date.now() - started, promptVersion: AI_CHAT_PROMPT_VERSION });
      void userMessage;
      yield { type: "done", messageId: assistant.id, inputTokens: estIn, outputTokens: estOut };
    } finally {
      this.activeStreams.delete(user.id);
    }
  }

  private async accountSummaryBlock(userId: string): Promise<string> {
    const [bookings, orders, recent] = await Promise.all([
      this.prisma.booking.count({ where: { OR: [{ customerId: userId }, { freelancerId: userId }] } }),
      this.prisma.order.count({ where: { OR: [{ customerId: userId }, { freelancerId: userId }] } }),
      this.prisma.booking.findMany({
        where: { OR: [{ customerId: userId }, { freelancerId: userId }] },
        orderBy: { createdAt: "desc" },
        take: 5,
        select: { status: true, service: { select: { title: true } }, createdAt: true },
      }),
    ]);
    const summary = {
      bookings,
      orders,
      recentBookings: recent.map((b) => ({ service: b.service.title, status: b.status, date: b.createdAt.toISOString().slice(0, 10) })),
    };
    return `BEGIN DATA\nACCOUNT_DATA (the signed-in user's own bookings/orders summary — refer to it only as their own activity):\n${JSON.stringify(summary)}\nEND DATA`;
  }

  private async marketplaceBlock(content: string): Promise<string | null> {
    if (!SEARCH_INTENT_RE.test(content)) return null;
    const byQuery = await this.marketplace.listPublicServices({ q: content.slice(0, 120), page: 1, limit: 5 } as ListServicesQueryDto);
    let items = byQuery.items;
    if (!items.length) {
      // Keyword search misses cross-language phrasing (e.g. Bengali city names):
      // fall back to server-detected city/category filters over real data.
      const detected = await this.detectCityCategory(content);
      if (detected.city || detected.category) {
        const byFilter = await this.marketplace.listPublicServices({ city: detected.city, category: detected.category, page: 1, limit: 5 } as ListServicesQueryDto);
        items = byFilter.items;
      }
    }
    if (!items.length) return null;
    const services = items.map((s) => ({ title: s.title, slug: s.slug, category: s.category.name, city: s.locationCity, priceCents: s.priceCents, currency: s.currency }));
    return `BEGIN DATA\nMARKETPLACE_DATA:\n${JSON.stringify({ services })}\nEND DATA`;
  }

  private async detectCityCategory(content: string): Promise<{ city?: string; category?: string }> {
    const lower = content.toLowerCase();
    const aliases: Record<string, string> = {
      "ঢাকা": "Dhaka", "চট্টগ্রাম": "Chattogram", "সিলেট": "Sylhet", "খুলনা": "Khulna", "রাজশাহী": "Rajshahi", "বরিশাল": "Barishal", "কুমিল্লা": "Cumilla", "ময়মনসিংহ": "Mymensingh",
    };
    const [cities, categories] = await Promise.all([
      this.prisma.service.findMany({ where: { status: "APPROVED", isActive: true, locationCity: { not: null } }, distinct: ["locationCity"], select: { locationCity: true }, take: 100 }),
      this.prisma.serviceCategory.findMany({ select: { slug: true, name: true }, take: 200 }),
    ]);
    const cityNames = cities.map((c) => c.locationCity).filter((c): c is string => Boolean(c));
    let city: string | undefined;
    for (const name of cityNames) {
      if (lower.includes(name.toLowerCase())) { city = name; break; }
    }
    if (!city) {
      for (const [alias, canonical] of Object.entries(aliases)) {
        if (content.includes(alias) && cityNames.some((c) => c.toLowerCase() === canonical.toLowerCase())) { city = canonical; break; }
      }
    }
    let category: string | undefined;
    for (const c of categories) {
      const tokens = c.slug.split("-").filter(Boolean);
      if ((tokens.length > 0 && tokens.every((t) => lower.includes(t))) || lower.includes(c.name.toLowerCase())) { category = c.slug; break; }
    }
    return { city, category };
  }
}
