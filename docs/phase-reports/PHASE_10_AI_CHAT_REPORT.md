# Phase 10 — Full AI Chat (Groq free tier) Report

**Status:** Implemented on `feat/phase10-ai-chat` (from production `51b32c4`). **AI Chat is disabled by default** (`AI_CHAT_ENABLED=false`, no Groq key configured anywhere). **Nothing deployed** (staging deployment occurs only after explicit owner approval, per task instructions). No paid provider, account, credit, or subscription was created or used; tests ran exclusively against the deterministic mock provider.

## Commits

| Commit | Scope |
|---|---|
| `c6cb538` | Backend: `AiConversation`/`AiMessage` schema + additive migration `20261213150000_phase10_ai_chat`, Groq streaming provider (free-tier only), mock streaming, config (`AI_CHAT_*`, `GROQ_API_KEY`), chat service (CRUD, context assembly, marketplace grounding, caller summaries), SSE controller, ledger `CHAT` feature |
| `6bc0985` | Web: BFF chat routes (rate-limited, SSE passthrough), responsive chat UI (conversation list/rename/delete/new, streaming render), dashboard nav entry, SSE parser util |
| `ebbb0bf` | Grounding fixes from integration debugging (city/category fallback incl. Bengali city aliases, mock block parsing) + Phase 10 integration suite (10 tests) |
| this commit | This report |

## Architecture (as built)

Browser → web BFF `/api/ai/chat/**` (session cookie, 20/min/IP message throttle in BFF + per-user daily cap in API) → `AiChatController` (JWT + suspension gate) → `AiChatService` → **Groq provider only** (`createChatProvider` never builds a paid fallback; OpenAI provider remains available only to the pre-existing Phase 8 features). Streaming is SSE end-to-end (`data:` JSON events: `delta` / `done` / friendly `error`). Conversations persist owner-scoped (`userId` on every query; cross-user access returns 404); soft-delete per conversation, delete-all-mine endpoint. Context = system prompt (general chat, respond in the user's language incl. Bengali, DATA-hierarchy, no-mutation rules) + caller's own booking/order summary + marketplace candidate block when search intent is detected (server-side city/category detection incl. Bengali city aliases) + trimmed history window. The model has **no tools that mutate** — no booking/payment/refund/payout/account actions exist in chat v1. Usage ledger (`AiFeature.CHAT`, prompt version `phase10-v1`) records tokens/latency/status only — never content. Free-quota exhaustion (Groq 429) surfaces as a friendly rate-limit event with **no fabricated answer** and a FAILED ledger row; missing key likewise (verified: no key material in responses).

Provider/model policy: default `AI_CHAT_MODEL=openai/gpt-oss-20b` (production model on Groq free tier: 30 RPM / 1,000 RPD / 8k TPM / 200k tok/day at research time); `openai/gpt-oss-120b` is the higher-quality option on the same free limits — confirm availability on the owner's account at setup.

## Tests & results (executed locally)

- **API unit 230/230** (36 files) · **Web 14/14** (6 files incl. SSE parser Bengali-split test + chat page axe-clean disabled state)
- **Full integration 35/35**, incl. new `phase10-ai-chat` **10/10**: auth/401s, disabled 503s, mock streaming persistence + ledger, **Bengali golden turn** (Bengali reply citing the real seeded service), cross-user isolation (404 on get/rename/delete/send), rename/delete flow, daily-limit 429, forced rate-limit friendly error + FAILED ledger + no assistant row, Groq-without-key safe failure (no `sk-` leakage), validation 400s
- Typecheck + ESLint clean (both apps); API + web production builds green
- PR CI: recorded at review time (branch PR opened for evidence; not merged/deployed by this work)

**Not yet validated:** real Groq responses (Bengali quality, latency, free-quota behavior at 200k tok/day) — requires the owner's free key on staging; mock golden tests prove plumbing/grounding shapes only.

## Required owner actions (before any activation)

1. Create a **free Groq account** at console.groq.com (no card needed for the Free plan) and create an API key. **Do not paste the key into chat, git, tickets, or screenshots.** Add it yourself in Render → staging API service → Environment as `GROQ_API_KEY`, together with `AI_ENABLED=true`, `AI_CHAT_ENABLED=true` (and optionally `AI_CHAT_MODEL=openai/gpt-oss-120b` after checking free-tier availability on the account). Cadence: staging first, synthetic accounts only.
2. Confirm the chosen model's free-tier limits on the Groq console rate-limits page (they change; research-time values above).
3. Approve chat retention (proposed: 90-day auto-purge + delete-all-mine exists in API/UI) and the in-UI disclosure line.
4. After staging smoke (Bengali + English golden prompts), decide production enablement separately — production stays untouched until then.

## Limitations / follow-ups

Function-calling tool loop deferred (v1 uses server-side context injection) · history truncation is count-based (no summarization/tokenizer) · per-user concurrent-stream guard is per-process memory (single-instance assumption, same class as Phase 9 limiter) · no retention purge job yet (delete endpoints exist) · Bengali quality unverified against the real provider · Groq free-tier terms should be re-read at signup for data-use before any non-synthetic staging prompts.

**Recommendation:** approve staging activation with the owner's free Groq key for a bounded evaluation, then decide production (still free-tier-only unless limits bite, in which case revisit provider choice explicitly — no automatic paid fallback exists in code).
