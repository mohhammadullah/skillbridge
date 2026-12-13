# SkillBridge Full AI Chat — Discovery Report

**Date:** 2026-12-13 · **Type:** Discovery/research only. **No implementation, accounts, keys, purchases, configuration changes, or provider calls were made.** AI remains disabled in all environments (`AI_ENABLED=false`, no keys configured). Pricing/terms below were read from official provider pages on this date and must be re-verified at purchase time.

## 1. Provider comparison (official sources, Dec 2026)

### OpenAI API
- **Models suitable for chat:** `gpt-6-luna` ($0.10 in / $0.50 out per 1M, cached $0.01), `gpt-6.1-terra` ($1/$5), `gpt-6.2-sol` ($2/$10), `gpt-6.2-astra` ($8/$40 flagship) — `developers.openai.com/api/docs/pricing`.
- **Free tier:** none ongoing. Prepaid billing (minimum $5 purchase; **auto-reload is ON by default at setup — must be disabled/limited**); credits expire after 1 year. Exception: eligible ChatGPT Pro ($100 tier→$100/mo, $200→$200, $500→$500) and Business (≤$500/workspace/mo) subscribers can claim linked API credits after 7 days — operator decision, not assumed.
- **Streaming/context:** Responses API streaming (SSE) ✓, ~922k max input on GPT-6 family, tool/function calling, structured outputs.
- **Privacy:** API inputs/outputs are not used for training; abuse-monitoring retention (typically ≤30 days, Zero-Data-Retention for eligible customers).

### Google Gemini API
- **Models:** `gemini-3.5-flash-lite` ($0.30/$2.50), `gemini-3.8-flash` ($0.75/$3.75 through 31 Dec 2026, **doubles 1 Jan 2027** to $1.50/$7.50), `gemini-4-hydrogen` ($1.50/$7.50), `gemini-4-neon` ($3/$15), `gemini-4-carbon` ($4/$20) — `ai.google.dev/gemini-api/docs/pricing`.
- **Free tier (genuine):** Flash-Lite family free with **500 RPD** (15 RPM, 250k TPM, read in AI Studio Oct 2026; limits now shown only in AI Studio and “not guaranteed”); main Flash models only **20 RPD** free — too small for evaluation beyond smoke tests. **Privacy caveat: free-tier content may be used to improve Google products (human review possible). Paid tier: not used.**
- **Streaming/context:** `streamGenerateContent` SSE ✓, 1M-token unified context, implicit caching.
- **Bengali:** officially supported understand+respond, incl. `bn-BD` (Google model/language documentation) — strongest documented Bengali claim of the candidates.

### Groq (open-model inference)
- **Models:** `openai/gpt-oss-20b` ($0.17/$0.36, ~1,000 tok/s), `openai/gpt-oss-120b` ($0.33/$0.71, ~500 tok/s), `qwen/qwen3.8-27b` preview ($0.80/$4.00); Llama lines moved to Enterprise/Contact-Sales — `console.groq.com/docs/models`.
- **Free tier (genuine, no card):** 30 RPM / 1,000 RPD / 8,000 TPM / **200k tokens/day** on GPT-OSS models — enough for staging evaluation and a tiny beta (~3k chat turns/mo), not production scale.
- **Streaming/context:** OpenAI-compatible chat API with streaming ✓, 131k context. Fastest time-to-first-token of the candidates.
- **Privacy:** verify current data-use terms at signup; treat free tier as synthetic-data-only until reviewed.

### Anthropic Claude (context candidate)
- **Models:** `claude-haiku-5-5` $0.10/$0.50 (≤100k-token prompts), `claude-sonnet-5-5` $2/$10, `claude-opus-5-5` $4/$20 — `platform.claude.com/docs/en/about-claude/pricing`.
- **Free tier:** none ongoing (pay-as-you-go). Streaming ✓, 1M context, not trained on API data.
- **Verdict:** Haiku pricing ties OpenAI Luna, but adopting it means a second SDK/wiring with no cost or Bengali advantage proven — keep as fallback only.

Bengali quality summary (qualitative, to be proven by golden-set eval in §9): Gemini documents `bn` explicitly and trains heavily multilingual; OpenAI GPT-6 family and Qwen/GPT-OSS are broadly multilingual; Claude likewise. Official language-support lists ≠ equal quality — the eval in §9 decides.

## 2. Recommended provider & model (staged, cost-led)

