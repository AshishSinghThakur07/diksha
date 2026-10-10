# Module 07 — Entitlements

An **entitlement** is one capability or limit a plan grants. Entitlements are data (`plan_entitlements`), validated against a **catalog**
(`server/src/subscription/catalog.js`); no plan capability is hard-coded in the server logic or in React.

## Types

| Type | Key shape | Stored | Meaning |
| --- | --- | --- | --- |
| boolean | `<feature>.enabled` | `enabled: true \| false` | the capability is on / off |
| number | `<resource>.max` | `limit: <integer ≥ 0> \| null` | the most the plan allows; **`null` = unlimited** |

Future types (string/enum/JSON) are deliberately not built.

## The catalog

| Key | Type | Meter | Notes |
| --- | --- | --- | --- |
| `branches.max` | number | `branches` | counts non-archived branches; **enforced at branch creation** |
| `students.max` | number | `students` | counts `User` role `student` |
| `tutors.max` | number | `tutors` | counts `User` role `teacher` |
| `admins.max` | number | `admins` | counts `User` roles `owner` + `admin` |
| `storage.max` | number (MB) | — | not metered yet |
| `online_classes.enabled` | boolean | | |
| `advanced_reports.enabled` | boolean | | |
| `ai_assistant.enabled` | boolean | | |

Adding a capability = one catalog entry. The catalog is frozen at runtime; `GET /api/plans/catalog` serves it to the UI (labels, units, whether it is metered).

## Resolution rules (deny by default)

1. A key the plan does not define resolves to **off** (boolean) or **0** (numeric). The UI therefore always receives *every* catalog key.
2. Only an **explicit `null`** limit means unlimited. A stored row with a missing, negative, non-integer or wrongly-typed value resolves to the denying default —
   never to unlimited. The model refuses to store a numeric entitlement without a stated limit (no default).
3. A subscription's access also depends on its state: while it is not entitled (`paused`, `cancelled`, `expired`, no subscription) **every** entitlement is off
   (see USAGE_LIMITS.md for how gating reports this).

## Editing

* Only `SUPER_ADMIN` (`plan.manage`): `PUT /api/plans/:id/entitlements` with `{ "entitlements": { "branches.max": 5, "students.max": null, "ai_assistant.enabled": true } }`
  replaces the **whole** set (keys not listed disappear → denied). Unknown keys, wrong types, negative/float/oversized limits are rejected per key, and nothing changes.
* An archived plan is read-only. A plan can only be activated once it defines at least one entitlement.
* **Entitlements of an in-use plan are live**: changing them affects every institute subscribed to it immediately (a plan holds no per-subscriber copy). To grandfather
  existing customers, create a new plan for new customers instead. Price/currency/interval, in contrast, are frozen once any subscription references the plan.

## Permission vs. entitlement

`student.create` (permission: *who* may) and `students.max` (entitlement: *how many* the institute may have) are independent. A feature is usable only if **both** pass —
see `requireEntitlement()` / `requireCapacity()` (Sprint 07).
