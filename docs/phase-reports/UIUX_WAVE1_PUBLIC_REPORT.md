# UI/UX Wave 1 — Public Site Report

Branch: `feat/uiux-wave1-public` (from Wave 0 `0c53427`, PR #10 base)
Status: implemented, **not deployed**. Production untouched. Stops for owner review before Wave 2.

## Scope completed
Homepage, Services (list + detail + category), Products (list + detail), Projects (list + detail),
Appointments (list + booking detail), Local Marketplace (list + detail), Providers (profile + reviews),
Terms, Privacy. Plus shared `SiteHeader`/`SiteFooter`/`ServiceCard` and the `StatusBadge` label override.

## What changed (visual)
- **Design-system consistency:** every public surface migrated off hardcoded `bg-white`/`bg-slate-*`/
  `text-electric-blue`/`blue-50` chips to Wave 0 semantic tokens (`bg-card`, `bg-muted`, `text-primary`,
  `bg-accent-soft`). Same status/type chip now wears the same color everywhere.
- **Homepage hierarchy:** Bengali-first kicker (`বাংলাদেশের মার্কেটপ্লেস — Bangladesh-first marketplace`,
  Hind Siliguri renders it), gradient hero (`from-card to-background`), shared `Icon` search glyph
  (inline SVG removed), marigold top-rules on trust points, display-font step numerals, tokenized
  empty/error states (verified live with the local API down — dashed token cards, retry actions).
- **Cards:** `ServiceCard` gets hover lift (`hover:shadow-pop`, image zoom, `motion-reduce` off),
  accent-tinted gradient + Manrope monogram fallback instead of grey "Service preview" boxes
  (same treatment on the service detail gallery).
- **Header/footer:** tokenized surfaces (`bg-card/95` blur header), primary-blue logo mark,
  `Skeleton` auth placeholders, muted active-nav pill.
- **Legal pages:** content now sits in a bordered card surface; draft notice uses accent-soft token.
- **States:** loading placeholders use `Skeleton` (home categories/featured, appointments grid,
  header auth) and all remaining pulses gained `motion-reduce:animate-none`; `transition-all`
  replaced with targeted transition properties on list cards.

## Primitives adopted
- `Select` — services filters (5), appointments mode filter + booking meeting-mode (all labelled).
- `Skeleton` — homepage, appointments, header.
- `StatusBadge` — project status (detail), verified provider (profile + reviews), verified local
  business. `StatusBadge` gained an optional label override (`children`) — backward compatible.
- `Icon` — homepage search.

## Accessibility
- Search inputs on Products/Projects/Local/Appointments gained `aria-label`s (were placeholder-only).
- New permanent suite `apps/web/src/app/wave1-public-a11y.test.tsx`: renders home, services,
  products, projects, appointments, local, terms, privacy in jsdom and asserts **zero axe
  violations** plus labelled controls. (In-browser axe injection was blocked by CSP, hence jsdom.)
- Keyboard/focus: native `Select` keeps platform keyboard behavior; focus rings unchanged
  (token `--sb-ring`); reduced-motion handled in globals + per-component.

## Responsive verification (local production build, real browser)
- Desktop 2545px: home hero/categories/error-empty states, services, terms card — screenshots reviewed.
- 390×844 emulation: home, services, appointments — `scrollWidth == innerWidth == 390` (zero overflow).

## Evidence
- Web tests **24/24** (8 files; +7 Wave 1 axe tests) · typecheck clean · lint clean ·
  production build green, **First Load JS 103 kB unchanged** · PR CI green (see PR).
- No API, auth, payment, AI, or business-logic changes — diff is classes/imports/labels only.

## Remaining limitations (honest)
- **Photography:** no stock imagery was added — real listing photos render as before, and
  image-less listings use the monogram fallback. Properly licensed Bangladesh photography still
  needs owner-supplied/licensed assets (hotlinked stock was rejected as unverifiable licensing).
- Local visual pass ran without the API (error/empty states exercised; populated-data screenshots
  from staging were not captured this wave — integration suites cover data flows).
- Dark mode remains token architecture only (`data-theme` gated, Wave 0 decision).
- Wave 2 (auth + customer dashboard) not started, per owner instruction.
