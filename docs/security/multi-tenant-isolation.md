# Multi-Tenant Isolation

Ensuring strict data isolation between tenants (institutes) is a critical security requirement for DIKSHA.

## Isolation Requirements

- Absolute guarantee that no user from Institute A can view, modify, or delete data belonging to Institute B.
- This applies to all levels of the application: UI, API, and Database.

## Implementation Layers

1.  **Database (Row Level Security - RLS)**: The primary and strongest layer. PostgreSQL RLS policies ensure that every query is scoped to the authorized tenant context.
2.  **API (Request Validation)**: Every API request and Server Action explicitly validates that the authenticated user has access to the requested `institute_id` or `branch_id`.
3.  **Application (Tenant Context)**: Next.js Middleware establishes the tenant context early in the request lifecycle, ensuring downstream services operate within the correct boundary.
4.  **Storage**: Supabase Storage buckets use path-based isolation (e.g., `/institute-a/files/...`) enforced by storage security policies.

## RLS Policy Templates

**Tenant-Scoped Select Policy Template:**
```sql
CREATE POLICY "Tenant Select Isolation"
ON public.target_table
FOR SELECT
USING (
  institute_id IN (
    SELECT institute_id FROM public.institute_members 
    WHERE user_id = auth.uid()
  )
);
```

**Tenant-Scoped Insert Policy Template:**
```sql
CREATE POLICY "Tenant Insert Isolation"
ON public.target_table
FOR INSERT
WITH CHECK (
  institute_id IN (
    SELECT institute_id FROM public.institute_members 
    WHERE user_id = auth.uid() AND role IN ('INSTITUTE_ADMIN', 'SUPER_ADMIN')
  )
);
```

## Testing Tenant Isolation

- Mandatory automated integration tests must specifically verify cross-tenant isolation.
- Test scenarios: User A attempts to read/write/delete data explicitly owned by User B's institute. Expected outcome: 403 Forbidden or 0 rows returned.

## Common Vulnerability Patterns to Avoid

- **Insecure Direct Object Reference (IDOR)**: Trusting client-provided IDs without verifying ownership. Always validate that the requested ID belongs to the user's tenant.
- **Missing Tenant Filters**: Forgetting to include `WHERE institute_id = ?` in backend queries. (RLS acts as a safeguard against this).

## Audit Logging for Cross-Tenant Access Attempts

- The system should log attempts to access data outside a user's permitted tenant context. High frequency of such events may indicate an attack or a bug in the application logic.

## MongoDB implementation (Module 06)

MongoDB has no row-level security. The stand-in is the `tenantScope` plugin (`server/src/utils/schema/tenantScope.js`) applied to
tenant-owned models (`Branch`, `Membership`): `Model.find(...).byTenant(instituteId)` scopes the query with `$and` (a client filter can
never widen it); a query without `.byTenant()`/`.unscoped()` **throws**; `instituteId` is `immutable`. Tests prove this independently
of the HTTP layer (`tests/integration/tenantScope.test.js`) and through a 440-probe authorization matrix
(`tests/security/branch.authorization-matrix.test.js`). Out-of-scope ids return 404, not 403.

### Subscription data (Module 07)

`subscriptions` and `subscription_events` use the same guard. `tests/security/subscription.rls.test.js` attacks it below the HTTP layer (every
operation refuses an unscoped query, filters cannot widen the scope, writes cannot cross tenants, history is append-only) and pins by
static inspection where `.unscoped()` may be used; `tests/security/subscription.authorization-matrix.test.js` and
`subscription.attacks.test.js` cover the API (IDOR, tampering, escalation, injection).
