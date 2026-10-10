# Module 07 — Subscription & Plan Lifecycle

## Plan lifecycle

```
inactive ──activate──► active ──deactivate──► inactive
inactive|active ──archive──► archived (terminal)
```

* `inactive` (initial): not offered; existing subscriptions still work. `active`: offered and assignable. `archived`: retained for history, never offered.
* `activate` requires the plan to define at least one entitlement (409 `PLAN_INCOMPLETE`).
* No `DELETE`. Only `SUPER_ADMIN` (`plan.manage`) changes plans.

## Subscription statuses

| Status | Meaning | Feature access |
| --- | --- | --- |
| `trialing` | Within the trial window (`now < trialEnd`) | ✔ |
| `active` | Paid/assigned period running (or open-ended free plan) | ✔ |
| `past_due` | Period ended without renewal (or marked by the platform); inside the grace window | ✔ (grace) |
| `paused` | Suspended by the platform | ✘ (subscription page stays readable) |
| `cancelled` | Ended by cancellation (terminal) | ✘ |
| `expired` | Ended without conversion/renewal (terminal) | ✘ |

## Transition table (the only legal moves — `subscription/lifecycle.js`)

```
TRIALING  ──► ACTIVE | EXPIRED | CANCELLED
ACTIVE    ──► PAST_DUE | PAUSED | CANCELLED | EXPIRED
PAST_DUE  ──► ACTIVE | CANCELLED | EXPIRED
PAUSED    ──► ACTIVE | CANCELLED
CANCELLED, EXPIRED  terminal  (a new subscription may be created; history is kept)
```
Compared with the brief's illustration this adds `ACTIVE→EXPIRED`, `PAST_DUE→EXPIRED` and `PAUSED→CANCELLED`, which are needed so that a
subscription can end without renewal and a paused one can be closed. Anything else is `409 INVALID_TRANSITION`. The client can never send a status.

## Actions

| Action | Who | From → to | Effect |
| --- | --- | --- | --- |
| `trial` | institute admin, platform | *(none)* → `trialing` | plan must be `active` with `trialDays > 0`; **only if the institute never had a subscription**; `trialEnd = now + trialDays` |
| `assign` | platform | *(none effective)* → `active` | plan must be `active`; period `now → now + interval` (open-ended when `priceMinor = 0`) |
| `activate` | platform | `trialing`/`past_due`/`paused` → `active` | from trial: starts the period; from paused: keeps the period |
| `renew` | platform *(future: payment module)* | `active`/`past_due` → `active` | extends the period by one interval (from the current end if still in the future, else from now); not valid for open-ended plans |
| `pause` | platform | `active` → `paused` | `pausedAt = now`; no period extension (no proration) |
| `past-due` | platform *(future: payment module)* | `active` → `past_due` | |
| `expire` | platform | `trialing`/`active`/`past_due` → `expired` | `endedAt = now` |
| `cancel` | institute admin, platform | see below | |
| `revoke-cancellation` | institute admin, platform | — | clears `cancelAtPeriodEnd` while the period is still running |
| `change-plan` (`applyPlanChange`) | platform | status unchanged | validated (`validatePlanChange`); period and trial untouched (no proration) |
| `plan-change-request` | institute admin | — | validated, then recorded as a `PLAN_CHANGE_REQUESTED` event; changes nothing |

### Cancellation

* `trialing` → cancelled immediately (no billing period to honour).
* `active`/`past_due`/`paused` → **`cancelAtPeriodEnd = true`**; the current period continues; at the period end the subscription becomes `cancelled`.
* Open-ended (free) plans have no period end, so they cancel immediately.
* Only the platform may cancel **immediately** (`immediately: true`) a subscription that has a running period.
* Nothing is ever deleted.

### Plan change rules (`validatePlanChange`)

Target plan must exist, be `active`, and differ from the current plan; the subscription must be `trialing`, `active` or `past_due`. If the institute's
**current usage already exceeds a numeric limit of the target plan** the change is refused (`409 USAGE_EXCEEDS_NEW_PLAN`, with the offending limits in `details`);
a platform admin may override with `force: true` (existing data is never deleted; new creations stay blocked until usage drops).
Upgrade/downgrade is not a separate concept — the entitlements decide. No proration; the period is unchanged.

## Time-driven transitions (server clock, UTC)

Evaluated by `computeState(subscription, now)` on every read and persisted by `reconcileSubscriptions()` (idempotent; `scripts/reconcile-subscriptions.js`):

| Stored | Condition | Becomes | Event |
| --- | --- | --- | --- |
| `trialing` | `now ≥ trialEnd` | `expired` | `SUBSCRIPTION_EXPIRED` (system) |
| `active` | `cancelAtPeriodEnd` and `now ≥ periodEnd` | `cancelled` | `SUBSCRIPTION_CANCELLED` (system) |
| `active` | `now ≥ periodEnd` (no cancel flag) | `past_due` | `SUBSCRIPTION_PAST_DUE` (system) |
| `past_due` | `cancelAtPeriodEnd` and `now ≥ periodEnd` | `cancelled` | `SUBSCRIPTION_CANCELLED` (system) |
| `past_due` | `now ≥ pastDueSince + grace` (default 7 days, `SUBSCRIPTION_GRACE_DAYS`, 0–90) | `expired` | `SUBSCRIPTION_EXPIRED` (system) |

Because the effective status is computed on read, **access is correct even if the reconcile job has not run** (a lapsed trial is denied immediately).

Implemented as the pure function `computeState(subscription, now)` (`server/src/subscription/state.js`); the clock is `subscription/clock.js` (server time, replaceable in tests). The end of a
trial/period is **exclusive**: at exactly `trialEnd` the trial is already over.

## Concurrency

Every transition updates with a filter pinned to the status it validated against; a concurrent change makes the update match nothing (`409 STALE_SUBSCRIPTION`),
so two racing requests cannot both win. The partial unique index makes a second concurrent effective subscription impossible.
