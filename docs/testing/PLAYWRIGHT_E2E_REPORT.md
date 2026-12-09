# Playwright E2E Report

**Date:** 2026-12-09  
**Commit base:** `5117ad2` (continued on main)  
**Status:** PARTIAL PASS (smoke)

## Setup
- Added `@playwright/test` to `apps/web` and installed Chromium browser.
- Config: `apps/web/playwright.config.ts` (reuses/starts local API+web on 127.0.0.1:4000/3001).
- Spec: `apps/web/e2e/smoke.spec.ts`.

## Executed (PASS)
- Command: `pnpm exec playwright test --reporter=line` (apps/web)
- Result: **14/14 PASS** (30.0s)

| Test | Result |
|---|---|
| Guest can load / | PASS |
| Guest can load /services | PASS |
| Guest can load /products | PASS |
| Guest can load /appointments | PASS |
| Guest can load /projects | PASS |
| Guest can load /local | PASS |
| Guest can load /login | PASS |
| Guest can load /register | PASS |
| Guest header shows Sign in/Get started (desktop) | PASS |
| Login page renders form | PASS |
| Home no horizontal overflow 360x800 | PASS |
| Home no horizontal overflow 390x844 | PASS |
| Home no horizontal overflow 768x1024 | PASS |
| Home no horizontal overflow 1440x900 | PASS |

## Not executed / blocked
- Authenticated role flows (CUSTOMER/FREELANCER/ADMIN) via Playwright: NOT RUN.
- Register+login synthetic account E2E: NOT RUN.
- Protected dashboard redirect assertions per role: NOT RUN.
- Dashboard/mobile menu interaction, dialogs, form submission E2E: NOT RUN.
- Full accessibility audit: NOT RUN.