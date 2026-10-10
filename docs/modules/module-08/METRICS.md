# Module 08 — Metrics

Every metric has a meaning, **one** authoritative source, a scope, a loading state, an unavailable state and a test. Nothing is estimated and
nothing comes from a table that does not describe it. If a source does not exist the metric is omitted or shown as *unavailable* — never as a number.

"Unavailable" means the request succeeded but the figure cannot be produced (e.g. a measure that has no meter yet); a failed request is the page's
error state, and while loading every card shows a skeleton.

## Platform (`dashboard.platform`) — aggregates only

| Id | Metric | Meaning | Source | Scope | Unavailable when |
| --- | --- | --- | --- | --- | --- |
| P1 | Institutes | number of institute documents, all statuses | `institutes` (`countDocuments`) | platform | never (0 is real) |
| P2 | Institutes by status | counts for active / inactive / suspended / archived (+ pending) | `institutes` `$group` by `status` | platform | — |
| P3 | Branches | total branches and by status (active / suspended / archived) across all institutes | `branches` `$group` by `status` (explicit tenant-guard bypass, platform only) | platform | — |
| P4 | Current subscriptions by recorded status | institutes whose current subscription is trialing / active / past due / paused (*recorded* status) | `subscriptions` `$group` by `status` over the effective statuses | platform | — |
| P5 | Subscriptions by plan | current subscriptions grouped by plan (plan name + code) | `subscriptions` `$group` by `planId` + `plans` lookup | platform | — |
| P6 | Institutes without a current subscription | non-archived institutes that have no effective subscription | `institutes` ⟕ `subscriptions` (`$lookup`, effective statuses) | platform | — |
| P7 | Trials ending soon | trialing subscriptions whose trial ends within 7 days | `subscriptions` `countDocuments` (`status = trialing`, `trialEnd` in `(now, now+7d]`) | platform | — |
| P8 | Needs attention | past due (recorded) · lapsed but not yet recorded (trial / period ended, awaiting the reconcile job) · paused | `subscriptions` `countDocuments` with date filters | platform | — |

Platform **alerts** are exactly P6, P7 and P8 shown when their count is above zero, each linking to the subscriptions screen. There is no other
alerting. No institute names, ids, contacts or usage appear anywhere on this dashboard.

## Institute (`dashboard.institute`) — the caller's institute

| Id | Metric | Meaning | Source | Unavailable when |
| --- | --- | --- | --- | --- |
| I1 | Institute identity | name, legal name, address handle (slug), status, city / state | `institutes` (own document) | fields empty → shown as "Not set" |
| I2 | Branch counts | total, active, suspended, archived | `branches` `$group` by `status`, `.byTenant` | — |
| I3 | Branch overview list | up to 5 branches, head office first (name, code, status, city) | `branches` limited, sorted, projected | none exist → empty state |
| I4 | Subscription summary | plan name, effective status, trial days left, period end, scheduled cancellation, denial reason | Module 07 `getCurrentSubscription` (state computed on the server, server clock) | no subscription → "No active subscription" + action |
| I5 | Plan usage | per metered entitlement: limit, used, remaining, at-limit | Module 07 entitlement view (usage counted live from real documents) | `storage` has no meter → "Not measured yet"; no subscription → nothing is included |
| I6 | Setup checklist | see below | persisted facts only | — |
| I7 | Recent activity | latest ≤ 10 events | `subscription_events` (institute audience DTO) + branch creation timestamps | none → honest empty state |

I5 counts user accounts against the plan's limits for administrators, tutors and students (interim meters from Module 07). It is shown **as a plan
limit**, labelled "accounts counted against your plan" — it is not a student-management metric and is replaced when those modules register real meters.

## Branch (`dashboard.branch`) — one branch

