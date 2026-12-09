# MASTER PRODUCTION ROADMAP (SkillBridge)

**Repo:** C:\projects\skillbridge  
**Branch:** main  
**Updated:** 2026-12-09  
**Rule:** Evidence-based. Do not mark PASS without actual execution. Preserve unrelated dirty files (`apps/api/src/booking/booking.service.unit.spec.ts`, `docs/deployment/`, `tmp-routes.txt`).

## Baseline (Phase 1) â€” VERIFIED
- Stack: Next.js web (`apps/web`), NestJS API (`apps/api`), Prisma/Postgres, pnpm monorepo, cookie/BFF auth, Socket.IO.
- Roles: CUSTOMER/FREELANCER/ADMIN. Seller/Provider are profile capabilities (not roles).
- Inventory: 79 web routes, 25 API controllers, 56 Prisma models, 40 enums, 22 API integration test files.
- Existing docs: `docs/product/*` blueprint/role matrix/IA/catalog/payment spec/workflows/QA matrix/gap/decisions + SSLCommerz local/sandbox reports.
- Recent verified evidence (prior passes): web/api typecheck+lint+build PASS; API integration 22/22 PASS (isolated); local SSLCommerz sandbox config PASS (`provider=sslcommerz, configured=true`, sandbox mode); live production read-only smoke + auth role checks PASS.
- Known blockers: staging cloud resources not created (no authorized dashboard session), production payment provider not configured (`provider=none` on prod), sandbox real-gateway E2E blocked by non-local callback/IPN isolation, product decisions pending.

## Phase status

