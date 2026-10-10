# Authentication on the MERN stack — signup, identity & session contract

> **Read this instead of the other Module 03 documents when working on branch `migration/mern-javascript`.**
> `README.md`, `authentication-flow.md`, `email-verification.md`, `password-recovery.md`, `session-management.md`
> and `docs/security/authentication.md` describe the original Next.js + Supabase design. This repository now runs
> Express + MongoDB with a JWT in an HTTP-only cookie, and its `User` is **tenant-bound**. This file is the
> contract for that implementation.

Decision record: [ADR-002](../../decisions/ADR-002-mern-institute-onboarding.md).

## 1. Why signup creates an institute

`models/User.js` requires `instituteId` and `role`. In the Supabase design a person was a global identity that
*later* received memberships; here a user document **belongs to exactly one institute from the moment it exists**.
`POST /api/auth/signup` used to call `User.create({ fullName, email, password, phone, preferredLanguage })`, so every
signup failed schema validation — and the only "fix" that keeps the product docs' security rules intact is not to
let the client choose a tenant or a role at all.

The docs did not settle which onboarding model to use, and in places contradict each other:

| Source | Says | Fits MERN? |
| --- | --- | --- |
| `docs/product/README.md` | `SUPER_ADMIN` "manages onboarding of new institutes" | Yes, but there is no platform-admin UI and nothing to bootstrap the first admin |
| `docs/security/authorization.md` | `SUPER_ADMIN` can assign `INSTITUTE_ADMIN`; `INSTITUTE_ADMIN` assigns `BRANCH_ADMIN`/`TUTOR` | Role-assignment rules only — no student/parent path |
| `docs/modules/module-03/security-review.md` | "Zero roles assigned during signup" (identity first, membership later) | No — presumes a global identity + `institute_memberships` |
| `docs/database/schema-overview.md` | membership status includes `invited` | Hints at invites; nothing specifies them |

**Chosen model: institute onboarding.** Public signup creates a *new* institute together with its *owner*.
Joining an existing institute is never self-service. Staff, students and parents will join through admin-created
accounts or invites in a later module (that needs the RBAC layer from the authorization module to say who may invite).

## 2. Endpoints

All responses are `{ success, message?, data?, errors? }`.

### `POST /api/auth/signup` — public

Body:

| Field | Required | Notes |
| --- | --- | --- |
| `instituteName` | yes | 2–200 chars. A URL slug is derived from it (`bright-future-academy`; a random `-xxxxxx` suffix if taken; `institute` for names with no latin letters) |
| `fullName` | yes | 2–100 chars |
| `email` | yes | Trimmed and lower-cased. Must not belong to **any** existing account (see §6) |
| `password` | yes | ≥ 8 characters; stored as a bcrypt hash |
| `phone` | no | 10-digit Indian mobile number (`^[6-9]\d{9}$`), no `+91`/spaces |
| `preferredLanguage` | no | `en` (default) or `hi` |

`role` and `instituteId` in the body are **rejected with 400** (not silently ignored), so a client can never
believe it joined an existing institute or picked a privilege. Every other unknown field (`status`,
`subscriptionPlan`, `isEmailVerified`, …) is ignored; the server sets: user `role: 'owner'`, `status: 'active'`,
institute `status: 'active'`, `subscriptionPlan: 'trial'`.

`201` → sets the `token` cookie and returns:

```jsonc
{
  "success": true,
  "message": "Account created successfully.",
  "data": {
    "user": {
      "id": "…", "fullName": "Rahul Sharma", "email": "rahul@example.com", "phone": "",
      "role": "owner", "instituteId": "…",
      "preferredLanguage": "en", "avatarUrl": "",
      "isEmailVerified": false, "createdAt": "…", "updatedAt": "…"
    },
    "institute": { "id": "…", "name": "Bright Future Academy", "slug": "bright-future-academy",
                   "status": "active", "subscriptionPlan": "trial" }
  }
}
```

Errors: `400` missing/non-string/invalid input (field errors under `errors`, keyed by **request** field names,
e.g. `errors.instituteName`) · `409` email already registered · `503` could not reserve a slug.
A failed signup creates nothing and sets no cookie.

