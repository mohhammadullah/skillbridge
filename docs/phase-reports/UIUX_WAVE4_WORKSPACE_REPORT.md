# UI/UX Wave 4 — Freelancer / Seller / Provider / Business Report

Branch: `feat/uiux-wave4-workspace` (from Wave 3 `4d331c4`)
Status: implemented, **not deployed**. Production untouched. Stops for owner review before Wave 5.
Capability model preserved: Seller/Provider/Business remain capabilities, not roles.

## Route coverage (30 pages tokenized)
Freelancer workspace, services list/new/edit, bookings, proposals list+detail, contracts
list/new/detail, orders list+detail, availability, earnings · Seller home (setup + analytics),
products list/new/detail, orders list+detail, earnings · Provider appointment-services,
appointments, availability, earnings, verification · Business profile, manage-by-id, inquiries,
team. Shared messages/notifications/profile were tokenized in Wave 3 and unchanged here.
No raw `<table>` existed in scope (list-card pattern throughout) — `Table` primitive adoption
was therefore not forced; `Select`/`Dialog`/`Skeleton`/`StatusBadge` adopted as below.

## What changed
- **Token sweep (30 files):** `bg-white`/`slate`/`electric-blue`/`blue-50` → Wave 0 tokens;
  `transition-all` eliminated; `motion-reduce` on pulses; error text red-700.
- **StatusBadge:** 13 local tone helpers deleted (freelancer contracts×2/orders×2/proposals,
  seller earnings/orders/products, provider earnings/appointments/appointment-services/verification,
  business profile/manage). Canonical sets extended: `RESPONDED`→success,
  `PENDING_ACCEPTANCE`/`SHORTLISTED`→warning, `SPAM`→danger (test-asserted).
- **Dialog (8 former `confirm()` sites):** withdraw proposal (list+detail), delete service,
  cancel payout (seller+provider earnings), cancel seller order, archive product, remove team
  member. Handlers/logic unchanged — only the confirmation surface moved from `window.confirm`
  to the accessible `Dialog` primitive (same copy where the old prompt carried meaning).
- **Select/Textarea:** provider availability (day/override), appointment-services mode,
  verification type, business hours day/override, team role — all with `htmlFor`/`id` pairs;
  appointment-services + product-detail textareas → `Textarea`. Dead `selectClass`/`textareaClass`
  consts removed. Verification form's 9 unlabelled fields gained label/id pairs (axe-found).
- **Labels:** payout amount/idempotency inputs labelled on all three earnings pages (axe-found).
- **Workspaces:** freelancer home reordered action-first (booking requests first) with per-area
  icons + AI Assistant entry; seller home keeps awaiting-fulfillment first, warning-token TEST
  note; heading-order fixes (`CardTitle as="h2"`) on seller home, earnings, verification, team,
  seller order/product detail.

## Evidence
- Web tests **59/59** (11 files) incl. new `wave4-workspace-a11y.test.tsx`: 15 routes rendered
  in jsdom as FREELANCER — **zero axe violations** (empty states), AI Assistant link asserted;
  primitives test extended for the 4 new canonical tones.
- Typecheck + lint clean · production build green, **First Load JS 103 kB unchanged**.
- Browser: unauthenticated workspace routes gate to `login?next=…`; 390px zero overflow.
- No payout/payment amounts, API calls, or authorization logic changed — class/import/label
  diffs only. Earnings surfaces show the same backend-computed figures as before.

## Remaining limitations (honest)
- **No authorized freelancer/seller/provider sessions available**, so live authenticated browser
  E2E (populated dashboards, service/product CRUD, booking actions, payout requests) was **not**
  performed and is not claimed. Empty-state rendering + controls are jsdom-covered; workflows
  remain covered by existing integration suites (unchanged).
- Detail-by-id pages got token/Dialog/StatusBadge treatment but are not in the axe render list.
- `Table` primitive exists (Wave 0) but no in-scope surface uses semantic tables; forcing one
  would have churned working list UIs for no user benefit.
- Dark mode remains token architecture only (`data-theme` gated).
