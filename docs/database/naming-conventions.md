# Database Naming Conventions

This document establishes the mandatory naming conventions for all database entities across DIKSHA.

## 1. Tables
- **Case**: `snake_case`
- **Number**: Plural nouns (e.g., `institutes`, `branches`, `profiles`, `institute_memberships`, `branch_memberships`).
- **Junction/Association Tables**: Plural descriptor indicating both entities or membership type (e.g., `institute_memberships`, `batch_students`).
- **Forbidden**: UpperCamelCase, prefixing with `tbl_`, singular names (e.g. `institute`), hyphens.

## 2. Columns
- **Case**: `snake_case`
- **Primary Keys**: Always `id` of type `UUID`.
- **Foreign Keys**: `[singular_referenced_table]_id` (e.g., `institute_id`, `branch_id`, `profile_id`, `auth_user_id`).
- **Timestamps**:
  - `created_at`: Creation timestamp (timestamptz)
  - `updated_at`: Last modification timestamp (timestamptz)
  - `deleted_at`: Soft delete timestamp (timestamptz, nullable)
- **Booleans**: Prefixed with `is_`, `has_`, or `can_` (e.g., `is_active`, `has_verified_email`), or explicit state text (e.g., `status`).
- **Status/Type columns**: Use `status` or `type` with a `CHECK` constraint (avoid unconstrained strings or raw Postgres ENUMs).

## 3. Constraints
- **Primary Key**: `pk_[table_name]` or default table-level definition `[table_name]_pkey`.
- **Foreign Key**: `fk_[table_name]_[column_name]` (e.g., `fk_branches_institute_id`).
- **Unique Constraint**: `uq_[table_name]_[columns]` (e.g., `uq_branches_institute_slug`).
- **Check Constraint**: `chk_[table_name]_[rule]` (e.g., `chk_institutes_status`).

## 4. Indexes
- **Standard Index**: `idx_[table_name]_[column_name]` (e.g., `idx_branches_institute_id`).
- **Unique Index**: `udx_[table_name]_[column_names]` (e.g., `udx_institutes_slug`).
- **Partial/Conditional Index**: `idx_[table_name]_[column_name]_[condition]` (e.g., `idx_profiles_active_email`).

## 5. Functions & Triggers
- **Trigger Functions**: `fn_[action]_[target]` (e.g., `fn_set_updated_at()`, `fn_handle_auth_user_created()`).
- **Triggers**: `trg_[timing]_[event]_[table]` (e.g., `trg_before_update_institutes_timestamp`).