### `POST /api/auth/login`, `GET /api/auth/me`, `GET|PUT /api/account/profile`

Return `data.user` in the same shape as above (`utils/serializers.js` is the only place that builds it).
`role` is the stored value (`owner`, `admin`, `teacher`, `student`, `parent`) — the client's `NAVIGATION_CONFIG`
is keyed by it. `preferredLanguage` and `avatarUrl` are read from / written to `user.profile.*`
(`PUT /api/account/profile` previously wrote top-level fields that the schema does not have, so they were dropped).

### `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`

Unchanged contract; see §4 for the token design.

### `/api/institutes/*`

Authentication alone is no longer enough (`middleware/instituteAccess.middleware.js`):

| Route | Who |
| --- | --- |
| `POST /`, `GET /` | platform administrator (`role: 'super_admin'`) only → `403` otherwise |
| `GET /:id` | a member of that institute, or a platform administrator |
| `PUT /:id`, `DELETE /:id` (archive) | the institute's `owner`, or a platform administrator; other members get `403` |
| Changing `status`, `subscriptionPlan`, `settings.maxBranches`, `settings.maxStudents` | platform administrator only; an owner sending them gets `400` and **nothing** is applied |

Another tenant's institute is always `404` (never `403`, which would confirm it exists); a malformed id is `400`.
`PUT` merges `contact`/`address`/`branding`/`settings` key by key — it no longer replaces the whole sub-document, which
used to reset every sibling setting (including plan limits) to its default.

> Roles are compared in the canonical vocabulary of `authorization/roles.js` (stored `super_admin` → `SUPER_ADMIN`,
> stored `owner` → `INSTITUTE_ADMIN`), so these rules agree with the Module 06/07 RBAC layer. There is no API to
> create a platform administrator: create one out of band (seed / shell) with `role: 'super_admin'`.

## 3. Atomicity of onboarding

`services/onboarding.service.js` validates the institute **and** the owner in memory first (so ordinary input
mistakes never write anything), creates the institute, then the owner, and **deletes the institute if the owner
cannot be saved**. This is compensation, not a multi-document transaction, so it works on a standalone MongoDB.
Residual risk: a process crash between the two writes, or a rollback that itself fails (logged as
`[Onboarding] Rollback failed …`), leaves an owner-less institute. It is inert (no users); find and remove with:

```js
db.institutes.aggregate([
  { $lookup: { from: 'users', localField: '_id', foreignField: 'instituteId', as: 'u' } },
  { $match: { u: { $size: 0 } } },
  { $project: { name: 1, slug: 1, createdAt: 1 } },
]);
```

If production runs on a replica set (Atlas does), wrapping the two writes in `session.withTransaction` would make this
atomic; it was not done because the in-memory test server is standalone.

## 4. Password reset token

`forgot-password` generates 32 random bytes (hex) and stores **only its SHA-256 digest** in
`User.passwordResetToken` (+ `passwordResetExpires`). `reset-password` hashes the presented token and finds the user
with one indexed query, consuming the token in the same `findOneAndUpdate`, so it is single-use even under concurrent
requests.

The previous design stored a bcrypt hash, which cannot be looked up, so `reset-password` loaded **every** user with an
unexpired token and ran `bcrypt.compare` against each — O(pending resets) × ~100 ms per anonymous request. A SHA-256
digest is sufficient because the token is 256 bits of CSPRNG output; there is nothing to brute-force.

Deploying this invalidates reset links issued before the deploy (they were bcrypt hashes); they expire within an hour anyway.

### Indexes on `users` (`models/User.js`)

* **New:** `idx_user_password_reset_token` (sparse) and `idx_user_email_lookup`.
* **Fixed — `idx_user_institute_phone_unique` / `idx_user_institute_email_unique` were invalid.** They combined
  `sparse: true` with `partialFilterExpression` and used `$ne: ''` in the filter; MongoDB rejects both
  (`cannot mix "partialFilterExpression" and "sparse" options`, and `$ne` is not allowed in partial filters), so
  `createIndex` always failed: **the per-institute phone/email uniqueness was never enforced by any database**, and
  Mongoose stops building a model's indexes at the first failure, so the indexes declared after them were never created
  either. They now use `partialFilterExpression: { <field>: { $gt: '' } }` ("non-empty string") without `sparse`.
  `tests/integration/user.indexes.test.js` proves the database enforces them.

