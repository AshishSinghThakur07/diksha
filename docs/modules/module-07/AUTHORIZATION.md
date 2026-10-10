# Module 07 — Authorization, tenant isolation and tamper protection

> **Never trust** `plan_id`, `subscription_id`, `status`, `price`, `currency`, `entitlements` or `limits` from the client.
> The server determines the current institute, subscription, plan, effective entitlements and usage from trusted sources.

Authorization is deny-by-default and enforced in independent layers, so a gap in one is caught by the next:

```
Authenticated ─► Role ─► Permission ─► Institute (tenant) ─► Branch ─► Subscription entitlement ─► Usage limit
 protect          resolveAccess  requirePermission   tenantScope (data layer)      gating.js (Module 07)
└──────────────── authorization/* (WHO may) ────────────────────────────────────┘ └─ MAY THE PLAN ─┘
```

1. **UI** hides what a role cannot do (convenience only; see UI.md).
2. **Route** — `requirePermission(...)` on every route; a role without the permission is refused **before anything is read**.
3. **Service** — every exported function takes the `AccessContext` first and re-checks (`assertCan`).
4. **Data layer** — the `tenantScope` Mongoose plugin refuses tenant-less queries (the MongoDB stand-in for RLS).
5. **Plan layer** — entitlements and usage limits (`subscription/gating.js`), a separate question from permission.

## 1. Permissions

Subscription-domain permissions (`server/src/authorization/permissions.js`, the `SAAS` set; branch permissions are unchanged):

| Permission | Meaning |
| --- | --- |
| `plan.read` | see the plans on offer (platform: all plans) |
| `plan.manage` | create, edit, set entitlements of, activate, deactivate, archive plans — **platform only** |
| `subscription.read` | the billing-level view and history of the institute's subscription |
| `subscription.manage` | assign, activate, pause, mark past due, renew, expire, change plan, list every institute — **platform only** |
| `subscription.start_trial` | start the one free trial |
| `subscription.cancel` | schedule / revoke a cancellation at period end |
| `subscription.request_change` | ask for a plan change (recorded, not applied) |
| `entitlement.read` | what the plan allows and how much is used (no billing data) |

## 2. Role → permission matrix

| Permission | SUPER_ADMIN | INSTITUTE_ADMIN | BRANCH_ADMIN | TUTOR | STUDENT | PARENT |
| --- | :-: | :-: | :-: | :-: | :-: | :-: |
| `plan.read` | ✔ all plans | ✔ on-offer plans | ✘ | ✘ | ✘ | ✘ |
| `plan.manage` | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| `subscription.read` | ✔ (named institute) | ✔ own institute | ✘ | ✘ | ✘ | ✘ |
| `subscription.manage` | ✔ | ✘ | ✘ | ✘ | ✘ | ✘ |
| `subscription.start_trial` | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `subscription.cancel` | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `subscription.request_change` | ✘ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `entitlement.read` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |

The platform administrator does not "request" a plan change — it applies one (`subscription.manage`).
Branch-scoped roles can see *what the plan allows* (so the UI can hide features and show usage) but nothing about price, period or
status history.

`tests/security/subscription.authorization-matrix.test.js` checks every route × every caller against this table. The list of
routes is read from the Express routers, so a new endpoint without a row in the matrix fails the build.

## 3. Platform vs institute

* Institute roles act **only** on the institute in their session. The `X-Institute-Id` header is ignored for them (tested for every
  read endpoint: the answer is byte-identical with and without the header).
* `SUPER_ADMIN` names the institute with the header: it must be one well-formed id of an institute that exists (`400` / `404`
  otherwise — a typo can never create anything for a non-existent institute). Without the header the administrator acts on their
  own home institute, never on another.
* The role comes from the **database** on every request. Claims inside a valid token (role, institute, permissions) are never used.
* A suspended institute's users are refused everywhere (`403`); a deactivated user's token stops working immediately.

