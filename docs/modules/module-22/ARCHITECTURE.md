# Module 22 — Study Material Management System: Architecture & Design

**Date:** 2026-11-27  
**Prerequisite Audit:** [`docs/audits/module-01-to-21-audit.md`](../../audits/module-01-to-21-audit.md) (**PASS**)  
**Stack:** Strict MERN (`MongoDB + Mongoose + Express + Node + React 18 + Vite 5 + Tailwind CSS + Axios + Zod + Module 21 File/Cloudinary`, `.js` / `.jsx` only)

---

## 1. Academic Hierarchy & Reference Validation

Adapts to DIKSHA's verified existing models (`Institute`, `Branch`, `AcademicSession`, `Course`, `Subject`, `CourseSubject`, `Batch`, `Tutor`, `TutorBranchAssignment`, `Student`, `Parent`, `StudentGuardian`, `File`):

```
Institute (tenant)
  ├── AcademicSession (optional branch-scoped calendar)
  ├── Course ─ CourseSubject ─ Subject
  ├── Branch ── Batch (embedded students[] + tutors[])
  └── StudyMaterial
        ├── category (institute-configurable, default set built-in)
        ├── academic metadata (chapterTitle, chapterNumber, topic, tags, difficultyLevel, language)
        ├── resourceType: 'file' (Module 21 File) | 'external_link' | 'video_link'
        ├── audienceScope: 'institute' | 'session' | 'course' | 'subject' | 'batches' | 'students'
        └── parentVisible: Boolean (explicit guardian access gate)
```

Every `ObjectId` reference (`academicSessionId`, `courseId`, `subjectId`, `branchId`, `batchIds[]`, `studentIds[]`, `fileId`) is strictly verified against the authenticated caller's `instituteId` on the server. When both `courseId` and `subjectId` are supplied, `CourseSubject` membership (`status: 'active'`) is validated.

---

## 2. StudyMaterial Data Model (`study_materials`, `tenantScope`)

- **Core Fields:** `instituteId` (immutable), `branchId` (optional), `title`, `description`, `academicSessionId`, `courseId`, `subjectId`, `chapterNumber`, `chapterTitle`, `topic`, `category`, `materialType` (`file` | `external_link` | `video_link`), `fileId` (`ref: 'File'`), `externalUrl`, `audienceType` (`institute` | `academic_session` | `course` | `subject` | `batches` | `students`), `batchIds[]`, `studentIds[]`, `parentVisible` (default `false`), `tags[]`, `language` (`en` | `hi` | `other`), `difficultyLevel` (`beginner` | `intermediate` | `advanced` | `all`), `status` (`draft` | `scheduled` | `published` | `archived` | `deleted`), `scheduledAt`, `publishedAt`, `archivedAt`, `archivedBy`, `deletedAt`, `deletedBy`, `clientRequestId`, `createdBy` (immutable), `updatedBy`, `metadata`.
- **Configurable Categories (`Institute.settings.studyMaterialCategories`):**
  Defaults: `Class Notes`, `Chapter Notes`, `PDF Notes`, `Worksheets`, `Assignments Reference`, `Practice Questions`, `Previous Year Papers`, `Important Questions`, `Presentations`, `Diagrams`, `Reference Books`, `Video Resources`, `External Resources`, `Other`.
  Institute Admins may configure this list via `PATCH /api/study-materials/categories` (or institute settings).
- **Indexes:**
  - `idx_mat_inst_status_pub` (`{ instituteId: 1, status: 1, publishedAt: -1, createdAt: -1 }`)
  - `idx_mat_inst_subject` (`{ instituteId: 1, subjectId: 1, status: 1, chapterNumber: 1 }`)
  - `idx_mat_inst_batch` (`{ instituteId: 1, batchIds: 1, status: 1, publishedAt: -1 }`)
  - `idx_mat_inst_session` (`{ instituteId: 1, academicSessionId: 1, status: 1 }`)
  - `idx_mat_inst_category` (`{ instituteId: 1, category: 1, status: 1 }`)
  - `idx_mat_creator` (`{ instituteId: 1, createdBy: 1, createdAt: -1 }`)
  - `idx_mat_scheduled` (`{ status: 1, scheduledAt: 1 }`)
  - `idx_mat_idempotency` (unique partial on `{ instituteId: 1, createdBy: 1, clientRequestId: 1 }`)

---

## 3. Permissions, Audience Resolution & Lifecycle

### RBAC (`permissions.js` -> `STUDY_MATERIAL`)
- `study_material.create`: `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`
- `study_material.read`: `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`, `PARENT` (scoped!)
- `study_material.update`: `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR` (own / assigned scope)
- `study_material.publish`: `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR` (own / assigned scope)
- `study_material.archive`: `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR` (own / assigned scope)
- `study_material.delete`: `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR` (own draft/created items; permanent / admin cleanup scoped)
- `study_material.manage_categories`: `INSTITUTE_ADMIN`
- `SUPER_ADMIN`: holds zero `STUDY_MATERIAL` permissions.

