# Frontend QA Report

**Date:** 2026-12-09  
**Scope:** Phase 14/14B (partial) — Vitest setup + auth CTA bug fix + real browser smoke + Playwright smoke

## Unit/component tests (Vitest)
- Setup: Vitest + React Testing Library + jsdom + jest-dom (`apps/web/vitest.config.mts`, `apps/web/src/test/setup.ts`)
- Test: `apps/web/src/components/site-header.test.tsx` — **3/3 PASS**
  - loading session => no guest CTAs, loading placeholder shown
  - unauthenticated => Sign in / Get started shown, Dashboard hidden
  - authenticated => Dashboard shown, guest CTAs hidden

## Build/typecheck
- `pnpm --filter @skillbridge/web typecheck` — PASS
- `pnpm --filter @skillbridge/web build` — PASS

## Real browser smoke (localhost, manual browse tool)
- Local API (localhost:4000) and web (localhost:3001) started.
- Homepage guest (after logout): header shows **Sign in / Get started**; hero shows **Become a provider**. PASS.
- Authenticated session (existing local synthetic account): header shows **Dashboard**; hero shows **Go to dashboard**; dashboard shows signed-in user workspace. PASS.
- Logout flow: menu Logout redirected to `/login`. PASS.
- Mobile viewport (390x844) snapshot: guest CTAs rendered, nav collapsed. PARTIAL (snapshot-only).

## Playwright E2E smoke (real browser, automated)
- Config: `apps/web/playwright.config.ts` (starts local API on 4000 + web on 3001).
- Spec: `apps/web/e2e/smoke.spec.ts` — **14/14 PASS** (2026-12-09).
- Coverage: public route load smoke (`/`, `/services`, `/products`, `/appointments`, `/projects`, `/local`, `/login`, `/register`), guest header CTA state, login form render, homepage no-horizontal-overflow at 360x800/390x844/768x1024/1440x900.
- Note: read-only smoke on local dev env; no production data.

## Auth UI bug status
- Reported bug (navbar/hero guest CTAs shown while authenticated): **FIXED (code + component test + manual browser smoke + Playwright smoke evidence)**.
- Root cause: `SiteHeader` and home page CTAs rendered guest buttons when `user` was null during loading or without loading-aware handling.
- Fix: auth loading placeholder + authenticated Dashboard CTA in header/home CTAs.

## Not tested / blocked
- Authenticated cross-role Playwright flows (customer/freelancer/admin login + dashboard + logout): NOT RUN.
- Full responsive QA across all dashboard pages: PARTIAL (homepage viewport overflow smoke only).
- Mobile menu interaction / keyboard a11y full pass: NOT TESTED.
- Playwright full suite beyond smoke: NOT RUN.