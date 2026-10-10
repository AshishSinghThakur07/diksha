# Module 08 — Dashboard API

One router, mounted at `/api/dashboard`, **read-only** (`GET` only — every other method is a `404`, and an anonymous caller gets `401` first).
Every route sits behind `protect` (HTTP-only `token` cookie or `Authorization: Bearer`) and `resolveAccess`, and every response carries
`Cache-Control: no-store`: a dashboard is personal data, so no browser, proxy or service worker keeps a copy.

| Route | Permission | Who gets `200` | Everyone else |
| --- | --- | --- | --- |
| `GET /api/dashboard` | — (any signed-in role) | every authenticated user | `401` anonymous |
| `GET /api/dashboard/platform` | `dashboard.platform` | `SUPER_ADMIN` | `401` anonymous · `403` |
| `GET /api/dashboard/institute` | `dashboard.institute` | `INSTITUTE_ADMIN` (their own institute) | `401` anonymous · `403` |
| `GET /api/dashboard/branch` | `dashboard.branch` | `INSTITUTE_ADMIN` (any branch of their institute) · `BRANCH_ADMIN` (granted branches) | `401` anonymous · `403` |

The full role × dashboard matrix, and what each dashboard may contain, is in [ACCESS_MATRIX.md](./ACCESS_MATRIX.md). The meaning, source and
unavailable state of every figure is in [METRICS.md](./METRICS.md).

Responses are JSON: `{ "success": true, "data": … }`, or `{ "success": false, "message": …, "code"?: …, "errors"?: … }` for a refusal.
A refusal never carries `data`, a stack, or a hint about what exists elsewhere.

**Nothing the client sends decides whose dashboard it is.** The institute, the role and the branch scope come from the authenticated user.
The only client-supplied identifier is the optional `?branch=` (below). Role, institute, plan or status claims in the query string, headers
or cookies are ignored, and the platform *support header* `X-Institute-Id` is deliberately dropped by this router, so a dashboard can never
be pointed at a tenant — not even by the platform administrator.

Figures are **real or absent**: a value the server cannot produce is `null` / `available: false` (the client renders "Unavailable"), never
`0` and never a placeholder.

---

## `GET /api/dashboard` — which dashboard applies to me?

```jsonc
{ "dashboard": "institute",          // "platform" | "institute" | "branch" | null
  "path": "/institute/dashboard",    // the client route for it, or null
  "role": "INSTITUTE_ADMIN",         // the canonical role, from the server
  "reason": null }                   // null | "ROLE_NOT_SUPPORTED" (tutor, student, parent) | "NO_ROLE"
```

Always `200` for a signed-in user. Tutors, students and parents get `dashboard: null`; the client keeps its existing placeholder for them.
The client never navigates to a string from this response: it maps the `dashboard` type to a path from its own table.

## `GET /api/dashboard/platform`

Aggregates across the platform — **counts only**. No institute is named, listed or described.

```jsonc
{
  "generatedAt": "2026-10-10T15:48:00.000Z",                 // the server clock
  "institutes": { "total": 3, "byStatus": { "active": 3, "inactive": 0, "suspended": 0, "archived": 0, "pending": 0 } },
  "branches":   { "total": 3, "byStatus": { "active": 3, "suspended": 0, "archived": 0 } },
  "subscriptions": {
    "current": { "total": 2, "byStatus": { "trialing": 1, "active": 1, "past_due": 0, "paused": 0 } },   // recorded status of each institute's current one
    "byPlan": [ { "code": "PRO", "name": "Professional", "count": 1 }, { "code": "STARTER", "name": "Starter", "count": 1 } ],
    "withoutSubscription": 1,                                // institutes (not archived) with no current subscription
    "trialsEndingSoon": 0,                                   // free trials ending within 7 days
    "attention": { "pastDue": 0, "lapsed": 0, "paused": 0 }  // mutually exclusive
  },
  "alerts": [ { "id": "no_subscription", "severity": "info", "count": 1,
                "message": "1 institute has no current subscription.", "to": "/platform/subscriptions" } ],   // only counts > 0
  "quickActions": [ { "id": "subscriptions", "label": "Review subscriptions", "to": "/platform/subscriptions", "enabled": true, "reason": null },
                    { "id": "institutes", "label": "View institutes", "to": null, "enabled": false, "reason": "The institutes screen is not available yet." } ]
}
```

## `GET /api/dashboard/institute`

The caller's own institute. The institute is read by the caller's own `instituteId`; every query is tenant-scoped.

