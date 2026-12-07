# Phase 10 — Project & Proposal Marketplace

## 1) Audit (actual state)
- Verified before implementation: no `Project`/`ProjectProposal` models in `prisma/schema.prisma` and no `projects` API module existed. Prior “projects exist” claim was not supported by source/schema.
- Reused existing systems: auth/RBAC, Prisma, BFF HttpOnly cookie auth, contracts/orders, notifications, chat/order conversation, payments/ledger (boundary only), reviews/reports/disputes/verification/admin audit.

## 2) Schema and migrations
- Additive migration: `prisma/migrations/20261207090000_phase10_projects/migration.sql` (applied).
- Added enums: `ProjectStatus`, `ProjectBudgetType`, `ProjectVisibility`, `ProjectExperienceLevel`, `ProposalStatus`.
- Added `projects` table (owner/category relations, title/slug, description, skills, budget type/min/max minor units, currency, duration, experience level, visibility, status, deadlines/timestamps).
- Added `project_proposals` table (project/freelancer relations, cover letter, proposed amount minor units, duration, status, timestamps).
- Extended `contracts`: `bookingId` made nullable, added nullable unique `proposalId` FK to `project_proposals`.
- DB constraints:
  - `contracts_one_source_check`: contract must have exactly one source (`bookingId` XOR `proposalId`).
  - `project_proposals_active_unique`: one active proposal per freelancer/project (`PENDING/SHORTLISTED/ACCEPTED`).
  - `project_proposals_one_accepted_unique`: one accepted proposal per project.
- No destructive migration/reset/truncate/delete.

## 3) Project lifecycle
- Implemented: `DRAFT -> PUBLISHED/PAUSED/CLOSED/CANCELLED` (with guards), publish/pause/close/cancel endpoints.
- `AWARDED` set automatically when proposal accepted.
- `IN_PROGRESS/COMPLETED` transitions are not fully automated in this phase (order lifecycle remains source of execution; future workflow can sync). Invalid direct close/cancel from awarded/in-progress blocked.

## 4) Proposal lifecycle
- `PENDING -> SHORTLISTED/ACCEPTED/REJECTED/WITHDRAWN`
- `SHORTLISTED -> ACCEPTED/REJECTED/WITHDRAWN`
- Terminal: `ACCEPTED/REJECTED/WITHDRAWN`.
- Rules enforced: auth required; only freelancer/admin role submits; owner cannot propose on own project; project must be published and before deadline; duplicate active proposals blocked (DB+service); only owner/admin manages shortlist/accept/reject; freelancer withdraws own pending/shortlisted; acceptance transaction rejects other pending/shortlisted proposals.

## 5) Contract/Order integration
- Preserved existing booking-based contract flow (`POST /api/contracts` still booking-based).
- Added `ContractsService.createFromAcceptedProposal(tx, ...)` for project proposal acceptance.
- On proposal acceptance (single DB transaction): proposal accepted, other proposals rejected, project awarded, contract created (`PENDING_ACCEPTANCE`, proposal source), notification created.
- Order creation remains in existing contract acceptance flow (`/api/contracts/:id/accept`) which now carries proposal metadata and creates order + order conversation atomically when both parties accept.
- Prevents duplicate proposal acceptance/contract source conflicts via DB unique/check constraints; transaction rollback prevents partial state.

## 6) Chat/notification integration
- Reused existing notification service and order conversation creation.
- Notifications: owner notified on proposal submission; freelancer notified on shortlist/reject/accept (accept also notes contract created). Existing contract/order notifications remain.
- Chat: no new unsafe project conversation type added. Secure project collaboration path is through accepted proposal -> contract -> order conversation (existing `ConversationType.ORDER`, participant-authorized). This preserves existing booking/order chat behavior.
- Socket tokens not exposed to browser storage.

## 7) API endpoints
- `GET /api/projects` (public list/filter/pagination)
- `GET /api/projects/:id` (public detail)
- `POST /api/projects` (auth CUSTOMER/ADMIN)
- `GET /api/projects/me/owner` (auth)
- `GET /api/projects/:id/owner` (auth owner/admin)
- `PATCH /api/projects/:id` (auth owner/admin)
- `POST /api/projects/:id/publish|pause|close|cancel` (auth owner/admin)
- `POST /api/projects/:id/proposals` (auth FREELANCER/ADMIN)
- `GET /api/projects/:id/proposals` (auth owner/admin)
- `GET /api/proposals/me` (auth freelancer/admin)
- `POST /api/proposals/:id/shortlist|reject|accept` (auth owner/admin)
- `POST /api/proposals/:id/withdraw` (auth freelancer owner/admin)

## 8) BFF routes/pages
- BFF: `/api/projects/*`, `/api/proposals/*` (public GETs proxy backend; mutations use HttpOnly cookie BFF auth).
- Pages: `/projects`, `/projects/[projectId]`, `/dashboard/client/projects`, `/dashboard/client/projects/new`, `/dashboard/client/projects/[projectId]`, `/dashboard/freelancer/proposals`, `/dashboard/freelancer/proposals/[proposalId]` (simple placeholder/detail link).
- Dashboard nav: added Projects (customer/admin) and Proposals (freelancer/admin).

## 9) Security checks
- Owner/freelancer identity derived from JWT DB user; client IDs/roles not trusted.
- Project ownership enforced for edit/publish/pause/close/cancel/proposal management.
- Self-proposal blocked; duplicate active proposal blocked by DB.
- Only one accepted proposal/contract source enforced by DB constraints.
- Contract acceptance/activation remains existing party-checked atomic flow.
- Existing booking workflow preserved.

## 10) Tests
- New PG integration (real PostgreSQL isolated schema): `apps/api/tests/project-proposal.integration.test.mjs` — **3/3 pass**.
- Full API unit specs: **87 tests, 87 pass, 0 fail**.
- Full PG integrations (booking, contract-order, chat-notifications, payment, review, report, dispute, provider-verification, admin-audit, project-proposal): **44 tests, 44 pass, 0 fail**.

## 11) Build/typecheck/lint
- `pnpm --filter @skillbridge/prisma exec prisma validate` — PASS
- `pnpm --filter @skillbridge/prisma exec prisma generate` — PASS
- `pnpm --filter @skillbridge/prisma exec prisma migrate status` — PASS
- `pnpm --filter @skillbridge/api typecheck` — PASS
- `pnpm --filter @skillbridge/api build` — PASS
- `pnpm --filter @skillbridge/web typecheck` — PASS
- `pnpm --filter @skillbridge/web build` — PASS
- `pnpm lint` — PASS

## 12) Remaining limitations
- No dedicated project conversation type; chat relies on order conversation after contract acceptance/activation.
- Proposal notification types reuse existing notification enum values in some cases (semantic mismatch, but no fake events).
- No milestone/escrow/project payment execution; payment remains deferred to verified Phase 8 gateway integration.
- No admin project moderation UI, no file attachments, no rich proposal editing, no pagination UI controls on all pages.
- Public project detail/owner manage pages are minimal; no full proposal detail API endpoint.
- No browser/Chrome E2E verification performed.

## 13) Manual Chrome verification checklist
- As CUSTOMER: create draft project, publish, view public listing/detail.
- As FREELANCER: submit proposal; verify duplicate/self-proposal blocked.
- As CUSTOMER: shortlist/reject/accept proposal; verify contract created and other proposals rejected.
- As contract parties: accept contract and confirm order created; confirm order chat works (existing flow).
- Confirm no tokens in localStorage/sessionStorage. 
