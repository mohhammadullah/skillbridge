# Frontend QA Report

**Date:** 2026-12-09  
**Scope:** Phase 14 (partial) — Vitest setup + auth CTA bug fix + real browser smoke

## Unit/component tests (Vitest)
- Setup: Vitest + React Testing Library + jsdom + jest-dom (`apps/web/vitest.config.mts`, `apps/web/src/test/setup.ts`)
- Test: `apps/web/src/components/site-header.test.tsx` — **3/3 PASS**
  - loading session => no guest CTAs, loading placeholder shown
  - unauthenticated => Sign in / Get started shown, Dashboard hidden
  - authenticated => Dashboard shown, guest CTAs hidden

## Build/typecheck
- `pnpm --filter @skillbridge/web typecheck` — PASS
- `pnpm --filter @skillbridge/web build` — PASS

## Real browser smoke (localhost, browse tool)
- Local API (localhost:4000) and web (localhost:3001) started.
- Homepage guest (after logout): header shows **Sign in / Get started**; hero shows **Become a provider**. PASS.
- Authenticated session (existing local synthetic account): header shows **Dashboard**; hero shows **Go to dashboard**; dashboard shows signed-in user workspace. PASS.
- Logout flow: menu Logout redirected to `/login`. PASS.
- Mobile viewport (390x844) snapshot: guest CTAs rendered, nav collapsed. PARTIAL (snapshot-only).

## Auth UI bug status
- Reported bug (navbar/hero guest CTAs shown while authenticated): **FIXED (code + component test + browser smoke evidence)**.
- Root cause: `SiteHeader` and home page CTAs rendered guest buttons when `user` was null during loading or without loading-aware handling.
- Fix: auth loading placeholder + authenticated Dashboard CTA in header/home CTAs.

## Not tested / blocked
- Playwright automated suite: NOT INSTALLED/RUN (Vitest added; Playwright not added this pass).
- Full 360/768/1440 responsive pass: NOT TESTED.
- Real register/login with new synthetic account in browser: NOT RUN (existing local session used for authenticated check).
- Cross-role browser E2E (customer/seller/provider/admin): NOT RUN.