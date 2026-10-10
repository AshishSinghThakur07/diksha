# Module 07 — Usage, limits and feature gating

> **Plan → Entitlement → Subscription → Usage → Feature access.** This document covers the last two links: how consumption is
> measured, how a limit is checked, and how a feature is gated. How entitlements are *defined* is in
> [ENTITLEMENTS.md](./ENTITLEMENTS.md); how a subscription becomes (in)active is in [LIFECYCLE.md](./LIFECYCLE.md).

## 1. The rule

```
Authenticated → Role → Permission → Institute → Branch → Subscription entitlement → Usage limit
└──────────── authorization/* (WHO may) ─────────────┘   └──────── subscription/gating.js (MAY THE PLAN) ────────┘
```

**Permission ≠ entitlement.** `branch.create` says which roles may create branches; `branches.max` says how many the plan allows.
A feature is usable only when **both** pass (`canUseFeature(access, permission, entitlementKey)`).

Everything is decided on the server from the authenticated `AccessContext`. The institute, subscription, plan, entitlements,
limits and usage are **never** read from the request (body, query, header, cookie). The UI mirrors the answers for ergonomics
(hide a button, show "3 of 5 branches used"); it enforces nothing.

## 2. Usage is counted, never stored

A stored counter drifts from reality (a failed write, a restore, a manual fix). Usage is therefore computed from the real
documents every time it is asked for, by a **meter**:

```js
// server/src/subscription/usage.js
registerMeter('batches', (instituteId) => Batch.countDocuments({ status: { $ne: 'archived' } }).byTenant(instituteId));
```

A meter is `(instituteId) => Promise<number>`, registered under the name the catalog entry refers to
(`branches.max` → `meter: 'branches'`). The tenant is always the explicit argument, so a meter cannot read another institute's data.

| Entitlement | Meter | Counts | Notes |
| --- | --- | --- | --- |
| `branches.max` | `branches` | branches with status ≠ `archived` | suspended branches still occupy the plan; archived ones free their place |
| `students.max` | `students` | `User` role `student`, status `active`/`pending`/`suspended` | **interim** — replaced by the student module |
| `tutors.max` | `tutors` | `User` role `teacher`, same statuses | **interim** |
| `admins.max` | `admins` | `User` role `owner`/`admin`, same statuses | **interim** |
| `storage.max` | — (none yet) | — | "unknown", see §4 |

Future modules do not touch the gating code: they `registerMeter(name, fn, { replace: true })` (or add a new catalog entry plus a meter).
A meter that returns anything but a non-negative safe integer is treated as **unknown**, never as 0.

### Why the interim user meters are acceptable

They count the only data that exists today, they are tenant-scoped and they are replaceable by one call. Until a limit is *enforced*
for a resource (a creation path calls `assertCapacity`), the numbers are informational — they feed the entitlements view and the
plan-change guard. Only `branches.max` is enforced in this module, because branches are the only tenant resource that already has a
creation path.

## 3. Resolving the subscription context

`loadSubscriptionContext(instituteId)` runs **one** aggregation — `subscriptions ⟕ plans ⟕ plan_entitlements` — for the institute's
**latest** subscription (a new one is only ever created when none is effective, so the latest decides; an institute whose trial
just ended therefore reports `TRIAL_EXPIRED` instead of a generic "no subscription").

```
context = { instituteId, subscription, plan, entitlements (every catalog key resolved), state, active }
active  = state.isEntitled && plan exists
```

* The state is **computed from the server clock** (`computeState`), so a lapse is effective the moment it happens, even if the
  reconcile job has not run. A read never writes.
* **Per-request memo:** `contextFor(access)` caches the promise in a `WeakMap` keyed by the request's `AccessContext`. Several checks in
  one request cost one query. Nothing outlives the request, so a plan change takes effect on the next request.
* Usage is *not* part of the memo: each limit check counts at that moment.

## 4. Limit checks

`checkLimit(access, key, { requested = 1, used })` returns
`{ allowed, key, limit, unlimited, used, remaining, requested, reason }`.

| Situation | allowed | reason |
| --- | --- | --- |
| subscription missing / not entitled | no | the state's denial code (`SUBSCRIPTION_REQUIRED`, `TRIAL_EXPIRED`, `SUBSCRIPTION_PAUSED`, `SUBSCRIPTION_INACTIVE`) |
| limit is `null` (explicitly unlimited) | yes | — |
| usage cannot be measured (no meter, bad meter) | **no** | `USAGE_UNKNOWN` (deny, never guess) |
| `used + requested ≤ limit` | yes | — |
| otherwise | no | `PLAN_LIMIT_REACHED` |

* A key the plan does not mention resolves to **0** — the institute must fit inside what is granted.
* `limit: null` means unlimited and is only ever set explicitly; a missing or corrupt row never becomes "unlimited".
* A caller that measures its own usage (e.g. an upload that knows the bytes already stored) passes `used`.
* `requested` supports batch creation (`requireCapacity('students.max', 30)`).

### Assertions