| Phase | Status | Actual result | Commit/notes |
|---|---|---|---|
| 1. Full project baseline | PASS (baseline captured) | Inventory + docs + git state verified | this roadmap |
| 2. Product/architecture completeness | PASS (docs reconciled) | Product docs exist; decisions still required | `989de88` |
| 3. Auth/security | PARTIAL | Guards/role/capability present on protected controllers (health/categories public by design). Password reset/email verify/session revocation/CSRF/full IDOR audit incomplete. No missing-guard controllers except intended public health/categories. | needs code+tests |
| 4. Public marketplace | PARTIAL | Public pages/routes exist; full E2E/SEO/a11y not complete |  |
| 5. Customer experience | PARTIAL | Core flows exist; API integration PASS. Browser-verified: 15A.1 booking lifecycle (create→accept→complete, DB-verified), 15A.2 seller product→cart→unpaid order (no payment initiated), 15A.3 appointment lifecycle (publish/availability/book/confirm/complete/customer-cancel) + project→proposal→contract→ACTIVE+order (three UI defects found & fixed: provider status gate, customer cancel method, manage-page DRAFT load). See the three 15A.x reports in `docs/testing/`. Remaining browser gaps are secondary paths only (reschedule, pause/close, withdraw). | `docs/testing/PROJECT_PROPOSAL_CONTRACT_E2E_REPORT.md` |
| 6. Freelancer experience | PARTIAL | Core flows exist |  |
| 7. Seller capability | PARTIAL | Core flows exist; no production profile on test acct |  |
| 8. Provider capability | PARTIAL | Core flows exist; no production profile on test acct |  |
| 9. Admin operations | PARTIAL | Admin pages/APIs exist; full ops audit incomplete |  |
| 10. Payment/finance completeness | PARTIAL | Phase 15B.1 read-only audit: **NOT sandbox-ready** — engine is fail-closed (signature+store+server validation, DB-trusted amounts, idempotency, manual refunds with evidence/audit, reconciliation), but local callback/IPN URLs point at unverified remote https hosts, no isolated staging exists (dashboard-access blocker), and product decisions are pending (fee value currently 0/unset, no hold/escrow, no refund window, pay-timing rules undefined; contract-order & appointment Pay buttons unreachable via UI due to status-gate bugs). Payment unit tests 12/12 executed read-only; integration suites inventoried not run. See `docs/payments/PAYMENT_ARCHITECTURE_AND_READINESS_AUDIT.md` + `PAYMENT_ELIGIBILITY_AND_FINANCIAL_RULES_MATRIX.md`. Phase 15B.1.1 (documentation only): product-policy decision register (P-01 fee, P-02 appointment timing, P-03 contract timing/milestones, P-04 escrow/hold, P-05 refunds, P-06 payouts, P-07 expiry, P-08 chargebacks/disputes, P-09 staging isolation BLOCKED_BY_STAGING, P-10 currency, P-11 direct booking payment) + UI/backend alignment plan for the 4 known pay-gate/fulfillment mismatches — **all decisions UNDECIDED pending product approval; staging isolation still NOT established (remote callback hosts unverified); no sandbox transaction authorized.** See `docs/payments/PRODUCT_PAYMENT_POLICY_DECISION_REGISTER.md` + `PAYMENT_UI_BACKEND_ALIGNMENT_PLAN.md`. Phase 15B.1.2 (documentation only): adopted recommended baseline recorded — **P-01 fee 2%/200bps payee-borne only, user-approved** (env/code unchanged); P-02 pay-after-confirmation; P-03 pay-before-work-start (milestones FUTURE); P-04 7-day earnings hold; P-05 tiered manual refunds; P-06 manual weekly payouts, BDT 500 minimum; P-07 30-min payment expiry; P-08 dispute freeze + manual chargebacks; P-10 BDT-only; P-11 no direct booking payment. All remain `IMPLEMENTATION_GAP` (not implemented); **P-09 staging isolation still BLOCKED_BY_STAGING; no sandbox transaction authorized.** Phase 15B.2 (verification only): empirical schema-isolation preflight passed (appended schema param wins; scoped cleanup; all gateway paths mocked/stubbed); executed **51/51 payment integration tests PASS** (corrects 15B.1 inventory figure of 47) + 12/12 payment unit tests; none of the adopted policies is yet implemented — existing tests validate pre-policy mechanics only (policy matrix in report). No gateway/sandbox transaction occurred. Phase 15C.1: **P-01 implemented** — approved 200 BPS (2%) payee-only fee is now the code default (`APPROVED_PLATFORM_FEE_BPS`, strict env-override validation, no silent zero; `.env.example` updated; no real env values changed); all three earning sources share the single settlement calculation; customer amounts unchanged; unit 14/14 + integration 51/51 pass at 2% incl. new per-source snapshot assertions. P-02…P-08/P-10 policies remain unimplemented; P-09 staging still BLOCKED_BY_STAGING. Phase 15C.2: **P-02 implemented** (appointment initiation CONFIRMED-only + strictly before start, settlement-after-start manual-review hold, UI gate fixed) and **P-03 initiation implemented** (ACTIVE-contract + party-match + CREATED/not-started gates with contract row lock, UI gate fixed to CREATED); contract start/complete blocking remains Phase 15C.3. Phase 15C.3: **fulfillment blocking implemented** — central order transition gate requires ACTIVE contract + persisted SUCCEEDED payment for start/submit/revise/complete (cancel exempt), race-safe under order row lock; UI gates on payment status. Tests: unit 14/14, payment integration 54/54 (payment suite 9 incl. fulfillment-gate cases, appointment 6), contract-order 3/3, http-authorization 9/9; web typecheck+build PASS. Remaining: P-04…P-08/P-10 unimplemented; P-09 BLOCKED_BY_STAGING. Phase 15C.4: **P-04 implemented** — derived 7-day hold from authoritative completion timestamps (all 3 sources), refund/dispute freezes, payout-time enforcement under advisory lock, idempotent release evaluation (no scheduler needed); unit 16/16, integration 54/54 + contract-order 3/3. Remaining: P-05 tiers, P-06 minimum/schedule, P-07 expiry, P-08 chargebacks, P-10 allowlist; P-09 BLOCKED_BY_STAGING. Phase 15C.5: **P-05 implemented** — source lifecycle tiers (pre-start/started/completed from persisted state) enforced at refund request (reason required after start) and manual completion (explicit approved amount after start, evidence mandatory, prorated fee/earning reversal from snapshots, idempotent); dispute-create now takes the payout advisory lock closing the dispute/payout race. Tests: unit 20/20, integration 61/61 + dispute 4/4. Remaining: P-06 minimum/schedule, P-07 expiry, P-08 chargebacks, P-10 allowlist; gateway refunds FUTURE; P-09 BLOCKED_BY_STAGING. Phase 15C.6: **P-06 minimum implemented** (BDT 500 server-side at payout request for all payee types, BDT scope; non-BDT unchanged pending P-10); **weekly schedule NOT implemented — undecided** (processing-day/timezone/cutoff decision needed; no cutoff invented). Tests: unit 21/21, integration 62/62. Remaining: P-07 expiry, P-08 chargebacks, P-10 allowlist; P-09 BLOCKED_BY_STAGING. Phase 15C.7: **P-07 implemented** — 30-min persisted-timestamp expiry enforced at initiation + settlement (late success -> manual-review hold, no earning), idempotent admin sweep (product orders cancel+restock exactly once; appointment auto-cancel intentionally not introduced), external cron trigger documented/required operationally. Tests: unit 22/22, integration 65/65. Remaining: P-08 chargebacks, P-10 allowlist, P-06 weekly decision; P-09 BLOCKED_BY_STAGING. | `docs/payments/PAYMENT_EXPIRY_15C7_IMPLEMENTATION_REPORT.md` |
| 11. Communication/notifications | PARTIAL | Socket/chat/notifications exist; full E2E incomplete |  |
| 12. Dashboard UX completion | PARTIAL | Dashboards exist. Auth CTA loading-state bug fixed in header/home (browser-verified). Full UX/a11y/responsive verification incomplete. |  |
| 13. Security/regression audit | PARTIAL | Guard scan + endpoint matrix/IDOR audit docs added. Payment negative tests PASS. `authorization-idor.integration.test.mjs` 5/5 PASS (service-level). `http-authorization.integration.test.mjs` 9/9 PASS (real HTTP, in-process Nest app; expanded to orders/contracts/reports/disputes/admin). Full API suite 24/24 PASS. Defense-in-depth gaps noted. Full endpoint HTTP matrix/CSRF/CORS/rate-limit still pending. |  |
| 14. Automated testing | PARTIAL | API integration 24/24 PASS. Vitest 3/3 PASS. Web typecheck/build PASS. Playwright 34/34 PASS serial (`workers: 1`; smoke + auth + dashboard responsive/a11y/keyboard + booking (15A.1) + seller/cart/order (15A.2) + appointment & project/proposal/contract (15A.3) browser E2E — all core marketplace workflows now browser-verified; payments deliberately excluded). | `docs/testing/PROJECT_PROPOSAL_CONTRACT_E2E_REPORT.md` |
| 15. Responsive/a11y QA | PARTIAL | Dashboard responsive overflow PASS for customer/freelancer/seller-cap/provider-cap/admin key routes at 360x800/390x844/768x1024/1440x900 (Playwright). Axe serious/critical PASS on customer+admin dashboards after logo aria-label fix. Keyboard focus smoke PASS. Full WCAG/contrast/screen-reader not done. |  |
| 16. Product decision gate | BLOCKED | Owner decisions required (fees/refunds/payouts/payment timing/project model) | see product decisions doc |
| 17. Staging environment | BLOCKED | No authorized cloud dashboard session; no paid/disruptive resource approval | `33da9ce` |
| 18. SSLCommerz sandbox E2E | BLOCKED | Callback/IPN non-local; staging isolation not proven | `713c3fa` |
| 19. Staging release candidate | BLOCKED | Depends on 17/18 |  |
| 20. Production release preparation | NOT STARTED | Safe local prep possible after staging |  |
| 21. Production deployment | BLOCKED | Requires explicit approval + staging sign-off |  |
| 22. Production live smoke | PARTIAL | Read-only smoke PASS (2026-12-09): health/ready 200, provider-status none/false, public pages 200 on https://skillbridge-eight-umber.vercel.app. Full sign-off pending. |  |
| 23. Final production sign-off | BLOCKED | Critical gates not verified |  |

## Next safe execution (independent, no approval)
1. Phase 3/13: endpoint authz/ownership audit for critical resources; add negative integration tests.
2. Phase 14: add frontend test runner (Vitest/Playwright) only if compatible; run existing tests.
3. Phase 10: verify payment flows against local sandbox-safe mock/isolated tests; prepare staging callback strategy doc.
4. Phase 4-9/12: fix concrete defects found by tests/audit (no product-policy invention).

## Blockers requiring user approval/input
- Staging Vercel/Render/Postgres creation (dashboard access + no paid upgrade confirmation).
- SSLCommerz sandbox credentials entry in secure dashboard + staging callback/IPN URLs.
- Production env/domain/payment/DB changes.
- Real-money transaction tests.
- Product decisions (commission, payment timing, refund/cancellation, payout, project model, verification/legal).


## Phase 3/13 execution log (2026-12-09)
- Controller guard scan: only public-by-design controllers lack guards (health/liveness, health/readiness, marketplace/categories).
- Targeted security/payment negative tests rerun: payment-webhook-hardening.integration.test.mjs 7/7 PASS; payment-callback-ipn.integration.test.mjs 5/5 PASS.
- Full endpoint IDOR matrix still pending.




