# Row Level Security (RLS) Strategy

This document details the Row Level Security (RLS) architecture and tenant isolation model across the DIKSHA platform.

## 1. Core Principles

1. **Zero Client Trust**: The frontend cannot be trusted to filter by `institute_id` or `branch_id`. The database engine itself enforces multi-tenant boundaries via RLS.
2. **Deny by Default**: Any table without an explicitly matching `PERMISSIVE` policy denies read/write operations to authenticated and anonymous users alike.
3. **Performance Optimization**: RLS subqueries can become execution bottlenecks if written naively. Helper functions marked `STABLE` (`fn_current_profile_id()`, `fn_has_institute_role()`, `fn_is_super_admin()`) prevent repeated sub-selects per row.
4. **Super Admin Access**: Platform administrators (`SUPER_ADMIN`) possess legitimate oversight capabilities for support and maintenance, codified explicitly in policy predicates rather than disabling RLS.

## 2. Policy Matrix

| Table | Operation | Target Role | Access Predicate |
| :--- | :--- | :--- | :--- |
| **`institutes`** | `SELECT` | Authenticated | Active member of institute OR `SUPER_ADMIN` |
| | `INSERT` | Authenticated | `SUPER_ADMIN` only |
| | `UPDATE` | Authenticated | `INSTITUTE_ADMIN` of this institute OR `SUPER_ADMIN` |
| | `DELETE` | Authenticated | `SUPER_ADMIN` only |
| **`branches`** | `SELECT` | Authenticated | Active member of parent institute OR `SUPER_ADMIN` |
| | `INSERT` | Authenticated | `INSTITUTE_ADMIN` of parent institute OR `SUPER_ADMIN` |
| | `UPDATE` | Authenticated | `INSTITUTE_ADMIN` of parent institute OR `SUPER_ADMIN` |
| | `DELETE` | Authenticated | `INSTITUTE_ADMIN` of parent institute OR `SUPER_ADMIN` |
| **`profiles`** | `SELECT` | Authenticated | Own profile (`auth_user_id = auth.uid()`), co-members in shared institute, or `SUPER_ADMIN` |
| | `INSERT` | Authenticated | Own profile (`auth_user_id = auth.uid()`) or `SUPER_ADMIN` (or system triggers) |
| | `UPDATE` | Authenticated | Own profile (`auth_user_id = auth.uid()`) or `SUPER_ADMIN` |
| | `DELETE` | Authenticated | `SUPER_ADMIN` only |
| **`institute_memberships`** | `SELECT` | Authenticated | Own membership, `INSTITUTE_ADMIN` of that institute, or `SUPER_ADMIN` |
| | `INSERT` | Authenticated | `INSTITUTE_ADMIN` of that institute, or `SUPER_ADMIN` |
| | `UPDATE` | Authenticated | `INSTITUTE_ADMIN` of that institute, or `SUPER_ADMIN` |
| | `DELETE` | Authenticated | `INSTITUTE_ADMIN` of that institute, or `SUPER_ADMIN` |
| **`branch_memberships`** | `SELECT` | Authenticated | Own branch membership, `INSTITUTE_ADMIN` of parent institute, or `SUPER_ADMIN` |
| | `INSERT` | Authenticated | `INSTITUTE_ADMIN` of parent institute, or `SUPER_ADMIN` |
| | `UPDATE` | Authenticated | `INSTITUTE_ADMIN` of parent institute, or `SUPER_ADMIN` |
| | `DELETE` | Authenticated | `INSTITUTE_ADMIN` of parent institute, or `SUPER_ADMIN` |

## 3. Verification Scenarios

### Scenario A: Legitimate Institute Read
- User Alice (Member of Institute A) queries `institutes WHERE id = 'A'`.
- Result: **ALLOW** (Membership found via `fn_current_profile_id()`).

### Scenario B: Cross-Tenant Read Attempt
- User Alice (Member of Institute A) queries `institutes WHERE id = 'B'` or `branches WHERE institute_id = 'B'`.
- Result: **DENY** (Empty set returned; no leakage).

### Scenario C: Cross-Tenant Mutation Attempt
- User Alice attempts `UPDATE institutes SET name = 'Hacked' WHERE id = 'B'`.
- Result: **DENY** (Policy rejects row selection for update; 0 rows modified).

### Scenario D: Unauthenticated Access
- Anonymous user queries `institutes` or `profiles`.
- Result: **DENY** (Policies restricted strictly `TO authenticated`).
