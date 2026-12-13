import {
  AiProviderRateLimitError,
  AiProviderUnavailableError,
  type AiChatCompletionRequest,
  type AiCompletionRequest,
  type AiCompletionResult,
  type AiProvider,
  type AiStreamChunk,
} from "./ai-provider.interface";
import { mockAllowed } from "./ai.config";

/**
 * Deterministic test/dev double (AI-01). Instantiable ONLY outside
 * production (factory enforces via mockAllowed); makes no network calls and
 * spends nothing. It derives its outputs mechanically from the grounded
 * context the service serialized into the request, so integration tests can
 * assert grounding/validation paths end-to-end without a real key.
 */
export class MockAiProvider implements AiProvider {
  public readonly name = "mock";

  public async complete(request: AiCompletionRequest): Promise<AiCompletionResult> {
    if (!mockAllowed()) throw new AiProviderUnavailableError();
    const usage = { inputTokens: 10, outputTokens: 10 };
    if (request.feature === "RECOMMENDATIONS") {
      const ctx = extractJson<{ candidates: Array<{ id: string; title: string; categorySlug?: string }> }>(request.input, "CANDIDATES_JSON:");
      const items = [...(ctx?.candidates ?? [])].reverse().map((c) => ({
        id: c.id,
        reason: c.categorySlug ? `Same category (${c.categorySlug}) as your context.` : `Related to "${c.title}".`,
      }));
      return { text: JSON.stringify({ items }), ...usage };
    }
    if (request.feature === "SEARCH") {
      const ctx = extractJson<{ query: string; categories: Array<{ slug: string; name: string }>; cities: string[] }>(request.input, "QUERY_JSON:");
      const query = (ctx?.query ?? "").toLowerCase();
      let category: string | null = null;
      for (const c of ctx?.categories ?? []) {
        const tokens = c.slug.split("-").filter(Boolean);
        if (tokens.length > 0 && tokens.every((t) => query.includes(t))) { category = c.slug; break; }
        if (c.name && query.includes(c.name.toLowerCase())) { category = c.slug; break; }
      }
      let city: string | null = null;
      for (const name of ctx?.cities ?? []) {
        if (name && query.includes(name.toLowerCase())) { city = name; break; }
      }
      const under = /under\s+([\d,]+)/i.exec(query);
      const maxPriceCents = under ? Number(under[1].replace(/,/g, "")) * 100 : null;
      const type = /\bphysical\b/.test(query) ? "PHYSICAL" : /\bdigital\b|\bonline\b/.test(query) ? "DIGITAL" : null;
      const deliveryMode = /\bonsite\b|\bin-person\b|\bin person\b/.test(query) ? "ONSITE" : /\bremote\b|\bonline\b/.test(query) ? "REMOTE" : null;
      return { text: JSON.stringify({ q: null, category, city, type, deliveryMode, minPriceCents: null, maxPriceCents }), ...usage };
    }
    if (request.feature === "DRAFT") {
      const ctx = extractJson<{ kind: string; text: string }>(request.input, "DRAFT_JSON:");
      const text = (ctx?.text ?? request.input).trim();
      return { text: `Polished draft: ${text}`, ...usage };
    }
    // SUPPORT
    const ctx = extractJson<{ question: string; kb: Array<{ id: string; keywords: string[] }> }>(request.input, "SUPPORT_JSON:");
    const q = (ctx?.question ?? "").toLowerCase();
    let best: string | null = null;
    let bestScore = 0;
    for (const entry of ctx?.kb ?? []) {
      const score = entry.keywords.filter((k) => q.includes(k.toLowerCase())).length;
      if (score > bestScore) { bestScore = score; best = entry.id; }
    }
    if (best && bestScore > 0) {
      return { text: JSON.stringify({ answer: `Mock grounded answer referencing help topic ${best}.`, kbIds: [best] }), ...usage };
    }
    return { text: JSON.stringify({ answer: "I can only help with SkillBridge platform topics.", kbIds: [] }), ...usage };
  }

  /** Deterministic streaming double for chat tests (word-chunked canned replies; Bengali-aware). */
  public async *streamComplete(request: AiChatCompletionRequest): AsyncIterable<AiStreamChunk> {
    if (!mockAllowed()) throw new AiProviderUnavailableError();
    if (process.env.AI_MOCK_FORCE_RATE_LIMIT === "true") throw new AiProviderRateLimitError();
    const all = request.messages.map((m) => m.content).join("\n");
    const lastUser = [...request.messages].reverse().find((m) => m.role === "user")?.content ?? "";
    const isBengali = /[\u0980-\u09FF]/.test(lastUser);
    let text: string;
    const market = /MARKETPLACE_DATA:\n(\{[\s\S]*?\})\n/.exec(all);
    if (market) {
      try {
        const parsed = JSON.parse(market[1]) as { services?: Array<{ title: string; slug: string }> };
        const titles = (parsed.services ?? []).map((s) => s.title).join(", ");
        text = isBengali ? `আমি আপনার জন্য প্রাসঙ্গিক সার্ভিস পেয়েছি: ${titles}।` : `I found some relevant services for you: ${titles}.`;
      } catch {
        text = isBengali ? "আমি SkillBridge AI সহকারী। কীভাবে সাহায্য করতে পারি?" : "I am the SkillBridge AI assistant. How can I help?";
      }
    } else if (isBengali) {
      text = `স্বাগতম! আমি SkillBridge AI সহকারী। আপনি বলেছেন: ${lastUser.trim().slice(0, 80)} — আমি বাংলায় সাহায্য করতে পেরে খুশি।`;
    } else {
      text = `I am the SkillBridge AI assistant. You said: ${lastUser.trim().slice(0, 80)}`;
    }
    const words = text.split(/\s+/).filter(Boolean);
    for (let i = 0; i < words.length; i++) {
      yield { type: "delta", text: (i === 0 ? "" : " ") + words[i] };
    }
    yield { type: "done", inputTokens: 25, outputTokens: words.length };
  }
}

function extractJson<T>(input: string, marker: string): T | null {
  const idx = input.indexOf(marker);
  if (idx < 0) return null;
  const rest = input.slice(idx + marker.length);
  const start = rest.indexOf("{");
  const end = rest.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(rest.slice(start, end + 1)) as T;
  } catch {
    return null;
  }
}
