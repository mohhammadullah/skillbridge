# UI/UX Wave 2 — Authentication Report

Branch: `feat/uiux-wave2-auth` (from Wave 1 `44a5bfe`)
Status: implemented, **not deployed**. Production untouched. Stops for owner review before Wave 3.

## Scope completed
Login, registration, auth shell/layout, session-gate loading states (`RequireAuth`/`RequireRole`),
shared `Input`/`Alert` tokenization. Password recovery/reset: **does not exist** in this codebase
(no API endpoint, no UI route — verified by search across `apps/api/src` and `apps/web/src`);
nothing was preserved because nothing exists, and no fake reset flow was invented (see Limitations).

## What changed (visual/UX)
- **AuthShell:** cold slate/blue radial replaced with the warm Wave 0 gradient + marigold glow;
  primary-blue logo mark (matches public header); trust cards gained shield/check icon chips and
  explicit borders; form card uses `shadow-pop` token; footer separated by a divider.
- **Bilingual support:** Bengali tagline under the description (`lang="bn"`, Hind Siliguri renders
  it) — `সেবা, পণ্য, প্রকল্প ও অ্যাপয়েন্টমেন্ট — সবকিছু এক অ্যাকাউন্টে।`
- **Forms:** role `<select>` replaced with the shared `Select` primitive (chevron, ref forwarding
  keeps react-hook-form binding); password fields gained show/hide toggles (`eye`/`eyeOff` icons
  added to the shared set, `aria-pressed` + dynamic labels); first field autofocuses; submit
  buttons expose `aria-busy`; links use `text-primary`.
- **Validation feedback:** every field error now has an `id` wired via `aria-describedby` +
  `aria-invalid` (red-700, AA contrast); role/password hints are describedby targets too.
  Server/root errors already render through `Alert role="alert"` — unchanged behavior.
- **Loading:** Suspense fallbacks are `Skeleton` blocks; `RequireAuth` spinner uses the primary
  token with `motion-reduce:animate-none`.
- **Shared primitives:** `Input` tokenized (`bg-card`, accent hover border, targeted transition);
  `Alert` default/warning variants tokenized (dark variants added for destructive/success).

## Security posture (unchanged, verified in diff)
No logic, schema, endpoint, cookie, CSRF, or rate-limit code was touched. `safeNextPath`
open-redirect guard, email trim/lowercase, and zod validation are byte-identical. No secrets
added or logged. The password toggle only flips the input `type` client-side.

## Evidence
- Web tests **31/31** (9 files) incl. new `auth-forms.test.tsx` (7 tests): axe-clean login/register,
  validation errors wired (`aria-invalid`/`aria-describedby`), invalid-credentials server error
  surfaces with **no redirect/no simulated success**, password toggle state, password-mismatch on
  confirm field, and successful register payload (trimmed name, lowercased email, chosen role).
- Typecheck + lint clean · production build green, **First Load JS 103 kB unchanged**.
- Browser (local production build): desktop login/register screenshots reviewed; empty-submit
  validation captured live; **390px zero overflow** on both pages (`scrollWidth == 390`).

## Remaining limitations (honest)
- **No authorized test accounts were available** (staging credentials are not recorded and were
  not guessed), so a real credentialed E2E login/register against a running API was not performed;
  flows are covered by jsdom tests with mocked auth client + live client-side validation.
- **Password recovery/reset does not exist** (no API/UI). Adding it needs an owner-approved
  backend + mail decision (mail is captured-only); deliberately not faked in this UI wave.
- Email verification flow likewise does not exist in the web app; nothing to preserve.
- Dark mode remains token architecture only (`data-theme` gated).
