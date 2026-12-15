# SkillBridge Full UI/UX Redesign — Discovery Report

**Date:** 2026-12-13 · **Type:** Discovery only. **No implementation, config, or deployment changes.** Method: Unslop `review` workflow (web-app profile) — code inventory, detector run (`detect.js --platform web`, 323 hits triaged below), served staging screenshots/inspection, and cross-checks against shipped axe/responsive evidence from Phase 9. Performance: **not profiled** (no Lighthouse run; bundle-size evidence from production builds only).

**Verdict in one line:** a competent, consistent-but-generic Tailwind SaaS look — the fixes that matter are consistency of the last mile (labels, skeletons, status colors, shared primitives) and giving the product a visual identity that could only be SkillBridge, at every route.

---

## 1. Full route inventory (88 pages, 13 layouts)

### Public site (18)
| Route | Purpose | Notes |
|---|---|---|
| `/` | Home (hero search, categories, real services) | Screenshot reviewed |
| `/services`, `/services/[slug]` | Marketplace list + detail (booking panel, related rail) | Screenshot reviewed |
| `/products`, `/products/[productId]` | Product catalog + detail | Cards/table patterns differ from services |
| `/projects`, `/projects/[projectId]` | Project board + detail (proposals) | |
| `/appointments`, `/appointments/[serviceId]` | Appointment providers + booking | Unlabelled search input (detector-verified) |
| `/local`, `/local/[slug]` | Local businesses | |
| `/categories/[slug]` | Category landing | Detail layout w/ SEO metadata |
| `/providers/[providerId]`, `/providers/[providerId]/reviews` | Provider profiles + reviews | |
| `/terms`, `/privacy` | Legal pages | Plain long-form, no TOC/nav aids |

### Auth (2, shared `(auth)` group)
`/login`, `/register` — `AuthShell` + forms; welcome-back pattern flagged by detector.

### Shared dashboard (7)
`/dashboard` (home: greeting + stat cards + attention lists), `/dashboard/messages` + `/[conversationId]`, `/dashboard/notifications`, `/dashboard/favorites`, `/dashboard/profile`, `/dashboard/ai-chat` (Phase 10, newest surface).

### Customer (13)
bookings (+detail), orders (+detail), product-orders (+detail), appointments (+detail), contracts (+detail), cart, payments, disputes (+detail), reviews, reports, client/projects (+new/+detail), customer home.

### Freelancer (11)
home, services (+new/+edit), bookings, orders (+detail), proposals (+detail), contracts (+new/+detail), availability, earnings.

### Seller / Provider / Business (13)
seller home/products (+new/+edit)/orders (+detail)/earnings; provider appointment-services, appointments, availability, earnings, verification; business profile/team/inquiries/[businessId].

### Admin (12)
overview, users, payments, disputes, verifications, services, categories, reviews, reports, local-businesses, reconciliation, audit-logs.

### Layouts & shared shell pieces
Root layout (skip link on every page — good), public `SiteHeader`/`SiteFooter`, dashboard `DashboardShell` (grouped sidebar nav + capability-gated items), per-role dashboard layouts (customer/freelancer/seller/provider/business/admin), SEO layouts on detail routes.

## 2. Current design problems (evidence-ranked)

**Blockers / task friction first (Unslop rule order):**
1. **Inconsistent form labelling (37 detector hits, verified):** many filter/form controls rely on placeholders alone (e.g. appointments search input has no label/aria-label while siblings do). Phase 9 fixed admin payments + dispute form; the long tail remains across ~15 files with raw `<select>`s and placeholder-only inputs.
2. **Loading perception:** `animate-pulse` skeletons in **71 files**, mostly without `motion-reduce` (only 6 files guard it); on slow staging/mobile first paint the product reads as blank grey cards (seen in screenshots of home + services). No shared `Skeleton` primitive — each page hand-rolls pulse blocks, heights jump between pages.
3. **Ad-hoc primitives everywhere:** only **10** UI primitives exist. No `Select`, `Dialog`, `Table`, `Tabs`, `Skeleton`, `Avatar`, `Dropdown`. Consequences: raw `<select>` in 15 files with copy-pasted class strings; `window.confirm` in 4 files (delete/suspend flows); tables hand-built in the 2 files that have them while list pages elsewhere use card stacks even for tabular admin data.
4. **Status colors reinvented per page:** local `tone()`/`statusClass()` helpers duplicated in **28 files** vs `StatusBadge` used in 7; `Badge` primitive imported by **0** pages. Same status, different color/label per page is likely in places.
5. **Dashboard home pattern:** greeting header + stat-card grid + attention card before the user’s primary task list (web-guide app tell). Functional, but every role’s home looks the same and pushes actual work below the fold.