```jsonc
{
  "generatedAt": "…",
  "institute": { "id": "…", "name": "Bright Future Academy", "legalName": "…", "slug": "bright-future-academy", "status": "active",
                 "location": { "city": "Delhi", "state": "Delhi" } },          // location is null when neither is set
  "branches": {
    "counts": { "total": 2, "active": 2, "suspended": 0, "archived": 0 },
    "overview": [ { "id": "…", "name": "…", "code": "MAIN", "status": "active", "isHeadOffice": true, "city": "Delhi", "state": "Delhi" } ],   // ≤ 5, head office first, archived left out
    "hasMore": false
  },
  "subscription": { "available": true, "hasSubscription": true, "status": "active", "statusLabel": "Active",
                    "plan": { "name": "Professional", "code": "PRO" },
                    "trial": null,                                       // or { "daysLeft": 14, "endsAt": "…" }
                    "periodEndsAt": "…", "cancelsAtPeriodEnd": false,
                    "denial": null,                                      // or { "code": "TRIAL_EXPIRED", "message": "…" }
                    "trialEligible": false },                            // no price, no payment data — ever
  "usage": { "available": true, "active": true,
             "items": [ { "key": "branches.max", "label": "Branches", "unit": "branches", "limit": 10, "unlimited": false,
                          "used": 2, "remaining": 8, "atLimit": false, "measured": true } ],
             "denial": null },
  "checklist": { "items": [ { "key": "subscription", "title": "Choose a plan", "description": "…", "status": "complete",   // complete | incomplete
                              "available": true, "evidence": "Professional · Active", "action": null, "unavailableReason": null } ],
                 "progress": { "complete": 3, "total": 4, "percent": 75 } },
  "activity": { "available": true,
                "items": [ { "id": "branch:…", "source": "branch", "type": "BRANCH_CREATED", "title": "Branch created", "detail": "…",
                             "at": "…", "by": null } ] },                // ≤ 10, newest first; source: subscription | branch
  "quickActions": [ { "id": "new_branch", "label": "Create a branch", "to": "/dashboard/branches/new", "enabled": true, "reason": null } ]
}
```

`subscription`, `usage` and `activity` degrade independently: if one cannot be loaded it becomes `{ "available": false }` (the failure is logged
by code only) and the rest of the page is still served. Before a subscription exists, `subscription.hasSubscription` is `false` with the reason in
`denial`, `usage.items` is `[]`, and the checklist step "Choose a plan" is incomplete.

## `GET /api/dashboard/branch`

One branch. Which one is decided by the server, in this order:

1. `?branch=<id>` (optional, **untrusted**) — must be one well-formed id (`400` otherwise: malformed, an array, an object) of a branch inside the
   caller's tenant **and** branch scope (`404` otherwise — the same answer as a branch that does not exist).
2. the active-branch cookie `diksha_branch` — only a *hint*, re-checked against the caller's real grants; an out-of-scope hint is ignored.
3. institute-wide roles: the head office, else the first branch.

```jsonc
{
  "generatedAt": "…",
  "context": { "scope": "branch", "institute": { "name": "Bright Future Academy" } },     // scope: "institute" | "branch"
  "branch": { "id": "…", "name": "…", "code": "MAIN", "isHeadOffice": true, "status": "active", "operational": true,
              "description": "", "phone": "", "email": "",
              "address": { "line1": "", "line2": "", "city": "Delhi", "state": "Delhi", "pincode": "110001", "country": "India" },
              "createdAt": "…", "updatedAt": "…" },
  "reason": null,
  "configuration": { "language": { "value": "en", "source": "institute" },              // source: branch | institute | platform
                     "timezone": { "value": "Asia/Kolkata", "source": "institute" },
                     "currency": { "value": "INR", "source": "institute" } },
  "team": { "total": 4 },                                                               // null (omitted by the client) without branch.read_members
  "activity": { "available": true, "items": [ { "id": "branch:…", "source": "branch", "type": "BRANCH_CREATED", … } ] },
  "quickActions": [ { "id": "edit", "label": "Edit branch details", "to": "/dashboard/branches/…/edit", "enabled": true, "reason": null } ]
}
```

When there is no branch to show, the answer is still `200` with an explanation instead of an error:

```jsonc
{ "generatedAt": "…", "context": { … }, "branch": null,
  "reason": "NO_BRANCH_ASSIGNED",   // | "NO_OPERATIONAL_BRANCH" (all the caller's branches are suspended/archived) | "NO_BRANCHES" (institute has none)
  "configuration": null, "team": null, "activity": { "available": true, "items": [] }, "quickActions": [] }
```

A branch administrator's response contains no institute-wide information: no subscription, no other branch, no counts of other branches.

---

## Quick actions and checklist actions

`quickActions[]` and `checklist.items[].action` are produced by the server from a **registry of client routes**
(`server/src/services/dashboard.routes.js`). Each `to` is a route that `client/src/App.jsx` really defines (a test parses `App.jsx` and checks
every registry entry), and an action the caller may not take, or that has no screen yet, is `{ "enabled": false, "to": null, "reason": "…" }`.
The client additionally accepts a path only if it is a plain in-app path (`safePath`: no scheme, host, `//`, backslash or `..`).

## Status codes

| Status | When |
| --- | --- |
| `200` | served (including the "no branch to show" explanations) |
| `400` | `?branch=` is not a single well-formed id (the client shows "We could not find that") |
| `401` | no session, an invalid / expired token, or a user that is deactivated or no longer exists |
| `403` | signed in, but the role lacks the dashboard permission; or the user's institute is suspended or inactive (the platform administrator is exempt) |
| `404` | a branch outside the caller's tenant or branch scope (identical to a missing branch); any non-`GET` method on these paths |

## What the server never does here

- write to the database (static test: no dashboard file contains a write call);
- cache a response, or share state between requests;
- read the request body, the support header, or any role / institute / plan claim sent by the client;
- return a document: every response is a fixed DTO built field by field, so a new column cannot leak.
