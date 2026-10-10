# Authorization

DIKSHA employs a robust Role-Based Access Control (RBAC) authorization model to manage permissions across the platform.

## RBAC Model

The system defines the following primary roles:

- **SUPER_ADMIN**: Platform operator. Has unrestricted access across all institutes.
- **INSTITUTE_ADMIN**: Institute owner/manager. Full control over their specific institute and all its branches.
- **BRANCH_ADMIN**: Branch manager. Manages operations and data specific to a single branch.
- **TUTOR**: Teacher/instructor. Has access to manage their assigned batches and view associated student data.
- **STUDENT**: Learner. Access restricted to their own profile, learning materials, and assigned batch data.
- **PARENT**: Guardian. View-only access strictly limited to data related to their linked child(ren).

## Role Storage

- Roles are stored in a dedicated `user_roles` database table.
- To optimize read performance, the primary role is also synced to the user's JWT metadata (Supabase `app_metadata`).

## Permission Checking Flow

1.  **JWT**: Request is authenticated; JWT contains user identity and role claim.
2.  **Role Extraction**: Middleware or server function extracts the role from the token.
3.  **Permission Check**: The system checks if the role has permission to perform the requested action on the specific resource (considering tenant isolation).
4.  **Allow/Deny**: Request proceeds or returns a 403 Forbidden error.

## API-Level Authorization Middleware

- API Route Handlers and Server Actions must explicitly check roles before executing business logic.
- Example: `requireRole(['INSTITUTE_ADMIN', 'SUPER_ADMIN'])`.

## Component-Level Authorization

- UI components conditionally render based on the user's role to improve UX (e.g., hiding an "Edit" button if the user lacks permission).
- *Crucially*, UI hiding is not a security measure; server-side enforcement is mandatory.

## RLS as Authorization Enforcement Layer

- PostgreSQL Row Level Security (RLS) policies act as the ultimate safety net.
- Policies are written to explicitly check the user's role and associated institute/branch IDs before allowing data access.

## Future Permission System Foundation

- The architecture is designed to evolve into a more granular Resource-Based Access Control system if needed, where specific permissions (e.g., `batch:read`, `student:edit`) are mapped to roles.

## Role Assignment Rules

- `SUPER_ADMIN` can assign `INSTITUTE_ADMIN`.
- `INSTITUTE_ADMIN` can assign `BRANCH_ADMIN` and `TUTOR` within their institute.
- Roles can only grant permissions equal to or lesser than their own.

## MERN implementation (Module 06)

Roles, the `resource.action` permission catalogue (`branch.*`), the role→permission matrix, status gates and the membership rules are
implemented in `server/src/authorization/` and documented in `docs/modules/module-06/AUTHORIZATION.md`. `authorize()` in
`auth.middleware.js` now fails closed (it used to be a pass-through no-op).

## MERN implementation (Module 07)

The subscription-domain permissions (`plan.*`, `subscription.*`, `entitlement.read`), their role matrix, the platform / institute split and
the tamper-protection table are in `docs/modules/module-07/AUTHORIZATION.md`. Permission and entitlement are separate checks: a feature is
usable only when the role may *and* the plan includes it.
