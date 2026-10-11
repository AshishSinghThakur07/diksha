# Module 10 — Parent Management — Authorization

## Permissions added (`server/src/authorization/permissions.js`)

```
parent.create
parent.read
parent.update
parent.archive
parent.manage_relationships
parent.view_sensitive_fields
```

No `parent.export` (no export feature exists — the brief: "use only necessary permissions").

## Role grants

| Role | Grants |
|---|---|
| `SUPER_ADMIN` | none (same reasoning as Student: parent/guardian data is personal data about a tenant's families; the platform view must not be a way to browse it) |
| `INSTITUTE_ADMIN` | all six — full management across the institute |
| `BRANCH_ADMIN` | `parent.create`, `parent.read`, `parent.update`, `parent.manage_relationships`, `parent.view_sensitive_fields` — **not** `parent.archive` (an institute-level retention decision, same split as Student) |
| `TUTOR` | none (no automatic access to parent contact details, per §11) |
| `STUDENT` | none |
| `PARENT` | none (no automatic access to unrelated parents or students; a parent's own access to their own children is a Parent Portal concern, out of scope here) |

## Scope rule for a `BRANCH_ADMIN` acting on a parent

A `Parent` record itself has no `branchId` (it is institute-scoped, not branch-scoped — see
`ARCHITECTURE.md`), so a branch-scoped role cannot be granted or denied access to a parent *by branch* the way it
can for a Branch or a Student. Instead, scope is enforced **through the relationship**:

- `createParent` / `listParents` / `getParent` / `updateParent`: `BRANCH_ADMIN` may act on any parent of their own
  institute (reading or editing a guardian's own contact details is not branch data). This mirrors how a
  `BRANCH_ADMIN` already has `BRANCH_READ` on branches they are not granted (read of siblings is allowed; writes
  are not) — here even the "write" (editing a parent's phone number) is allowed institute-wide because the parent
  row carries no branch-scoped information a `BRANCH_ADMIN` shouldn't see.
- `parent.archive` is institute-admin only regardless, so this never arises for archiving.
- **Relationship operations** (`linkParentToStudent`, `updateGuardianRelationship`, `unlinkParentFromStudent`,
  `getStudentGuardians`) load the **student** through the existing, unmodified `loadScopedStudent` policy from
  Module 09 (`server/src/services/student.policy.js`) — so a `BRANCH_ADMIN` can only link/unlink a guardian for a
  student inside a branch they are granted. This is the actual tenant+branch boundary the brief requires (§12):
  the student is the scope anchor, not the parent.
- `getParentStudents` (a parent's own linked students) filters the returned `StudentGuardian` rows to students the
  caller can see via `studentScopeFilter` (Module 09's existing branch-scope filter) — so a `BRANCH_ADMIN` listing
  a parent's children sees only the ones in their own granted branches, never a sibling branch's child, even
  though the `Parent` row itself was readable.

## Full check order (relationship endpoints)

```
Authenticated user
      ↓
req.access (resolveAccess, from the authenticated user — never from the request body)
      ↓
route-level requirePermission(PERMISSIONS.PARENT_MANAGE_RELATIONSHIPS)   — coarse, role-only
      ↓
service: assertAllowed(access, PARENT_MANAGE_RELATIONSHIPS)               — repeat, in case of direct service use
      ↓
loadScopedStudent(access, studentId)   — Module 09's own function, UNCHANGED — 404 if outside tenant/branch scope
      ↓
loadScopedParent(access, parentId)     — Module 10 — 404 if outside tenant scope (parent has no branch scope)
      ↓
assertAllowed(access, PARENT_MANAGE_RELATIONSHIPS, branch)                — branch-status gate (suspended/archived)
      ↓
duplicate-relationship / primary-guardian checks (service, then DB partial unique index as the hard guarantee)
      ↓
write + audit event
```

A client-supplied `studentId`/`parentId` is never trusted as proof of authorization — both are always reloaded
through their own scoped-load function before any write, exactly as Module 09 reloads a student by id rather than
trusting a cached DTO.

## RLS equivalence

See `ARCHITECTURE.md` — MongoDB has no RLS; `tenantScope` (query-time) + `accessContext.decide()`
(service-layer) are the enforced equivalent for `Parent`, `StudentGuardian` and `ParentEvent`.