### Actor & Audience Rules (`studyMaterialAccess.service.js`)
- **`INSTITUTE_ADMIN`:** Full institute oversight across statuses (except hard-purged).
- **`BRANCH_ADMIN`:** Scoped to `access.branchGrants`; can manage materials in granted branches or linked batches of granted branches, and read institute-wide published/branch materials.
- **`TUTOR`:** May create/manage only within assigned `TutorBranchAssignment` branches and assigned `Batch` rosters (`batch.tutors`). Cannot publish into unassigned batches or edit other teachers' private materials.
- **`STUDENT`:** Sees ONLY `status === 'published'` (never `draft`, `scheduled`, `archived`, `deleted`) where audience matches:
  - `institute`: active student in institute
  - `academic_session` / `course` / `subject`: student's active branch / institute scope (when enrolled)
  - `batches`: active student currently in `batch.students` intersecting `material.batchIds`
  - `students`: `student._id` explicitly listed in `material.studentIds`
- **`PARENT`:** Strictly read-only, sees ONLY `status === 'published'` AND `parentVisible === true` where audience matches at least one active linked child (`StudentGuardian` active + non-archived `Student` + enrolled `Batch`es). Never accesses unpublished or `parentVisible === false` materials.

### Publication Lifecycle & Idempotent Scheduler (`studyMaterialScheduler.js`)
- Mirrors `announcementScheduler.js`: atomic `findOneAndUpdate({ status: 'scheduled', deletedAt: null, scheduledAt: { $lte: now } }, { $set: { status: 'published', publishedAt: candidate.scheduledAt || now } })`.
- Throttled per-institute lazy sweep (`ensureFreshStudyMaterials(instituteId)`) on read APIs plus periodic server interval (`startStudyMaterialScheduler`) stopped on SIGTERM/SIGINT.

---

## 4. Module 21 Storage & External URL Security

- **File-Backed Materials (`materialType === 'file'`):**
  - Linked `fileId` must exist in the same `instituteId`, `status === 'active'`, `category === 'study_material'` (or authorized existing `assignment`/`general_document` uploaded by caller? Enforce `category === 'study_material'`).
  - Access endpoint (`GET /api/study-materials/:id/access`) verifies StudyMaterial audience/status FIRST, then delegates to `fileStorageService.issueFileAccessUrl` / `getFileForDelivery` (signed Cloudinary URL or private MongoDB binary stream).
  - `fileAccess.service.js` checks active published `StudyMaterial` for `resourceTypeRef: 'StudyMaterial'` so direct `/api/files/:id/*` calls respect StudyMaterial draft/scheduled/archived/audience rules.
  - `fileStorage.service.js` `assertNoActiveResourceReference` blocks deleting a `File` referenced by a non-deleted/non-archived `StudyMaterial`.
- **External & Video Links (`materialType: 'external_link' | 'video_link'`):**
  - Strictly validates `http:` / `https:` URLs only; rejects `javascript:`, `data:`, `vbscript:`, `file:`, malformed URLs, or credentials embedded in URL (`username:password@`). Normalizes trimmed URL safely.

---

## 5. REST API Endpoints (`/api/study-materials`, `noStore` Enforced)

| Method & Route | Purpose |
|---|---|
| `GET /api/study-materials/meta` | Configurable categories, material types, difficulty levels, languages, academic dropdown options scoped to caller |
| `PATCH /api/study-materials/categories` | Admin endpoint to update `Institute.settings.studyMaterialCategories` |
| `GET /api/study-materials/my-library` | Student / Parent published, audience-resolved library with search/filter/sort/pagination |
| `GET /api/study-materials/my-uploads` | Teacher dashboard listing own materials across statuses |
| `GET /api/study-materials/subjects/:subjectId` | Published / authorized materials for a subject |
| `GET /api/study-materials/batches/:batchId` | Published / authorized materials targeting a batch |
| `POST /api/study-materials` | Create study material (draft, scheduled, or immediate publish) |
| `GET /api/study-materials` | Paginated management/library listing with multi-criteria filters |
| `GET /api/study-materials/:id` | Detailed material metadata + populated academic labels + safe caller capabilities |
| `PATCH /api/study-materials/:id` | Update metadata, audience, resource, or schedule |
| `DELETE /api/study-materials/:id` | Soft delete (`status: 'deleted'`) |
| `POST /api/study-materials/:id/publish` | Transition draft/scheduled/archived -> published |
| `POST /api/study-materials/:id/unpublish` | Transition published/scheduled -> draft |
| `POST /api/study-materials/:id/archive` | Transition -> archived |
| `POST /api/study-materials/:id/restore` | Restore deleted/archived material -> draft (safe default requiring explicit re-publish) |
| `GET /api/study-materials/:id/access` | Authorized delivery token / signed URL (or normalized externalUrl payload) |
