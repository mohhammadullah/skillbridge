import type { DeliveryMode, ServiceType } from "@skillbridge/prisma";

/**
 * Pure guardrail validators (AI-01). Everything the provider returns is
 * untrusted: these functions are the only path from provider output to
 * behavior, and they never execute provider-supplied code/SQL — worst case
 * an invalid value is dropped and the deterministic baseline is used.
 */

/** Rough token estimate used only for context budgeting (never for billing — providers report real usage). */
export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

/**
 * Trim oldest history messages until the estimated total fits the budget.
 * Always keeps at least the newest message and never mutates the input.
 */
export function trimChatHistory<T extends { content: string }>(messages: T[], maxEstimatedTokens: number): T[] {
  if (maxEstimatedTokens <= 0) return messages.slice(-1);
  const kept = [...messages];
  let total = kept.reduce((n, m) => n + estimateTokens(m.content), 0);
  while (kept.length > 1 && total > maxEstimatedTokens) {
    const removed = kept.shift() as T;
    total -= estimateTokens(removed.content);
  }
  return kept;
}

export function parseJsonText(text: string): unknown | null {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
const PHONE_RE = /(?:\+880|880|0)?1[3-9]\d{8}\b|\+?\d[\d\s-]{8,}\d/g;

/** AI-04 PII scrub (plan: strip phone/email patterns before provider send; descriptions are public). */
export function scrubPii(text: string): { text: string; removedCount: number } {
  let removedCount = 0;
  const withoutEmails = text.replace(EMAIL_RE, () => {
    removedCount += 1;
    return "[removed]";
  });
  const withoutPhones = withoutEmails.replace(PHONE_RE, (m) => {
    // Avoid mangling long plain numbers that are unlikely to be phones (ids, years in ranges).
    const digits = m.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 15) return m;
    removedCount += 1;
    return "[removed]";
  });
  return { text: withoutPhones, removedCount };
}

export interface GroundedRecommendation {
  id: string;
  reason: string;
}

/** Keep only ids that exist in the server-retrieved candidate set (plan: unknown IDs dropped). */
export function validateRecommendations(raw: unknown, candidateIds: ReadonlySet<string>, limit: number): GroundedRecommendation[] {
  if (!raw || typeof raw !== "object") return [];
  const items = (raw as { items?: unknown }).items;
  if (!Array.isArray(items)) return [];
  const seen = new Set<string>();
  const out: GroundedRecommendation[] = [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const id = (item as { id?: unknown }).id;
    const reasonRaw = (item as { reason?: unknown }).reason;
    if (typeof id !== "string" || !candidateIds.has(id) || seen.has(id)) continue;
    const reason = typeof reasonRaw === "string" ? reasonRaw.trim().slice(0, 200) : "";
    seen.add(id);
    out.push({ id, reason });
    if (out.length >= limit) break;
  }
  return out;
}

export interface ValidatedSearchFilters {
  q?: string;
  category?: string;
  city?: string;
  type?: ServiceType;
  deliveryMode?: DeliveryMode;
  minPriceCents?: number;
  maxPriceCents?: number;
}

const SERVICE_TYPES = new Set<string>(["DIGITAL", "PHYSICAL"]);
const DELIVERY_MODES = new Set<string>(["REMOTE", "ONSITE", "HYBRID"]);

/**
 * Validate provider-extracted filters against server-side ground truth.
 * Unknown categories/cities and malformed values are dropped (recorded in
 * `dropped`), never passed to the search query.
 */
export function validateSearchFilters(
  raw: unknown,
  ctx: { categorySlugs: ReadonlySet<string>; cities: ReadonlySet<string> },
): { filters: ValidatedSearchFilters; dropped: string[] } {
  const filters: ValidatedSearchFilters = {};
  const dropped: string[] = [];
  if (!raw || typeof raw !== "object") return { filters, dropped: ["<unparseable>"] };
  const obj = raw as Record<string, unknown>;

  if (typeof obj.q === "string" && obj.q.trim()) filters.q = obj.q.trim().slice(0, 120);
  else if (obj.q !== null && obj.q !== undefined) dropped.push("q");

  if (typeof obj.category === "string" && obj.category.trim()) {
    const slug = obj.category.trim().toLowerCase();
    if (ctx.categorySlugs.has(slug)) filters.category = slug;
    else dropped.push("category");
  } else if (obj.category !== null && obj.category !== undefined) dropped.push("category");

  if (typeof obj.city === "string" && obj.city.trim()) {
    const wanted = obj.city.trim().toLowerCase();
    const canonical = [...ctx.cities].find((c) => c.toLowerCase() === wanted);
    if (canonical) filters.city = canonical;
    else dropped.push("city");
  } else if (obj.city !== null && obj.city !== undefined) dropped.push("city");

  if (typeof obj.type === "string" && SERVICE_TYPES.has(obj.type)) filters.type = obj.type as ServiceType;
  else if (obj.type !== null && obj.type !== undefined) dropped.push("type");

  if (typeof obj.deliveryMode === "string" && DELIVERY_MODES.has(obj.deliveryMode)) filters.deliveryMode = obj.deliveryMode as DeliveryMode;
  else if (obj.deliveryMode !== null && obj.deliveryMode !== undefined) dropped.push("deliveryMode");

  const price = (key: "minPriceCents" | "maxPriceCents") => {
    const v = obj[key];
    if (v === null || v === undefined) return;
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 1000000000) filters[key] = v;
    else dropped.push(key);
  };
  price("minPriceCents");
  price("maxPriceCents");
  if (filters.minPriceCents !== undefined && filters.maxPriceCents !== undefined && filters.minPriceCents > filters.maxPriceCents) {
    delete filters.minPriceCents;
    delete filters.maxPriceCents;
    dropped.push("priceRange");
  }
  return { filters, dropped };
}

export function validateDraftText(text: string): string {
  let out = text.trim();
  const fence = /^```(?:\w*)\n([\s\S]*?)\n```$/.exec(out);
  if (fence) out = fence[1].trim();
  return out.slice(0, 4000);
}

/** Support answers must never leak contact details; redact anything email-shaped. */
export function sanitizeSupportAnswer(text: string): string {
  return text.replace(EMAIL_RE, "[redacted]").trim().slice(0, 2000);
}
