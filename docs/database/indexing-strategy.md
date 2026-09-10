# Database Indexing Strategy

This document details the index architecture for the DIKSHA database, justifying the choice of every index to optimize query throughput while minimizing write overhead.

## 1. Indexing Principles

1. **Foreign Key Indexing**: In PostgreSQL, creating a foreign key does *not* automatically create an index on the referencing column. Without indexes on foreign keys, deleting or updating parent records causes expensive sequential table scans on child tables. All foreign keys (`institute_id`, `branch_id`, `profile_id`, `institute_membership_id`) are explicitly indexed.
2. **RLS Hot-Path Optimization**: RLS security policies evaluate whether a given `profile_id` belongs to an `institute_id` on virtually every database query. The composite index `idx_institute_memberships_rls_check` on `(profile_id, institute_id, status) INCLUDE (role)` allows index-only scans for authentication and authorization lookups.
3. **Selective Indexing**: High-cardinality lookups (`slug`, `email`, `auth_user_id`) receive unique or B-Tree indexes. Low-cardinality columns (such as `status`) are indexed to support administrative filtering of active vs. suspended tenants.

## 2. Complete Index Inventory

| Table | Index Name | Columns / Properties | Justification |
| :--- | :--- | :--- | :--- |
| **`institutes`** | `uq_institutes_slug` | `slug` (UNIQUE) | Fast tenant resolution by subdomain or URL path. |
| | `idx_institutes_status` | `status` | Filters out inactive/suspended institutes. |
| **`branches`** | `uq_branches_slug_per_institute` | `(institute_id, slug)` (UNIQUE) | Branch URL routing within an institute. |
| | `idx_branches_institute_id` | `institute_id` | Foreign key index; supports listing branches of an institute. |
| | `idx_branches_status` | `status` | Branch filtering. |
| **`profiles`** | `profiles_auth_user_id_key` | `auth_user_id` (UNIQUE) | 1:1 lookup from Supabase Auth JWT identity. |
| | `idx_profiles_auth_user_id` | `auth_user_id` | Lookup acceleration. |
| | `idx_profiles_email` | `email` | User search and invitation verification. |
| **`institute_memberships`** | `uq_membership_profile_institute_role` | `(profile_id, institute_id, role)` (UNIQUE) | Prevents duplicate identical roles per institute. |
| | `idx_institute_memberships_profile_id` | `profile_id` | Look up all institutes a user belongs to. |
| | `idx_institute_memberships_institute_id`| `institute_id` | Look up all members of an institute. |
| | `idx_institute_memberships_role` | `role` | Filter institute members by role (e.g., all tutors). |
| | `idx_institute_memberships_status` | `status` | Active membership filtering. |
| | `idx_institute_memberships_rls_check` | `(profile_id, institute_id, status) INCLUDE (role)` | Covering index for zero-cost RLS checks. |
| **`branch_memberships`** | `uq_branch_membership` | `(institute_membership_id, branch_id)` (UNIQUE) | Prevents assigning user to same branch twice. |
| | `idx_branch_memberships_membership_id`| `institute_membership_id` | Foreign key lookup. |
| | `idx_branch_memberships_branch_id` | `branch_id` | Look up all members assigned to a branch. |
| | `idx_branch_memberships_status` | `status` | Active branch assignment filtering. |
