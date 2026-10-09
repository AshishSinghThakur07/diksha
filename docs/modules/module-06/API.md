# Module 06 — Branch API

Base path: `/api/branches`. All endpoints require authentication (HTTP-only `token` cookie or `Authorization: Bearer`).
Every response is JSON: `{ success, message?, data?, code?, errors? }`.

**Scope is never taken from the request.** The institute, role and branch scope are resolved server-side from the
authenticated user. The only client-supplied identifier honoured is the `:branchId` path parameter, and it is always
combined with the caller's tenant and branch scope. Exception: `SUPER_ADMIN` may name the institute to act on with the
`X-Institute-Id` header; the header is **ignored** for every other role.

## Branch object

```jsonc
{
  "id": "64b6…",
  "name": "Lucknow Main Branch",
  "code": "LKO01",                    // unique per institute
  "slug": "lucknow-main",             // unique per institute
  "description": "",
  "status": "active",                 // active | suspended | archived
  "isHeadOffice": false,
  "phone": "9876543210",
  "email": "lko@example.com",
  "contactPerson": { "name": "A. Verma", "phone": "9123456780" },
  "address": { "line1": "", "line2": "", "city": "Lucknow", "state": "Uttar Pradesh", "pincode": "226001", "country": "India" },
  "createdAt": "…", "updatedAt": "…",
  "permissions": ["branch.read", "branch.update"]   // what THIS caller may do on THIS branch (UI hint)
}
```

`createdBy`, `updatedBy`, `instituteId` and `__v` are never serialized.

## Endpoints

### `GET /api/branches`
List the branches the caller may see (institute admins: all of the institute; everyone else: their assigned branches).

Query (unknown keys are ignored): `search` (name / code / slug / city, literal match), `status`, `sort`
(`name`, `code`, `createdAt`, `status`, each optionally prefixed `-`), `page` (default 1), `limit` (1–100, default 20).

→ `200 { data: { branches: [Branch], pagination: { total, page, limit, pages } } }`

### `POST /api/branches` — `branch.create`
Body (strict — unknown fields such as `instituteId`, `status`, `isHeadOffice`, `createdBy`, `role`, `settings` are rejected with `400`):

| Field | Required | Rules |
| --- | :-: | --- |
| `name` | ✔ | 2–200 chars |
| `code` | ✔ | 1–10 chars `A–Z 0–9` and inner `-`; upper-cased |
| `slug` | | lowercase letters/digits/single hyphens, ≤ 80; generated from `name` (with `-2`, `-3`… on collision) if omitted |
| `description` | | ≤ 1000 |
| `phone` | | 10-digit Indian mobile; `+91`, `91`, leading `0`, spaces and dashes are normalized away |
| `email` | | valid email, lower-cased |
| `contactPerson` | | `{ name ≤ 100, phone }` |
| `address` | | `{ line1 ≤ 200, line2 ≤ 200, city ≤ 100, state ≤ 100, pincode (6 digits), country ≤ 100 }` |

The first branch of an institute becomes its head office. → `201 { data: { branch } }`

### `GET /api/branches/:branchId` — `branch.read`
→ `200 { data: { branch } }`

### `PATCH /api/branches/:branchId` — `branch.update`
Same fields as create, all optional, at least one required. Nested objects merge field-by-field (sending
`address.city` does not clear `address.line1`). → `200 { data: { branch } }`

