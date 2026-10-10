# Module 07 — SaaS Subscription Foundation: Architecture & Audit

> Sprint 01 deliverable; updated as sprints land. Final state is confirmed in `VERIFICATION.md`.

## 1. How the brief maps to this repository

Like Module 06, the brief assumes the original Next.js / Supabase / RLS design. The repository is the **MERN rebuild** (plain
JavaScript, MongoDB). The mechanism is adapted, the intent kept:

| Brief says | Module 07 on MERN |
| --- | --- |
| PostgreSQL tables + RLS | Mongoose models. Tenant-owned collections (`subscriptions`, `subscription_events`) use the **`tenantScope`** plugin from Module 06 (queries without a tenant throw). Platform-level collections (`plans`, `plan_entitlements`) are not tenant-owned; they are protected by `plan.*` permissions. |
| One active subscription per institute "enforced at DB level" | **Partial unique index** on `subscriptions.instituteId` for the "effective" statuses (`trialing`, `active`, `past_due`, `paused`). Requires MongoDB ≥ 6.0 (`$in` in `partialFilterExpression`). |
| Money without floats | Integer **minor units** (`priceMinor`) + ISO-4217 `currency`; exponent comes from `Intl`. |
| `plan_id` on `institutes` (legacy `docs/product/payment-strategy.md`) | **Superseded.** The institute does not hold a plan; the *subscription* does (`Institute → Subscription → Plan`). |
| RBAC from Module 04 | Reuse the minimal RBAC in `server/src/authorization/` (Module 06) and extend it with `plan.*`, `subscription.*`, `entitlement.read`. |
| `npm run typecheck` | N/A (JavaScript). ESLint + `vite build` + tests instead. |

## 2. Audit of existing code

| Area | Finding | Action |
| --- | --- | --- |
| `Institute.subscriptionPlan` (`trial|basic|professional|enterprise`), `subscriptionExpiresAt` | Legacy single-field "plan"; nothing reads it for access decisions. Also writable through the (still unauthorized) institute routes. | **Deprecated and ignored.** Effective entitlements are resolved only from `Subscription → Plan → PlanEntitlement`. A test proves changing the legacy fields grants nothing. Field left in place (removal is an Institute-module concern). |
| `Institute.settings.maxBranches` (default 1), `maxStudents`, `feesEnabled`, `attendanceEnabled` | Legacy limits/flags; `maxBranches` was deliberately *not* enforced in Module 06 (D9). | Superseded by the `branches.max` / `students.max` entitlements. **`branches.max` is now enforced when a branch is created** (closes Module 06 D9). |
| `docs/product/payment-strategy.md` | Names the tiers Free, Starter, Professional, Enterprise; monthly/annual cycles; grace period for failed payments; usage tracking (students, storage). | Used as the source for plan names, billing intervals and the grace period. No prices are specified, so none are hard-coded. |
| `/api/institutes/*` | Unauthorized (any user can write any institute) — tracked as follow-up `fix/institute-authorization`. | Out of scope. Module 07 does not depend on it: entitlements never come from institute fields. |
| RBAC | Branch-only permission catalogue; `ROLE_PERMISSIONS` gave `INSTITUTE_ADMIN` *every* permission (`ALL_PERMISSIONS`). | Must change: adding `plan.manage` to "all" would hand it to institute admins. Permissions are split into explicit per-domain sets. |
| Usage counting | None. | Small meter registry (`branches`, `students`, `tutors`, `admins` from existing models); `storage` is unmetered until a storage module exists. |
| Payments / invoices | None (and out of scope). | Interface boundary only (§5). |

## 3. The six concepts — kept separate

```
Plan          what an offering contains            platform-owned, versionless catalogue entry
Entitlement   one capability or limit of a plan    boolean feature flag  |  numeric limit (null = unlimited)
Subscription  which plan an institute is on, when  institute-owned state machine (+ trial, period, cancellation)
Usage         how much of a resource is consumed   computed on demand by a meter, never stored in the plan or subscription
Payment       a financial transaction              NOT in this module
Invoice       a billing document                   NOT in this module
```

* A **plan** never knows which institutes use it; a **subscription** never copies plan data (it stores `planId`, so changing
  an entitlement of an in-use plan takes effect for every subscriber — documented in ENTITLEMENTS.md).
* **Usage** is not stored: counters would drift. A meter counts the real documents (`branches`, …) when asked.
* **Permission ≠ entitlement.** `student.create` (permission) and `students.max` (entitlement) are checked separately; both must pass.

## 4. Layering and request flow

```
Browser (UX hints only)
  └─ /api/plans/*   /api/subscription/*   /api/subscriptions
       protect → resolveAccess (institute + role from the AUTHENTICATED user; X-Institute-Id for SUPER_ADMIN only)
         → requirePermission (coarse)  → controller (thin)
           → service  authorize → validate → lifecycle rules → write → event
                ├─ subscription/lifecycle.js   transition table (the only place status rules live)
                ├─ subscription/state.js       pure: effective status from (record, server clock)
                ├─ subscription/entitlements   one aggregate → effective entitlements
                └─ models (tenantScope on tenant-owned collections)
```

