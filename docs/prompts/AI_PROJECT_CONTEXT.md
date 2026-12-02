# AI_PROJECT_CONTEXT

**Version:** 1.5  
**Created Date:** 2026-09-10  
**Last Updated:** 2026-10-10  
**Applicable Modules:** All Modules  
**Dependencies:** None  

## 1. Project Overview
**DIKSHA (दीक्षा)** is a multi-tenant coaching center SaaS platform tailored for the Indian education market. It provides a comprehensive solution for managing coaching institutes, from administration and academics to student/parent engagement.

## 1a. Current implementation stack — READ FIRST
On 2026-09-18 the project was rebuilt as **MERN in plain JavaScript** on branch `migration/mern-javascript` (the Next.js +
Supabase implementation is preserved at the git tag `legacy-nextjs-supabase`). **Sections 2–4 and 8–9 below describe the
original Next.js/Supabase design**; the *rules* (tenant isolation, server authority, role hierarchy) still apply, the
*mechanisms* differ:

| Concern | MERN implementation |
|---|---|
| Frontend | React 18 + Vite + Tailwind + vite-plugin-pwa (`client/`) |
| Backend | Express 4 REST API (`server/`), route → controller → service → model |
| Database | PostgreSQL 15+, pg and Mongoose model validation. Versioned SQL lives in `server/migrations/postgresql/` |
| Row-level security | `tenantScope` Mongoose plugin: a query without a tenant throws (`server/src/utils/schema/tenantScope.js`) |
| Authorization | `server/src/authorization/` (roles, `resource.action` permissions, AccessContext, `decide()`) |
| Validation | zod (server), mirrored in `client/src/utils` for UX only |
| Tests | `node:test` + isolated schemas in a PostgreSQL test database, in the root `tests/` folder (`npm test`) |

Role vocabulary: `User.role` stores `super_admin | owner | admin | teacher | student | parent`; authorization translates it to the
canonical `SUPER_ADMIN | INSTITUTE_ADMIN | BRANCH_ADMIN | TUTOR | STUDENT | PARENT` (`authorization/roles.js`). Legacy `admin`
maps to `BRANCH_ADMIN` (least privilege) and only gains branch access through a `Membership`.

## 2. Architecture Summary
- **Type**: Single Next.js 14+ Application (App Router)
- **Deployment**: Vercel (Frontend/API) + Supabase (PostgreSQL, Auth, Storage)
- **Logical Separation**:
  - `src/`: Client-side Next.js components, hooks, locales, styles, Server Actions (`src/actions/`).
  - `server/`: API handlers, services, repos, server-side utilities, middleware.
  - `shared/`: Cross-boundary types, schemas, constants.
  - `database/`: Migrations, functions, policies, seeds.

## 3. Technology Stack Table
| Category | Technology |
|---|---|
| Core Framework | Next.js 14+ (App Router), React 18, TypeScript |
| Styling & UI | Tailwind CSS |
| Database & Backend | Supabase (PostgreSQL, Auth, Storage) |
| State & Fetching | React Server Components, Server Actions, useFormState |
| Validation | Zod |
| Testing | Vitest (Unit/Integration), Playwright (E2E) |
| PWA | next-pwa (manifest, service workers) |

## 4. Folder Structure (Tree)
```text
/
├── .github/workflows/   # CI/CD pipelines
├── database/            # migrations, seeds, functions, policies, documentation
│   ├── migrations/      # 00001 through 00007 DDL migrations
│   └── seeds/           # 001_development_seed.sql
├── docs/                # Architecture, DB, API, modules, prompts
│   ├── database/        # 12 comprehensive database architecture docs
│   ├── modules/
│   │   ├── module-00/   # Master Foundation documentation
│   │   ├── module-02/   # Database architecture audit & verification
│   │   └── module-03/   # Authentication, session & identity verification
│   └── prompts/         # AI Prompt Systems
├── public/              # PWA manifest, icons, static assets
├── scripts/             # dev/build/deploy scripts
├── server/              # API handlers, services, repositories, middleware, auth
├── shared/              # types, constants, schemas (auth, entities), validators, utils
├── src/                 # Next.js App Router, components, actions, hooks, locales
│   ├── actions/         # Server Actions (auth, account)
│   ├── app/             # App Router pages (/auth/*, /account/*)
│   └── components/      # UI primitives & feature forms
└── tests/               # unit, integration, api, e2e, security, fixtures
```

## 5. Current State
- **Completed Modules**:
  - **Module 00** (Master Foundation & Project Constitution)
  - **Module 02** (Database Architecture & Multi-Tenant Data Foundation)
  - **Module 03** (Authentication, Session & Identity Management)
- **Database Tables Provisioned**:
  - `public.institutes` (Tenant root entity)
  - `public.branches` (Sub-tenant entity, ON DELETE RESTRICT from institutes)
  - `public.profiles` (Application profile linked 1:1 to auth.users)
  - `public.institute_memberships` (Scoping profiles to institutes with roles)
  - `public.branch_memberships` (Assigning institute members to branches)
- **Authentication & Identity System (Module 03)**:
  - Account signup (`/auth/signup`) with Zod validation.
  - Sign in (`/auth/login`) with sanitized error handling & Open Redirect prevention.
  - Sign out (`/auth/logout`, `signoutAction`).
  - Session management via `@supabase/ssr` cookies and Next.js `middleware.ts`.
  - Password recovery (`/auth/forgot-password`, `/auth/reset-password`).
  - Email verification landing & PKCE exchange (`/auth/verify-email`, `/auth/callback`).
  - Protected account & profile management (`/account/profile`, `updateProfileAction`).

