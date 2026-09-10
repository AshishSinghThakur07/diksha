# Database Architecture Overview

## 1. Introduction
The DIKSHA database architecture is built on PostgreSQL hosted via Supabase. It provides strict multi-tenant isolation, unified identity mapping, and role-based access control directly inside the database layer.

## 2. Core Architecture Tenets
- **Relational by Design**: Master data follows 3rd Normal Form (3NF). Relationships are guarded by explicit foreign keys and strict referential actions.
- **Tenant Context First**: All organizational records resolve their tenancy directly or indirectly to an `institute_id`.
- **Database-Level Defense**: Security is enforced via PostgreSQL Row Level Security (RLS) policies rather than trusting application API layers.
- **Auditable & Immutable Tracking**: System-managed `created_at` and `updated_at` timestamps on all tables.

## 3. High-Level Entity Diagram
```mermaid
erDiagram
    institutes ||--o{ branches : "has branches"
    institutes ||--o{ institute_memberships : "has members"
    profiles ||--o{ institute_memberships : "holds roles in"
    branches ||--o{ branch_memberships : "assigned members"
    institute_memberships ||--o{ branch_memberships : "assigned to branch"

    institutes {
        UUID id PK
        TEXT name
        TEXT slug UK
        TEXT status
        JSONB settings
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    branches {
        UUID id PK
        UUID institute_id FK
        TEXT name
        TEXT slug
        TEXT address
        TEXT status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    profiles {
        UUID id PK
        UUID auth_user_id UK
        TEXT full_name
        TEXT email
        TEXT phone
        TEXT preferred_language
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    institute_memberships {
        UUID id PK
        UUID profile_id FK
        UUID institute_id FK
        TEXT role
        TEXT status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    branch_memberships {
        UUID id PK
        UUID institute_membership_id FK
        UUID branch_id FK
        TEXT status
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }
```
