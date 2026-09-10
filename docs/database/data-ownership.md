# Data Ownership

This document defines the data ownership model and tiering strategy for DIKSHA.

## Data Ownership Tiers

1.  **Platform-owned**: Global configuration, SaaS pricing plans, system administrator roles.
2.  **Institute-owned**: Institute profile, global institute settings, branch definitions, billing/subscription data.
3.  **Branch-owned**: Branch-specific settings, operating hours, local resources.
4.  **Batch-owned**: Batch schedules, assigned tutors, enrolled students, course materials tied to the batch.
5.  **User-owned**: Personal user profiles, user preferences, personal activity logs, private messages.

## Ownership Determination Checklist

When creating a new entity, ask:
- Does this apply to the entire platform? (Platform)
- Does this belong uniquely to one coaching center? (Institute)
- Is this specific to a physical location of an institute? (Branch)
- Is this specific to a group of students learning together? (Batch)
- Is this private to an individual? (User)

## CRUD Permission Matrix (Conceptual)

| Entity Tier | SUPER_ADMIN | INSTITUTE_ADMIN | BRANCH_ADMIN | TUTOR | STUDENT |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Platform | CRUD | Read | Read | Read | Read |
| Institute | CRUD | CRUD (own) | Read (own) | Read (own) | Read (own) |
| Branch | CRUD | CRUD (own) | CRUD (own) | Read (own) | Read (own) |
| Batch | CRUD | CRUD (own) | CRUD (own) | CRU (assigned) | Read (assigned)|
| User | CRUD | CRUD (institute)| R (branch) | R (assigned) | CRUD (self) |

## Data Lifecycle

1.  **Creation**: Record created by an authorized user.
2.  **Active**: Record is actively used and visible in normal queries.
3.  **Archived**: Record is hidden from default views but retained for historical purposes (e.g., past batches).
4.  **Deleted**: Use soft deletes (`deleted_at`) for critical entities to allow recovery; hard delete for transient data.

## Data Portability Considerations

- Provide export functionalities (CSV, JSON) for institute-owned data to allow institutes to backup or port their data if necessary.

## GDPR/Privacy Alignment (Conceptual)

- Users (students/parents) must have the ability to request data deletion (right to be forgotten).
- Clear mapping of PII (Personally Identifiable Information) locations in the database schema.
