import {
  BadRequestException,
  ForbiddenException,
  GatewayTimeoutException,
  HttpException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { AiFeature, AiUsageStatus, ServiceStatus, type User } from "@skillbridge/prisma";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { PrismaService } from "../prisma/prisma.service";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { MarketplaceService } from "../marketplace/marketplace.service";
import { toServiceResponseDto } from "../marketplace/marketplace.mapper";
import type { ListServicesQueryDto } from "../marketplace/dto/list-services-query.dto";
import { ServiceSort } from "../marketplace/dto/list-services-query.dto";
import { mockAllowed, readAiConfig, type AiConfig } from "./ai.config";
import { createAiProvider } from "./ai-provider.factory";
import { AiProviderTimeoutError, AiProviderUnavailableError, type AiProvider } from "./ai-provider.interface";
import { instructionsFor, PROMPT_VERSION, REFUSAL_ANSWER, SUPPORT_KB } from "./ai-prompts";
import {
  parseJsonText,
  sanitizeSupportAnswer,
  scrubPii,
  validateDraftText,
  validateRecommendations,
  validateSearchFilters,
  type ValidatedSearchFilters,
} from "./ai-guards";
// eslint-disable-next-line @typescript-eslint/consistent-type-imports
import { AiUsageService } from "./ai-usage.service";
import type { AiDraftDto, AiRecommendationsDto, AiSearchDto, AiSupportDto } from "./dto/ai.dto";

const RECOMMENDATION_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["items"],
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "reason"],
        properties: { id: { type: "string" }, reason: { type: "string" } },
      },
    },
  },
} as const;

const SEARCH_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["q", "category", "city", "type", "deliveryMode", "minPriceCents", "maxPriceCents"],
  properties: {
    q: { type: ["string", "null"] },
    category: { type: ["string", "null"] },
    city: { type: ["string", "null"] },
    type: { type: ["string", "null"], enum: ["DIGITAL", "PHYSICAL", null] },
    deliveryMode: { type: ["string", "null"], enum: ["REMOTE", "ONSITE", "HYBRID", null] },
    minPriceCents: { type: ["integer", "null"] },
    maxPriceCents: { type: ["integer", "null"] },
  },
} as const;

const SUPPORT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["answer", "kbIds"],
  properties: {
    answer: { type: "string" },
    kbIds: { type: "array", items: { type: "string" } },
  },
} as const;

