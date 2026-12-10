# SkillBridge — Phase Dependency Map

Companion to `SKILLBRIDGE_MASTER_DEVELOPMENT_ROADMAP.md`. Arrows mean "must be complete (or explicitly waived) before starting" unless marked *parallel-safe*.

## Phase graph

```mermaid
flowchart TD
  P1["Phase 1 — Auth, Security & Reliability<br/>AUTH-01 · SEC-01…04 · FIN-01"]
  P2["Phase 2 — Core Marketplace Loops<br/>SELL-01/02 · CUST-01/02 · COMM-01 · FREE-01 · APPT-01"]
  P3["Phase 3 — Freelancer Business Depth<br/>FREE-02…06 · SELL-03"]
  P4["Phase 4 — Reviews, Trust, Verification, Location<br/>REV-01/02 · VER-01 · LOC-01/02"]
  P5["Phase 5 — Messaging & Notifications<br/>COMM-02…05"]
  P6["Phase 6 — Discovery, SEO, Accessibility, Performance<br/>DSC-01…05"]
  P7["Phase 7 — Admin Depth & Financial Ops<br/>ADM-01…04 · FIN-02"]
  P8["Phase 8 — AI Integration<br/>AI-01…05 (separate plan doc)"]
  P9["Phase 9 — Regression & Launch Readiness<br/>LAUNCH-01 + gates"]
  P1 --> P2 --> P3 --> P4 --> P5
  P5 --> P8
  P6 --> P8
  P4 --> P8
  P2 --> P6
  P3 --> P6
  P7 --> P9
  P8 --> P9
  P5 --> P9
  P6 --> P9
  P1 -.->|FIN-01 gate required by| P9
```

## Task-level dependencies (critical path bold)

| Edge | Why |
|---|---|
| **AUTH-01 → everything** | Session stability underpins all long browser test cycles; SEC-01/FIN-01 ride along in Phase 1. |
| SEC-02 → AI-05, LAUNCH-01 | Support assistant and launch sign-off need error visibility first. |
| COMM-01 → COMM-02 | Booking chat must exist before inbox grouping by source. |
| FREE-05 → COMM-03, FREE-06 | Upload/storage pipeline is prerequisite for attachments and portfolio media. |
| FREE-05 → REV-01 (parallel-safe) | Product reviews don't need uploads; sequence only avoids form-surface conflicts. |
| DSC-05 → AI-02 | Deterministic recommendations are the baseline AI-02 re-ranks and the fallback when AI is off. |
| DSC-01 → AI-03, LOC-01 | NL search and location facets consume the same filter/index groundwork. |
| LOC-01 → DSC-06 facets in AI-03 | Location extraction needs structured areas to target. |
| REV-01 + VER-01 → REV-02 | Verified badges need all review sources + verification states. |
| COMM-04 → DSC-01 alerts, COMM-05 | Saved-search alerts and preferences depend on the mail channel. |
| SELL-01/02 → DSC-05 | Complete seller surfaces before recommending seller inventory. |
| ADM-01 ← SEC-01 | User management is high-privilege; route-inventory/authorization pack first. |
| FIN-02 ← ADM-02 | Risk-hold queue reuses admin finance queue patterns. |
| AI-01 → AI-02…05 | Foundation (keys, ledger, kill-switch, guards) precedes every AI feature. |
| P1–P8 → LAUNCH-01 | Full regression runs only against the finished surface. |
| FIN-01 gate → live-payments decision | Independent of all phases; never implied by completing them. |

## Parallelizable tracks (within phases)

```mermaid
flowchart LR
  subgraph TrackA["Auth track"]
    AUTH01["AUTH-01 session fix"]
    SEC01["SEC-01 authz pack"]
  end
  subgraph TrackB["Commerce track"]
    SELL01["SELL-01 product edit"]
    SELL02["SELL-02 order detail"]
    CUST01["CUST-01 order cancel"]
  end
  subgraph TrackC["Comms track"]
    COMM01["COMM-01 booking chat"]
    FREE01["FREE-01 proposal detail"]
  end
  AUTH01 --> SEC01
  COMM01 --> COMM02["COMM-02 inbox grouping"]
```

Phases 2 and 3 overlap safely once AUTH-01/SEC-01 land (different surfaces); Phase 4's REV-01 can start in parallel with Phase 3's FREE-05 (shared form components are the only coordination point). Phase 7 admin work is independent of Phases 3–6 except ADM-02 analytics, which benefits from DSC-04 instrumentation.

## Release gates

| Gate | Scope | Pass criteria |
|---|---|---|
| G1 Auth | AUTH-01 deployed | Concurrent-refresh storm test + dual-tab browser soak without logout |
| G2 Finance | FIN-01 + any payments-touching change | Finance regression pack green; test/real separation probes (provider-status, balances, admin summary) |
| G3 Browser E2E | Each phase | Role-account browser flows from the master roadmap's acceptance criteria, staging first, prod re-verified on the deployed commit |
| G4 Discovery/Quality | DSC-02/03/04 | SEO checks, axe sweep zero-critical, perf budgets recorded |
| G5 Ops | SEC-02/03 | Error tracker receiving events; restore drill recorded |
| G-AI1…4 | Per AI feature | See `SKILLBRIDGE_AI_IMPLEMENTATION_PLAN.md` rollout gates |
| G-LIVE | Live payments (separate decision) | FIN-01 checklist signed, key rotation, `STRIPE_ALLOW_LIVE` decision record, full E2E repeat — not part of any phase above |

## Critical path (shortest to a stronger launch)

AUTH-01 → SEC-01/FIN-01 → SELL-01 + SELL-02 + CUST-01 + COMM-01 + FREE-01 + CUST-02 (Phase 2 core loops) → REV-01 + REV-02 + VER-01 (trust) → COMM-04 (email) → LAUNCH-01. Everything else (location depth, AI, analytics) is additive after the core loops stop surprising users.
