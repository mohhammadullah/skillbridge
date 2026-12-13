# SkillBridge — AI Implementation Plan

Companion to `SKILLBRIDGE_MASTER_DEVELOPMENT_ROADMAP.md` Phase 8 (AI-01…AI-05).

**Status (2026-12-13): implemented backend-only on `feat/phase8-ai-integration`, disabled by default** (`AI_ENABLED=false`, no keys configured, mock provider production-blocked). See `docs/phase-reports/PHASE_8_AI_INTEGRATION_REPORT.md`. Enablement remains gated per feature (G-AI1–G-AI4 below) with owner approval; nothing here is deployed or active for production users.

## Principles (non-negotiable)

1. **Grounded or nothing.** AI output may only rank, summarize, rephrase, or explain records that exist in SkillBridge's database. It must never invent listings, freelancers, prices, ratings, availability, or policies. Every AI-surfaced item links to a real record rendered from DB data.
2. **Backend-only keys.** The OpenAI API key lives exclusively in API env (`OPENAI_API_KEY`, never `NEXT_PUBLIC_*`), never in the web app, never committed, never logged. The browser talks only to SkillBridge BFF/API routes.
3. **Deterministic fallback.** Every AI feature degrades to the current non-AI behavior when the provider is disabled, rate-limited, or down (`AI_ENABLED=false` default).
4. **Cost & abuse controls from day one.** Per-user/IP quotas, output caps, caching, and monthly spend alarms precede any user-facing launch.
5. **No silent policy drift.** AI never quotes prices/fees/policies from memory — numbers come from server-side data passed into the prompt/context and are re-validated server-side on any action.

## Architecture

```
Browser → Web BFF (/api/ai/**) → NestJS AiModule → OpenAI Responses API (official `openai` SDK)
                                      │
                                      ├─ Grounding service: candidate retrieval from Postgres
                                      │   (services/products/freelancers/projects, approved+active only)
                                      ├─ Guardrails: input validation, PII scrubbing, output schema validation
                                      └─ Usage ledger: per-user/day counters (DB) + provider usage reporting
```

- Use the **official OpenAI SDK** server-side (`openai` npm package in `apps/api` only) and the **Responses API** (`client.responses.create`) — no chat-completions legacy path, no SDK in the web app.
- Model choice: pin an explicit model id per feature in env (`AI_MODEL_DEFAULT`, optional `AI_MODEL_CHEAP` for classification/extraction). Never hard-code a floating "latest" alias in code paths that affect ordering/prices.
- Structured outputs: request JSON-schema responses for ranking/extraction tasks; validate with zod/class-validator before use; free-text only for assistant prose (still schema-wrapped with citations).
- Retrieval: SQL-first candidate generation (filters: category, budget, location, availability, rating, recency), capped at ~50 candidates serialized compactly (id, title, price, currency, rating, city, tags). The model re-ranks/explains; the server re-fetches final entities by ID and renders canonical data. IDs returned by the model that don't match candidates are dropped.

## Features (in dependency order)

### AI-01 · Foundation (P1 within AI phase) — Size M
`AiModule` behind `AI_ENABLED=false` default; env: `OPENAI_API_KEY` (backend only), `AI_MODEL_DEFAULT`, `AI_MONTHLY_BUDGET_BDT/USD` cap, `AI_RATE_LIMIT_PER_USER_DAY`. Usage ledger table (`AiUsageEvent`: userId, feature, tokensIn/Out, estimatedCostCents, createdAt) + admin-visible counters. Kill-switch checked per request. Health: provider-status-style endpoint reports `ai: {enabled, configured}` without secrets.
Acceptance: disabled by default (zero behavior change); enabled on staging with test key, one internal endpoint round-trips; ledger rows written.

