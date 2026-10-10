# Multi-Tenancy Architecture

DIKSHA is a multi-tenant platform designed to serve multiple coaching institutes from a single codebase and database.

## Tenant Hierarchy Diagram

```mermaid
flowchart TD
    Platform["Platform (DIKSHA)"]
    Institute1["Institute A"]
    Institute2["Institute B"]
    Branch1["Branch A1"]
    Branch2["Branch A2"]
    Batch1["Batch 1"]
    Batch2["Batch 2"]
    Users["Users (Admins, Tutors, Students, Parents)"]

    Platform --> Institute1
    Platform --> Institute2
    
    Institute1 --> Branch1
    Institute1 --> Branch2
    
    Branch1 --> Batch1
    Branch1 --> Batch2
    
    Batch1 --> Users
```

## Shared Database, Schema-Based Isolation via RLS

- The platform uses a shared PostgreSQL database (Supabase).
- Data isolation is strictly enforced at the database level using Row Level Security (RLS) policies.
- Every tenant-scoped table includes an `institute_id` (and often `branch_id`).

## Tenant Context Resolution Flow

1.  **Authentication**: User logs in; JWT contains user ID and role claims.
2.  **Middleware**: Extracts tenant context (e.g., `institute_id` from URL path or user metadata).
3.  **Service Layer**: All operations are explicitly scoped by the resolved `institute_id`.
4.  **Database**: RLS ensures that even if a query is malformed, it cannot access data outside the user's permitted tenant context.

## Institute Isolation

- The primary isolation boundary is the Institute.
- Every database query for tenant data must include an `institute_id` filter (enforced by RLS).
- An institute cannot see, modify, or access any data belonging to another institute.

## Branch Isolation within Institutes

- Secondary isolation occurs at the Branch level.
- Branch Admins can only access data within their assigned branch.
- Institute Admins can access data across all branches within their institute.

## Cross-Tenant Access Prevention

- Hard boundary enforced by PostgreSQL RLS.
- API endpoints strictly validate the `institute_id` against the authenticated user's permissions.

## Data Hierarchy Examples

- **Institute**: `institutes` table.
- **Branch**: `branches` table (`institute_id` foreign key).
- **Batch**: `batches` table (`branch_id` and `institute_id` foreign keys).

## RLS Policy Patterns

- **Select**: `auth.uid() IN (SELECT user_id FROM institute_members WHERE institute_id = target_table.institute_id)`
- **Insert/Update/Delete**: Restricted to appropriate roles (e.g., `INSTITUTE_ADMIN`) within the specific `institute_id`.

## Super Admin Cross-Tenant Access Pattern

- `SUPER_ADMIN` roles bypass standard tenant restrictions to manage the platform.
- Specific RLS policies or bypass mechanisms are implemented securely for this role only.

## Future Considerations

- Tenant-specific UI customization (logos, colors).
- Data migration strategies for onboarding/offboarding large institutes.

## MERN implementation (Module 06)

The tenant hierarchy is unchanged (Platform → Institute → Branch → users → future data). On MongoDB, isolation is enforced in
three independent layers (details: `docs/modules/module-06/ARCHITECTURE.md`):

1. **Request**: `protect` → `resolveAccess` builds an AccessContext (institute + branch scope) from the *authenticated user*; the
   institute is never taken from the request (only a `SUPER_ADMIN` may name one, via `X-Institute-Id`).
2. **Service**: every service function authorizes first (`decide()`), looks resources up through the caller's scope, and answers
   **404** for anything outside it (never confirming existence).
3. **Model**: the `tenantScope` Mongoose plugin refuses any query/aggregate that does not declare its tenant.

### Subscription data (Module 07)

`subscriptions` and `subscription_events` are tenant-owned and guarded by `tenantScope` (the events are also append-only). `plans` and
`plan_entitlements` are **global** — one catalogue for every tenant — and are written only by the platform (`plan.manage`). Which plan an
institute is on never changes what another institute sees. Details: `docs/modules/module-07/AUTHORIZATION.md` §6.