### Lifecycle — `POST /api/branches/:branchId/{activate|suspend|archive}`
Permissions `branch.activate` / `branch.suspend` / `branch.archive` (institute admins and platform admins only —
a branch admin can never change a branch's status). The body must be empty: the action implies the target state, and
`status`, `instituteId` or any other key is rejected with `400`.

| Action | Allowed from | Result |
| --- | --- | --- |
| `suspend` | `active` | `suspended` |
| `archive` | `active`, `suspended` | `archived` |
| `activate` | `suspended`, `archived` (restore) | `active` |

→ `200 { data: { branch } }`. Any other transition → `409 INVALID_TRANSITION`. The last `active` branch of an
institute cannot be suspended or archived → `409 LAST_ACTIVE_BRANCH`. A concurrent change → `409 STALE_BRANCH`
(the update is pinned to the status that was validated, so two racing requests cannot both succeed).

Behaviour by status: see [DATA_MODEL.md](./DATA_MODEL.md#4-lifecycle) and [AUTHORIZATION.md](./AUTHORIZATION.md#4-status-gates).
Future modules must test `isOperational(branch)` (exported from `server/src/models/Branch.js`) rather than comparing status strings.

### Context & current branch (branch switching)

* `GET /api/branches/context` — `branch.read` →
  `{ role, permissions, institute: { id, name, slug }, branches: [Branch], activeBranchId }`.
  `branches` are exactly the branches this caller may see. `permissions` is the role-level list (UI hints; each
  branch also carries its own `permissions`).
* `POST /api/branches/active` — body `{ branchId }` (strict). Validates server-side and stores the choice in an
  **httpOnly, SameSite=Lax** cookie (`diksha_branch`); `{ branchId: null }` clears it.
  `404` for a branch outside the caller's scope (nothing is stored), `403 BRANCH_NOT_OPERATIONAL` when a
  non-admin picks a suspended/archived branch.

The cookie is a **hint, never a credential**: on every read the server re-validates it against the caller's current
grants and silently falls back to a default if it is forged, stale, revoked, or no longer operational. No other
endpoint reads it. Defaults: institute-wide roles → "all branches" (`null`); branch-scoped roles → their first
operational branch (head office first). Server code that needs the current branch must call
`resolveActiveBranch(access, hint)` (`services/branchContext.service.js`), never read the cookie itself.

### Settings & inheritance

Five localization settings (`language`, `timezone`, `currency`, `dateFormat`, `timeFormat`) are **nullable overrides**
stored on the branch. Precedence: **branch override → institute setting → platform default** (`config/localization.js`;
the institute currently provides language/timezone/currency, date and time format come from the platform default).
Nothing is copied into the branch, so changing the institute default flows to every branch that does not override it.

* `GET /:branchId/settings` — `branch.read` →
  `{ settings: { overrides, inherited, effective, sources } }` where `sources[key]` is `branch`, `institute` or `platform`.
* `PATCH /:branchId/settings` — `branch.manage_settings`. Body: any subset of the five keys (strict; at least one).
  A value sets the override, **`null` clears it** (restores inheritance). Keys that are not sent are untouched.
  Values: `language` ∈ `en | hi`; `timezone` an IANA zone (`Asia/Kolkata`, not `+05:30`); `currency` ISO-4217 (upper-cased);
  `dateFormat` ∈ `DD/MM/YYYY | MM/DD/YYYY | YYYY-MM-DD`; `timeFormat` ∈ `12h | 24h`.
  Subject to the same status gate as profile edits (suspended → institute admins only; archived → nobody).

### Members

Branch membership reuses the existing `Membership` collection (`userId`, `instituteId`, `role`, `branchIds[]`, `status`).
It flows through institute membership: only users who already belong to the caller's institute can be attached.
**The membership role is derived from the user's own role on the server** — the client names only *who*.
Assignable roles: `BRANCH_ADMIN` and `TUTOR`. Institute admins already see every branch; students and parents are
attached by their own modules later.

| Endpoint | Permission | Notes |
| --- | --- | --- |
| `GET /:branchId/members` | `branch.read_members` | Institute admins and the branch's own admins. → `{ members: [{ userId, fullName, email, role, since }] }`. Only `active` memberships whose role matches the user's role are listed. |
| `GET /:branchId/member-candidates?search=` | `branch.manage_members` | Active, not-yet-attached `admin`/`teacher` users of the same institute (max 20). Same shape as members. |
| `POST /:branchId/members` | `branch.manage_members` | Body `{ userId }` only (`role`, `instituteId`, `branchIds`, … → `400`). `201` when added, `200` if already a member. |
| `DELETE /:branchId/members/:userId` | `branch.manage_members` | Removes only this branch's grant; the user's institute membership stays. `404` if not a member. |

Errors: `404 User not found.` (other institute / unknown), `409 ROLE_NOT_ASSIGNABLE`, `409 USER_INACTIVE`,
`409 MEMBERSHIP_INACTIVE`, `403 BRANCH_ARCHIVED` (archived branches take no membership changes).

## Errors

| Status | When | Body |
| --- | --- | --- |
| `400` | validation failure, malformed id, unknown body field, malformed JSON | `{ message, code: "VALIDATION_ERROR", errors: { field: message } }` — nested paths use dots: `address.pincode` |
| `401` | not authenticated / deactivated user | `{ message }` |
| `403` | role lacks the permission, or the branch status forbids it | `{ message, code: "FORBIDDEN" \| "BRANCH_SUSPENDED" \| "BRANCH_ARCHIVED" }` |
| `404` | branch is outside the caller's institute or branch scope **or does not exist** (indistinguishable by design) | `{ message: "Branch not found." }` |
| `409` | duplicate code / slug; head office already exists; branch changed concurrently | `{ message, code, errors: { code: … } }` |
| `500` | unexpected failure | generic message, nothing internal |

Validation is performed by `server/src/validators/branch.validator.js` (zod). The client mirrors the rules in
`client/src/utils/branchValidation.js`; `tests/unit/branch.validation.test.js` keeps both in agreement.
