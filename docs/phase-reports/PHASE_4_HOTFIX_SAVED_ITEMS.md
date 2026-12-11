# Phase 4 Hotfix — Saved Items access for FREELANCER users

**Branch:** `hotfix/phase4-saved-items-access` (from production `main` at `57ebb6e`). **Status:** implemented and staging-verified; **not merged, not deployed to production** — awaiting release approval.
**Fix commit:** `2ff4acb` (`fix(favorites): move Saved Items out of customer segment so all roles can access it`).

## Defect

Phase 4 shipped Saved Items at `/dashboard/customer/favorites` while the dashboard nav entry is visible to all roles (`dashboard-shell.tsx`: `roles: ALL`). The customer segment layout (`app/dashboard/customer/layout.tsx`) restricts the whole segment to `["CUSTOMER", "ADMIN"]`, so FREELANCER users clicking “Saved Items” landed on “Access denied” — even though freelancers could save items (heart buttons work for any authenticated user) and the favorites API is role-agnostic (JWT-only, ownership by `userId`). Confirmed on production during the release smoke (Demo Freelancer session).

## Fix (smallest architecture-consistent change)

All-role dashboard pages already live directly under `/dashboard/` (`messages/`, `notifications/`, `profile/`) inheriting only the auth-only root layout (`RequireAuth`, no role restriction). The fix follows that precedent:

1. Moved `dashboard/customer/favorites/page.tsx` → `dashboard/favorites/page.tsx` (98% similarity; component renamed `CustomerFavoritesPage` → `SavedItemsPage`; eyebrow “Customer” → “Shortlist”, matching the feature-eyebrow convention of `messages`/`notifications`).
2. Nav href updated `/dashboard/customer/favorites` → `/dashboard/favorites` (roles remain `ALL`).

No API, schema, BFF, or permission changes. Widening the customer layout was rejected: it would have granted FREELANCER access to every customer page (bookings, orders, cart), a role-boundary regression. The old URL now returns the graceful 404 page (nav no longer links there; no redirect stub was added — the codebase has no redirect-page convention and the feature was one day old at hotfix time).

## Verification (executed)

- **Unit:** favorites service spec 6/6. **Integration:** `phase4-workflows` 8/8 (includes the LOC-02 visibility/ownership/self-favorite/unpublish matrix, unchanged). Web typecheck + ESLint on changed files clean; web vitest 3/3. API build clean (unchanged code).
- **Staging browser E2E** (frontend deployed to Vercel `skillbridge-6sal`, deployment `skillbridge-6sal-ih0ggecu9…`; API untouched):
  - **FREELANCER** (previously broken): `/dashboard/favorites` loads (not denied), nav href correct; saved TEST15F Service Echo from detail (`aria-pressed=true`) → listed under Services → **Remove** → empty state returned.
  - **CUSTOMER:** page loads at new route; saved TEST15F Service Delta → listed → removed → empty state.
  - **ADMIN:** page loads at new route with empty state (session retained from the authorized Phase 4 verification work).
  - **Regression:** customer-segment guard intact — freelancer still gets “Access denied” on `/dashboard/customer/orders`; old favorites URL 404s gracefully.
  - **Logged-out:** `/dashboard/favorites` → `/login?next=%2Fdashboard%2Ffavorites`.
  - **Mobile:** 390px, zero horizontal overflow on the new page.

## Release note

Frontend-only change: merging this branch to `main` will auto-deploy the Vercel production frontend; no Render deploy or migration is involved (the production build-command migration segment added during the Phase 4 recovery remains in place). Synthetic staging fixtures used for E2E were tagged Phase4 accounts/records already present on staging; save/remove cycles for Echo/Delta were exercised and left in the empty state.
