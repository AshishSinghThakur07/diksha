# Database Schema Overview

This document provides a comprehensive overview of the foundational database schema implemented in Module 02.

## 1. Table Summary

| Table Name | Entity Type | Primary Key | Key Foreign Keys | Purpose |
| :--- | :--- | :--- | :--- | :--- |
| **`institutes`** | Tenant Root | `id` (UUID) | None | Core coaching institute organizational entity. |
| **`branches`** | Sub-tenant | `id` (UUID) | `institute_id` → `institutes.id` | Physical or logical branches of an institute. |
| **`profiles`** | Identity | `id` (UUID) | `auth_user_id` → `auth.users.id` | User profile linked to Supabase Auth. |
| **`institute_memberships`** | Association | `id` (UUID) | `profile_id` → `profiles.id`<br>`institute_id` → `institutes.id` | Associates users with an institute and grants roles. |
| **`branch_memberships`** | Association | `id` (UUID) | `institute_membership_id` → `institute_memberships.id`<br>`branch_id` → `branches.id` | Assigns an institute member to a branch. |

## 2. Table Schemas

### 2.1 `institutes`
- `id` (UUID, PK, default: `gen_random_uuid()`)
- `name` (TEXT, NOT NULL, length > 0)
- `slug` (TEXT, NOT NULL, UNIQUE, regex format `^[a-z0-9]+(?:-[a-z0-9]+)*$`)
- `logo_url` (TEXT, NULL)
- `status` (TEXT, NOT NULL, default: `'active'`, CHECK: `'active'`, `'inactive'`, `'suspended'`)
- `settings` (JSONB, NOT NULL, default: `'{}'::jsonb`)
- `created_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- `updated_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)

### 2.2 `branches`
- `id` (UUID, PK, default: `gen_random_uuid()`)
- `institute_id` (UUID, NOT NULL, FK → `institutes.id`, ON DELETE RESTRICT)
- `name` (TEXT, NOT NULL, length > 0)
- `slug` (TEXT, NOT NULL, regex format `^[a-z0-9]+(?:-[a-z0-9]+)*$`)
- `address` (TEXT, NULL)
- `status` (TEXT, NOT NULL, default: `'active'`, CHECK: `'active'`, `'inactive'`, `'suspended'`)
- `created_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- `updated_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- *Constraint*: `uq_branches_slug_per_institute` UNIQUE (`institute_id`, `slug`)

### 2.3 `profiles`
- `id` (UUID, PK, default: `gen_random_uuid()`)
- `auth_user_id` (UUID, NOT NULL, UNIQUE, FK → `auth.users.id`, ON DELETE CASCADE)
- `full_name` (TEXT, NOT NULL, length > 0)
- `email` (TEXT, NULL)
- `phone` (TEXT, NULL)
- `avatar_url` (TEXT, NULL)
- `preferred_language` (TEXT, NOT NULL, default: `'en'`, CHECK: `'en'`, `'hi'`)
- `created_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- `updated_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)

### 2.4 `institute_memberships`
- `id` (UUID, PK, default: `gen_random_uuid()`)
- `profile_id` (UUID, NOT NULL, FK → `profiles.id`, ON DELETE CASCADE)
- `institute_id` (UUID, NOT NULL, FK → `institutes.id`, ON DELETE RESTRICT)
- `role` (TEXT, NOT NULL, CHECK: `'SUPER_ADMIN'`, `'INSTITUTE_ADMIN'`, `'BRANCH_ADMIN'`, `'TUTOR'`, `'STUDENT'`, `'PARENT'`)
- `status` (TEXT, NOT NULL, default: `'active'`, CHECK: `'active'`, `'inactive'`, `'suspended'`, `'invited'`)
- `created_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- `updated_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- *Constraint*: `uq_membership_profile_institute_role` UNIQUE (`profile_id`, `institute_id`, `role`)

### 2.5 `branch_memberships`
- `id` (UUID, PK, default: `gen_random_uuid()`)
- `institute_membership_id` (UUID, NOT NULL, FK → `institute_memberships.id`, ON DELETE CASCADE)
- `branch_id` (UUID, NOT NULL, FK → `branches.id`, ON DELETE RESTRICT)
- `status` (TEXT, NOT NULL, default: `'active'`, CHECK: `'active'`, `'inactive'`, `'suspended'`)
- `created_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- `updated_at` (TIMESTAMPTZ, NOT NULL, default: `now()`)
- *Constraint*: `uq_branch_membership` UNIQUE (`institute_membership_id`, `branch_id`)