### AI-02 · Grounded recommendations (P2) — Size M
"Similar services / Good matches for your budget" rails and proposal-page freelancer suggestions.
Flow: server retrieves candidates (deterministic, DSC-05 baseline first — AI only re-ranks DSC-05 output) → model returns ranked IDs + one-line DB-grounded reasons → server re-fetches and renders. Cache per (feature, context-hash) ~15 min.
Deps: DSC-01 (search/index groundwork), DSC-05 (deterministic baseline to compare against). Acceptance: every shown item exists in DB; reasons contain no price/rating absent from candidate payload (snapshot tests); latency budget p95 < 2.5s with timeout→fallback.

### AI-03 · Natural-language search (P2) — Size M
Free-text query ("weekend wedding photographer in Dhaka under 20000") → structured filter extraction (schema-validated JSON: category, location, priceMax, type, deliveryMode, keywords) → existing search API executes. The model never returns listings directly.
Deps: DSC-01. Safety: extraction failure → plain keyword search fallback; user sees applied filters chips and can edit them. Acceptance: golden-query set (≥50 queries) executes to non-empty correct-filter result sets on staging catalog; hallucinated filter values (unknown categories) are dropped server-side.

### AI-04 · Proposal & service-description assistant (P3) — Size M
Freelancer-side drafting help: paste bullets → polished description/proposal within platform length/policy limits; requires final human review (prefill, never auto-submit). PII scrub: warn/strip phone/email patterns before send (descriptions are public).
Deps: FREE-05 (image forms share the editor surface — sequence after or parallel-safe). Acceptance: output passes existing DTO validation unchanged; disallowed-content refusal path tested; no auto-publish path exists.

### AI-05 · Customer-support assistant (P3) — Size L
RAG over *curated* help content only (policies, help articles authored in-repo) + account-context tools (order status lookup by ID with ownership checks). Hard refusal outside knowledge scope → human support path (report/dispute links). No payments actions, no profile edits.
Deps: COMM-04 (email/support intake), SEC-02 (observability for assistant errors). Acceptance: grounded-answer eval set (≥40 Qs, zero invented policies), ownership-checked tool calls only, red-team prompts (price promises, other-user data) refused.

## Data, privacy & safety

- Send only candidate IDs + minimal public fields; never send passwords, tokens, emails, phone numbers, chat contents, or payment data to the provider. Support assistant: account data fetched server-side per-request and minimized; summaries only.
- Retention: provider-side retention settings documented per feature; user text in AI-04 is draft content the user submits — disclose in UI copy ("sent to an AI provider for editing").
- Prompt-injection: listing titles/descriptions are untrusted input — delimit and instruct hierarchy; output schema validation + ID re-fetch make injection impact cosmetic at worst.
- Minors/safety: no image generation, no open-ended roleplay persona for support; fixed system instructions versioned in repo.

## Cost controls

Per-user daily caps (e.g. 20 AI-02/03 calls, 10 AI-04 drafts), global monthly budget env with hard stop at 100% (features return deterministic fallbacks), response caching, TL;DR-length output caps (`max_output_tokens` per feature), usage ledger alarms at 50/80/100%. Track cost per feature in admin analytics (ADM-02 surface later).

## Testing strategy (genuine API integration testing)

- Unit: extraction/ranking parsers against fixtures, grounding validators (unknown IDs dropped), quota/budget logic — no network (mock SDK client, pattern follows existing provider unit specs).
- Contract (staging only, test key): each feature executes one real Responses API call; assertions on schema shape + grounding (all returned IDs ⊆ candidate set).
- Golden sets: NL-search queries, recommendation contexts, support Qs — versioned in repo, run on staging before enabling per-feature flags.
- Abuse: rate-limit, budget-exhaustion, provider-down, malformed-output drills on staging; browser E2E for each user-facing surface.
- No AI test ever runs against production or with live keys.

## Rollout gates

G-AI1: AI-01 foundation + ledger + kill-switch verified on staging. G-AI2: per-feature golden-set pass + cost projection signed off. G-AI3: staging browser E2E per feature. G-AI4: production enable per feature flag (env-only, reversible in seconds), one feature at a time, with rollback = flag off. Live payments and AI are independent gates — neither enables the other.
