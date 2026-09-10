# Database Data Standards

This document establishes the standardized data handling, types, and constraints across the DIKSHA database.

## 1. Primary Data Types

| Usage | Data Type | Specification |
| :--- | :--- | :--- |
| **Identifiers** | `UUID` | Default `gen_random_uuid()` (PostgreSQL built-in or `pgcrypto`). Never use auto-incrementing integers for primary keys to prevent enumeration attacks. |
| **Textual Data** | `TEXT` | Prefer `TEXT` over arbitrary `VARCHAR(255)`. When length limits are required by business rules, enforce with `CHECK (length(col) <= N)`. |
| **Timestamps** | `TIMESTAMPTZ` | Always timezone-aware (`TIMESTAMP WITH TIME ZONE`). System defaults to `now()`. Display layer handles conversion to Indian Standard Time (IST / UTC+05:30). |
| **Flags & Booleans** | `BOOLEAN` | Explicit `NOT NULL DEFAULT false` or `true`. Avoid nullable booleans unless representing an unset tri-state. |
| **JSON Data** | `JSONB` | Binary JSON (`JSONB`). Default `'{}'::jsonb`. Must NOT be used as a dumping ground for relational entities. Reserved for settings, metadata, or feature flags. |
| **Enums & State** | `TEXT` with `CHECK` | Use `TEXT` with strict check constraints. This guarantees migration safety compared to PostgreSQL `CREATE TYPE ... AS ENUM`, which locks tables when adding values. |

## 2. Nullability Rules
- Foreign keys representing essential relationships (`institute_id`, `profile_id`) must be `NOT NULL`.
- Primary keys must be `NOT NULL`.
- Audit timestamps (`created_at`, `updated_at`) must be `NOT NULL DEFAULT now()`.
- Optional contact details (`phone`, `avatar_url`) may be `NULL`.

## 3. Timestamp & Audit Standards
Every table must include:
```sql
created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
```
An automated trigger `trg_set_updated_at` must be bound to `BEFORE UPDATE` on every table to keep `updated_at` accurate and tamper-resistant without relying on client-supplied values.

## 4. Soft Deletion Standards
- Core master tables (`institutes`, `branches`, `profiles`) utilize status state machines (`active`, `inactive`, `suspended`) rather than premature hard deletes or ad-hoc column dropping.
- When an entity is deactivated, its status is updated and RLS / query scopes filter out inactive records.
