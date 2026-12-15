# UI/UX Wave 7 — Final Polish, Consistency & Release Readiness

Branch: `feat/uiux-wave7-final` (from Wave 6 `fb3cd8b`)
Status: implemented, **not merged, not deployed**. Production untouched. Stops for owner review
before the combined final QA + coordinated production release process.

## Stack (all waves, none merged to main)
PR #10 Wave 0 (`0c53427`) → #11 Wave 1 → #12 Wave 2 → #13 Wave 3 → #14 Wave 4 → #15 Wave 5 →
#16 Wave 6 → this PR Wave 7 (base `feat/uiux-wave6-messaging`). `main` remains `11fcd93`;
**zero `apps/api` diff across the entire stack** (verified `git diff origin/main..HEAD -- apps/api` empty).

## Audit method
Grep sweeps for leftover `bg-white`/`slate`/`electric-blue`/`transition-all`/`confirm(`/`tone(`
helpers across `apps/web/src`, plus a new axe suite rendering previously-uncovered routes.
Before/after findings below are the genuine inconsistencies found and fixed — no rewrites.

## Changes in this wave
### Destructive-action consistency (6 sites the earlier waves missed)
Customer bookings list/detail cancel, appointments list/detail cancel, product-order cancel, and
customer refund request now use the shared `Dialog` (handlers/endpoints/amounts unchanged;
refund validation still runs before the Dialog). **Zero `confirm()` calls remain in app code.**
### Canonical status (3 missed helpers)
`customer/orders` `statusClass`, `customer/payments` + `customer/reviews` `statusTone` →
`StatusBadge` (incl. the refund-requests list that referenced the deleted helper).
TEST-mode chips in bookings/payments/appointments tokenized to accent-soft.
### Shared-component token stragglers
`favorite-button`, `booking-panel` (incl. notes textarea → `Textarea` primitive),
`dashboard-empty-state`, `dashboard-page-header` kicker, `service-form` panel, `service-card`
category/link (missed in Wave 1), `app/error.tsx`, `Badge` default variant → Wave 0 tokens.
### Accessibility fixes found by the final axe pass
- Heading order (h1→h3): provider availability (Weekly rules/Date overrides/Blocked periods),
  appointment-services (Provider profile/Create), business profile (Create), account profile
  (Account information/Quick links), customer payments (My refund requests) → `as="h2"`.
- Unlabelled inputs: availability rule start/end, override date/start/end/reason, blocked
  start/end/reason; customer refund-amount inputs (per-payment ids).
- Hidden file inputs now have accessible names: `ImageUploadField` (shared) + service-form.

## Dark mode — audited, deliberately deferred
`data-theme="dark"` token architecture (Wave 0) is complete at the token layer, but most
surfaces were migrated wave-by-wave in light; flipping automatically caused the Wave 0
invisible-text regression (screenshot-verified then). This wave re-verified with OS dark
emulation: body stays sand `rgb(242,236,223)`, headings navy, **no `data-theme` set, no mixed
surfaces**. Implementing a complete tested dark theme was judged unsafe to rush in the final
wave; it remains a documented post-release follow-up (tokens ready, toggle + surface audit needed).

## Accessibility & responsive results
- New `wave7-final-a11y.test.tsx` (11 tests): provider availability (labelled day/start/end),
  appointment-services, business profile/inquiries, seller orders, cart, invoice (test-mode
  fixture), account profile — all **zero axe violations**; `RequireAuth` loading state
  (`role="status"`) axe-clean; unauthenticated `RequireAuth` redirects to `/login` without
  rendering children (router spy); **keyboard tab order on login**: email → password →
  visibility toggle → submit (userEvent).
- Cumulative axe coverage now spans public, auth, customer, workspace, admin, messaging/AI
  routes (~45 rendered routes across suites) plus shared primitives (Dialog Esc, labelled
  controls, canonical tones incl. Wave 4 extensions).
- Browser (local build): desktop home reviewed; **tablet 768** home scrollWidth 753 ≤ 768
  (screenshot reviewed); **mobile 390** services scrollWidth == 390; OS-dark emulation safe (above).
- Reduced motion: globals kill smooth scroll + card-lift transitions; pulses use
  `motion-reduce:animate-none`; chat/thread autoscroll respects the preference (Waves 6–7).

## Tests & release readiness
- Web: **87/87** (14 files) · typecheck clean · **full `eslint .` clean** (only pre-existing
  e2e `eslint-env` warnings) · production build green, **First Load JS 103 kB** (unchanged
  since Wave 0).
- API/integration: not re-run locally (PostgreSQL stopped; cannot elevate from this shell) —
  **PR CI integration job is the evidence** (all waves' CI green so far). Zero API diff makes
  API regression risk nil for this stack; finance/payment suites exercised by CI only, with
  no real financial actions taken anywhere (all jsdom mocks).
- Role authorization: admin forbidden-layout test (Wave 5), `RequireAuth` redirect/loading
  tests (this wave), capability-gated nav unchanged; server-side checks untouched.

## Confirmation
Production untouched (no deploy, no env/config change) · Stripe test-mode/200 BPS unchanged ·
Groq Free-only AI unchanged (no keys in code/logs/tests) · no schema changes · no fake data
added anywhere · unrelated untracked files preserved (`docs/demo-video/`, `docs/deployment/`,
`tmp-routes.txt`) · explicit-path commits only.

## Remaining limitations / deferred
- Dark mode: deferred by design (above) — light theme is the shipped experience.
- No authorized live sessions for any role: authenticated browser E2E on staging/production
  data was **not** performed in Waves 2–7 (jsdom fixtures + CI integration suites are the
  evidence). The combined final QA should include a credentialed staging pass before release.
- Licensed Bangladesh photography still pending owner-supplied assets (monogram fallbacks ship).
- Password recovery/reset does not exist in the product (no API/UI) — needs an owner-approved
  backend+mail decision; intentionally not faked in Wave 2 or since.
- Detail-by-id pages for some entities are token/Dialog-treated but not all are axe-rendered
  (list-route coverage + fixtures chosen for practicality).
