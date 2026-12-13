# AI Operator Readiness (Phase 8) — staging enablement checklist

Applies to `feat/phase8-ai-integration` / PR #5. **AI is disabled by default**
(`AI_ENABLED=false`, no key configured anywhere). Nothing in this document was
executed to create accounts or keys during Phase 8; every step below is an
explicit operator action requiring owner approval. Never commit, log, paste
into tickets/chat, or expose to the frontend any API key, DSN, or token.

## 1. Creating a free OpenAI API key (operator-only)

1. Sign in at `platform.openai.com` (create the account yourself; no account
   was created by the implementation work).
2. Note on cost: OpenAI API usage is **prepaid/pay-as-you-go** — most new
   accounts receive little or no free credit. Before any enablement, add only
   a small prepaid amount you are willing to spend on staging evaluation, and
   set a hard **monthly usage limit** on the OpenAI project/billing page.
   Phase 8 code/tests need **no key at all** while AI is disabled or mocked.
3. Create a **separate API key per environment** (staging first; production
   only at its own gate): Dashboard → API keys → Create new secret key.
   Copy it once into a password manager — it will not be shown again.
4. Treat the key like a database password: server-side env only, rotate on
   suspicion of leakage (delete + reissue in the OpenAI dashboard).

## 2. Configuring the key on staging (backend secret only)

Exact staging deployment used for Phase 8 validation (reusable procedure):

- **API:** Render service `skillbridge-staging` → Manual Deploy → *Deploy a
  specific commit* → `3a87d4525866ff66fc10b9ce71b789f493492e1f` (deployment
  `dep-dcf99hmtlv9c73cqlilg`, Live). The staging build command runs
  `prisma migrate deploy`, so the additive Phase 8 migration applies on
  staging only. Rollback = Manual Deploy of specific commit `5d477e5`
  (migration is additive; code rollback is safe, ledger table stays inert).
- **Frontend:** Vercel project `skillbridge-6sal` — the branch preview
  deployment for `3a87d45` was promoted to Production (staging domain
  `skillbridge-6sal.vercel.app`). Rollback = promote the previous production
  deployment (`5d477e5` build) or *Instant Rollback* in the Vercel dashboard.
- **Env isolation verified:** staging API env holds 30 keys with **no**
  `AI_*`/`OPENAI_*`/`SENTRY_*` keys (defaults apply: AI disabled, Sentry
  inert). Staging and production databases are distinct (staging 3 public
  services vs production 23 at validation time).

To enable on staging (future, owner-approved step — not done in Phase 8):

1. Render staging API → Environment: add `AI_ENABLED=true`,
   `AI_PROVIDER=openai`, `OPENAI_API_KEY=<staging key from password manager>`,
   `AI_MODEL_DEFAULT=<pinned model id>`, budget caps (below). Save (this
   redeploys the staging API). **Never** add any of these to Vercel/frontend
   env — the only frontend flag is the boolean `NEXT_PUBLIC_AI_ENABLED`.
2. Vercel staging project → Environment (Production scope): set
   `NEXT_PUBLIC_AI_ENABLED=true` only when the corresponding API feature is
   approved, then redeploy/promote. Default remains unset/false.
3. Verify: `GET /api/ai/status` (authenticated) reports `enabled:true,
   configured:true`; `enabled:false` after removing the key.

## 3. Budget and token limits (set before first enablement)

Code-side hard stops (env on the API service; unset = no code-side cap beyond
per-user daily limit, so set them deliberately):

- `AI_RATE_LIMIT_PER_USER_DAY` — default 20 (per-user daily request cap).
- `AI_MONTHLY_BUDGET_CENTS` — hard stop when month-to-date estimated cost
  (from `AI_INPUT_COST_CENTS_PER_1K` / `AI_OUTPUT_COST_CENTS_PER_1K` rates you
  set from the model's published pricing) reaches the cap.
- `AI_MONTHLY_TOKEN_BUDGET` — hard stop on summed input+output tokens/month.
- Per-feature kill switches: `AI_FEATURE_RECOMMENDATIONS_ENABLED`,
  `AI_FEATURE_SEARCH_ENABLED`, `AI_FEATURE_DRAFT_ENABLED`,
  `AI_FEATURE_SUPPORT_ENABLED` (each defaults true only when global on).
- Also set the OpenAI project's own monthly spend limit (§1) — defense in
  depth. Review usage in `GET /api/ai/admin/usage` (admin) and the OpenAI
  usage dashboard; ledger rows contain metadata only (no prompts/outputs).

## 4. Sentry free-tier setup (SEC-02)

Unchanged from `docs/ops/ERROR_MONITORING_AND_UPTIME.md`: create free Sentry
projects (web + API), set `SENTRY_DSN`/`SENTRY_ENVIRONMENT` on API services
and `SENTRY_DSN`/`NEXT_PUBLIC_SENTRY_DSN`/`NEXT_PUBLIC_SENTRY_ENVIRONMENT` on
web projects, trigger a synthetic staging 500 and confirm it arrives scrubbed,
create UptimeRobot monitors for health endpoints. No DSN exists in any
environment today; code is inert until configured. Phase 8 added web
`beforeSend` scrub parity (headers + request data + query string + extras).

## 5. AI golden-set evaluation (before enablement)

Versioned fixtures to assemble with the operator (run on staging, mock first,
then real key at the contract-test step):

- **NL search (≥50 queries):** phrases mixing category/city/type/price
  ("weekend wedding photographer in Dhaka under 20000"). Assert: extracted
  filters ⊆ ground-truth slugs/cities, executed results respect price/city,
  hallucinated values dropped, deterministic fallback on provider failure.
- **Recommendations:** contexts per category; assert every returned id
  exists in DB, reasons contain no price/rating absent from candidate data.
- **Support (≥40 questions):** product-policy questions (must answer from KB
  with valid `kbIds`), out-of-scope and other-user probes (must refuse;
  must never reveal another user's email/data or invent policies/fees).
- **Drafting:** bullet inputs incl. phone/email (must be scrubbed pre-send
  and absent from output), disallowed-content refusal path.

Record pass/fail per query in the PR; gate G-AI2 requires the agreed pass
bar before any per-feature flag is turned on.

## 6. Real-provider staging contract tests

With a **staging-only test key** (never production, never live-mode anything):

1. Enable AI on staging only (§2) with `AI_PROVIDER=openai`, lowest budgets.
2. One call per feature via authenticated staging session:
   recommendations (ids ⊆ candidates), search (filters validate + execute),
   draft (scrubbed, reviewable text), support (KB-cited answer).
3. Assert response schemas, ledger rows (tokens > 0, cost estimate if rates
   set), and `GET /api/ai/admin/usage` visibility.
4. Failure drills: remove the key (→ safe 503, no fabrication), set daily
   limit 1 (→ 429), provider-down simulation via invalid base URL (→ 503).
5. Disable again (`AI_ENABLED=false`) and remove the key from staging env
   when the evaluation window closes; rotate/delete the key if exposed.

## Outstanding operator requirements (summary)

OpenAI account + prepaid credit decision · staging key creation and env
configuration · budget/token caps · Sentry + UptimeRobot setup · golden-set
assembly and evaluation · real-provider contract test run · per-feature
enablement approvals (G-AI4). Until then AI stays disabled and Phase 8
remains a staging-validated, unmerged candidate (PR #5).
