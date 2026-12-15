# UI/UX Wave 6 — Messaging + AI Chat Report

Branch: `feat/uiux-wave6-messaging` (from Wave 5 `5d29c1c`)
Status: implemented, **not deployed**. Production untouched. Stops for owner review before Wave 7.

## Routes/components redesigned
- `dashboard/messages/page.tsx` (shared inbox): canonical `StatusBadge` for source-order status,
  unread pill `bg-primary`, "Open" hint now visible on `focus-within` too (keyboard parity).
- `dashboard/messages/[conversationId]/page.tsx` (thread): labelled composer (`sr-only` Label —
  was placeholder-only), `Link` back-nav, `Skeleton` thread placeholders, thread container
  `role="log"` + typing `role="status"`, `dir="auto"` on message bodies, reduced-motion-aware
  autoscroll + safe `scrollIntoView?.()` (also fixes a latent crash where the method is missing),
  tokenized slate leftovers. Socket.IO code, ticket flow, attachments, read receipts: untouched.
- `dashboard/ai-chat/page.tsx`: conversation-list `Skeleton` loading state; **selected-conversation
  persistence within the tab session** (`sessionStorage`, validated against the server list on
  mount — selection survives navigating away and back); failed-send draft restoration for retry;
  `aria-current` on the selected conversation; `dir="auto"` + Bengali `lang` detection on bubbles;
  reduced-motion autoscroll. Streaming (ChatStreamParser), create/select/rename/delete flows and
  the Wave 0 `Dialog` delete confirmations unchanged. Groq Free-only architecture untouched —
  no provider, key, or config changes anywhere in this diff.
- Entry points: public `SiteHeader` nav (+ mobile menu, same array) gains **AI Assistant**;
  homepage hero list gains AI Assistant; dashboard shell (all roles, `bot` icon), customer and
  freelancer workspaces already linked (Waves 3–4, verified); services page `AiSearchBox`
  (flag-gated, Phase 8) unchanged.

## Verification (actual counts)
- Web tests **76/76** (13 files). New `wave6-messaging-a11y.test.tsx` (8 tests):
  inbox renders unread/`PAID` StatusBadge/Bengali preview, axe-clean; **403 inbox shows the server
  authorization error with no invented data**; thread renders English+Bengali fixture messages with
  labelled composer (Socket.IO mocked), axe-clean; AI Chat **selected-conversation restore** from
  sessionStorage with `aria-current`; **SSE streaming of a Bengali reply** renders; failed send
  shows server error **and restores the draft** for retry; delete goes through the shared `Dialog`
  and issues DELETE; enabled AI Chat axe-clean. Prior AI-chat/search-box suites still pass.
- Typecheck + lint clean · production build green, **First Load JS 103 kB unchanged**.
- Browser (local build): header + hero show AI Assistant (2 links to `/dashboard/ai-chat`);
  anonymous `/dashboard/ai-chat` gates to `login?next=…`; 390px zero overflow on home.
- **Integration suites not run locally**: local PostgreSQL service is stopped and cannot be
  elevated from this shell (`DATABASE_URL` unreachable). API/BFF code is untouched by this wave;
  the PR CI integration job (with its database) is the regression evidence for
  phase10-ai-chat / phase8-ai / chat-notifications.

## AI Chat integration points verified
Shell nav (all roles) ✓ · customer workspace ✓ · freelancer workspace ✓ · public navbar ✓ ·
homepage hero ✓ · services AI search box (existing, flag-gated) ✓ · persistence across
navigation (server history + same-session selection restore, jsdom-verified) ✓ · streaming
(SSE fixture) ✓ · Bengali render ✓ · Dialog delete ✓. Live Groq streaming against staging was
**not** re-run (no authorized session) — provider path identical to Phase 10, untouched.

## Limitations (honest)
- No authorized staging accounts available: authenticated browser E2E (real Socket.IO thread,
  live Groq stream) **not performed, not claimed**; jsdom fixtures cover the client flows.
- Local integration suites deferred to PR CI (Postgres unavailable locally, see above).
- Conversation restore is same-tab-session only (sessionStorage) by design — no cross-device
  selection sync (server history itself is fully persistent).
- Dark mode remains token architecture only (`data-theme` gated).