**Consistency / craft:**
6. **Tracked-caps kickers everywhere (122 detector hits):** `.section-kicker` + inline `uppercase tracking` above nearly every heading — the single strongest “generated template” tell.
7. **Uniform card language:** `surface`/`Card` + `rounded-2xl border shadow-sm` + `card-lift` hover-lift (`transition-all` ×14, hover-scale ×10) on almost every list item regardless of content type; tables-as-cards even in admin finance.
8. **Cold generic palette:** navy `#0d1b33` + electric blue `#2563eb` on slate `#f8fafc`; competent, interchangeable with any SaaS template. No imagery, no Bangladesh-specific visual identity (no local photography/illustration, no warm accent), system font stack only (no brand typeface), headers/footers minimalist to invisibility.
9. **No dark mode:** zero `dark:` classes, no dark tokens — a growing expectation gap for a chat-heavy product.
10. **Copy nits:** generic error card (“Something went wrong” boilerplate), welcome-back login pattern, placeholder-only search hints as primary guidance.

**What is already healthy (keep):** semantic headings + skip link, focus-visible rings on Button/Input, `prefers-reduced-motion` for smooth-scroll, real data with honest empty states (no invented stats/testimonials found), consistent Button/Input/Alert usage, responsive (0 horizontal overflow measured at 390px on audited routes), axe-clean audited pages after Phase 9 fixes.

**Detector triage (323 hits):** tracked-caps-label 122 (real, systemic), decorative-pulse 68 + reduced-motion 62 (mostly skeleton pulses — real risk is vestibular/annoyance + CLS perception, not deception), placeholder-label 37 (real in part — several have aria-labels, detector still counts placeholder reliance), transition-all 14 (real), hover-scale 10 (real), oops-error 3 (minor — copy is actually adequate), welcome-back 3 (minor), icon-tile 2 + status-dot 1 + nested-cards 1 (localized). Hits were verified in context; counts above are the verified patterns, not raw hits.

## 3. Proposed design system (“Bridge” identity)

Keep the brand core (deep navy + electric blue is already in every pixel — changing it wholesale would be the expensive mistake), and make it unmistakably SkillBridge:

- **Color:** retain navy `#0d1b33` ink + electric blue primary; warm the neutrals (background `#faf9f7` warm off-white, borders `#e8e2d9`-family) and add **one** warm accent (marigold `#d97706` family) reserved for highlights/CTAs of money/trust moments (earnings, verified badges, primary booking action). Status palette becomes **one canonical map** in `StatusBadge` (success/warning/danger/neutral/info) used by every page.
- **Typography:** add brand faces via `next/font` (self-hosted, `display: swap`): a characterful display sans for headings (e.g. **Manrope** 700/800 or **Fraunces** serif for editorial warmth — owner pick) + Inter for UI/body; **Hind Siliguri** in the stack for correct Bengali rendering (chat + Bangla copy). Fluid type scale with `clamp()`, tabular numerals for money/tables.
- **Shape & elevation:** radius scale (8/12/16/24 + pill), two elevations only (flat border vs raised shadow used sparingly — kill shadow on every card), spacing scale on a 4pt grid with page-section rhythm replacing per-page ad-hoc margins.
- **Primitives to add:** `Select`, `Dialog` (accessible, replaces `window.confirm`), `Skeleton`, `Table`, `Tabs`, `Avatar` (initials), `DropdownMenu`, `Textarea`, `Pagination`; upgrade `Button` (loading state), `Input` (error text slot), `StatusBadge` (canonical), `EmptyState` (already exists — build on it), `DashboardPageHeader` (task-first variant without greeting/stat-card default).
- **Motion:** named transitions only (`transition-[transform,box-shadow]` etc., never `transition-all`), hover-lift only on whole-card links with `:focus-visible` parity, mandatory `motion-reduce` on pulses/parallax, no scroll-jacking.
- **Dark mode:** token-based (`prefers-color-scheme` first, toggle later) — cost is mostly token discipline once primitives exist; do it in Wave 0 tokens, enable per-surface as waves land.
- **Iconography:** one inline SVG icon set (adopt `lucide-react` — **dependency decision for owner** — or hand-maintain a small local set), consistent 16/20px, no tinted-square tiles except status/identity avatars.
- **Imagery direction:** real photography/illustration of Bangladeshi freelancers, Dhaka local businesses, and service contexts on home/detail pages (no stock-avatar walls, no fake browser chrome); verified-badge and money moments get the warm accent.

## 4. Page-by-page redesign scope (waves)

