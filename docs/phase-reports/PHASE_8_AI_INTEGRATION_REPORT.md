# Phase 8 — AI Integration Report

**Status:** Implemented on branch `feat/phase8-ai-integration` (from production `5d477e5`). **AI remains disabled everywhere** (`AI_ENABLED=false` default; no keys configured; nothing deployed or merged by this work). No production configuration was changed.

## Commits

| Commit | Scope |
|---|---|
| `8f5041a` | `AiUsageEvent` ledger schema + additive migration `20261213140000_phase8_ai_foundation` |
| `7fecc2a` | AI-01..05 backend: config, OpenAI/Mock providers, guards, prompts/KB, ledger+limits service, features service, controller, module wiring, `openai` SDK dependency (API only) |
| `39d99a6` | SEC-02 web Sentry scrub parity, AI env documentation, SEC-03 isolated drill plan |
| `b096091` | Web BFF `/api/ai/*` (rate-limited) + flag-gated AI search box on Services page |
| `71c5931` | Phase 8 integration suite (10 tests) + `POST` 200s + mock grounding fix |
| `1ad13f5` | AI search box hidden-by-default test |

Plus this report commit.

## Architecture & provider choice

- **Backend-only** NestJS `AiModule` (`/api/ai/*`, JWT-authed, suspension-gated via `AuthService.getAuthenticatedUser`). Browser talks only to web BFF routes that proxy with the session cookie; **no key name/value ever reaches the frontend** (frontend flag is a boolean `NEXT_PUBLIC_AI_ENABLED` only).
- **Provider abstraction** (`AiProvider.complete`): official **OpenAI SDK (`openai` v7) Responses API** adapter (server-side key, `maxRetries: 0`, hard timeout via config, JSON-schema structured outputs where required) + a deterministic **Mock provider** for tests/dev. The mock is **refused when `NODE_ENV=production`** (factory-level), and no provider fabricates success — transport/HTTP failures surface as generic 503/504 with no provider detail.
- **Config (per-request env read):** `AI_ENABLED` (default `false`), per-feature kill switches (`AI_FEATURE_<FEATURE>_ENABLED`), `AI_PROVIDER`, `AI_MODEL_DEFAULT` (default `gpt-5-mini`), `AI_MODEL_CHEAP`, `AI_TIMEOUT_MS` (15s default, clamped), `AI_RATE_LIMIT_PER_USER_DAY` (20), optional monthly budget/token caps and per-1k cost rates for ledger estimates. Disabled-by-default was verified in tests.

## Features (all behind the flags; none activated)

- **AI-02 Recommendations:** candidates come from the existing DSC-05 deterministic related-services ranking (or public search); the model only re-ranks/explains with server-serialized candidate fields. Returned ids are validated ⊆ candidate set (unknown/duplicate ids dropped, reasons capped); invalid output falls back to the deterministic ordering, labeled `source: "deterministic"`.
- **AI-03 NL search:** model extracts a strict filter JSON (schema-enforced); server validates category slugs/cities against DB ground truth (hallucinated values dropped + reported), enums and price bounds enforced, then executes the existing `MarketplaceService.listPublicServices`. No provider SQL/code ever runs. Provider failure → plain keyword-search fallback, labeled deterministic.
- **AI-04 Drafting:** phone/email patterns are stripped **before** provider send (`piiRemoved` flagged; empties rejected 400); output length-capped and fence-unwrapped; returned as a draft for human review — never auto-sent or persisted.
- **AI-05 Support:** answers only from the curated in-repo KB (`ai-prompts.ts`, platform-behavior facts only) with structured `kbIds` validation — unknown ids dropped, empty → standard out-of-scope refusal; account context is the caller's own counts only (no emails/names/other-user data fields sent; email-shaped output redacted).

## Security controls

Disabled-by-default kill-switch + per-feature switches; server-side key only; strict DTO validation (lengths/enums); BFF per-IP rate limits (20/min) **plus** backend per-user daily caps and monthly budget/token hard-stops enforced before any provider call; usage ledger (metadata only — **no prompt/output content stored**); prompt-injection hierarchy in every system prompt with output validation as the enforcement layer; PII scrubbing for drafts; generic error mapping (provider messages/keys never logged or returned; failures logged by error name only); admin-only usage endpoint (`GET /api/ai/admin/usage`, ADMIN role + service assert).

## SEC-02 readiness

Verified in code: API Sentry (scrubbed headers/data/query/extras, traces off, only when `SENTRY_DSN` set), web server + client configs, edge intentionally SDK-free. This phase brought **web scrubbing to parity with the API** (request data + query string + extras). Missing DSNs fail safe everywhere (verified by inspection; SDKs lazy/guarded). **Monitoring is NOT active** — no DSN exists in any environment and no accounts were created. Operator remainder unchanged: create free Sentry projects, set `SENTRY_DSN`/`NEXT_PUBLIC_SENTRY_DSN`/`SENTRY_ENVIRONMENT` per environment, verify a scrubbed synthetic 500 on staging, create UptimeRobot monitors (`docs/ops/ERROR_MONITORING_AND_UPTIME.md`).