1. **Staging evaluation (no card, synthetic data only): Groq GPT-OSS-120B free tier** — zero spend, OpenAI-compatible API (fastest to wire behind the existing provider abstraction), fastest streaming. In parallel, **Gemini 3.5 Flash-Lite free tier** for a Bengali-quality comparison on synthetic prompts.
2. **Production candidate: OpenAI `gpt-6-luna`** — cheapest paid per-turn cost at chat token mix (§3), reuses the shipped SDK adapter/ledger/limits unchanged, and its privacy terms fit user chat content. **Switch to Gemini Flash-Lite (paid) only if** the Bengali golden eval shows a material quality gap (≈4× Luna’s cost, still only ~$29/mo at low volume).
3. Anthropic/DeepSeek/Mistral: not recommended for round one (no net advantage; DeepSeek/Mistral pricing was not verified from official pages in this pass).

## 3. Cost estimates (exact assumptions)

Assumptions per chat turn: **1,500 input tokens** (system + trimmed history + tool results) and **400 output tokens**. Volumes: Low 20k, Medium 200k, High 2M turns/month. Cost = turns/1000 × (1.5×inputPrice + 0.4×outputPrice), USD, standard (non-batch) rates; excludes caching discounts (history-prefix caching can only help).

| Model | $/1k turns | Low 20k/mo | Med 200k/mo | High 2M/mo |
|---|---|---|---|---|
| OpenAI GPT-6 Luna | **$0.35** | **$7** | **$70** | **$700** |
| Claude Haiku 5.5 (≤100k) | $0.35 | $7 | $70 | $700 |
| Groq GPT-OSS-20B | $0.40 | $8 | $80 | $800 |
| Groq GPT-OSS-120B | $0.78 | $15.60 | $156 | $1,560 |
| Gemini 3.5 Flash-Lite (paid) | $1.45 | $29 | $290 | $2,900 |
| Gemini 3.8 Flash (2026 paid) | $2.63 | $52.50 | $525 | $5,250 (doubles 2027) |
| OpenAI GPT-6.1 Terra | $3.50 | $70 | $700 | $7,000 |

Free-tier ceilings: Groq free ≈ 6M tok/mo ≈ **~3,100 turns/mo**; Gemini Flash-Lite free **500 req/day ≈ 15k turns/mo** (synthetic/eval only — privacy terms); OpenAI $0 (prepaid; possible ChatGPT-subscription credits benefit per §1). At SkillBridge’s current scale (tens of services, small user base), **Low volume is the realistic planning case: single-digit USD/month on Luna/Groq-20B.**

## 4. Proposed architecture

```
Browser (chat UI, streaming fetch reader)
  → Web BFF /api/ai/chat/** (session cookie, per-IP throttle)
  → Nest AiChatController (JWT + suspension gate)
  → AiChatService: context assembly (history window, token budget)
      ├─ Tool executors (server-side only, caller-scoped): search_services,
      │   get_public_service, my_bookings_summary, my_orders_summary, support_kb
      ├─ AiProvider.streamComplete (OpenAI Responses / Gemini / Groq-compat)
      └─ AiUsageService ledger + caps (existing) → ai_usage_events
  → SSE stream back through BFF (ReadableStream passthrough, no buffering)
```

- **General chat + SkillBridge tools in one conversation:** system prompt v2 (general assistant, respond in the user’s language incl. Bengali/code-switching) with tool definitions; the model may call read-only tools (max 3 iterations/turn); tool results are DATA (injection hierarchy as in Phase 8 prompts); personal-data tools take **no user-supplied ids** — they always scope to the authenticated caller. **No mutation/payment tools in v1** (chat can summarize bookings/orders, never create/cancel/pay/refund).
- **Persistence:** conversations/messages stored in SkillBridge DB (below); streaming deltas persisted on completion (one assistant row per turn); failed streams marked `FAILED` with no partial fabrication.
- **Keys:** server-side env only per provider (`OPENAI_API_KEY` existing pattern; add `GEMINI_API_KEY`/`GROQ_API_KEY` only if that provider is approved) — never `NEXT_PUBLIC_*`, never in responses/logs (existing config/error discipline).
- **Budgets:** reuse Phase 8 ledger + hard stops; add chat-specific daily cap (env-tunable, lower than feature cap), per-message output cap, one concurrent stream per user, history token budget with oldest-first trimming + optional summarization later.
- **Feature flags:** new `AI_CHAT_ENABLED` (default false) in addition to global `AI_ENABLED` + existing per-feature flags; UI gate `NEXT_PUBLIC_AI_CHAT_ENABLED` boolean only.

## 5. Phase 8 reuse assessment

**Reuse as-is:** `ai.config` (env pattern, kill switches), `AiProvider` interface + factory + OpenAI SDK adapter (extend with streaming), `AiUsageService` (ledger, daily/monthly caps, admin summary), `ai-guards` (PII scrub for logs/support reuse, output validators pattern), `ai-prompts` (KB + hierarchy pattern), controller auth pattern (`getAuthenticatedUser`), DTO/validation style, BFF route + `checkRateLimit` pattern, mock-provider testing approach, marketplace retrieval (`listPublicServices`/`listRelatedServices` for tools).
**Extend:** provider interface (`streamComplete`), config (chat flag/caps/provider choice), prompts (general system v2 + Bengali instruction), usage service (chat feature enum already fits `AiFeature` — add `CHAT`).
**New:** conversation/message persistence + ownership queries, context assembly/truncation, tool executors + loop, SSE streaming (API + BFF passthrough), chat UI page, chat-specific limits/retention & delete-my-data endpoint.

