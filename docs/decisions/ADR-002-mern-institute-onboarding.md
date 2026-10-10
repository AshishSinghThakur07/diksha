# ADR-002: Self-service signup creates a new institute and its owner

## Status
Accepted

## Date
2026-10-06

## Context
On the MERN branch `User` is tenant-bound: `instituteId` and `role` are required, so an account cannot exist without
a tenant. `POST /api/auth/signup` created users without either and therefore failed for everyone.

The product docs do not settle how a new account obtains its institute and role: `docs/product/README.md` says a
`SUPER_ADMIN` onboards institutes, `docs/security/authorization.md` says `SUPER_ADMIN` assigns `INSTITUTE_ADMIN`, and
Module 03 (written for Supabase, where identity and membership are separate) says signup assigns no role. None of them
covers invites or the MERN data model.

Constraint that is not negotiable (`docs/security/multi-tenant-isolation.md`, Module 06 AUTHORIZATION.md): the client
must never choose its `role` or the `instituteId` of an existing institute.

## Decision
Public signup is **institute onboarding**: one request creates a **new** institute and its **owner** (`role: 'owner'`,
the legacy value of `INSTITUTE_ADMIN` per Module 06 decision D1), signs the owner in, and rolls the institute back if the
owner cannot be created. `role` and `instituteId` in the request are rejected. Joining an existing institute is not
self-service.

Because this makes accounts (and tenants) obtainable by anyone, the same change closes `/api/institutes` to
cross-tenant access: platform administrators only for create/list, own institute only for read, owner only for
update/archive, and status/plan/limits platform-only.

## Rationale
- Smallest change that satisfies the schema and the non-negotiable constraint; no new collection, no dependency on an RBAC
  layer that does not exist yet.
- Matches the existing model: the seed creates an institute and an `owner` together, and `Institute.subscriptionPlan`
  already defaults to `trial`, i.e. a self-service SaaS trial was anticipated.
- Keeps the door open: invites and admin-created accounts add *another* way to join a tenant; they do not change this one.

## Consequences
- (+) Signup works; tenant and role are always server-decided; failures leave nothing behind (barring a crash mid-write).
- (+) The client's `DashboardLayout` receives `role` and `instituteId`.
- (−) Anyone on the internet can create a tenant: rate limiting and email verification are needed before launch.
- (−) The client signup form gains an "Institute name" field.
- (−) Email must be globally unique in practice although the database index is per institute (see
  `docs/modules/module-03/mern-authentication.md` §6).
- (−) Students, parents and staff still have no way to get an account; that is the next onboarding decision (invites).

## Alternatives Considered
| Option | Pros | Cons |
| --- | --- | --- |
| **Invite-only signup** (token fixes institute + role) | Strongest control; no public tenant creation | Needs an `Invite` model, an admin endpoint to issue invites (needs real RBAC) and a bootstrap path for the first institute; much larger scope |
| **Platform-gated** (only `SUPER_ADMIN` creates institute + owner) | Literal reading of the product README | Needs a platform-admin role/UI that exists only in uncommitted Module 06 work; the client signup page would have nothing to call |
| Anonymous signup into a default/shared institute | Trivial | Breaks tenant isolation; rejected outright |

## Related
- [Authentication on the MERN stack](../modules/module-03/mern-authentication.md)
- [Module 06 — Architecture & Audit](../modules/module-06/ARCHITECTURE.md) (findings U1, U2, A5)
- [ADR-001](./ADR-001-application-architecture.md) (superseded in practice for this branch by the MERN migration)
