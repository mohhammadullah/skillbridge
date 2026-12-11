# COMM-04 — Transactional Email Provider Evaluation (planning only)

**Status:** No provider account created, no domain purchased, no billing details entered, **no real email is sent anywhere in this phase**. The API ships a provider-independent transport whose default is `captured` (delivery rows recorded, nothing transmitted). Real sending requires an explicit later decision to (a) verify a sending domain and (b) set `MAIL_PROVIDER=resend` + `MAIL_API_KEY` + `MAIL_FROM` server-side only.

## Candidates (free-tier facts are approximate public list prices — re-verify at signup)

| Provider | Free tier | Verified domain? | API | Payment details for free tier? | BD accessibility |
|---|---|---|---|---|---|
| **Resend** (implemented transport) | ~3,000 emails/mo (100/day) | Yes for real recipients; shared test sender only reaches the account owner | HTTPS REST API (`POST /api.resend.com/emails`), idempotency keys supported | No card required for free tier | Global HTTPS API, reachable from Bangladesh; deliverability depends on SPF/DKIM alignment on the sending domain |
| Brevo | ~300 emails/day free | Yes for custom From/DKIM; sender verification alternatives exist | HTTPS API + SMTP | No card for free tier | Global SaaS; same DNS requirements |
| Mailjet | ~6,000 emails/mo free (200/day cap) | Yes (domain or sender) | HTTPS API + SMTP | No card for free tier | Global SaaS |
| SendGrid | ~100 emails/day free | Yes | HTTPS API | May require payment method during signup/trial conversion in some flows — **verify before shortlisting** | Global SaaS |
| Amazon SES | Sandbox (200/day to verified addresses); production requires review | Yes + production-access request | AWS API/SDK | **AWS account normally requires a payment method on file** — excluded by this phase’s no-billing constraint | Global, via AWS regions |
| Postmark | No free tier | Yes | HTTPS API | Paid only — excluded | — |

## Recommendation

1. **Resend** as primary: the transport is already implemented against its API in `apps/api/src/mail/mail.service.ts` (`MAIL_PROVIDER=resend`, `Idempotency-Key` = notification id, sanitized failure summaries, no secrets in logs/rows). Free tier comfortably covers transactional volume at current scale (tens/day).
2. **Brevo** as documented fallback (generous daily free allowance, SMTP option) if Resend deliverability from BD inbox providers proves poor.
3. Avoid SES (payment-method/account overhead) and SendGrid (signup payment-method ambiguity) unless requirements change.

## Requirements before any real sending (future gate, not this phase)

- A real sending domain with SPF + DKIM + DMARC DNS records (operator-owned domain; purchasing one is out of scope and was not done).
- Provider account created by the operator; API key set **server-side only** (`MAIL_PROVIDER=resend`, `MAIL_API_KEY`, `MAIL_FROM`, optional `MAIL_LINK_BASE_URL`) — never `NEXT_PUBLIC_*`, never committed.
- Staging first with the provider in test mode / owner-only recipient, verifying deliverability to BD-accessible inboxes (Gmail etc.), bounce/complaint handling, then production enablement as a separate approval (mirrors the live-payments gate discipline: email enablement must never be bundled silently into a feature release).

## Privacy / data considerations

- Payload sent to the provider: recipient email, subject (notification title), plain-text body (notification body), optional dashboard link. **Never** send passwords, tokens, chat contents beyond the existing notification body preview, attachment data, or payment details.
- Notification bodies already exist in-app; email reuses the same strings (no new data collection).
- Delivery rows (`email_deliveries`) store recipient/subject/type/provider/status and sanitized error summaries only — no bodies, no keys.
- Bangladesh accessibility: all candidates are global HTTPS services with no BD-local presence required; the practical risks are DNS authentication (SPF/DKIM) and inbox-provider filtering, both addressed by domain verification above. No provider requires a Bangladesh entity or local payment instrument for free tiers (SES excluded for the reason above).

## What is implemented now (Phase 5)

- `MailService` dispatch on every notification create (fire-and-forget; in-app delivery can never break), idempotent per notification (unique `notificationId`), preference-aware (COMM-05 opt-outs recorded as `suppressed`), captured-by-default with an admin-only captures endpoint for staging verification (`GET /api/admin/mail/captures`).
- Env surface documented in `apps/api/.env.example` (`MAIL_PROVIDER`, `MAIL_API_KEY`, `MAIL_FROM`, `MAIL_LINK_BASE_URL`).