## SEC-03 restore drill (executed, isolated local only)

Added the pre-release isolated drill plan to `docs/ops/BACKUP_RESTORE_RUNBOOK.md`, then executed it against the **local dev cluster only** (never production): `pg_dump -Fc` (8,086,940 bytes) → restore into throwaway `skillbridge_restore_drill_phase8` with `pg_restore --exit-on-error` in 16s → row counts identical (`users` 20/20, `services` 3/3) → drill DB dropped, dump deleted, verified gone. Production backup/restore itself remains operator procedure (fresh dump + private off-site copy taken for the Phase 7 release; restore-into-production remains an incident procedure, never drilled against prod).

## Tests & results (executed locally on this branch)

- **API unit: 225/225** (35 spec files; +18 new AI tests: guards incl. injection-shaped payloads, config defaults/kill-switches, mock-in-production refusal, missing-key behavior, ledger limits with fake prisma).
- **Web: 9/9** (site-header, admin axe ×5, AI search-box hidden-by-default).
- **Integration: 33/33 suites locally**, including new `phase8-ai-workflows` (**10/10**): auth/401s, disabled 503s + deterministic fallbacks, mock-enabled grounded recommendations, NL-search filter validation + execution, draft PII scrub, support KB-only/refusal/cross-user probe, ledger correctness, daily-limit 429, missing-key safe 503 (no `sk-` leakage), oversized-input 400s. Mock provider only — **zero real API credits consumed**.
- **Typecheck** (API+web) clean, **ESLint** clean (both `src`), **API+web production builds** green.
- PR CI on this branch to be recorded at merge-review time; not merged/deployed by this work.

## Remaining operator requirements (before any enablement)

1. Create the (free) OpenAI project/key **server-side only** and set API env (`AI_ENABLED=true` only when the owner approves a feature-by-feature rollout; start with one feature + staging).
2. SEC-02 Sentry/UptimeRobot setup (above).
3. Golden-set evaluation (NL queries, support Q&A) and a **real-provider staging contract test** with a test key (never production, never live keys in tests) per the AI plan gates G-AI1–G-AI4.
4. UI surfaces beyond the flag-gated search box (recommendation rail swap-in, draft buttons in editors, support widget) when a feature is approved for staging enablement.
5. Cost alarms: review `/api/ai/admin/usage` monthly; set `AI_MONTHLY_BUDGET_CENTS`/token budget before enabling.

## Why AI remains disabled

Deliberate: `AI_ENABLED` defaults false, no provider key exists in any environment, the mock provider is production-blocked, and the phase gate requires owner-approved, feature-by-feature staging enablement with a real (test) key and golden-set pass first. With the flag off, drafting/support return 503 and recommendations/search serve the pre-existing deterministic behavior — zero production behavior change.

**Next recommended phase: Phase 9 — Final Regression & Launch Readiness** (per master roadmap), with AI enablement as a separate owner-approved gate thereafter.

## Staging validation addendum (2026-12-13, staging only)

PR #5 re-reviewed against production `5d477e5` (38 files incl. docs), then deployed **to staging only** by specific commits — PR #5 was not merged and production was not touched:

- **API:** Render `skillbridge-staging` Manual Deploy of exact commit `3a87d4525866ff66fc10b9ce71b789f493492e1f` (deployment `dep-dcf99hmtlv9c73cqlilg`, Live). Staging build command includes `prisma migrate deploy`, so migration `20261213140000_phase8_ai_foundation` applied on staging (successful `&&`-chained build + live service). Isolation re-verified: staging env has 30 keys with no `AI_*`/`OPENAI_*`/`SENTRY_*` entries; staging DB distinct from production (3 vs 23 public services).
- **Frontend:** Vercel `skillbridge-6sal` preview for `3a87d45` promoted to Production (production rebuild, Ready) — staging domain only.
- **Disabled-mode verification (authenticated synthetic customer, browser):** `GET /api/ai/status` → `enabled:false, configured:false`, all four features false; draft/support → **503** “AI features are disabled”; recommendations → **200 deterministic** fallback with real candidate items; NL search → **200 deterministic**; AI search box absent from `/services` (flag off in build); admin usage unauthenticated → 401 on the API (no BFF route by design; authenticated 403 proven in integration). No provider calls or credits: disabled paths never construct a provider and no key exists on staging.
- **No regressions:** services list (3 items preserved), bookings/payments/messages pages render for the customer; console clean on page reloads (earlier 503/404 entries were from the disabled-AI probe fetches themselves).
- **Rollback (documented):** API = Manual Deploy of `5d477e5` (ledger migration additive/inert); frontend = promote previous production deployment / Instant Rollback in Vercel.
- Operator enablement procedure (key creation, backend-only staging env, budgets, Sentry, golden sets, real-provider contract tests): `docs/ops/AI_OPERATOR_READINESS.md`.

**Recommendation: GO for a future production-merge decision on PR #5** (staging-validated, disabled-by-default, additive migration, CI green) — with AI enablement itself remaining a separate owner-approved, per-feature gate after key/budget/golden-set steps. No production merge or deployment was performed in this validation.