Effective access for a gated action: `authenticated → role → permission → institute → branch → subscription entitlement → usage limit`.
The helpers `hasEntitlement`, `checkLimit`, `requireEntitlement()` and `requireCapacity()` are the single integration point for
future modules. The subscription context is resolved with **one aggregation** (`subscriptions ⟕ plans ⟕ plan_entitlements`) and memoized per request.

## 5. Payment boundary

```
Module 07 (this)                                   Future payment module
──────────────────────────────                     ──────────────────────────────────────────
Plan · Entitlement · Subscription · Usage          Provider · Checkout · Payment · Webhook · Invoice
lifecycle actions: activate, renew, pause,   ◄──   calls these service functions after a verified payment/failure
past-due, expire, change-plan, cancel              (webhook → verify signature → renew() / markPastDue() / activate())
```

The payment module consumes the subscription **services**, never the collections directly. Until it exists, the paid transitions
(`assign`, `activate`, `renew`, `pause`, `past-due`, `expire`, `change-plan`) are **platform-admin-only**: an institute administrator
cannot move themselves onto a paid plan. No fake payment/checkout is implemented anywhere (the UI says so honestly).

## 6. Decisions

| ID | Decision | Rejected alternative |
| --- | --- | --- |
| D1 | `Institute → Subscription → Plan → Entitlements`; no `plan_id` on the institute. | Plan on the institute (legacy doc): one row cannot hold history, trial, cancellation. |
| D2 | One **effective** subscription per institute (`trialing|active|past_due|paused`), history kept (`cancelled`, `expired`). Enforced by a partial unique index. | Multiple concurrent subscriptions (not needed; complicates entitlements). |
| D3 | Prices in integer minor units + ISO-4217 currency; display formatting via `Intl`. Currency is never hard-coded to INR (INR is only the seed/UI default). | Floats / `Decimal128`. |
| D4 | Entitlement keys come from a **catalog** (`subscription/catalog.js`); arbitrary keys are rejected. Boolean (`*.enabled`) and numeric (`*.max`, `null` = unlimited). Missing entitlement ⇒ boolean `false` / limit `0`. | Free-form key/value (typos silently grant nothing / everything). |
| D5 | **Effective status is computed on read** from the server clock (`state.js`) and persisted by an explicit, idempotent `reconcile` (script + service). Reads never write. | Writing during GETs; relying on a cron for correctness. |
| D6 | Lapse rules: trial past `trialEnd` → expired; active past period end → **past_due** with a configurable grace (default 7 days) → expired; cancel-at-period-end → cancelled at period end (no grace). `past_due` keeps access (grace); `paused`, `cancelled`, `expired` do not. | Hard cut-off at period end (harsh); unlimited past_due. |
| D7 | Institute administrators may: view, **start a trial** (once per institute, only on an active plan with `trialDays > 0`), **cancel at period end**, **revoke** a scheduled cancellation, **request** a plan change (recorded as an event). Everything that moves money-bearing state is platform-only. | Self-service activation (free upgrades). |
| D8 | Events are **append-only** (`subscription_events`), written by services only (no endpoint creates events). State change then event; if the event write fails the state change is compensated and the request fails. | Events written by clients; no audit. |
| D9 | `branches.max` is enforced when a branch is created (deny-by-default: no usable subscription ⇒ `SUBSCRIPTION_REQUIRED`). Concurrency-safe: after its own insert every writer re-counts the institute's non-archived branches and backs out when the total is over the limit, so the writer that stores last sees every survivor and the limit can never be exceeded (simultaneous writers may all back out; a retry then succeeds). Restoring an archived branch is gated the same way. | Unenforced limits; pure check-then-insert (race); ranking by ObjectId (ids are generated before the insert, so id order ≠ insert order and two writers could both pass). |
| D10 | Plans are never deleted (no `DELETE`). Price/currency/interval of a plan referenced by any subscription are immutable (create a new plan). `archived` is terminal. | In-place price edits rewriting history. |
| D11 | Subscription errors are `403` with a stable `code` (`SUBSCRIPTION_REQUIRED`, `TRIAL_EXPIRED`, `SUBSCRIPTION_PAUSED`, `SUBSCRIPTION_INACTIVE`, `FEATURE_UNAVAILABLE`, `PLAN_LIMIT_REACHED`) and non-sensitive `details` (limit, used) so the UI can show "487 / 500 students used". | Generic 403 (no actionable UX). |
| D12 | Subscription state is server-authoritative; the client never sends `status`, `price`, `currency`, entitlements, limits or an institute id (strict bodies; `planId` is only ever a *request* to a platform-authorized action or a validated trial). | Trusting form fields. |

## 7. Out of scope (not implemented)

Payment gateways and webhooks, checkout, invoices, tax/GST, refunds, reconciliation, coupons, proration, per-seat billing, the
platform admin dashboard (Module 08), and any student/tutor/batch management. Usage meters count existing `User`/`Branch` documents only.