**Deploying:** `autoIndex` is off when `NODE_ENV=production` (`config/database.js`), so build the indexes once there.
Because the unique ones were never enforced, an existing database may already contain duplicate
`(instituteId, email)` or `(instituteId, phone)` pairs and the unique build would fail — look first:

```js
db.users.aggregate([{ $match: { email: { $gt: '' } } },
  { $group: { _id: { i: '$instituteId', e: '$email' }, n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }]);
// same with phone
```

then, from `server/`: `node -e "require('dotenv').config(); const m=require('mongoose'); m.connect(process.env.MONGODB_URI).then(()=>require('./src/models/User').syncIndexes()).then(()=>process.exit())"`
(`syncIndexes` also drops indexes that are no longer declared).

## 5. Tests

```bash
cd server && npm test            # node:test + an in-memory MongoDB (see docs/modules/module-06/README.md)
                                 # first run downloads a MongoDB binary; MONGOMS_VERSION=7.0.14 pins a ~590 MB zip (cached in ~/.cache/mongodb-binaries)
cd server && npm test -- auth    # only files whose path contains "auth"
```

| File | Covers |
| --- | --- |
| `tests/integration/auth.signup.test.js` | onboarding happy path and response shape, role/tenant never from the client, validation without side effects, slug allocation, rollback, same-email race |
| `tests/integration/auth.session.test.js` | login/me/profile shape, legacy users without `profile`, profile update persistence, mass-assignment |
| `tests/integration/auth.password-reset.test.js` | digest storage, single use (incl. concurrent), expiry, no `bcrypt.compare` scan, indexed lookup |
| `tests/integration/user.indexes.test.js` | every `users` index builds; per-institute email/phone uniqueness is enforced by the database; empty defaults do not collide |
| `tests/security/institute-access.test.js` | `/api/institutes` tenant isolation and owner/platform-admin rules, including "a stranger who just signed up" |

`tests/helpers/{db,server}.js` and `server/scripts/run-tests.js` are the Module 06 test infrastructure;
`tests/helpers/api-client.js` is the HTTP harness added here.

## 6. Known limitations (deliberately not addressed here)

1. **Email is unique per institute in the database, but login resolves by email alone.** Signup therefore enforces
   global uniqueness in the application: an up-front check plus a post-write check that backs out if a racing signup
   took the same email (at most one of two simultaneous signups survives). The database cannot enforce it because each
   onboarding creates its own institute. Real fix: one global login identifier (or login that includes an institute).
   Also means anyone can register an email they do not control (no email verification yet) and block its owner.
2. **No rate limiting** on `signup`, `login`, `forgot-password` or `reset-password`; public signup creates a tenant,
   so add `express-rate-limit` (or an edge limiter) before exposing it.
3. **No email delivery**: the reset token is only logged in development (existing `TODO`).
4. **No session revocation**: JWTs live 7 days and are not invalidated by a password reset or change.
5. **Onboarding creates no branch.** Module 06 owns the branch schema (code now required) and `migrate-branches.js`;
   an institute starts with none until a head office is created.
6. `Membership` rows are not created for owners — per Module 06 decision D4, institute admins are institute-wide by role.
7. `authorize(...roles)` in `auth.middleware.js` is still a no-op, and `/api/institutes` uses its own small
   middleware (`instituteAccess.middleware.js`, canonical roles from `authorization/roles.js`) rather than
   `resolveAccess` / `requirePermission`. It could be folded into the permission table when institutes get their own
   `institute.*` permissions.
8. **Onboarding does not start a subscription.** A new institute has none until its owner (`INSTITUTE_ADMIN`, who holds
   `subscription.start_trial`) calls `POST /api/subscription/trial` with a `planId`; creating things that are plan-gated
   (e.g. branches) is refused until then. Starting the trial automatically at signup would need a default plan and is a
   product decision for the subscription module.
