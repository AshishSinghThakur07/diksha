# Module 29 — Assessment Builder & Examination Configuration

## 1. Overview
Module 29 delivers DIKSHA's institute-isolated **Assessment Builder**, empowering administrators and teachers to assemble practice tests, class tests, unit tests, mock exams, scheduled examinations, and online assessments from **Modules 26–28** Question Banks with immutable frozen snapshots, reproducible seeded sampling, configurable marking/navigation/review/release policies, scheduling windows, and Module 25 notifications.

- **Prerequisite Audit:** [`docs/audits/module-01-to-28-audit.md`](../../audits/module-01-to-28-audit.md) (**PASS**)
- **RBAC Domain:** `ASSESSMENT_*` permissions in [`server/src/authorization/permissions.js`](../../../server/src/authorization/permissions.js)

---

## 2. Models & Immutable Snapshot Strategy

1. **`Assessment` (`server/src/models/Assessment.js`):**
   - Stores tenant/academic scope (`instituteId`, `branchId`, `academicSessionId`, `courseId`, `subjectId`, `chapterNumbers[]`, `topics[]`, `batchIds[]`, `visibility`).
   - Enforces invariants in `pre('validate')`: `passingMarks <= totalMarks` (when `totalMarks > 0`), `endsAt > startsAt`, `scheduledPublishAt < endsAt`, deduplicated arrays, and `tenantScope` query isolation.
   - Reproducibly records random pool sampling metadata under `blueprint` (`selectionMode`, `seed`, `poolRules`, `sampledAt`).
   - Tracks lifecycle states: `draft`, `scheduled`, `published`, `active`, `closed`, `archived`, plus `snapshotLocked`, `assessmentVersion`, and `parentAssessmentId`.
2. **`AssessmentQuestion` (`server/src/models/AssessmentQuestion.js`):**
   - Scalable association + frozen snapshot collection keyed uniquely on `(instituteId, assessmentId, assessmentVersion, questionId)`.
   - Stores delivery-safe `questionSnapshot` (`questionText`, canonical `options[]`, `typeConfig`, `attachmentFileIds[]`, hydrated `attachments[]`) alongside protected **`snapshotAnswerKey` (`select: false`)** and **`snapshotExplanation` (`select: false`)**.
   - Ensures Question Bank edits in Module 26 never alter published/live exams, while `/api/assessments/:id/revision` forks a clean new editable `draft` revision (`assessmentVersion + 1`).

---

## 3. Backend APIs (`/api/assessments`)
Mounted in `server/src/app.js` via `server/src/routes/assessment.routes.js`:

- `GET /api/assessments/meta` — Role-scoped academic catalogs & batches (`ASSESSMENT_READ`)
- `GET /api/assessments/summary` — Role-scoped dashboard status/type aggregates (`ASSESSMENT_READ`)
- `POST /api/assessments` — Idempotent draft creation (`ASSESSMENT_CREATE`)
- `GET /api/assessments` — Paginated, filtered list (`search`, `assessmentType`, `status`, `subjectId`, `courseId`, `batchId`, `chapterNumber`, `topic`)
- `GET /api/assessments/:id` — Detailed assessment + frozen snapshot questions (`snapshotAnswerKey` stripped unless authorized staff explicitly requests `includeAnswerKey=true`)
- `PATCH /api/assessments/:id` — Draft configuration & metadata update with optimistic concurrency (`expectedUpdatedAt`) and negative-marking resync (`ASSESSMENT_UPDATE`)
- `POST /api/assessments/:id/questions` — Freeze manual question selections (`ASSESSMENT_UPDATE`)
- `PATCH /api/assessments/:id/questions/reorder` — Update canonical question order (`ASSESSMENT_UPDATE`)
- `PATCH /api/assessments/:id/questions/:questionId` — Adjust item marks/negative/section (`ASSESSMENT_UPDATE`)
- `DELETE /api/assessments/:id/questions/:questionId` — Remove item while renumbering remaining order (`ASSESSMENT_UPDATE`)
- `POST /api/assessments/:id/sample-pool` — Deterministic Mulberry32/SHA-256 seeded pool draw (`ASSESSMENT_UPDATE`)
- `POST /api/assessments/:id/validate-config` — Server configuration & marks consistency audit (`ASSESSMENT_READ`)
- `POST /api/assessments/:id/revision` — Clone published/closed assessment into fresh editable draft revision (`ASSESSMENT_CREATE`)
- `POST /api/assessments/:id/publish` — Validate configuration, lock snapshot, publish/schedule, emit notification hook (`ASSESSMENT_PUBLISH`)
- `POST /api/assessments/:id/unpublish` — Revert to `draft` ONLY if `attemptCount === 0` (`ASSESSMENT_PUBLISH`)
- `POST /api/assessments/:id/close` — Transition `published`/`active` -> `closed` (`ASSESSMENT_CLOSE`)
- `POST /api/assessments/:id/archive` — Archive assessment (`ASSESSMENT_ARCHIVE`)
- `GET /api/assessments/:id/preview` — Delivery-formatted paper preview via `sanitizeQuestionForDelivery` (answer keys stripped for unauthorized callers) (`ASSESSMENT_READ`)

---

## 4. Integrations & Frontend UI
- **Scheduler (`server/src/jobs/assessmentScheduler.js`):** Lazy + interval reconciler automating `scheduled` -> `published`/`active` -> `closed`.
- **Module 25 Notifications:** `assessmentHooks.service.js` + `notificationDispatcher.service.js` emit `category: 'assessment'` alerts to enrolled students and linked parents on publication.
- **Module 15 Parent Portal:** Intentionally retains `assessments: { available: false, status: 'coming_soon' }` until Module 33 Result Management completes full parent assessment reporting.
- **Frontend (`client/src/pages/assessments/AssessmentsPage.jsx`, `client/src/components/assessments/`):** `/dashboard/assessments` route wired into `App.jsx` and `implementedRoutes.js`, including 4-step `AssessmentBuilderModal`, `AssessmentQuestionPickerModal` (manual + seeded pool), `AssessmentDetailsModal`, and `AssessmentPreviewModal` rendering all 14 question types via `UnifiedQuestionRenderer`.
