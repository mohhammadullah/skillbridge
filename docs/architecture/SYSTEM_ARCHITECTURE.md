# SkillBridge — System Architecture

Phase 1 establishes a modular monorepo that keeps the frontend and backend independently
runnable while sharing a small, explicit set of contracts.

## Goals

- One repository, two independently deployable applications.
- Strict TypeScript everywhere; no `any`.
- Shared code only where it is genuinely shared (types, validation rules, constants).
- A database layer isolated behind a single Prisma package.
- Replaceable infrastructure: local PostgreSQL runs via Docker Compose.

## Workspace map

| Workspace | Kind | Responsibility |
| --- | --- | --- |
| `apps/web` | Application | Next.js App Router UI. Rendering, routing and client-facing composition only. |
| `apps/api` | Application | NestJS HTTP API. Request handling, validation, business rules, persistence. |
| `packages/shared-types` | Library | Framework-agnostic TypeScript contracts exchanged between apps. |
| `packages/validation` | Library | Zod schemas reused across boundaries (for example pagination and email). |
| `packages/constants` | Library | Brand tokens, route names and other dependency-free constants. |
| `prisma` | Library/tooling | Prisma schema, migrations and the generated-client entrypoint. |
| `infrastructure` | Config | Docker Compose for local PostgreSQL. |
| `docs` | Docs | Architecture and engineering documentation. |

## Dependency direction

```text
apps/web ──► packages/constants
          ──► packages/validation        (optional, as needed)

apps/api ──► packages/constants
          ──► packages/shared-types
          ──► packages/validation        (optional, as needed)
          ──► prisma

packages/validation ──► zod
prisma ──► @prisma/client

apps/web ✗──► prisma
apps/api ✗──► apps/web
packages/* ✗──► apps/*
```

The arrows point from consumer to dependency. Rules:

1. Applications never import from each other.
2. Shared packages never import from applications.
3. Only the API talks to the database, and it does so through `@skillbridge/prisma`.
4. Shared packages stay dependency-light: `constants` and `shared-types` have zero runtime
   dependencies; `validation` depends only on Zod.

## Backend boundaries (`apps/api`)

- `main.ts` — process bootstrap, global prefix, CORS, validation pipe, Swagger registration.
- `app.module.ts` — root module composition and global configuration.
- `config/` — cross-cutting configuration such as the Swagger document builder.
- `health/` — liveness and readiness controllers plus their response DTOs. Database-backed
  readiness is the only persistence-aware endpoint in Phase 1.
- `prisma/` — `PrismaService` (lifecycle-aware `PrismaClient`) and `PrismaModule`.

Domain modules (for example providers, bookings, reviews) will be added as sibling folders
under `src/`, each owning its controller, service, DTOs and persistence concerns. New modules
are composed only in `app.module.ts`.

### Health endpoints

- `GET /health` — liveness. Reports process uptime and timestamp; no external dependencies.
- `GET /api/health/ready` — readiness. Executes `SELECT 1` through `PrismaService` and reports
  whether the database is reachable.

The global prefix is `api`, with `/health` explicitly excluded so orchestrators can use a
stable, short liveness path.

## Frontend boundaries (`apps/web`)

- `src/app/` — App Router pages and layouts. Server components by default.
- `src/components/ui/` — shadcn/ui primitives (currently `button`). These are project-owned
  files, not a runtime component library dependency.
- `src/lib/` — small utilities such as the `cn` class-name helper.
- `components.json` — shadcn/ui CLI configuration (New York style, CSS variables enabled).

Tailwind CSS v4 is configured entirely through CSS: `src/app/globals.css` declares the brand
theme tokens (`@theme inline`), so there is no JavaScript Tailwind config. Brand colors are
kept in sync with `packages/constants`.

Design tokens:

| Token | Value | Usage |
| --- | --- | --- |
| `--color-navy` | `#14213D` | Headings and wordmark |
| `--color-electric-blue` | `#2563EB` | Primary actions and accents |
| `--color-background` | `#F8FAFC` | Page background |
| `--color-foreground` | `#0F172A` | Body text |

## Data and persistence

- PostgreSQL is the only supported database in Phase 1.
- `prisma/schema.prisma` is the authoritative schema; `prisma/migrations/` holds migration SQL.
- `DATABASE_URL` is supplied through environment variables — never committed.
- `@skillbridge/prisma` re-exports the generated client so application code has one import
  path and the generation step can be orchestrated by Turborepo's `^build` dependency.

## Build and task orchestration

Turborepo runs `build`, `lint`, `typecheck` and `dev` across the workspace. `build` and
`typecheck` depend on upstream builds, which guarantees that shared packages and the Prisma
client are generated before the applications compile. `dev` is persistent and uncached.

TypeScript strictness is centralized in `tsconfig.base.json` and inherited by every workspace.
Linting uses a single ESLint flat config at the repository root; `next build` skips its own
lint pass to avoid duplicate/conflicting configuration.

## Explicit non-goals for Phase 1

- Authentication, authorization and sessions.
- Payments, payouts and escrow.
- Provider profiles, search, bookings, reviews and messaging.
- Fake marketplace statistics, testimonials or provider data.
- Deployment pipelines and production infrastructure.

These are deferred until the foundation is verified.
