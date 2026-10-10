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