| Wave | Scope (routes) | Key work |
|---|---|---|
| **0 — Foundations** | tokens, fonts, primitives, `StatusBadge` canonicalization, `Skeleton`/`Select`/`Dialog`/`Table`, dark tokens | Replace 28 tone helpers; label retrofit pattern; detector-clean baseline |
| **1 — Public site** | `/`, services list/detail, products, projects, appointments, local, categories, providers, terms/privacy | Real hero imagery, filter-bar redesign (labelled controls), service cards with price/location hierarchy, detail pages (gallery, trust, booking panel), legal-page TOC |
| **2 — Auth & onboarding** | login, register, profile, provider verification | Split-screen identity panel, field-level errors, strength/progress cues, verification stepper polish |
| **3 — Customer core** | dashboard home (task-first redesign), bookings, orders, product-orders, appointments, contracts, cart, payments/refunds, disputes, reviews/reports, favorites, invoices | Task-first home (attention list before stats), timeline/status components, invoice print polish |
| **4 — Freelancer/Provider/Seller/Business ops** | freelancer home/services/bookings/orders/proposals/contracts/availability/earnings; seller products/orders/earnings; provider services/appointments/availability; business profile/team/inquiries | Dense-but-calm tables, earnings/payout clarity (hold/minimum made visible), form patterns unified (service form shared) |
| **5 — Admin** | overview, users, payments, disputes, verifications, services, categories, reviews, reports, local-businesses, reconciliation, audit-logs | Real data tables (sort/filter/pagination primitives), density modes, finance number typography |
| **6 — Messaging & AI** | messages thread + conversation list, AI chat, notifications | Chat bubbles/attachments redo, AI chat streaming affordances (typing, stop, retry), shared composer patterns between human and AI chat |
| **7 — QA & rollout** | all routes | Per-wave staging sweeps (below), then production per wave under established gates |

## 5. Components: reuse vs replace

**Keep & evolve:** `Button`, `Input`, `Label`, `Alert`, `Card`/`CardTitle` (h2/h3 discipline), `DashboardPageHeader`, `AuthShell`, `SiteHeader`/`SiteFooter` (visual refresh only), `ServiceCard`, `BookingPanel`, `FavoriteButton`, `ImageUploadField`, `VerifiedBadge`, `AiSearchBox`, `chat-stream` parser.
**Replace/consolidate:** 28 local tone helpers → canonical `StatusBadge`; raw `<select>` ×15 files → new `Select`; `window.confirm` ×4 → `Dialog`; hand-rolled skeletons ×71 files → `Skeleton`; dashboard stat-card home pattern → task-first header variant; ad-hoc status pills/tables → `Table` + `Pagination`.
**Add:** `Dialog`, `Select`, `Skeleton`, `Table`, `Tabs`, `Avatar`, `Textarea`, `DropdownMenu`, `PageSection`/`Stack` layout helpers, canonical `EmptyState` adoption (exists, underused).

## 6. Testing strategy (per wave, no big-bang)

- **Automated:** extend existing jsdom axe regressions from admin/customer pages to every redesigned route (rendered-component axe = 0 violations target); interaction tests (user-event) for forms/filters/dialogs; detector (`detect.js`) run per wave with triage — goal: tracked-caps/placeholder/transition-all classes eliminated, not suppressed.
- **Served-browser staging sweeps per wave:** desktop 1280 + 390px overflow, axe on key routes, console-error inspection, keyboard tab-through (focus visible, Escape closes dialogs), 200% zoom reflow spot-check, reduced-motion emulation.
- **Visual regression:** baseline screenshots per route at 375/768/1280 on staging (tooling decision: Playwright screenshot diff — new dev dependency, owner-approved) reviewed diff-by-diff per wave.
- **Performance budgets:** First Load JS must not regress beyond current ~103 kB shared baseline (fonts self-hosted `swap`, no hero video); per-wave bundle diff in PR evidence.
- **Contract safety:** no API/BFF contract changes; wiring record (`record.js` concept: routes/forms/handlers unchanged) verified per wave; full unit/integration suites stay green (auth, finance, Phase 10 chat suites are the regression net — AI chat UI must keep streaming/persistence behavior pixel-verified).

## 7. Implementation phases & estimates (single-developer, waves as PRs)

| Phase | Duration | Exit criteria |
|---|---|---|
| 0 Foundations (tokens/fonts/primitives/dark tokens) | ~1 week | Detector-critical classes gone from primitives; axe suites green; bundle budget held |
| 1 Public site (18 routes) | 1–2 weeks | Staging visual sweep pass; SEO metadata/canonicals intact |
| 2 Auth + onboarding | 3–5 days | Interaction tests; keyboard walk |
| 3 Customer core (13 routes) | 2 weeks | Task-first dashboard; invoice print check |
| 4 Freelancer/Provider/Seller/Business (24 routes) | 2 weeks | Earnings/payout clarity; form unification |
| 5 Admin (12 routes) | 1 week | Table primitives; finance legibility |
| 6 Messaging + AI chat | 3–5 days | Streaming UX recheck on staging (Groq unchanged) |
| 7 QA & staged rollout | 1 week | Full sweeps; per-wave prod releases under established gates (backup, API-first) |

**Total ≈ 6–9 weeks**, shippable per wave (each wave = own PR → staging → owner review → prod), no flag-day. Dependencies/decisions needed from owner: display-font pick, warm-accent confirm, dark-mode in/out of Wave 0 scope, `lucide-react` dependency or local icon set, photography/illustration sourcing for public pages.

**Hard constraints honored throughout (per existing rules):** no API contract, business-logic, authorization, payment-policy, or data changes; Groq-free AI chat keeps working (Wave 6 rechecks it); no fake data/testimonials; every existing feature preserved.

---

*Discovery only — no code was changed for this report. Awaiting owner review of the design direction (font/accent/dark-mode/phasing) before any implementation branch starts.*
