# Module 29 — Assessment Builder & Examination Configuration: Architecture & Design

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-28-audit.md`](../../audits/module-01-to-28-audit.md) (**PASS**)  
**Stack:** Strict MERN (`.js` / `.jsx` only — Mongoose 8, Express 4, Zod, React 18, Vite 5, TanStack Query, React Hook Form, Tailwind CSS)

---

## 1. Objective & Design Boundary

Module 29 provides the administrative and faculty **Assessment Builder** to configure examinations, practice tests, unit tests, and mock exams built cleanly atop Modules 26–28 Question Bank & Engine, Modules 11–15 Academic/Batch/Student/Parent relationships, and Module 25 Notifications.

> **Module Boundary:** Module 29 **does not** execute student test attempts or store student submissions — that runtime belongs intentionally to **Module 30 (Assessment Attempt System)** and **Module 31 (Evaluation Engine)**.

---

## 2. Data Models

### 2.1 `Assessment` (`server/src/models/Assessment.js`)
- **Tenant & Academic Scope:** `instituteId` (immutable, `tenantScope`), `branchId`, `academicSessionId`, `courseId`, `subjectId`, `chapterNumbers[]`, `topics[]`, `batchIds[]`, `visibility` (`batch_restricted`, `branch_wide`, `institute_wide`).
- **Identity & Category:** `assessmentType` (`practice_test`, `class_test`, `unit_test`, `mock_exam`, `scheduled_exam`, `online_assessment`), `title`, `description`, `instructions`, `assessmentVersion` (positive integer `>= 1`), `parentAssessmentId` (points to prior revision when versioning published exams).
- **Marking & Question Summary (Recomputed Server-Side):** `questionCount`, `totalMarks`, `passingMarks`, `negativeMarkingPolicy` (`use_question_default`, `disabled`, `custom_ratio`), `customNegativeRatio` (`0..1`).
- **Timing & Availability Schedule:** `durationMinutes`, `startsAt`, `endsAt`, `scheduledPublishAt`, `lateStartGraceMinutes`, `publishedAt`, `closedAt`, `archivedAt`.
- **Attempt, Delivery & Result Policies:** `maxAttempts`, `shuffleQuestions`, `shuffleOptions`, `navigationPolicy` (`free`, `sequential`), `reviewPolicy` (`allow_review_before_submit`, `lock_reviewed`), `resultReleasePolicy` (`immediate`, `after_close`, `manual`), `submissionPolicy` (`strict_auto_submit`, `grace_buffer`), `seedSalt`.
- **Reproducible Random Sampling Blueprint:** `blueprint`: `{ selectionMode: 'manual' | 'random_pool' | 'mixed', seed, poolRules: [{ subjectId, questionBankId, difficulty, questionType, requestedCount }], sampledAt }`.
- **Lifecycle & Snapshot Protection:** `status` (`draft`, `scheduled`, `published`, `active`, `closed`, `archived`), `attemptCount` (updated later by Module 30), `snapshotLocked` (true once published/active/closed), `clientRequestId` (scoped unique idempotency key).

### 2.2 `AssessmentQuestion` (`server/src/models/AssessmentQuestion.js`)
Scalable association & **immutable frozen snapshot** collection keyed by `(instituteId, assessmentId, questionId)`:
- `instituteId`, `assessmentId`, `assessmentVersion`, `questionId`, `questionVersion`, `order`, `sectionTitle`, `marks`, `negativeMarks`, `partialMarkingAllowed`, `questionType`, `evaluationMethod`, `isRequired`.
- **`questionSnapshot`:** frozen copy of stem, `options[]`, delivery-safe `typeConfig` (excluding secret keys), `attachmentFileIds[]`, `difficulty`, `topic`, `chapterNumber`, `selectionOrigin` (`manual` | `random_pool`).
- **`snapshotAnswerKey`** (`select: false`!) and **`snapshotExplanation`** (`select: false`!): frozen answer key copied at snapshot time so subsequent edits or archiving in Module 26 Question Bank **never** corrupt live or historical examinations.

---

## 3. Immutable Snapshot, Versioning & Seeded Random Selection

1. **Snapshot Refresh While `draft`:** While `status === 'draft'` and `!snapshotLocked`, adding/updating/reordering questions freezes the current `Question` + latest version snapshot; `totalMarks` and `questionCount` are recomputed authoritatively server-side.
2. **Publishing Gate:** Publishing requires `questionCount >= 1`, `totalMarks > 0`, valid `passingMarks <= totalMarks`, valid `batchIds` (for `batch_restricted`), and valid schedule window (`endsAt > startsAt`). Sets `snapshotLocked = true`.
3. **Mutation Guard on Published/Active/Closed Assessments:** Structural question additions/removals/mark changes are blocked (`409` `SNAPSHOT_IMMUTABLE`). Staff can either unpublish back to `draft` ONLY if `attemptCount === 0` OR invoke `POST /api/assessments/:id/revision` to fork an editable new `draft` revision (`assessmentVersion + 1`, `parentAssessmentId`).
4. **Reproducible Seeded Sampling:** Using deterministic Mulberry32 PRNG seeded by `sha256(seed)` sorted canonically by `_id`, controlled pool selection records the exact seed, filter rules, and selected question IDs in `blueprint` so any audit can reproduce the draw.

---

## 4. Security, RBAC & Integration

- **New Permissions (`server/src/authorization/permissions.js`):**
  `assessment.create`, `assessment.read`, `assessment.update`, `assessment.publish`, `assessment.close`, `assessment.archive`.
  - `INSTITUTE_ADMIN`: all 6 (institute scope)
  - `BRANCH_ADMIN`: all 6 (branch-grant scope)
  - `TUTOR`: all 6 (strictly scoped to own created assessments + assigned `batchIds` and permitted questions)
  - `STUDENT` / `PARENT`: `assessment.read` only (limited to `published`/`active`/`closed` assessments assigned to their batch/children — zero drafts, zero archived, zero `snapshotAnswerKey`)
  - `SUPER_ADMIN`: **none** (forbidden from browsing institute academic exams)
- **Module 25 Notifications:** `assessmentHooks.service.js` emits non-blocking `published` and `scheduled` domain events consumed by `notificationDispatcher.service.js` (`category: 'assessment'`).
- **Parent Portal Compatibility:** Keep `parentPortal.service.js` `assessments: { available: false, status: 'coming_soon' }` until Module 33 Result Management completes full parent assessment reporting.

---

## 5. Planned 10 Sprints

1. Audit Modules 01–28 & define Module 29 architecture (`module-01-to-28-audit.md`, `module-29/ARCHITECTURE.md`)
2. Create `Assessment` and `AssessmentQuestion` models, indexes, immutable snapshot & RBAC permissions (`permissions.js`, `assessment.model.test.js`)
3. Implement Zod validators (`assessment.validator.js`), access guards (`assessmentAccess.service.js`), and Assessment CRUD endpoints (`/api/assessments`)
4. Implement academic scope & batch assignment authorization & tests (`assessment.crud.test.js`)
5. Implement manual question selection & reproducible seeded random pool sampling + immutable snapshot freezing (`assessment.questions.test.js`)
6. Implement marks/negative marking/passing marks/duration configuration validation, server total recomputation & `/revision` cloning
7. Implement scheduling windows, status transitions (`draft`/`scheduled`/`published`/`active`/`closed`/`archived`), lazy `assessmentScheduler.js`, & key-stripped preview (`assessment.lifecycle.test.js`)
8. Build Frontend Assessment Dashboard, Builder Wizard, Question Picker, Configuration Panel, Preview & `/dashboard/assessments` route
9. Integrate Module 25 notifications (`assessmentHooks.service.js`, `Notification.js`) & enforce tenant/RBAC/snapshot security hardening (`assessment.security.test.js`)
10. Complete end-to-end integration tests (`assessment.integration.test.js`) & documentation (`docs/modules/module-29/README.md`)
