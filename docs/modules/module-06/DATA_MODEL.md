# Module 06 — Branch Data Model

## 1. `branches` collection (`models/Branch.js`)

| Field | Type | Rules |
| --- | --- | --- |
| `_id` | ObjectId | primary key |
| `instituteId` | ObjectId → `Institute` | **required, immutable**, indexed. Every branch belongs to exactly one institute. |
| `name` | String | required, 2–200, trimmed |
| `code` | String | required, upper-cased, `^[A-Z0-9](?:[A-Z0-9-]{0,8}[A-Z0-9])?$` (1–10 chars), **unique per institute** |
| `slug` | String | required, lower-case, `slugValidator`, **unique per institute** |
| `description` | String | optional, ≤ 1000 |
| `phone` | String | optional, 10-digit Indian mobile (`^[6-9]\d{9}$`) |
| `email` | String | optional, valid email, lower-cased |
| `contactPerson.name` / `.phone` | String | optional; phone validated like `phone` |
| `address.line1` / `line2` / `city` / `state` / `pincode` / `country` | String | optional; `pincode` = 6 digits; `country` defaults to `India`, not hard-coded in logic |
| `status` | String | `active` (default) \| `suspended` \| `archived` |
| `isHeadOffice` | Boolean | server-controlled (first branch of an institute is the head office); at most one per institute |
| `settings.language` | String \| null | `en` \| `hi`; `null` = inherit |
| `settings.timezone` | String \| null | IANA zone; `null` = inherit |
| `settings.currency` | String \| null | ISO-4217; `null` = inherit |
| `settings.dateFormat` | String \| null | `DD/MM/YYYY` \| `MM/DD/YYYY` \| `YYYY-MM-DD`; `null` = inherit |
| `settings.timeFormat` | String \| null | `12h` \| `24h`; `null` = inherit |
| `createdBy` / `updatedBy` | ObjectId → `User` | `createdBy` immutable |
| `createdAt` / `updatedAt` | Date | Mongoose timestamps |

### Indexes

| Name | Keys | Purpose |
| --- | --- | --- |
| `idx_branch_institute_slug_unique` | `{instituteId:1, slug:1}` unique | slug unique within an institute (existing) |
| `idx_branch_institute_code_unique` | `{instituteId:1, code:1}` unique | code unique within an institute |
| `idx_branch_institute_headoffice_unique` | `{instituteId:1}` unique, partial `isHeadOffice:true` | at most one head office |
| `idx_branch_institute_status` | `{instituteId:1, status:1}` | list/filter by status (existing) |
| `idx_branch_institute_name` | `{instituteId:1, name:1}` | name sort / search prefix |

`idx_branch_institute` (single-field) from the original model is redundant with the compound indexes and is removed.

### Uniqueness decision

`code` and `slug` are unique **within an institute, not globally**. `LKO01` may exist in Institute A and Institute B;
two `LKO01` in Institute A are rejected with `409`. Archived branches keep their code/slug (history stays unambiguous);
restore never collides.

## 2. Membership (existing `memberships` collection, reused)

| Field | Use in Module 06 |
| --- | --- |
| `userId` | the member (must belong to the same institute) |
| `instituteId` | tenant; always equals the branch's institute |
| `role` | canonical role **derived server-side from the user's own role** (`BRANCH_ADMIN` or `TUTOR`) |
| `branchIds[]` | the branches the member is scoped to |
| `status` | only `active` memberships grant access |

Branch membership therefore flows through institute membership (a user whose `instituteId` differs from the
branch's institute can never be assigned), matching `docs/database/relationships.md`.

## 3. Settings inheritance

```
Platform default           (config/localization.js)   en · Asia/Kolkata · INR · DD/MM/YYYY · 12h
        ↓ overridden by
Institute setting          (institute.settings)       language · timezone · currency   (date/time format: not yet an institute setting)
        ↓ overridden by
Branch override            (branch.settings)          any field that is non-null
```

`GET /api/branches/:id/settings` returns `{ overrides, inherited, effective }` so the UI can show where each
value comes from. Setting a field to `null` restores inheritance.

## 4. Lifecycle

| State | Meaning | Who may use the branch |
| --- | --- | --- |
| `active` | Normal operation. | Everyone granted access. |
| `suspended` | Temporarily not operational. | Readable; edits restricted to institute/super admins; cannot be chosen as the active branch by non-admin roles; future modules must treat it as non-operational. |
| `archived` | Historical record, no longer operational. | Readable by admins; **no edits**; cannot be chosen as the active branch; can be restored by an institute admin. |

Transitions (see `AUTHORIZATION.md` for who may perform them):

```
active ──suspend──► suspended ──activate──► active
active ──archive──► archived   suspended ──archive──► archived
archived ──activate(restore)──► active
```

Guards: the last `active` branch of an institute cannot be suspended or archived. The head-office flag is
informational: the first branch of an institute becomes the head office automatically, there is no API to change it, and
suspending/archiving the head office is allowed (the flag stays on the record). Future modules should call
`isOperational(branch)` from `models/Branch.js` rather than comparing status strings.

## 5. Migration

MongoDB has no DDL migrations. `server/scripts/migrate-branches.js` is an **idempotent** script that:

1. backfills `code` from `slug` for legacy branches (resolving collisions deterministically),
2. normalizes legacy `status` values (`inactive`/`pending` → `suspended`),
3. fills `address.country`, `settings` defaults, and the head-office flag where missing,
4. drops the obsolete `idx_branch_institute` index and syncs the new indexes.

Run twice → second run reports zero changes (verified by a test).
