# DIKSHA Database Indexes

## Index Design Principles
1. Index fields used in WHERE/filter clauses
2. Create compound indexes for tenant-scoped queries
3. Evaluate uniqueness per tenant vs globally
4. Use sparse indexes for optional unique fields
5. Do NOT blindly index every field — writes become slower

## Institute Collection (`institutes`)

| Index Name | Fields | Unique | Purpose |
|---|---|---|---|
| `idx_institute_slug_unique` | `slug` | Yes | Fast slug lookup, enforce global slug uniqueness |
| `idx_institute_status` | `status` | No | Filter active/inactive institutes |
| `idx_institute_created_desc` | `createdAt DESC` | No | Latest-first listings |

**One definition per index.** Declare each index once, as a named `schema.index(...)` call at the bottom of the
model. Do not also put `unique: true` or `index: true` on the field: Mongoose would build a second, auto-named
index on the same key (for `slug`, `slug_1`) and MongoDB rejects the pair with `IndexOptionsConflict`
(code 85, "Index already exists with a different name: slug_1"). `Institute.init()` and `Institute.syncIndexes()`
both failed on an empty database that way until the field-level `unique: true` was removed.
`tests/integration/institute.indexes.test.js` guards this, and fails if any model declares the same key twice.

### Legacy `slug_1` index

A fresh database needs nothing. A database whose `institutes` collection was built **before** this fix may carry
the auto-named `slug_1` unique index on `slug`. Does it have to be dropped?

- **The app keeps running without it.** `slug_1` still enforces unique slugs, and the failed index build does not
  crash the server. But Mongoose cannot build `idx_institute_slug_unique` next to it: the build fails with
  code 85 on every start where `autoIndex` is on (all non-production environments, see
  `server/src/config/database.js`). It only surfaces as an `index` event on the model, which nothing logs, and the
  named index never exists. So drop it to converge on the documented index.
- **Production has `autoIndex` off**, so nothing is built on start. Run the migration as part of the deploy.
  If the collection has no slug index at all, the migration creates the unique one.

From `server/`, with `MONGODB_URI` set in `server/.env` (back the database up first):

```bash
npm run migrate:institutes -- --dry-run   # reports whether slug_1 exists and lists duplicate slugs
npm run migrate:institutes                # drops slug_1, then Institute.syncIndexes()
```

The script is idempotent, so a second run changes nothing. It aborts, changing nothing, if duplicate slugs
exist, because the unique index could not be rebuilt. Between the drop and the rebuild (milliseconds on a normal
`institutes` collection) slug uniqueness is not enforced, because MongoDB cannot hold two indexes on the same key
under different names. Run it while institute sign-ups are quiet. The manual equivalent is
`db.institutes.dropIndex('slug_1')` followed by `Institute.syncIndexes()`.

## User Collection (`users`)

| Index Name | Fields | Unique | Purpose |
|---|---|---|---|
| `idx_user_institute_phone_unique` | `instituteId + phone` | Yes (partial: `phone > ''`) | Phone unique per institute; empty phones are exempt |
| `idx_user_institute_email_unique` | `instituteId + email` | Yes (partial: `email > ''`) | Email unique per institute; empty emails are exempt |
| `idx_user_institute_role` | `instituteId + role` | No | List teachers/students of an institute |
| `idx_user_institute_status` | `instituteId + status` | No | Filter active users per institute |
| `idx_user_email_lookup` | `email` | No | Login / signup / forgot-password resolve an account by email alone |
| `idx_user_password_reset_token` | `passwordResetToken` | No (sparse) | Password reset finds the user by the token's SHA-256 digest |

**Why per-institute uniqueness?**
The same phone number may belong to different people at different institutes.
Global uniqueness would prevent valid registrations.
Authentication uniqueness (login) is handled at the application layer.

## Branch Collection (`branches`)

| Index Name | Fields | Unique | Purpose |
|---|---|---|---|
| `idx_branch_institute_slug_unique` | `instituteId + slug` | Yes | Slug unique within institute |
| `idx_branch_institute` | `instituteId` | No | Fast branch lookup per institute |
| `idx_branch_institute_status` | `instituteId + status` | No | Filter active branches |

## Future Collections
Every new tenant-owned collection MUST have at minimum:
- `{ instituteId: 1 }` index
- `{ instituteId: 1, <primary-filter-field>: 1 }` compound index
