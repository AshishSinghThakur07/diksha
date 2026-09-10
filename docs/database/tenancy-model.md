# Database Tenancy Model

This document outlines the multi-tenancy model enforced within the database layer for DIKSHA.

## 1. Tenancy Model: Shared Database, Logical Isolation
DIKSHA uses a single shared PostgreSQL database across all coaching institutes. Tenant boundaries are enforced via:
1. An explicit `institute_id` defining the boundary on all tenant-level tables.
2. PostgreSQL Row Level Security (RLS) policies acting as an impassable barrier on every query.

## 2. Tenancy Hierarchy
```
Platform
   │
   └── Institute (Tenant Root: institute_id)
          │
          ├── Branch (Sub-tenant: branch_id)
          │      │
          │      └── Batches / Classrooms (Future Modules)
          │
          └── Users (Profiles linked via institute_memberships)
```

## 3. The Core Tenant Boundary (`institute_id`)
- An Institute represents an independent coaching institution, school, or coaching brand.
- All student data, tutor records, fee structures, batch assignments, and branch locations are strictly scoped to one institute.
- Cross-institute sharing is strictly forbidden unless explicitly performed by a platform-level `SUPER_ADMIN`.

## 4. Multi-Tenant Membership Strategy
Unlike legacy single-tenant software where a user profile can only belong to one school:
- A user (`profiles`) has a unified identity tied to their Supabase authentication record (`auth_user_id`).
- The user can hold multiple `institute_memberships`. For example:
  - User can be `TUTOR` in Institute A.
  - User can be `STUDENT` or `PARENT` in Institute B.
- When querying data, RLS ensures that requests executing within the context of Institute A cannot see data belonging to Institute B.
