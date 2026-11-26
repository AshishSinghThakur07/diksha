# Module 15 (Layer 1) — Parent Portal Architecture & Security Design

## 1. Component Map

| Layer | File | Responsibility |
|---|---|---|
| **Permissions** | `server/src/authorization/permissions.js` | `PARENT_PORTAL` permission group (`parent_portal.read`, `parent_portal.update_profile`) for `ROLES.PARENT`; excluded from SaaS UI hints in `entitlementView.service.js` |
| **Policy & Eligibility** | `server/src/services/parent.policy.js` | `resolveLinkedParentForUser` enforces active `User`, `role === 'parent'`, matching `instituteId`, non-archived active `Parent` |
| **Validator** | `server/src/validators/parentPortal.validator.js` | `updateSelfParentProfileSchema` (`strictObject` allowing only `phone`, `alternatePhone`, `email`, `preferredLanguage`) |
| **Service** | `server/src/services/parentPortal.service.js` | Multi-child aggregation, current `AcademicSession` lookup, enrolled `Batch`es & safe `Tutor` directory DTOs, honest `FUTURE_MODULES_STATUS` flags |
| **Controller & Routes** | `server/src/controllers/parentPortal.controller.js`, `server/src/routes/parentPortal.routes.js` | Thin handlers mounted at `/api/parents/me` **before** `/api/parents` in `app.js` with `noStore`, `protect`, `resolveAccess` |
| **Client Service & UI** | `client/src/services/parentPortalService.js`, `client/src/pages/parents/ParentPortalDashboard.jsx`, `client/src/pages/parents/ParentChildDetailsPage.jsx`, `client/src/pages/dashboard/DashboardEntryPage.jsx`, `client/src/App.jsx` | Session-authenticated portal views reusing DIKSHA Tailwind UI primitives without breaking `/dashboard` entry routing (`dashboard.client-logic.test.js`) |

---

## 2. Privacy & Tenant Isolation Invariants

1. **Zero Peer Student Leakage:** `Batch.find(...)` queries select only scalar batch metadata (`name`, `batchCode`, `description`, `startDate`, `endDate`, `tutors`, and `students.studentId` solely when mapping children in-memory). Peer student IDs and rosters are never returned in any DTO.
2. **Zero Tutor Personal PII Leakage:** `Tutor` projections explicitly select only public academic display attributes (`firstName`, `middleName`, `lastName`, `qualificationSummary`, `specialization`, `expertiseSubjects`). Phone, email, DOB, and internal notes are omitted at the DB projection level.
3. **404 on Probed Student IDs:** `GET /api/parents/me/children/:studentId` verifies an active `StudentGuardian` relationship in the caller's tenant and `archivedAt: null` on `Student`; any unlinked, unlinked-after-update, archived, sibling, or foreign-institute ID returns `404`.
4. **No Fake Future Data:** Unbuilt Layer 2 capabilities expose static `{ available: false, status: 'coming_soon' }` status flags without invented scores or percentages.
