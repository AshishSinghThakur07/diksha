# Module 07 — Plan & Subscription API

Three routers, all behind `protect` (HTTP-only `token` cookie or `Authorization: Bearer`) and `resolveAccess`:

| Base path | Purpose | Who |
| --- | --- | --- |
| `/api/plans` | plan catalogue and platform plan management | read: institute admins (plans on offer) and platform; write: platform only |
| `/api/subscription` | **the caller's institute** subscription (singular: one institute at a time) | institute admins on their own institute; `SUPER_ADMIN` on the institute named in `X-Institute-Id` |
| `/api/subscriptions` | platform overview across institutes (plural) | platform only |

Every response is JSON: `{ success, message?, data?, code?, errors?, details? }`. `code` is a stable machine-readable string,
`errors` maps field → message (400/409 on a field), `details` is safe structured context (e.g. `{ key, limit, used }`).

**Nothing the client sends is trusted to decide state.** No endpoint accepts a status, price, currency, entitlement, limit,
institute id, subscription id or date. Bodies are *strict*: an unknown key (including `__proto__`) is a `400`, never ignored.
The institute always comes from the session; the one exception is the `X-Institute-Id` header, honoured **only** for
`SUPER_ADMIN` (a well-formed id of an institute that exists, otherwise `400`/`404`) and ignored for everyone else.
Request bodies are limited to 10 kb. There is **no `DELETE`** anywhere and no endpoint that takes a subscription id.

---

## Objects

### Plan

```jsonc
{
  "id": "64b6…", "code": "GROWTH", "name": "Growth", "description": "",
  "status": "active",                       // active | inactive | archived  (institutes only ever see active)
  "billingInterval": "monthly",             // monthly | yearly
  "priceMinor": 99900,                      // INTEGER minor units; 0 = free; null = custom pricing
  "currency": "INR", "priceFormatted": "₹999.00",
  "trialDays": 14, "sortOrder": 100,
  "entitlements": [ { "key": "branches.max", "label": "Branches", "type": "number", "unit": "branches", "limit": 5, "unlimited": false },
                    { "key": "ai_assistant.enabled", "label": "AI assistant", "type": "boolean", "enabled": false } ],
  // platform only:
  "inUse": true, "createdAt": "…", "updatedAt": "…"
}
```

### Subscription view (every `/api/subscription` read and action)

```jsonc
{
  "subscription": {                         // the current subscription, or the latest ended one, or null
    "id": "…", "status": "active",          // EFFECTIVE status, computed from the server clock
    "isCurrent": true,
    "plan": { "id": "…", "code": "GROWTH", "name": "Growth", "billingInterval": "monthly", "priceMinor": 99900,
              "currency": "INR", "priceFormatted": "₹999.00", "trialDays": 14 },
    "startedAt": "…", "trialStart": null, "trialEnd": null,
    "currentPeriodStart": "…", "currentPeriodEnd": "…",
    "cancelAtPeriodEnd": false, "cancelledAt": null, "endedAt": null,
    "state": { "isEntitled": true, "isTrialActive": false, "trialDaysLeft": null, "graceEndsAt": null,
               "cancelsAtPeriodEnd": false, "denial": null },
    "actions": ["cancel", "plan-change-request"],    // what THIS caller may do right now (UI hint)
    // platform only: "storedStatus", "lapsePending", plan.status
  },
  "hasCurrentSubscription": true,
  "trialEligible": false,                   // true only for an institute that has never had a subscription
  // platform only on GET /api/subscription: "institute": { "id", "name", "slug" }
}
```

### Entitlements view

```jsonc
{
  "active": true, "status": "active",
  "plan": { "code": "GROWTH", "name": "Growth" },
  "trial": { "active": false, "daysLeft": null, "endsAt": null },
  "denial": null,                           // or { code, message } when nothing is granted
  "permissions": ["entitlement.read", "plan.read", …],   // subscription-domain permissions of the caller (UI hints)
  "entitlements": [ { "key": "branches.max", "type": "number", "limit": 5, "unlimited": false,
                      "used": 3, "remaining": 2, "atLimit": false, … },
                    { "key": "ai_assistant.enabled", "type": "boolean", "enabled": false, … } ]
}
```
No price, currency, billing period, ids or other tenants' data — every role of the institute may read it.

---