| Id | Metric | Meaning | Source | Unavailable when |
| --- | --- | --- | --- | --- |
| B1 | Branch identity | name, code, head-office flag, address (city / state), phone, email | `branches` (scoped) | empty → "Not set" |
| B2 | Branch status | active / suspended / archived and whether it is operational | `branches` | — |
| B3 | Configuration summary | effective language, timezone, currency and whether each is inherited from the institute or overridden here | Module 06 settings resolution (`resolveEffectiveSettings`) | — |
| B4 | Team size | active memberships on this branch | `memberships` `countDocuments` `.byTenant`, only with `branch.read_members` | caller lacks the permission → omitted |
| B5 | Recent activity | the branch's creation (the only fact the data can prove) | `branches.createdAt` | — |

No subscription, pricing or institute-wide figure appears on the branch dashboard.

## Setup checklist (institute) — derived on every request

| Key | Complete when (evidence) | Action when incomplete |
| --- | --- | --- |
| `subscription` | the institute has an *entitled* current subscription | → `/dashboard/subscription` ("Start a free trial" / "Review your plan") |
| `first_branch` | at least one non-archived branch exists (**one is enough**) | → `/dashboard/branches/new`; explained as "needs an active subscription" while there is none |
| `branch_details` | the head office (or, failing that, the first) branch has a phone **or** email **and** a city | → `/dashboard/branches/:id/edit`; not applicable until a branch exists |
| `institute_profile` | legal name, address line 1, city, state and PIN code are all set | disabled placeholder — "Institute profile editing is not available yet" |
| `institute_contact` | institute phone **or** email is set | disabled placeholder (same reason) |

* **Localization is not a checklist item**: language, timezone and currency always hold persisted *defaults*, so "configured" cannot be told from
  "defaulted" without inventing evidence.
* An item whose action does not exist yet is `available: false`. **Progress = complete ÷ (complete + incomplete *available* items)**, so the bar can
  reach 100 % with what the product can actually do; items that are complete count either way. The calculation is a pure function of the stored
  documents, so it is identical across refreshes and across devices.
* Each item carries its evidence (`"3 branches"`, `"Trial · 12 days left"`) so a "complete" mark can always be explained.

## Presentation-only figures (not new metrics)

Two things on screen are arithmetic or labelling on a metric defined above, never a new measurement:

* **Share of a distribution** (platform "by status" / "by plan" lists): `round(count ÷ total × 100)` computed in the browser from two counts the
  server returned (`sharePercent`), shown in brackets beside the count — the counts are the text, the bar is decorative. A value that is not a
  non-negative integer is dropped from the list, never shown as `0`.
* **"As of" time** (platform): the server's `generatedAt`, formatted. It is a statement of when the figures were counted, not a figure.

## Deliberately absent

Students, tutors (as people), parents, batches, attendance, fees, revenue, exam performance, trend charts, trend arrows, percentages of anything
other than the share of a defined count in its own total (above), "growth" figures. A single note says more insights arrive with their modules.

## Test map

| Metrics | Test |
| --- | --- |
| P1–P8 | `tests/integration/dashboard.service.test.js` — *platform dashboard* (counts against hand-built data, exclusive buckets, alerts only above zero, empty platform, no institute named, DTO shape) |
| I1–I7 | `tests/integration/dashboard.service.test.js` — *institute dashboard* (identity, Module 07 summary and usage, trial days from the server clock, caps, merged activity, isolation) |
| checklist | `tests/unit/dashboard.logic.test.js` (pure rules, progress denominator) and the *institute dashboard* service tests (fresh signup, plan, branch) |
| B1–B5 | `tests/integration/dashboard.service.test.js` — *branch dashboard* (scope, empty states, configuration sources, team size permission, quick actions) |
| activity | `tests/unit/dashboard.logic.test.js` (merge, order, cap, no invented timestamps) |
| presentation (share, "not set", address, statuses, links) | `tests/unit/dashboard.client-logic.test.js` |
| scope / manipulation | `tests/security/dashboard.attacks.test.js`, `tests/security/dashboard.authorization-matrix.test.js`, `tests/api/dashboard.routing.test.js` |
| tenant isolation | `tests/security/dashboard.rls.test.js` (static bypass allow-list + differential) |
| route and service gates | `tests/security/dashboard.service-authorization.test.js` |
| query efficiency | `tests/integration/dashboard.performance.test.js` |
