# Module 24 — Assignment Management System: Architecture & Workflow

**Date:** 2026-11-27  
**Prerequisite Audit:** [`docs/audits/module-01-to-23-audit.md`](../../audits/module-01-to-23-audit.md) (**PASS**)  
**Stack:** Strict MERN (Express 4 + Mongoose 8 + Zod + Module 21 File/Cloudinary + React 18 + Vite 5 + React Hook Form + Zod + TanStack Query + Tailwind CSS, `.js` / `.jsx` only)

---

## 1. Assignment Lifecycle & Submission Workflow

- **Assignment Publication Statuses:** `draft` → `scheduled` → `published` → `closed` → `archived` → `deleted`.
- **Student Submission Statuses:** `pending` (virtual before submission) → `submitted` → `under_review` → `evaluated` / `resubmission_requested` (and `overdue` derived dynamically when `dueAt < now` and no submission exists).
- Teachers/Admins must only target batches and subjects in their authorized institute/branch/tutor assignments.
- Students must only view `published` / `closed` assignments matching their active `Batch.students` enrollment (or explicit `studentIds`), and submit strictly within `availableFrom`..`dueAt` (or past `dueAt` only when `allowLateSubmission: true` and `status === 'published'`), up to `maximumAttempts`.
- Concurrent duplicate submission attempts are prevented by a **unique compound index** `{ instituteId: 1, assignmentId: 1, studentId: 1, attemptNumber: 1 }` and idempotent partial unique `clientRequestId` index.
- Parents receive strictly read-only visibility across linked active `StudentGuardian` children without submission or evaluation rights.

---

## 2. Database Models & Indexes (`tenantScope`)

1. **`Assignment` (`assignments`):** `instituteId`, `branchId`, `academicSessionId`, `courseId`, `subjectId`, `chapterNumber`, `chapterTitle`, `topic`, `title`, `description`, `instructions`, `assignmentType`, `difficultyLevel`, `batchIds[]`, `studentIds[]`, `referenceFileIds[]`, `referenceMaterialIds[]`, `maximumMarks`, `passingMarks`, `availableFrom`, `dueAt`, `allowLateSubmission`, `allowResubmission`, `maximumAttempts`, `allowedSubmissionTypes[]`, `allowedFileTypes[]`, `maximumFileCount`, `maximumTextLength`, `status`, `scheduledAt`, `publishedAt`, `closedAt`, `archivedAt`, `deletedAt`, `clientRequestId`, `createdBy`, `updatedBy`.
2. **`AssignmentSubmission` (`assignment_submissions`):** `instituteId`, `assignmentId`, `studentId`, `submittedByUserId`, `batchId`, `attemptNumber`, `submissionType`, `textResponse`, `fileIds[]`, `submittedAt`, `isLate`, `status`, `marksAwarded`, `teacherFeedback`, `evaluatedAt`, `evaluatedBy`, `resubmissionRequested`, `resubmissionReason`, `previousSubmissionId`, `evaluationHistory[]`, `clientRequestId`.

---

## 3. Permissions, Module 21 & Module 25 Integration

- **RBAC (`permissions.js`):** `assignment.create`, `assignment.read`, `assignment.update`, `assignment.publish`, `assignment.close`, `assignment.archive`, `assignment.delete`, `assignment.submit`, `assignment.evaluate` (all write/evaluate/submit permissions added to `WRITE_PERMISSIONS` in `accessContext.js`).
- **Module 21:** All reference attachments & student submission files upload via `POST /api/files/upload` (`category: 'assignment'`) and bind `resourceTypeRef: 'Assignment' | 'AssignmentSubmission'`. `fileAccess.service.js` validates assignment/submission read authorization before issuing signed URLs or binary downloads.
- **Module 25 Hook Boundary:** `assignmentHooks.service.js` emits non-blocking domain events (`published`, `scheduled`, `submitted`, `evaluated`, `resubmission_requested`) ready for Module 25 subscription.