### MERN rebuild progress (branch `migration/mern-javascript`)
- **Module 04** (MongoDB foundation: connection, base schema, Institute/User/Branch/Membership models, tenant middleware, Institute CRUD API) — note: its Institute routes are not yet role-protected (tracked follow-up).
- **Module 05** (Design system: tokens, components, layouts, role-based navigation, PWA, showcase page).
- **Module 06** (Branch Management): branch data model, tenant-scope guard, RBAC foundation, CRUD, lifecycle (active/suspended/archived),
  branch membership, settings inheritance, branch switching, UI, security test suite. See `docs/modules/module-06/`.
- **Module 07** (SaaS Subscription Foundation): Plan → Entitlements → Subscription → Usage → Feature access, kept separate from Payment and
  Invoice (not built). Integer-minor-unit money, an entitlement catalog (boolean features + numeric limits, `null` = unlimited, missing = none),
  a subscription lifecycle (trialing / active / past_due / paused / cancelled / expired) with a DB-enforced single effective subscription per
  institute, an append-only event history, server-side gating (`subscription/gating.js`, `requireEntitlement` / `requireCapacity`), usage meters
  counted from real data, `branches.max` enforced, platform plan management and an institute subscription UI. **No payment gateway**: a plan
  change is a request the platform applies. See `docs/modules/module-07/`.
- **Module 08** (Admin Dashboard): role-aware dashboards built only from real, authorized data — platform (aggregates: institutes, branches and
  subscriptions, counts only), institute (branches, subscription + usage via the Module 07 services, setup checklist, activity from real
  subscription events and branch creation) and branch (identity, status, settings with their source, team size, quick actions). Read-only API
  `/api/dashboard` (`GET` only, `no-store`), new permissions `dashboard.platform` / `dashboard.institute` / `dashboard.branch`, fixed DTOs
  (JSDoc typedefs enforced by a test), server-side authorization at route and service, tenant isolation proven by static checks and a
  differential test, a fixed number of queries per dashboard, and a client entry route that asks the server which dashboard applies. The sidebar
  shows unimplemented destinations as disabled "Soon" items; a skip link, `headingLevel` on `EmptyState` and a service-worker rule that never
  caches dashboards came out of the accessibility / PWA verification. No metric is invented; unavailable figures are labelled. No new collection or
  dependency. See `docs/modules/module-08/` (`README.md`, `ARCHITECTURE.md`, `VERIFICATION.md`).
- Known open items: institute routes lack authorization; self-signup cannot create a user (schema requires institute + role); the legacy
  `Institute.subscriptionPlan` / `settings.max*` fields are deprecated and ignored (limits now come from plan entitlements); the API has no
  rate limiting or security-headers middleware yet.

## 6. Active Constraints
- **Infrastructure**: Free-first policy. No paid infrastructure without explicit justification.
- **Design**: Mobile-first responsive, 3 UX tiers (Admin, Student/Tutor, Parent).
- **Security**: Server-side authority, Multi-tenant RLS mandatory, NEVER trust client inputs.
- **Authentication Boundaries**:
  - Authentication identifies "Who are you?"; Authorization determines "What can you do?".
  - Users receive zero administrative roles merely by signing up.
  - Passwords managed strictly by Supabase Auth (`auth.users`). No password hashes in application tables.

## 7. Multi-Tenancy & Roles
**Hierarchy**: Platform → Institute → Branch → Batch (future) → Users  
**Roles**: `SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`  
**Membership Model**: Users have a single profile but can hold multiple scoped memberships with distinct roles.

## 8. Security Rules Summary (Top 10)
1. RLS (Row Level Security) is mandatory for all tenant tables.
2. Server-side validation for all requests.
3. Never trust client-provided roles or IDs.
4. Protect all API routes with Auth & Role middleware.
5. All secrets via environment variables.
6. Tenant ID must be present in every scoped database query.
7. No hardcoded credentials or passwords in commits.
8. Validate all inputs against Zod schemas.
9. Avoid direct database queries from the client; always route through API/Server Actions.
10. Do not leak internal server errors to the client.

## 9. Coding Standards Summary
- TypeScript Strict Mode enabled.
- React Server Components preferred; Client Components only when interactivity is needed (`"use client"`).
- Component-driven design using functional components and hooks.
- Standardized UI states: Loading, Empty, Error, Success, Unauthorized, Forbidden, Not Found, Offline.

## 10. Key Documentation Locations
- Context & Prompts: `docs/prompts/`
- Architecture Decisions: `docs/decisions/`
- DB Schema & Architecture: `docs/database/`
- Module 02 Verification: `docs/modules/module-02/verification.md`
- Module 03 Verification: `docs/modules/module-03/verification.md`
- Module 06 (Branch Management, MERN): `docs/modules/module-06/` — start with `README.md`, `ARCHITECTURE.md`, `VERIFICATION.md`
- Module 07 (SaaS Subscription Foundation, MERN): `docs/modules/module-07/` — start with `README.md`, `ARCHITECTURE.md`, `VERIFICATION.md`
- Module 08 (Admin Dashboard, MERN): `docs/modules/module-08/` — start with `README.md`, `ARCHITECTURE.md`, `VERIFICATION.md`

## 11. How to Update This Document
Update this document whenever fundamental architectural changes, new modules, or structural modifications occur. Increment the version and update the "Last Updated" timestamp.
