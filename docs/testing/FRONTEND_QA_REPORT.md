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

## Playwright (real browser, automated)\n- Config: pps/web/playwright.config.ts (starts local API on 4000 + web on 3001).\n- Full suite: **26/26 PASS** (2026-12-09).\n  - e2e/smoke.spec.ts 14/14 PASS (public routes, guest CTA, login form, homepage responsive overflow).\n  - e2e/auth.spec.ts 5/5 PASS (customer/freelancer-no-cap/seller-cap/provider-cap/admin login + dashboard/capability checks).\n  - e2e/dashboard-qa.spec.ts 7/7 PASS (5 role responsive overflow suites across 4 viewports + axe smoke + keyboard smoke).\n- Notes: local dev env, synthetic seeded users, read-only QA (no financial mutations).\n\n## Auth UI bug status
- Reported bug (navbar/hero guest CTAs shown while authenticated): **FIXED (code + component test + manual browser smoke + Playwright smoke evidence)**.
- Root cause: `SiteHeader` and home page CTAs rendered guest buttons when `user` was null during loading or without loading-aware handling.
- Fix: auth loading placeholder + authenticated Dashboard CTA in header/home CTAs.

## Not tested / blocked\n- Authenticated workflow mutations (booking/order/payment/appointment/project CRUD) via Playwright: NOT RUN.\n- Full dashboard dynamic detail routes with real data: NOT TESTED.\n- Mobile menu/dialog keyboard behavior full pass: PARTIAL.\n- Color contrast / screen reader / full WCAG: NOT TESTED.\n