## `/api/plans`

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /catalog` | `plan.read` | every entitlement a plan can grant: `{ entitlements: [{ key, type, label, unit, description, meter }] }` |
| `GET /` | `plan.read` | query `status` (platform only), `search`, `page`, `limit` (≤ 100). Institutes: active plans only |
| `POST /` | `plan.manage` | create a **draft**. Body: `name` 2–100, `code` (`A–Z0–9_`, 2–32, starts with a letter, unique, immutable), `description` ≤ 500, `billingInterval`, `priceMinor` (integer ≥ 0 or `null`), `currency` (ISO-4217), `trialDays` 0–365, `sortOrder` 0–1000. `201 { plan }` |
| `GET /:planId` | `plan.read` | a draft / archived / unknown plan is `404` for institutes |
| `PATCH /:planId` | `plan.manage` | any of the create fields except `code`/`status`; `priceMinor`, `currency`, `billingInterval` are refused (`409 PLAN_IN_USE`) once a subscription references the plan; archived plans are read-only (`PLAN_ARCHIVED`) |
| `PUT /:planId/entitlements` | `plan.manage` | **replaces** the whole set: `{ "entitlements": { "branches.max": 5, "students.max": null, "ai_assistant.enabled": true } }`. Unknown keys, wrong types, negatives, non-integers and > 1,000,000,000 are `400` per key; `null` = unlimited; a key left out = not included |
| `POST /:planId/activate` · `/deactivate` · `/archive` | `plan.manage` | lifecycle (see LIFECYCLE.md); activation needs ≥ 1 entitlement (`PLAN_INCOMPLETE`) |

## `/api/subscription`

| Method & path | Permission | Body | Effect |
| --- | --- | --- | --- |
| `GET /` | `subscription.read` | — | the view above |
| `GET /events` | `subscription.read` | query `page`, `limit` | history, newest first (`{ events, pagination }`); platform sees actor + reason, institutes see what happened and when |
| `GET /entitlements` | `entitlement.read` (**every role**) | — | the entitlements view |
| `POST /trial` | `subscription.start_trial` | `{ planId }` | start a trial — once per institute, ever, on an active plan with `trialDays > 0` |
| `POST /cancel` | `subscription.cancel` | `{ reason? }` (`immediately` is platform-only) | schedule cancellation at the end of the period |
| `POST /revoke-cancellation` | `subscription.cancel` | `{}` | remove a scheduled cancellation |
| `POST /plan-change-request` | `subscription.request_change` | `{ planId, reason? }` | **records a request; changes nothing** |
| `POST /assign` | `subscription.manage` | `{ planId }` | create an active subscription for an institute that has none |
| `POST /activate` | `subscription.manage` | `{ planId?, reason? }` | trialing / past due / paused → active |
| `POST /pause` · `/past-due` · `/renew` · `/expire` | `subscription.manage` | `{ reason? }` | lifecycle actions; `renew` records that a period was paid through another channel |
| `POST /change-plan` | `subscription.manage` | `{ planId, reason?, force? }` | move to another plan; refused with `409 USAGE_EXCEEDS_NEW_PLAN` when usage is above the new limits unless `force: true` |

Successful actions return the Subscription view (`201` for `trial`, `assign`, `plan-change-request`; `200` otherwise).

## `/api/subscriptions` (platform)

| Method & path | Permission | Notes |
| --- | --- | --- |
| `GET /` | `subscription.manage` | query `status`, `planId`, `search` (institute name / slug, literal), `page`, `limit` (≤ 100) → `{ subscriptions: [{ id, institute: { id, name, slug }, plan, status, storedStatus, lapsePending, isCurrent, trialEnd, currentPeriodEnd, cancelAtPeriodEnd, startedAt }], pagination }` |
| `GET /unsubscribed` | `subscription.manage` | query `search`, `page`, `limit` → `{ institutes: [{ id, name, slug, status, hadSubscription }], pagination }` — institutes a plan can still be assigned to |

---

## Errors

HTTP status → meaning; `code` → what to do. Messages are written for people and never contain internals (no stack, SQL/Mongo
text, ids of other tenants, plan codes of other tenants, or secrets).

| Status | `code` | Meaning |
| --- | --- | --- |
| 400 | `VALIDATION_ERROR` | invalid or unknown field(s); `errors` names each. Includes unknown keys, operators in query strings, malformed ids and bodies |
| 401 | — | not authenticated / token invalid, expired or for a deactivated user |
| 403 | — | the role does not hold the permission (decided before anything is read) |
| 403 | `SUBSCRIPTION_REQUIRED` | the institute has no subscription |
| 403 | `TRIAL_EXPIRED` | its free trial ended |
| 403 | `SUBSCRIPTION_PAUSED` | the subscription is paused |
| 403 | `SUBSCRIPTION_INACTIVE` | the subscription was cancelled / expired (after grace) |
| 403 | `FEATURE_UNAVAILABLE` | the plan does not include this feature (`details.feature`) |
| 403 | `PLAN_LIMIT_REACHED` | no room left (`details`: `key`, `limit`, `used`, `requested`) |
| 403 | `USAGE_UNKNOWN` | usage cannot be measured, so the action is denied |
| 404 | — | unknown or hidden plan; unknown institute (platform header); unknown route / method |
| 409 | `TRIAL_NOT_AVAILABLE` · `PLAN_NOT_TRIALABLE` · `PLAN_NOT_AVAILABLE` | trial rules |
| 409 | `SUBSCRIPTION_EXISTS` · `NO_SUBSCRIPTION` · `INVALID_STATE` · `INVALID_TRANSITION` | lifecycle rules |
| 409 | `STALE_SUBSCRIPTION` · `STALE_PLAN` | changed under you — reload and retry |
| 409 | `ALREADY_CANCELLING` · `NO_CANCELLATION` · `CANCELLATION_SCHEDULED` · `PERIOD_ENDED` · `NOTHING_TO_RENEW` · `USE_CHANGE_PLAN` | cancellation / renewal rules |
| 409 | `SAME_PLAN` · `REQUEST_ALREADY_PENDING` · `USAGE_EXCEEDS_NEW_PLAN` | plan-change rules (`details.conflicts` lists every exceeded limit) |
| 409 | `PLAN_IN_USE` · `PLAN_ARCHIVED` · `PLAN_INCOMPLETE` | plan rules |
| 413 | — | body larger than 10 kb |
| 500 | `AUDIT_FAILED` | the history entry could not be written, so the change was **not** applied (generic message) |

Plan, hidden-plan and unknown-plan lookups by an institute answer with the **same** `404` body, so the existence of draft or
archived plans is not revealed.
