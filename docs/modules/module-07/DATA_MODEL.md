# Module 07 — Data Model

Four collections. Plans/entitlements are **platform-level**; subscriptions/events are **tenant-owned** (`instituteId`, `tenantScope`).

## `plans` (`models/Plan.js`)

| Field | Type | Rules |
| --- | --- | --- |
| `name` | String | required, 2–100 |
| `code` | String | required, **globally unique**, upper-case, `^[A-Z][A-Z0-9_]{1,31}$`, **immutable** (stable identifier) |
| `description` | String | ≤ 500 |
| `status` | String | `active` \| `inactive` \| `archived` (new plans start `inactive`) |
| `billingInterval` | String | `monthly` \| `yearly` (metadata only — no collection happens here) |
| `priceMinor` | Integer \| null | ≥ 0, minor units (`99900` = ₹999.00); `null` = custom / contact-sales. No floats |
| `currency` | String | ISO-4217 (validated against `Intl`); never hard-coded in logic |
| `trialDays` | Integer | 0–365 (0 = no trial) |
| `sortOrder` | Integer | display order in comparisons |
| `createdBy` / `updatedBy` | ObjectId | audit |

Indexes: unique `code`; `{status, sortOrder}`. Plans are **never deleted**; price/currency/interval become immutable once any subscription references the plan.

## `plan_entitlements` (`models/PlanEntitlement.js`)

| Field | Type | Rules |
| --- | --- | --- |
| `planId` | ObjectId → Plan | required, immutable |
| `key` | String | must exist in the **catalog** (`subscription/catalog.js`) |
| `type` | String | `boolean` \| `number` — must match the catalog entry |
| `enabled` | Boolean | for `boolean` entitlements |
| `limit` | Integer \| null | for `number` entitlements; `null` = unlimited; 0 ≤ limit ≤ 1 000 000 000 |

Index: unique `{planId, key}`. A key that is absent for a plan resolves to `false` (boolean) / `0` (numeric).

### Entitlement catalog (initial)

| Key | Type | Meter | Notes |
| --- | --- | --- | --- |
| `branches.max` | number | `branches` | non-archived branches — **enforced at branch creation** |
| `students.max` | number | `students` | counted from `User` (role `student`) until a student module exists |
| `tutors.max` | number | `tutors` | `User` role `teacher` |
| `admins.max` | number | `admins` | `User` roles `owner` + `admin` |
| `storage.max` | number (MB) | — | unmetered until a storage module exists |
| `online_classes.enabled` | boolean | | |
| `advanced_reports.enabled` | boolean | | |
| `ai_assistant.enabled` | boolean | | |

New keys are added to the catalog only; no schema change.

## `subscriptions` (`models/Subscription.js`) — tenant-owned

| Field | Type | Rules |
| --- | --- | --- |
| `instituteId` | ObjectId → Institute | required, **immutable** |
| `planId` | ObjectId → Plan | required (changed only by `applyPlanChange`) |
| `status` | String | `trialing` \| `active` \| `past_due` \| `paused` \| `cancelled` \| `expired` |
| `startedAt` | Date | creation of the subscription |
| `trialStart` / `trialEnd` | Date \| null | set by `startTrial`; kept as history after conversion |
| `currentPeriodStart` / `currentPeriodEnd` | Date \| null | billing period; `null` end = open-ended (free plans) |
| `cancelAtPeriodEnd` | Boolean | scheduled cancellation |
| `cancelledAt` | Date \| null | when the cancellation was requested / happened |
| `pausedAt` | Date \| null | |
| `pastDueSince` | Date \| null | start of the grace window (the period end for a lapse; "now" when the platform marks it past due) |
| `endedAt` | Date \| null | when it reached `cancelled` / `expired` |
| `createdBy` / `updatedBy` | ObjectId \| null | `null` = system |

Indexes
* **`idx_subscription_one_effective`** — unique `{instituteId:1}` with `partialFilterExpression: { status: { $in: [trialing, active, past_due, paused] } }`:
  an institute can have many historical subscriptions but **at most one effective one**, enforced by the database (race-proof).
* `{instituteId, createdAt:-1}` (history), `{status, trialEnd}` and `{status, currentPeriodEnd}` (reconcile), `{planId}` (in-use checks).

## `subscription_events` (`models/SubscriptionEvent.js`) — tenant-owned, **append-only**

| Field | Type | Notes |
| --- | --- | --- |
| `instituteId` | ObjectId | required, immutable |
| `subscriptionId` | ObjectId \| null | null only for a plan-change request from an institute with no subscription |
| `type` | String | `TRIAL_STARTED`, `SUBSCRIPTION_ACTIVATED`, `SUBSCRIPTION_RENEWED`, `SUBSCRIPTION_PAUSED`, `SUBSCRIPTION_PAST_DUE`, `PLAN_CHANGE_REQUESTED`, `PLAN_CHANGED`, `CANCELLATION_REQUESTED`, `CANCELLATION_REVOKED`, `SUBSCRIPTION_CANCELLED`, `SUBSCRIPTION_EXPIRED` |
| `fromStatus` / `toStatus` | String \| null | |
| `fromPlanId` / `toPlanId` | ObjectId \| null | |
| `actorType` | String | `user` \| `system` |
| `actorId` / `actorRole` | ObjectId / String \| null | canonical role at the time |
| `reason` | String | ≤ 500 |
| `createdAt` | Date | |

Updates and deletes are refused at the model level (`appendOnly` plugin). There is **no endpoint that creates an event**; only lifecycle services do.
No payment events exist.

## Money

`priceMinor` is an integer count of the currency's minor unit. The exponent is `Intl.NumberFormat(…, {currency}).resolvedOptions().maximumFractionDigits`
(INR 2, JPY 0, KWD 3). The API accepts and returns minor units only; the UI parses user input as a decimal **string** into minor units (no float arithmetic)
and formats with `Intl`.

## Dates

All timestamps are UTC (`Date`). `now` comes from the **server clock** (`subscription/clock.js`, replaceable in tests). Months/years are added by
calendar in UTC with end-of-month clamping (31 Jan + 1 month = 28/29 Feb). The browser clock is never used for any decision.

## Legacy fields

`Institute.subscriptionPlan`, `Institute.subscriptionExpiresAt` and `Institute.settings.max*`/`*Enabled` are **ignored** by this module (see ARCHITECTURE §2).

## Migration

`server/scripts/migrate-subscriptions.js` (idempotent) gives every institute that has **no subscription at all** a subscription on a chosen plan
(`--plan CODE`, default `FREE`; `--trial` to start a trial instead) and builds the indexes. A second run changes nothing.
