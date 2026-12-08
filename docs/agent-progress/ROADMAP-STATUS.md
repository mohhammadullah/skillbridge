# SkillBridge Roadmap Status

Updated: 2026-12-08 (local, Phase 16 local checks run)

## Phase status (evidence-based)
- Phase 1-14.5.9.1: implemented locally (not fully re-audited this pass). Prior full API PG suite 101 pass / 0 fail; this pass reran 22 PG integration suites => 101 pass / 0 fail.
- Phase 15 (UI/UX redesign): CODE-COMPLETE for existing routes (Groups A-F). Web typecheck/lint/build PASS. **Browser visual QA NOT PERFORMED** (no browser tooling).
- Phase 16 (safe local engineering/deployment readiness): PARTIAL-COMPLETE (local evidence).
  - DONE: API/web typecheck+lint+build PASS. 22 relevant PostgreSQL integration suites PASS (101/0). Security/architecture code inspection completed (auth/JWT/RBAC/ownership BFF HttpOnly cookies, socket ticket auth+room authorization, SSLCommerz signature/store_id/server validation/idempotency/risk hold, refund/payout/ledger/reconciliation safety, validation/CORS/migrations/env naming). Deployment readiness inspection documented.
  - NOT COMPLETE / BLOCKED: real browser QA (environment), real SSLCommerz sandbox/live E2E (external creds + public HTTPS callbacks/IPN), production deploy/env changes (approval required).

## External blocker (explicit)
- SSLCommerz sandbox/live transaction verification BLOCKED until real merchant credentials and deployed public HTTPS callback/IPN URLs are provided/configured.

## Next safe actions (when unblocked/approved)
1. Run manual/browser QA checklist on staging (or provide browser automation).
2. Configure real SSLCommerz sandbox creds + public HTTPS callback/IPN URLs on deployed API; execute controlled sandbox transaction and record evidence.
3. Add rate limiting for auth/payment/webhook endpoints (small hardening change) if approved.
4. Review/commit dirty worktree in approved small batches (never git add .).
