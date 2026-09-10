# Module 02 — Database Architecture & Multi-Tenant Data Foundation

## 1. Overview
Module 02 establishes the production-grade PostgreSQL/Supabase database foundation for the DIKSHA SaaS platform. It strictly implements the tenancy hierarchy defined in Module 00:
```
Platform
   │
   └── Institute (Tenant)
          │
          ├── Branch
          │
          └── Users (Profiles + Memberships)
```

## 2. Objectives
- Establish standard database conventions (naming, types, constraints, audit triggers).
- Implement core multi-tenant schema via reproducible migrations:
  - `institutes`
  - `branches`
  - `profiles`
  - `institute_memberships`
  - `branch_memberships`
- Enforce database-level Row Level Security (RLS) policies preventing cross-tenant access.
- Provide indexing, deletion strategies, functions, triggers, and development seed fixtures.
- Provide verification reports, testing scripts, and synchronized architectural documentation.

## 3. Scope Restriction
Zero application business logic (batches, attendance, exams, fees, timetable, AI, notifications) is implemented in this module. Only core organizational and identity tables are created.
