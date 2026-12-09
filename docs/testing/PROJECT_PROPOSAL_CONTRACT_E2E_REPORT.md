# Project / Proposal / Contract E2E Report (Phase 15A.3)

**Date:** 2026-12-09
**Phase:** 15A.3
**Status:** PASS (browser-verified project → proposal → acceptance → contract → both-party acceptance → ACTIVE + order; no payment involved)

## 1. Schema and lifecycle findings

- `Project`: owner FK, unique `slug` (server-generated), `budgetType` `FIXED|HOURLY`, `budgetMin/MaxCents`, `visibility` enum has a single value `PUBLIC`, `status` `DRAFT|PUBLISHED|PAUSED|IN_REVIEW|AWARDED|IN_PROGRESS|COMPLETED|CANCELLED|CLOSED` (create → DRAFT; owner publish → PUBLISHED). Public list/detail expose only non-DRAFT statuses (detail excludes DRAFT); owner endpoints are CUSTOMER-role + ownership-gated.
- `ProjectProposal`: FK project (cascade delete) + freelancer, `coverLetter` (min 20), `proposedAmountCents`, status `PENDING|SHORTLISTED|ACCEPTED|REJECTED|WITHDRAWN`. Submission requires FREELANCER role, project `PUBLISHED`, not own project, deadline not passed. **Duplicate active proposal per freelancer+project is rejected 409** (DB unique constraint enforced at DB level; observed empirically).
- Acceptance (project owner, from PENDING/SHORTLISTED, project PUBLISHED/PAUSED) is atomic: proposal → `ACCEPTED`, other pending/shortlisted proposals → `REJECTED`, project → `AWARDED` (+`awardedAt`), and a **Contract is created from the accepted proposal** (`proposalId`, `createdById` = project owner, status `PENDING_ACCEPTANCE`, `sentAt` set, both acceptance timestamps null, amount = proposed amount).
- `Contract`: also creatable directly by the booking freelancer from an ACCEPTED service booking (`bookingId` path, status DRAFT → send → PENDING_ACCEPTANCE) — not used here; this phase exercises the proposal-sourced path. Acceptance is two-party: each party accepts via UI; when both have accepted → `ACTIVE` (+`activatedAt`) and the system creates an `Order` (`CREATED`, unique `contractId`), an `OrderActivity`, and an ORDER conversation. No payment is created or required by contract acceptance. Reject/cancel are valid only from `PENDING_ACCEPTANCE` (cancel also DRAFT); invalid transitions → 409. Non-parties → 403 (`assertPartyOrAdmin`); ADMIN may view but cannot accept/reject on behalf.

### UI defect found by this E2E and fixed (product code, minimal)
The client project **manage page loaded the project via the public endpoint** (`GET /api/projects/:id`, which 404s for DRAFT), so a freshly created DRAFT project rendered no project card and **its Publish button — Publish was unreachable from the UI**. Fixed to load the owner's project list (`/api/projects/me/owner`, already available via BFF) and select by id (`apps/web/src/app/dashboard/client/projects/[projectId]/page.tsx`). No backend changes.

## 2. Fixture safety and cleanup (`apps/web/e2e/project-contract-fixture.mjs`)

- Strict local gate (hostname allowlist + `current_database()` match; verified `localhost`/`skillbridge`; no secrets printed).
- Existing synthetic accounts only: customer (project owner), freelancer `e2e-freelancer@` (no seller/provider capability needed — proposal eligibility is FREELANCER role only), other freelancer `e2e-seller@`, unrelated `e2e-provider@`.
- Project/proposal/contract/order are all created through the real UI + supported server-side acceptance flow. Fixture only cleans residue from prior aborted runs (fixture-title projects owned by fixture customer → their proposals/contracts/orders/notifications; refuses if a residue order has a payment record). Deterministic values: budget 500000–1000000 minor, proposal 750000 minor / 14 days.

## 3. Actual browser steps completed