type Candidate = ReturnType<typeof toServiceResponseDto>;

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  public constructor(
    private readonly prisma: PrismaService,
    private readonly marketplace: MarketplaceService,
    private readonly usage: AiUsageService,
  ) {}

  public status() {
    const cfg = readAiConfig();
    return {
      enabled: cfg.enabled,
      configured: cfg.provider === "mock" ? mockAllowed() : Boolean(cfg.apiKey),
      provider: cfg.provider,
      features: cfg.features,
      promptVersion: PROMPT_VERSION,
      chat: {
        enabled: cfg.chatEnabled && cfg.features.CHAT,
        configured: cfg.provider === "mock" ? mockAllowed() : Boolean(cfg.groqApiKey),
        provider: cfg.provider === "mock" ? "mock" : "groq",
        model: cfg.chatModel,
      },
    };
  }

  public async recommendations(user: Pick<User, "id" | "role">, dto: AiRecommendationsDto) {
    const cfg = readAiConfig();
    const limit = Math.min(Math.max(dto.limit ?? 6, 1), 12);
    const candidates = await this.retrieveCandidates(dto, limit);
    if (!cfg.features[AiFeature.RECOMMENDATIONS]) {
      return { source: "deterministic" as const, items: candidates.slice(0, limit).map((service) => ({ service, reason: deterministicReason(service, dto) })) };
    }
    const serialized = candidates.map((s) => ({
      id: s.id,
      title: s.title,
      categorySlug: s.category.slug,
      city: s.locationCity,
      priceCents: s.priceCents,
      currency: s.currency,
      type: s.type,
      deliveryMode: s.deliveryMode,
    }));
    const result = await this.runWithLedger(user.id, AiFeature.RECOMMENDATIONS, cfg, async (provider, model) => {
      const completion = await provider.complete({
        feature: AiFeature.RECOMMENDATIONS,
        instructions: instructionsFor(AiFeature.RECOMMENDATIONS),
        input: `BEGIN DATA\nCANDIDATES_JSON:\n${JSON.stringify({ candidates: serialized, context: { category: dto.category ?? null, city: dto.city ?? null, query: dto.query ?? null } })}\nEND DATA`,
        jsonSchema: { name: "recommendations", schema: RECOMMENDATION_SCHEMA as unknown as Record<string, unknown> },
        maxOutputTokens: 600,
        model,
      });
      return { completion, parsed: parseJsonText(completion.text) };
    });
    const picked = validateRecommendations(result.parsed, new Set(candidates.map((c) => c.id)), limit);
    if (picked.length === 0) {
      this.logger.warn(`AI recommendations output failed grounding validation user=${user.id}`);
      return { source: "deterministic" as const, items: candidates.slice(0, limit).map((service) => ({ service, reason: deterministicReason(service, dto) })) };
    }
    const byId = new Map(candidates.map((c) => [c.id, c]));
    return {
      source: "ai" as const,
      items: picked.map((p) => ({ service: byId.get(p.id) as Candidate, reason: p.reason })),
    };
  }

  public async search(user: Pick<User, "id" | "role">, dto: AiSearchDto) {
    const cfg = readAiConfig();
    const query = dto.query.trim();
    if (!cfg.features[AiFeature.SEARCH]) {
      const fallback = await this.executeSearch({ q: query });
      return { source: "deterministic" as const, filters: { q: query } as ValidatedSearchFilters, dropped: [] as string[], ...fallback };
    }
    const [categories, cities] = await Promise.all([
      this.prisma.serviceCategory.findMany({ select: { slug: true, name: true }, orderBy: { name: "asc" }, take: 200 }),
      this.knownCities(),
    ]);
    const result = await this.runWithLedger(user.id, AiFeature.SEARCH, cfg, async (provider, model) => {
      const completion = await provider.complete({
        feature: AiFeature.SEARCH,
        instructions: instructionsFor(AiFeature.SEARCH),
        input: `BEGIN DATA\nQUERY_JSON:\n${JSON.stringify({ query, categories, cities })}\nEND DATA`,
        jsonSchema: { name: "search_filters", schema: SEARCH_SCHEMA as unknown as Record<string, unknown> },
        maxOutputTokens: 300,
        model: cfg.modelCheap ?? model,
      });
      return { completion, parsed: parseJsonText(completion.text) };
    });
    const { filters, dropped } = validateSearchFilters(result.parsed, {
      categorySlugs: new Set(categories.map((c) => c.slug)),
      cities: new Set(cities),
    });
    const executed = await this.executeSearch(filters);
    return { source: "ai" as const, filters, dropped, ...executed };
  }

  public async draft(user: Pick<User, "id" | "role">, dto: AiDraftDto) {
    const cfg = readAiConfig();
    this.requireFeature(cfg, AiFeature.DRAFT);
    const scrubbed = scrubPii(dto.text);
    if (!scrubbed.text.trim() || scrubbed.text.trim() === "[removed]") {
      throw new BadRequestException("Draft text is empty after removing contact details. Please provide text without phone numbers or email addresses.");
    }
    const result = await this.runWithLedger(user.id, AiFeature.DRAFT, cfg, async (provider, model) => {
      const completion = await provider.complete({
        feature: AiFeature.DRAFT,
        instructions: instructionsFor(AiFeature.DRAFT),
        input: `BEGIN DATA\nDRAFT_JSON:\n${JSON.stringify({ kind: dto.kind, text: scrubbed.text })}\nEND DATA`,
        maxOutputTokens: 1200,
        model,
      });
      const draft = validateDraftText(completion.text);
      if (!draft) throw new AiProviderUnavailableError();
      return { completion, draft };
    });
    return { draft: result.draft, kind: dto.kind, piiRemoved: scrubbed.removedCount > 0 };
  }

  public async support(user: Pick<User, "id" | "role">, dto: AiSupportDto) {
    const cfg = readAiConfig();
    this.requireFeature(cfg, AiFeature.SUPPORT);
    const [myBookings, myOrders, myDisputes] = await Promise.all([
      this.prisma.booking.count({ where: { OR: [{ customerId: user.id }, { freelancerId: user.id }] } }),
      this.prisma.order.count({ where: { OR: [{ customerId: user.id }, { freelancerId: user.id }] } }),
      this.prisma.dispute.count({ where: { openedById: user.id } }),
    ]);
    const accountSummary = { role: user.role, bookings: myBookings, orders: myOrders, disputesOpened: myDisputes };
    const result = await this.runWithLedger(user.id, AiFeature.SUPPORT, cfg, async (provider, model) => {
      const completion = await provider.complete({
        feature: AiFeature.SUPPORT,
        instructions: instructionsFor(AiFeature.SUPPORT),
        input: `BEGIN DATA\nSUPPORT_JSON:\n${JSON.stringify({ question: dto.question, account: accountSummary, kb: SUPPORT_KB })}\nEND DATA`,
        jsonSchema: { name: "support_answer", schema: SUPPORT_SCHEMA as unknown as Record<string, unknown> },
        maxOutputTokens: 700,
        model: cfg.modelCheap ?? model,
      });
      return { completion, parsed: parseJsonText(completion.text) };
    });
    const parsed = (result.parsed ?? {}) as { answer?: unknown; kbIds?: unknown };
    const knownIds = new Set(SUPPORT_KB.map((k) => k.id));
    const kbIds = Array.isArray(parsed.kbIds) ? parsed.kbIds.filter((id): id is string => typeof id === "string" && knownIds.has(id)) : [];
    if (kbIds.length === 0 || typeof parsed.answer !== "string") {
      return { answer: REFUSAL_ANSWER, kbIds: [] as string[], promptVersion: PROMPT_VERSION };
    }
    const answer = sanitizeSupportAnswer(parsed.answer);
    if (!answer) return { answer: REFUSAL_ANSWER, kbIds: [] as string[], promptVersion: PROMPT_VERSION };
    return { answer, kbIds, promptVersion: PROMPT_VERSION };
  }

  public async adminUsage(user: Pick<User, "id" | "role">) {
    if (user.role !== "ADMIN") throw new ForbiddenException("Admin access required");
    return this.usage.adminSummary();
  }

  private requireFeature(cfg: AiConfig, feature: AiFeature): void {
    if (!cfg.features[feature]) {
      throw new ServiceUnavailableException("AI features are disabled");
    }
  }

  private modelFor(cfg: AiConfig, feature: AiFeature): string {
    if (feature !== AiFeature.DRAFT && cfg.modelCheap) return cfg.modelCheap;
    return cfg.modelDefault;
  }

  private async runWithLedger<R extends { completion: { text: string; inputTokens: number | null; outputTokens: number | null } }>(
    userId: string,
    feature: AiFeature,
    cfg: AiConfig,
    attempt: (provider: AiProvider, model: string) => Promise<R>,
  ): Promise<R> {
    this.requireFeature(cfg, feature);
    await this.usage.assertWithinLimits(userId, cfg);
    const model = this.modelFor(cfg, feature);
    let provider: AiProvider;
    try {
      provider = createAiProvider(cfg);
    } catch {
      await this.usage.record(cfg, { userId, feature, status: AiUsageStatus.FAILED, provider: cfg.provider, model: null, inputTokens: null, outputTokens: null, latencyMs: 0 });
      throw new ServiceUnavailableException("AI provider is not configured");
    }
    const started = Date.now();
    try {
      const result = await attempt(provider, model);
      await this.usage.record(cfg, {
        userId,
        feature,
        status: AiUsageStatus.SUCCEEDED,
        provider: provider.name,
        model,
        inputTokens: result.completion.inputTokens,
        outputTokens: result.completion.outputTokens,
        latencyMs: Date.now() - started,
      });
      return result;
    } catch (error) {
      await this.usage.record(cfg, {
        userId,
        feature,
        status: AiUsageStatus.FAILED,
        provider: provider.name,
        model,
        inputTokens: null,
        outputTokens: null,
        latencyMs: Date.now() - started,
      });
      if (error instanceof AiProviderTimeoutError) {
        throw new GatewayTimeoutException("AI provider timed out. Please try again.");
      }
      if (error instanceof AiProviderUnavailableError) {
        throw new ServiceUnavailableException("AI provider is temporarily unavailable");
      }
      if (error instanceof HttpException) throw error;
      this.logger.warn(`AI call failed feature=${feature} err=${error instanceof Error ? error.name : "unknown"}`);
      throw new ServiceUnavailableException("AI provider is temporarily unavailable");
    }
  }

  private async retrieveCandidates(dto: AiRecommendationsDto, limit: number): Promise<Candidate[]> {
    if (dto.serviceSlug) {
      const related = await this.marketplace.listRelatedServices(dto.serviceSlug, Math.max(limit, 12));
      return related.map((s) => toServiceResponseDto(s));
    }
    const result = await this.marketplace.listPublicServices({
      q: dto.query,
      category: dto.category,
      city: dto.city,
      page: 1,
      limit: Math.max(limit * 2, 12),
      sort: ServiceSort.NEWEST,
    } as ListServicesQueryDto);
    return result.items.map((s) => toServiceResponseDto(s));
  }

  private async executeSearch(filters: ValidatedSearchFilters) {
    const result = await this.marketplace.listPublicServices({
      q: filters.q,
      category: filters.category,
      city: filters.city,
      type: filters.type,
      deliveryMode: filters.deliveryMode,
      minPrice: filters.minPriceCents,
      maxPrice: filters.maxPriceCents,
      page: 1,
      limit: 20,
      sort: ServiceSort.NEWEST,
    } as ListServicesQueryDto);
    return { items: result.items.map((s) => toServiceResponseDto(s)), meta: result.meta };
  }

  private async knownCities(): Promise<string[]> {
    const [serviceCities, areaCities] = await Promise.all([
      this.prisma.service.findMany({ where: { status: ServiceStatus.APPROVED, isActive: true, locationCity: { not: null } }, distinct: ["locationCity"], select: { locationCity: true }, take: 100 }),
      this.prisma.serviceArea.findMany({ distinct: ["city"], select: { city: true }, take: 100 }),
    ]);
    const cities = new Set<string>();
    for (const r of serviceCities) if (r.locationCity) cities.add(r.locationCity);
    for (const r of areaCities) if (r.city) cities.add(r.city);
    return [...cities];
  }
}

function deterministicReason(service: Candidate, dto: AiRecommendationsDto): string {
  if (dto.serviceSlug) return `Same category (${service.category.slug}) as the service you viewed.`;
  if (dto.city && service.locationCity?.toLowerCase() === dto.city.toLowerCase()) return `Available in ${service.locationCity}.`;
  if (dto.category && service.category.slug === dto.category.toLowerCase()) return `In the ${service.category.name} category.`;
  return "Recently listed and a close match to your context.";
}
