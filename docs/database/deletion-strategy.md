# Database Deletion Strategy & Cascade Policies

This document establishes the deletion policies, referential integrity rules, and cascade behaviors across the DIKSHA database.

## 1. Core Principles

1. **Defense Against Accidental Mass Deletion**: Deleting a parent organizational entity (such as an `institute` or `branch`) must **NEVER** silently trigger mass cascading deletions of historical educational records, fee histories, or branch assets.
2. **Explicit Archival Lifecycle**: Organizations transition through explicit status states (`active` → `inactive` → `suspended`) rather than hard deletion.
3. **Identity Decoupling**: If an authentication user account is deleted in Supabase Auth, application records may clean up transient session profiles, but tenant-level audit logs must remain structurally sound.

## 2. Foreign Key Cascade Matrix

| Child Table | Foreign Key Column | Target Table | On Delete Action | Justification |
| :--- | :--- | :--- | :--- | :--- |
| **`branches`** | `institute_id` | `institutes` | `RESTRICT` | Prevents deleting an institute if branches exist. An administrator must deliberately de-provision child branches first. |
| **`profiles`** | `auth_user_id` | `auth.users` | `CASCADE` | If the auth identity is wiped from Supabase Auth, the transient profile is purged. |
| **`institute_memberships`** | `institute_id` | `institutes` | `RESTRICT` | Prevents deleting an institute while active student/tutor memberships remain linked. |
| **`institute_memberships`** | `profile_id` | `profiles` | `CASCADE` | If a profile is explicitly deleted, its role bindings are removed. |
| **`branch_memberships`** | `branch_id` | `branches` | `RESTRICT` | Prevents deleting a branch while members are actively assigned to it. |
| **`branch_memberships`** | `institute_membership_id` | `institute_memberships` | `CASCADE` | If an institute membership is terminated, branch assignments naturally terminate. |

## 3. Safe Deletion Workflow

```mermaid
flowchart TD
    Req[Deletion Request] --> Check{Has Active Dependencies?}
    Check -->|Yes: RESTRICT triggered| Block[Reject Transaction / Require Explicit Archive]
    Check -->|No dependencies| Soft[Update status = 'inactive' / 'suspended']
    Soft --> Hard{Permanent Purge Required?}
    Hard -->|No| Retain[Retain in Archived State for Audit]
    Hard -->|Yes| AdminPurge[Super Admin executes guarded purge script]
```

## 4. Why `RESTRICT` over `NO ACTION`
`RESTRICT` checks referential integrity immediately at statement execution rather than deferring until the end of the transaction, ensuring immediate fail-fast feedback and preventing unintended mutations earlier in the transaction lifecycle.
