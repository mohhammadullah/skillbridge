# Accessibility Smoke Report

**Date:** 2026-12-09  
**Status:** PASS (limited smoke, not WCAG compliance)

## Automated (axe-core/playwright)
- Scope: `/dashboard` (customer) and `/dashboard/admin` (admin), desktop default viewport.
- Rule set: axe default with `color-contrast` disabled (manual/contrast tool needed).
- Result: **PASS** for critical/serious violations after fix.

### Issue found and fixed
- **label-content-name-mismatch (serious)** on dashboard logo link: `aria-label="Go to SkillBridge homepage"` did not contain visible text (`SB SkillBridge`).
- Fix: removed redundant aria-label from dashboard logo link (`apps/web/src/app/dashboard/dashboard-shell.tsx`).
- Also aligned site header logo link (removed redundant aria-label) for consistency (`apps/web/src/components/site-header.tsx`).
- Regression: Playwright suite re-run, all passing.

## Manual/automated smoke checks
- Keyboard focus: Tab moves focus to focusable controls on login and dashboard pages. PASS (Playwright check).
- Semantic landmarks present in snapshot (banner/navigation/main). PASS (observed).
- Form labels present on login (Email address, Password). PASS.

## Not tested / limitations
- Full WCAG 2.1 AA audit: NOT DONE.
- Color contrast: NOT MEASURED (axe rule disabled).
- Screen reader (NVDA/VoiceOver) walkthrough: NOT DONE.
- Dialog focus trap/escape behavior across all dialogs: NOT DONE.
- Keyboard audit for every dashboard page/control: NOT DONE.