Spec: `apps/web/e2e/project-proposal-contract.spec.ts`. Evidence run: project `d9d33266-fee6-4964-b03f-1eb94c27e608`, proposal `02409eb6-b011-45b9-952c-c84d3dc3b019`, contract `f2f5bf2e-890d-47a3-b846-a5d3ca3b4fed` (`CTR-20261209-JCR3TT`), order `ORD-20261209-HOMUAU` (full-suite run: contract `CTR-20261209-5G51J3`, order `ORD-20261209-S7TTPF`).

| Step | Actor/UI | HTTP | DB/result |
|---|---|---|---|
| Customer creates project via real form | customer UI | POST **201**, `DRAFT` | owner = fixture customer; public GET **404** while DRAFT |
| Customer publishes via manage page (fixed load) | customer UI | POST **200** | `PUBLISHED` + `publishedAt` |
| Freelancer discovers via `/projects` search → detail → proposal form | freelancer UI | POST **201**, `PENDING` | amount 750000, freelancer = fixture freelancer |
| Duplicate proposal via UI | freelancer UI | **409** "already have an active proposal" | still exactly 1 proposal |
| Customer shortlists via UI | customer UI | POST **200** | `SHORTLISTED`; re-shortlist click → error alert, still `SHORTLISTED` (409) |
| Customer accepts proposal via UI | customer UI | POST **200** `{proposal: ACCEPTED, contract}` | project `AWARDED`; contract `PENDING_ACCEPTANCE`, proposalId set, both acceptances null, paymentCount 0 |
| Freelancer accepts contract via UI | freelancer UI | PATCH **200** | `freelancerAcceptedAt` set, still `PENDING_ACCEPTANCE` |
| Customer accepts contract via UI | customer UI | PATCH **200** | `ACTIVE` + `activatedAt`; Order `ORD-…` `CREATED`; detail shows order banner both sides |

## 4. Authorization and negative tests (DB unchanged after each)

- Freelancer create project **403** · Customer submit proposal **403** · Invalid project payload **400** (fixture-project count unchanged) · Re-accept accepted proposal **409** · Contract re-accept/reject from ACTIVE **409/409** · Other freelancer GET contract **403**, accept contract **403**, accept proposal **403**, owner-project view via BFF **404** (no BFF owner route; public proxy does not expose owner view) · Unrelated user GET contract **403** · Unauthenticated GET contract **401**. UI-expressed: duplicate proposal rejection alert, invalid re-shortlist alert.

## 5. Persistence and cleanup evidence

DB reads after each transition (project status/publishedAt/awardedAt, proposal status/amount, contract parties/number/timestamps/order linkage, `paymentCount=0` throughout). Cleanup removed exactly 1 project, 1 proposal, 1 contract, 1 order, 5 notifications; independent re-query: 0 fixture projects/proposals/contracts/orders for synthetic users (one pre-existing unrelated contract from earlier dev work untouched).

## 6. Regression counts (2026-12-09)

- Project/proposal/contract spec standalone: **2 passed, 0 failed, 0 skipped** (first run failure was a wrong test-side assumption — duplicate proposal is actually rejected 409 by a DB unique constraint; spec corrected to assert real behavior and rerun green).
- Full Playwright suite: **34 passed, 0 failed, 0 skipped (5.6m)**.
- Vitest 3/3 · web typecheck PASS · web production build PASS · ESLint changed files PASS. API integration not run (no backend files changed).

## 7. Payment / legal boundary

No payment, escrow, signature ceremony, or financial obligation was created: contract activation creates only an unpaid `Order` in `CREATED` status (no `Payment` row; verified `paymentCount=0` before cleanup). Accepting contract terms in the UI is the platform's normal in-app acceptance flow required by the phase; no external legal/payment action was performed or fabricated.

## 8. Remaining gaps

- Booking-sourced contract creation (`POST /contracts` from an ACCEPTED service booking) was not exercised in this phase (proposal-sourced path completed instead).
- Project pause/close/cancel, proposal withdraw/reject UI paths, and order fulfillment beyond `CREATED` remain API/integration-covered only.
- The manage page's always-rendered action buttons rely on backend 409s for invalid transitions (surfaced as alerts) rather than hiding invalid actions.