## 6. Database & API design (proposed, additive)

```sql
CREATE TYPE "AiChatRole" AS ENUM ('USER','ASSISTANT');
CREATE TABLE "ai_conversations" (
  id TEXT PK, "userId" TEXT FK→users ON DELETE CASCADE,
  title TEXT, provider TEXT NOT NULL, model TEXT,
  "promptVersion" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3), "deletedAt" TIMESTAMP(3));
CREATE TABLE "ai_messages" (
  id TEXT PK, "conversationId" TEXT FK→ai_conversations ON DELETE CASCADE,
  "userId" TEXT NOT NULL,  -- denormalized ownership key for isolation queries
  role "AiChatRole", content TEXT NOT NULL,
  "inputTokens" INT, "outputTokens" INT, status TEXT NOT NULL CHECK (status IN ('COMPLETED','FAILED')),
  "createdAt" TIMESTAMP(3));
-- indexes: (userId, updatedAt), (conversationId, createdAt)
```

Endpoints: `POST /api/ai/chat/conversations`, `GET /api/ai/chat/conversations` (own, paginated), `GET .../:id/messages` (own), `DELETE .../:id` (own, soft-delete + cascade on hard purge), `POST .../:id/messages` (SSE stream; body `{content}` ≤4k chars), `DELETE /api/ai/chat/conversations` (delete-all-mine for privacy). Every query filters `userId = caller` in the service layer (defense in depth, mirroring dispute/order ownership patterns); cross-user ids return 404, never 403-leaking existence.

## 7. Security & privacy plan

- AuthZ: JWT + suspension gate on every endpoint; ownership-scoped queries; admin usage endpoint unchanged (metadata only).
- Abuse/cost: per-user daily chat cap + monthly budget/token hard-stops (existing ledger), BFF + API throttles, 1 concurrent stream/user, max output tokens/turn, history window caps.
- Injection: catalog/user content delimited as DATA; tool results re-validated; tools read-only and caller-scoped; no tool can mutate payments/bookings/accounts.
- Privacy: chat content is new sensitive-at-rest data — access-controlled rows only, never logged (existing scrub discipline), **retention proposal: auto-purge conversations after 90 days inactive + on-demand delete-all** (owner decision), provider choice must match retention expectations (paid Gemini/OpenAI terms; **never free-tier Gemini/Groq for real user chats until their data-use terms are reviewed**). Disclosure line in UI: chats are stored in your SkillBridge account and sent to the configured AI provider.
- Keys: server env only; rotation documented in `docs/ops/AI_OPERATOR_READINESS.md` pattern.

## 8. Implementation roadmap (post-approval)

1. **CHAT-01 Schema+mock:** migration (above), conversation CRUD (non-streaming first), mock streaming provider in tests; unit/integration (isolation, budgets, disabled-by-default).
2. **CHAT-02 Provider streaming:** OpenAI Responses stream adapter behind existing interface; BFF SSE passthrough; timeout/abort handling.
3. **CHAT-03 Tools+context:** tool executors (public search/detail + own summaries + KB), context assembly/token trim, Bengali language instruction, red-team tests (other-user probes, injection in listings).
4. **CHAT-04 UI:** responsive chat page (thread list, streaming render, stop button, mobile layout), flag-gated; axe/390px checks.
5. **CHAT-05 Staging eval:** Groq-free + Gemini-free synthetic Bengali/English golden sets (≥50 prompts incl. SkillBridge tasks + refusals); pick production provider per §2; prepaid micro-budget only after approval.
6. **CHAT-06 Production decision:** owner-approved enablement (API key server-side, budgets set, AI_CHAT_ENABLED staging→prod), rollback = flag off.

## 9. Owner actions required before implementation

1. Approve the staged provider plan (§2) or redirect (e.g., Gemini-first).
2. Create accounts/keys yourself: Groq (free, no card) and/or Google AI Studio (free tier, synthetic eval only); OpenAI prepaid **$5 minimum with auto-reload OFF** (or confirm eligible ChatGPT-subscription credits) — keys go only into staging API env via password manager, never chat/git.
3. Set budget caps: monthly USD/token ceilings + per-user daily chat cap values.
4. Decide chat retention (proposed 90-day purge + delete-all) and UI disclosure wording.
5. Approve Bengali/English golden-set scope and the provider-pick gate after eval.

**Nothing was implemented, enabled, purchased, or called during this discovery.** AI remains disabled in production and staging.