| Function | Throws (all HTTP 403) |
| --- | --- |
| `assertEntitlement(access, key)` | the state's denial code, or `FEATURE_UNAVAILABLE` (`details.feature`, `details.plan`) |
| `assertCapacity(access, key, requested)` | the state's denial code, `USAGE_UNKNOWN`, or `PLAN_LIMIT_REACHED` (`details`: `key`, `limit`, `used`, `requested`) |

Wrong key types (`assertEntitlement(…'branches.max')`, an unknown key) are `TypeError`s — a programmer error must fail loudly rather
than turn into a silent denial *or* a silent pass. `details` never contains ids, prices, plan codes or another tenant's numbers.

Route middleware (chain after `resolveAccess` and `requirePermission`):

```js
router.post('/classes', requirePermission(P.CLASS_CREATE), requireEntitlement('online_classes.enabled'), create);
router.post('/students', requirePermission(P.STUDENT_CREATE), requireCapacity('students.max'), create);
```

Without an `AccessContext` the middleware answers 401 — it can never pass a request through.

## 5. Where limits are enforced today

### `branches.max` — branch creation and restore

| Path | Check |
| --- | --- |
| `POST /api/branches` | permission → validation → `assertCapacity('branches.max', 1)` → insert → **post-insert verification** |
| `POST /api/branches/:id/activate` on an **archived** branch | same (restoring makes it count again) |
| activating a **suspended** branch, suspending, archiving, editing | no capacity needed — they do not add to usage, so an over-limit institute can always reduce |

Order matters: a role that may not create learns nothing about the plan; a malformed request is a 400, not a plan message.

**Concurrency.** The pre-check is not atomic — ten simultaneous requests can all see "room for one". MongoDB (standalone, no
transaction) cannot make count-then-insert atomic, so each writer **counts again after its own insert** and undoes the insert when
the total exceeds the limit. The writer that stores *last* sees every survivor, hence the surviving set can never exceed the
limit. The cost: simultaneous writers may all back out (a retry then succeeds) — the limit is never exceeded, a request may be
refused unnecessarily. Tests: `tests/api/gating.branches.test.js` › *races*.

(An id-ranking variant was rejected: ObjectIds are generated before the insert, so insertion order ≠ id order, and two writers could
both rank themselves inside the limit.)

### Data is never held hostage

When a subscription ends (cancelled, expired, trial over) the institute **keeps read and edit access to its existing data**; only
*creating new things the plan meters* is blocked. This module deliberately does not lock existing screens.

## 6. Plan changes and usage

A plan change must not leave an institute above a limit it already exceeds (`assertUsageFitsPlan`):

* **Request** (institute admin) and **apply** (platform): refused with **409 `USAGE_EXCEEDS_NEW_PLAN`**, `details.conflicts` listing
  every exceeded limit (`key`, `label`, `limit`, `used`).
* A **platform admin may `force: true`**. Existing data is never deleted; only *new* creations stay blocked
  (`PLAN_LIMIT_REACHED`) until usage drops below the new limit. An institute admin cannot send `force` (strict body → 400).
* Only measurable usage is compared; unmetered resources (storage) are skipped.

## 7. The entitlements view

`GET /api/subscription/entitlements` (permission `entitlement.read`, **every role** of the institute) returns what the plan allows and
how much is used — plan name/code, effective status, trial info, the denial (if nothing is granted) and every catalog entitlement
with `used` / `remaining` / `atLimit` for the numeric ones. It contains **no billing data** (no price, currency, period, ids). `used`
is `null` for resources that are not metered yet (reported as unknown, not as 0). A platform admin reads the institute they target
with `X-Institute-Id`; for anyone else that header is ignored.

## 8. Migrating existing institutes

Because branch creation is now gated, an institute with no subscription cannot create a branch. `server/scripts/migrate-subscriptions.js`
brings existing institutes under the model:

```bash
node server/scripts/migrate-subscriptions.js --plan STARTER --dry-run
node server/scripts/migrate-subscriptions.js --plan STARTER
```

The operator names the plan (a commercial decision the code never guesses). Only institutes that have **never** had a subscription are
touched, so re-running is a no-op; each gets an ACTIVE subscription and a `SUBSCRIPTION_ACTIVATED` event. Institutes already over the
plan are migrated untouched and listed in the report. Legacy `Institute.subscriptionPlan` / `settings.max*` are ignored.

## 9. Test map

| Behaviour | Tests |
| --- | --- |
| meters, tenant isolation, plan-change guard | `tests/integration/usage.meters.test.js` |
| context, entitlement/limit decisions, clock, deny-by-default, memo | `tests/integration/gating.test.js` |
| middleware | `tests/integration/subscription.middleware.test.js` |
| branch enforcement over HTTP, restore, races, leak checks | `tests/api/gating.branches.test.js` |
| entitlements view | `tests/api/entitlements.view.test.js` |
| plan change vs usage, force | `tests/api/subscription.planChangeUsage.test.js` |
| migration + dev seeds | `tests/integration/subscription.migration.test.js` |
