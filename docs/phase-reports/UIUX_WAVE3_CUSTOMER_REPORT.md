# UI/UX Wave 3 — Customer Dashboard Report

Branch: `feat/uiux-wave3-customer` (from Wave 2 `ce5caca`)
Status: implemented, **not deployed**. Production untouched. Stops for owner review before Wave 4.

## Route coverage (actual inventory, 28 pages tokenized)
Customer workspace overview (`/dashboard/customer`), role overview (`/dashboard`, next-action
"Needs attention" + real-data KPIs — restyled, not re-invented), bookings list+detail,
appointments list+detail, service orders list+detail, product orders list+detail, cart,
contracts list+detail, client projects list+new+detail, payments/finance, disputes list+detail,
reviews, reports (support), messages list+thread, notifications, favorites (saved items),
profile, invoices. **Discover** is the shell nav's public-marketplace group (Wave 1 pages).
AI Chat: nav entry kept (now distinct `bot` icon), page untouched functionally in this wave
(token classes only; Dialog pilot from Wave 0 intact).

## What changed
- **Token sweep (28 files):** hardcoded `bg-white`/`slate`/`electric-blue`/`blue-50` chips →
  Wave 0 semantic tokens; `transition-all` → targeted properties; error text `red-600`→`red-700`;
  all pulse placeholders gained `motion-reduce:animate-none`.
- **Shell:** tokenized sidebar/header/drawer/menus (`bg-card`), primary active-nav pill and brand
  mark, accent-soft avatars, shared `menu` icon (inline SVG removed), distinct `bot` icon for AI Chat.
- **Canonical status:** 6 local tone helpers deleted (contracts×2, orders, product-orders,
  disputes detail, reports) → `StatusBadge`. TEST-mode payment chip tokenized (accent-soft).
- **Loading:** pulse divs → `Skeleton` primitive on 18 pages (list + detail), no grey-grid sprawl.
- **Forms:** reports selects + project budget-type select → shared `Select` with `htmlFor`/`id`
  label pairs (were unlabelled).
- **Overview:** attention rows use accent tokens (were amber-200/50); quick-link cards gained
  group icon chips; customer workspace cards gained per-area icons + an AI Assistant entry;
  `card-lift` hover replaces ad-hoc transitions.
- **Heading order (found by axe):** workspace/reviews/reports `CardTitle` h1→h3 skips fixed via `as="h2"`.

## AI Chat verification (honest)
Nav reachability + route preserved (`/dashboard/ai-chat` in shell for CUSTOMER). Conversation
persistence/streaming are server-side (Phase 10, unchanged code) and jsdom-covered by the existing
AI-chat page tests; a live streamed browser session was **not** run this wave (no authorized
account locally/staging — see Limitations). No provider/config changes.

## Evidence
- Web tests **44/44** (10 files) incl. new `wave3-customer-a11y.test.tsx`: 13 customer routes
  rendered in jsdom (workspace, bookings, orders, product-orders, appointments, contracts,
  payments, reviews, reports, messages, notifications, favorites, client projects) — **zero axe
  violations** on empty states, AI Assistant link asserted. Prior dashboard/disputes axe suites still pass.
- Typecheck + lint clean · production build green, **First Load JS 103 kB unchanged**.
- Browser: unauthenticated `/dashboard/*` correctly gates to `/login?next=…`; 390px zero overflow.
  No API/business-logic changes — diff is classes/imports/labels only.

## Remaining limitations (honest)
- **No authorized customer credentials available** (staging passwords unrecorded, not guessed),
  so authed browser E2E (populated states, booking/order actions, live AI streaming) was **not**
  performed and is not claimed. Empty/error states are jsdom- and gate-verified; populated-state
  rendering is covered by the existing Phase 4/9/10 integration suites, unchanged.
- Detail pages (bookings/orders/etc. by id) got token/Skeleton/StatusBadge treatment but are not
  in the new axe render list (they need id-param fixtures); list coverage above is the regression net.
- Profile page received token sweep only (Wave 6 account pass will revisit).
- Dark mode remains token architecture only (`data-theme` gated).