## 4. Order of checks

```
401 not authenticated
 → 403 role lacks the permission                    (decided at the route, before any lookup)
   → 400 invalid input (strict bodies, typed queries, malformed ids)
     → 404 target hidden or missing (plans an institute may not see; unknown institute)
       → 409 state / lifecycle / usage rules
         → write → audit event (or compensate and fail with AUDIT_FAILED)
```

A role that may not perform an action never learns anything about the target (no 404-vs-403 oracle for plans: a hidden plan and a
missing plan return the same body).

## 5. What the client can and cannot influence

| The client would like to… | Outcome | Enforced by |
| --- | --- | --- |
| choose its own plan (`plan_id = enterprise`) | trial only on an active plan with a trial; changes are *requests* applied by the platform | `loadOfferablePlan`, `plan.manage`/`subscription.manage` |
| set a status (`status = ACTIVE`) | `400` (unknown field); status changes only through named lifecycle actions validated against the transition table | strict zod bodies, `lifecycle.js` |
| raise a limit / unlock a feature (`students.max`) | `400` on institute endpoints; `403` on plan endpoints; limits come from the plan row | strict bodies, `plan.manage`, `gating.js` |
| change a price or currency | `403` for institutes; `409 PLAN_IN_USE` for the platform once a subscription uses the plan; money is an integer, floats / strings / negatives / exponents are `400` | `plan.service`, `plan.validator`, `money.js` |
| act on another institute | ignored header / `404`; every query carries the session's tenant | `resolveAccess`, `tenantScope` |
| forge a role | claims ignored; role read from the database | `protect`, `resolveAccess` |
| rewrite history | no route exists; the model refuses updates and deletes | `appendOnly` |
| exceed a plan limit by racing | at most `limit` survive: every writer re-counts after its own insert and backs out when over | `branch.service` (`enforceBranchLimitAfterWrite`) |
| smuggle `__proto__` / operators | `400`; nothing is polluted or evaluated | strict bodies, typed query schemas, `parseEntitlementInput` |

## 6. RLS — tenant isolation at the data layer

| Collection | Scope | Guard |
| --- | --- | --- |
| `subscriptions` | tenant-owned (`instituteId`, immutable) | `tenantScope`: find / count / distinct / update / delete / aggregate without `.byTenant(id)` **throws**; a client filter can never widen the scope (`$and` wrapping; an aggregate gets a prepended `$match`) |
| `subscription_events` | tenant-owned, **append-only** | `tenantScope` + `appendOnly` (no update, no delete, no save of an existing document) |
| `plans`, `plan_entitlements` | **global** (the same catalogue for every tenant) | not tenant scoped by design; **written only by `plan.service` and `subscription/entitlements.js`, both behind `plan.manage`** |

Explicit, auditable bypasses (`.unscoped()`) exist only for platform paths and are pinned by a test
(`tests/security/subscription.rls.test.js`): `reconcileSubscriptions` (a job, reachable from no route), `listSubscriptions` and
`listUnsubscribedInstitutes` (both begin with `subscription.manage`), and the plan service's "is this plan in use?" question
(platform callers only). **Raw collection access is forbidden** in the application and a test fails if it appears.

Documented limits of the data-layer guard (it protects against application bugs and misuse, not against a database
administrator): `Model.create()` / `save()` are not filtered (the service sets the tenant from the session and `instituteId` is
immutable) and `$unionWith` can read a collection wholesale (no service builds a pipeline from input).

## 7. Permission is not entitlement

`student.create` (a future permission) says **who** may create students; `students.max` says **how many** the plan allows. A feature
is usable only when both pass — `canUseFeature(access, permission, entitlementKey)`. Entitlement checks happen on the server in the
service layer or through `requireEntitlement` / `requireCapacity` route middleware; see USAGE_LIMITS.md. When a subscription ends
the institute keeps **read and edit access to its existing data**; only creating what the plan meters is blocked.
