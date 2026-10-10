# Database Architecture

This document outlines the database architecture, schema design, and conventions for DIKSHA.

## PostgreSQL via Supabase

The platform leverages PostgreSQL hosted on Supabase, utilizing its core features: robust relational data modeling, Row Level Security (RLS), and built-in Auth integration.

## Schema Design Principles

- **Relational Integrity**: Strict enforcement of foreign keys and constraints.
- **Security First**: RLS enabled on all tables by default.
- **Auditability**: Standard tracking columns (`created_at`, `updated_at`) on all tables.
- **Extensibility**: Use of JSONB for flexible configuration data where appropriate.

## Entity Relationship Model (Conceptual)

```mermaid
erDiagram
    institutes ||--o{ branches : "has many"
    institutes ||--o{ institute_members : "has many"
    branches ||--o{ batches : "has many"
    batches ||--o{ batch_members : "has many"
    users ||--o{ user_roles : "has roles"
    users ||--o{ institute_members : "member of"
    users ||--o{ batch_members : "enrolled in"

    institutes {
        uuid id PK
        string name
    }
    branches {
        uuid id PK
        uuid institute_id FK
        string name
    }
    batches {
        uuid id PK
        uuid branch_id FK
        string name
    }
    users {
        uuid id PK
        string email
    }
    institute_members {
        uuid id PK
        uuid institute_id FK
        uuid user_id FK
    }
    user_roles {
        uuid id PK
        uuid user_id FK
        string role
    }
    batch_members {
        uuid id PK
        uuid batch_id FK
        uuid user_id FK
    }
```

## Naming Conventions

| Element | Convention | Example |
| :--- | :--- | :--- |
| **Tables** | Plural, snake_case | `institutes`, `branches`, `users` |
| **Columns** | snake_case | `institute_id`, `created_at` |
| **Primary Keys** | `id` (UUID) | `id` (default: `gen_random_uuid()`) |
| **Foreign Keys** | `referenced_table_singular_id` | `institute_id`, `branch_id` |
| **Timestamps** | `created_at`, `updated_at` | `timestamptz` (default: `now()`) |
| **Soft Delete** | `deleted_at` | `timestamptz` (nullable) |
| **Indexes** | `idx_tablename_columnname` | `idx_users_email` |
| **Constraints** | `chk_tablename_desc`, `uq_tablename_cols` | `chk_batches_status`, `uq_users_email` |

## Migration Strategy

- Supabase migrations are used to manage database schema changes.
- Migrations are version-controlled and applied sequentially.

## Seed Data Strategy

- Use Supabase seed files for local development to populate standard roles and mock data.

## Database Functions and Triggers

- **`updated_at` trigger**: A standard PostgreSQL function and trigger applied to tables to automatically update the `updated_at` timestamp on row modification.

## Performance

- **Indexing**: Strategic indexes on foreign keys and frequently queried columns (e.g., `institute_id`, `email`).
- **Query Optimization**: Write efficient joins and leverage Supabase's generated APIs judiciously.

## MongoDB implementation: branches (Module 06)

The `branches` collection (fields, indexes, uniqueness per institute, lifecycle, settings inheritance, migration script) is documented in
`docs/modules/module-06/DATA_MODEL.md`. Branch membership reuses the existing `memberships` collection (`branchIds[]`).

## MongoDB implementation: plans and subscriptions (Module 07)

`plans`, `plan_entitlements`, `subscriptions` and `subscription_events` (fields, indexes, the partial unique index that allows one
effective subscription per institute, money as integer minor units, migration) are documented in `docs/modules/module-07/DATA_MODEL.md`.
