# Module 07 — Testing

## Running

```bash
npm test                              # from the repo root (delegates to server): every suite
cd server && npm test -- subscription # only test files whose path contains "subscription"
npm run lint                          # ESLint 9 over server/, seeds, scripts and tests/
cd client && npm run build            # production build of the React client (+ PWA service worker)
node tests/tools/mutation-check.js m07            # "do the tests catch deliberate Module 07 bugs?" (slow, manual)
node tests/tools/mutation-check.js m07 --full     # same, running the whole suite for every mutation
```

Same infrastructure as Module 06 (see `docs/modules/module-06/TESTING.md`): Node's built-in runner against a **real MongoDB**
(an in-memory `mongod`, started once by `server/scripts/run-tests.js`), one throw-away database per test file. A real database is
required because the guarantees under test — the partial unique index that allows one effective subscription per institute,
immutability, append-only history, atomic updates, tenant scoping and races — only exist inside MongoDB.

## Module 07 additions to the helpers

| Helper | Purpose |
| --- | --- |
| `subscription/clock.js` (server) | the **only** source of "now" for subscription logic; tests call `setClock(() => date)` / `resetClock()` to move time without sleeping. Reads never write, so time travel is safe to assert |
| `factories.createPlan(overrides, entitlements)` | an active plan with entitlements (`ROOMY_ENTITLEMENTS` by default: a plan must state every limit it wants the world to fit inside, because a missing limit means *none*) |
| `factories.provisionSubscription(instituteId, plan, overrides)` | direct database setup of an effective subscription (setup, not the behaviour under test) |
| `world.build({ subscriptions: true })` | the standard 2-institute world with ACTIVE subscriptions on an unlimited plan (`w.basePlan`); branch tests use it because creating branches is gated by the plan. Subscription tests build without it to start from "no subscription" |
| `tests/tools/a11y-audit.browser.js` | dependency-free accessibility audit for the in-app browser (UI.md §6) |

## What is covered (test matrix)

| Area | Test | Where |
| --- | --- | --- |
| Plan | create / read / update / list / unique code / immutable code / frozen price when in use | `api/plan.management`, `integration/plan.model` |
| Plan | status lifecycle: activate, deactivate, archive, invalid transitions, never deleted | `api/plan.management`, `unit/subscription.lifecycle` |
| Money | integer minor units, currency exponents, parsing, formatting, bounds; client ⇄ server parity | `unit/money`, `unit/subscription.client-logic` |
| Entitlement | boolean and numeric (`null` = unlimited, missing = none), catalog validation, resolution, corrupt rows | `unit/entitlements`, `integration/planEntitlement.model`, `api/plan.management` |
| Subscription | create (assign), trial (once, ever), activate, pause, past due, renew, cancel, revoke, expire | `api/subscription.lifecycle`, `unit/subscription.lifecycle` |
| Subscription | **every** transition of the table, legal and illegal; time-driven lapses (trial end, period end, grace, scheduled cancellation); idempotent reconcile | `unit/subscription.lifecycle`, `api/subscription.lifecycle` |
| Subscription | one effective subscription per institute, enforced by the database, under concurrency | `integration/subscription.model`, `api/subscription.lifecycle`, `security/…attacks` |
| Subscription | plan change: request (recorded, changes nothing), apply, usage conflicts, `force` | `api/subscription.events`, `api/subscription.planChangeUsage` |
| History | one event per action, system events for lapses, audit-or-nothing (compensation), append-only, audience-specific views | `api/subscription.events`, `security/…rls` |
| Usage | meters count real documents per tenant; unknown usage is not zero; registering meters | `integration/usage.meters` |
| Usage | under / at / over the limit, unlimited, batches, off-by-one | `integration/gating`, `api/gating.branches` |
| Feature gating | enabled / disabled features, every subscription state, deny-by-default for corrupt data, permission **and** entitlement, per-request memo, route middleware | `integration/gating`, `integration/subscription.middleware`, `api/entitlements.view` |
| Limits enforced | `branches.max` at create and restore; **races** (10 simultaneous creates never exceed the limit) | `api/gating.branches` |
| Authorization | institute isolation, role isolation: every route × every caller, route list read from the routers | `security/subscription.authorization-matrix` |
| RLS | every guarded operation refuses an unscoped query; filters cannot widen the scope; writes cannot cross tenants; `instituteId` immutable; static allow-list of `.unscoped()` and of who writes the global plan collections | `security/subscription.rls` |
| Security | IDOR, tenant isolation, privilege escalation, plan / status / entitlement / price / currency manipulation, forged tokens, injection, prototype pollution, oversized / malformed bodies, replay, audit integrity, information disclosure | `security/subscription.attacks` |
| Migration | `migrate-subscriptions` is explicit about the plan, idempotent, dry-run writes nothing; dev seeds | `integration/subscription.migration` |
| UI logic | presentation vocabularies equal what the server emits; plan-form payloads are accepted by the server validators | `unit/subscription.client-logic` |
| UI | responsive (375 / 1024 px), dialogs, loading / empty / error states, accessibility audit, PWA build | manual — UI.md §6 |
| Build | production build, lint | commands above |
| Docs | all ten documents present and linked | VERIFICATION.md |

## Design choices worth knowing

* **Every attack asserts two things**: the refusal *and* that nothing changed (a snapshot of plans, entitlements, subscriptions and
  events before and after).
* **Oracles are written from the documented rules**, not read from the implementation (the authorization matrix holds its own table).
* **The route list is read from the Express routers**, so a new endpoint cannot ship without an authorization decision.
* **Static inspection is a test too**: where `.unscoped()` may appear, that raw collection access is forbidden, and that only the
  plan service writes the global plan collections are asserted by scanning `server/src`.
* **Time is injected, never slept**: lifecycle tests move the clock; the boundary instants (trial end is exclusive) are asserted.
* **Races use real concurrency** against the real unique index, with the strongest claim that is *true*: for branch limits "never
  more than the limit survive" (simultaneous writers may all back out), for assignments / trials "exactly one wins".

## Mutation testing

`tests/tools/mutation-check.js m07` applies 28 deliberate defects, one at a time, to the server source and requires the relevant
tests to fail. They cover: wrong permission grants (institute admin may manage plans / run platform actions, branch admin may read
billing), a fail-open permission gate, a feature that outlives its subscription, unknown usage allowed, an off-by-one limit, a
cross-tenant subscription context, missing limits becoming unlimited, the `__proto__` regression, a trial that lasts one instant
too long, an expired subscription that can be reactivated, missing permission checks in the service, hidden plans visible to
institutes, a repriceable plan in use, smuggling-friendly bodies, the platform's notes visible to institutes, tenant-less history,
missing tenant guards, a mutable history, archived branches counted, a missing limit check and a missing post-write verification.
Results are recorded in VERIFICATION.md.
