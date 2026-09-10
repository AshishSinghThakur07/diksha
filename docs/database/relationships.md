# Database Entity Relationships

This document details the relational mappings, cardinality, and integrity constraints between core entities in the DIKSHA database.

## 1. Cardinality Matrix

| Parent Entity | Child Entity | Cardinality | Foreign Key Column | Action on Parent Delete |
| :--- | :--- | :--- | :--- | :--- |
| `institutes` | `branches` | 1 : N (One-to-Many) | `branches.institute_id` | `RESTRICT` |
| `institutes` | `institute_memberships` | 1 : N (One-to-Many) | `institute_memberships.institute_id` | `RESTRICT` |
| `profiles` | `institute_memberships` | 1 : N (One-to-Many) | `institute_memberships.profile_id` | `CASCADE` |
| `branches` | `branch_memberships` | 1 : N (One-to-Many) | `branch_memberships.branch_id` | `RESTRICT` |
| `institute_memberships` | `branch_memberships` | 1 : N (One-to-Many) | `branch_memberships.institute_membership_id` | `CASCADE` |
| `auth.users` | `profiles` | 1 : 1 (One-to-One) | `profiles.auth_user_id` | `CASCADE` |

## 2. Integrity & Boundary Enforcement

### 2.1 Why Branch Memberships Flow Through Institute Memberships
A branch membership does NOT connect directly to `profiles`. Instead, it links `branch_memberships.institute_membership_id` to `institute_memberships.id`.
**Architectural Rationale**:
- A user cannot be assigned to a branch of Institute A unless they first possess an active membership in Institute A.
- Terminating or suspending an institute-level membership instantly invalidates all associated branch permissions in a single transaction without leaving orphaned branch links.

### 2.2 Uniqueness Constraints
- `uq_institutes_slug`: Prevents two institutes from claiming the same URL identifier.
- `uq_branches_slug_per_institute`: Allows different institutes to have a branch called `main-campus` while preventing duplicates within the same institute.
- `uq_membership_profile_institute_role`: Enforces that a profile cannot have two duplicate memberships for the exact same role in a single institute.
- `uq_branch_membership`: Ensures an institute member is not assigned to the same branch more than once.
