# Module 15 — Parent Management & Parent Portal (Layer 1)

Self-service **Parent Portal Foundation** for DIKSHA coaching institutes, built strictly on the existing **MERN** stack (`MongoDB` + `Mongoose`, `Express.js`, `React.js`, `Node.js`) and wired exclusively into verified Modules `00–14` (`User`, `Parent`, `StudentGuardian`, `Student`, `Branch`, `Batch`, `Tutor`, `AcademicSession`).

---

## Implemented Scope (Layer 1 — Foundation on Modules 00–14)

- **Dedicated `PARENT` Portal RBAC:**
  - `parent_portal.read` & `parent_portal.update_profile` granted solely to `ROLES.PARENT` (admin `parent.*` permissions remain inaccessible to parent login accounts).
- **Portal Eligibility & Active Profile Resolution:**
  - Resolves via `resolveLinkedParentForUser(access)` enforcing an active `User` (`role: 'parent'`), active non-archived `Parent` profile linked by `linkedUserId`, and matching `instituteId`.
- **Self-Service Parent Portal Endpoints (`/api/parents/me*`, mounted with `noStore`):**
  - `GET /api/parents/me` — Linked parent profile, login account metadata, institute summary, active child count, and Layer 2 module availability flags.
  - `PATCH /api/parents/me` — Restricted self-service update of `phone`, `alternatePhone`, `email`, and `preferredLanguage` (syncs `User.profile.preferredLanguage`, logs `PARENT_UPDATED` audit events, enforces "phone or email required").
  - `GET /api/parents/me/children` — Multi-child family overview across branches derived strictly from active `StudentGuardian` links, including current `AcademicSession` and enrolled active `Batch` summaries.
  - `GET /api/parents/me/children/:studentId` — Scoped child academic detail (`404` on unlinked, unlinked-after-update, archived, or cross-tenant IDs), returning active `Batch`es and non-sensitive public faculty summaries from assigned `Tutor` records.
- **React Parent Portal UI:**
  - `/dashboard` renders `ParentPortalDashboard` for `parent` accounts (replacing `RolePlaceholder`) with multi-child selection, current session strip, enrolled batch preview, contact/language preferences modal, and unlinked/archived graceful states.
  - `/dashboard/children/:studentId` renders `ParentChildDetailsPage` with enrollment profile, enrolled batches, public tutor details, and honest `Coming Soon` Layer 2 indicators.

---

## Explicitly Deferred Scope (Layer 2 — Future Modules 16+)

Per [`docs/audits/future-module-dependency-map.md`](../../audits/future-module-dependency-map.md), **Attendance**, **Assessments & Results**, **Assignments**, **Fee Payments**, and **Announcements / Teacher Communication** belong to unbuilt post-14 modules (`Modules 16–20`). Module 15 Layer 1 does not create duplicate collections or mock data for them; all unbuilt capabilities remain visibly marked `coming_soon` / `Coming Soon`.
