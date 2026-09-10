# Module 02 — Database Audit & Architecture Baseline

## Executive Summary
This document establishes the initial database audit performed prior to constructing the schema, migrations, RLS policies, and database functions for DIKSHA.

## Audit Findings

| Category | Existing State | Module 02 Requirement | Action Required |
| :--- | :--- | :--- | :--- |
| **Supabase Configuration** | `src/lib/supabase/client.ts`, `server.ts`, `middleware.ts` exist. No local `supabase/config.toml`. | Supabase PostgreSQL migration structure. | Establish standard migration pipeline in `database/migrations/`. |
| **Tables** | 0 tables exist. | `institutes`, `branches`, `profiles`, `institute_memberships`, `branch_memberships`. | Create normalized DDL via versioned migrations. |
| **Schema/Extensions** | Standard `public` schema in use. | `uuid-ossp` or native `gen_random_uuid()` extension verification. | Initialize migration 00001 with extension checks. |
| **Roles & Permissions** | Defined in `shared/constants/roles.ts` (`SUPER_ADMIN`, `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT`). | Database-level role constraints & membership relationships. | Implement `role` column in `institute_memberships` with check constraint matching TS constants. |
| **RLS Policies** | 0 policies active. | Strict tenant isolation where `institute_id` governs all tenant data. | Enforce RLS on all tables with explicit SELECT/INSERT/UPDATE/DELETE policies. |
| **Functions & Triggers**| 0 triggers active. | `update_updated_at()` and `handle_new_user()` automation. | Implement trigger functions in migration 00005. |
| **Indexes** | 0 indexes exist. | Foreign key indexes, unique slugs, email lookup, status composite indexes. | Implement index suite in migration 00007. |
| **Seeds** | 0 seed files exist. | Development-only tenant fixtures. | Create `database/seeds/001_development_seed.sql`. |

## Key Risks Identified
1. **Accidental Cascades**: Deleting an institute must not cascade blindly to drop entire historical audit chains or branches without explicit safety checks. (`ON DELETE RESTRICT` selected for key parent references).
2. **Client Tenant Spoofing**: Frontend requests specifying `institute_id` must never be trusted without database-enforced membership validation.
3. **Role Sprawl**: Roles must remain strictly constrained to the 6 core roles defined in Module 00.

## Baseline Approval
- Clean slate verified. No conflicting legacy tables or functions present.
- Ready for structured migration deployment.
