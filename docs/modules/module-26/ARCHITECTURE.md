# Module 26 — Question Bank Management System: Architecture & Design

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-25-audit.md`](../../audits/module-01-to-25-audit.md) (**PASS**)  
**Stack:** Strict MERN (Express 4 + Mongoose 8 + Zod + Module 21 Files + React 18 + Vite 5 + React Hook Form + Zod + TanStack Query + Tailwind CSS, `.js` / `.jsx` only)

---

## 1. Domain Purpose & Scope

Module 26 provides DIKSHA's centralized, multi-tenant **Question Bank Management System** for institutes, branch administrators, and tutors, establishing the reusable data and API foundation consumed by:
- **Module 27** (MCQ Engine)
- **Module 28** (Advanced Question Types)
- **Module 29** (Assessment Builder) & **Module 32** (Quiz System)

Students and parents have **zero** access to question banks or answer keys.

---

## 2. Database Models & Indexes (`tenantScope`)

1. **`Question` (`questions`):**
   - **Tenant & Academic Scope:** `instituteId` (immutable), `branchId` (optional), `academicSessionId`, `courseId`, `subjectId`, `chapterNumber` (1–999), `chapterTitle`, `topic`, `learningOutcome`.
   - **Core Content:**
     - `questionType`: `'single_choice' | 'multiple_choice' | 'true_false' | 'fill_blank' | 'short_answer' | 'long_answer' | 'subjective'` (extensible registry ready for Module 28 `'matching' | 'ordering' | 'numerical' | 'passage' | 'image_based' | 'multi_part'`).
     - `evaluationMethod`: `'auto' | 'manual' | 'hybrid'`.
     - `questionText` (required, sanitized plain text), `options[]` (`{ optionId, text, attachmentFileId, order }`), `typeConfig` (validated structured metadata for extensibility).
     - `answerKey` (`select: false` at Mongoose layer, stripped in unauthorized serializers):
       - `correctOptionIds[]` (single/multiple/true_false)
       - `acceptedAnswers[]`, `caseSensitive`, `trimWhitespace` (fill_blank / short_answer)
       - `sampleAnswer`, `rubric` (short/long/subjective)
       - `typeAnswerSchema` (extensible validated sub-schema for Module 28)
     - `explanation` (`select: false` or omitted unless authorized manager), `difficulty` (`'easy' | 'medium' | 'hard'`), `marks` (> 0), `negativeMarks` (>= 0), `partialMarkingAllowed` (Boolean).
     - `tags[]` (max 15 normalized lowercase), `attachmentFileIds[]` (Module 21 `File` refs), `duplicateSignature` (SHA-256 of normalized subject + type + prompt + options).
     - **Lifecycle & Versioning:** `status` (`'draft' | 'published' | 'archived'`), `version` (integer >= 1), `usageCount` (integer >= 0 — incremented when referenced in assessments/quizzes), `archivedAt`, `archivedBy`, `createdBy`, `updatedBy`, `clientRequestId`.
   - **Indexes:**
     - `{ instituteId: 1, status: 1, createdAt: -1 }`
     - `{ instituteId: 1, subjectId: 1, difficulty: 1, questionType: 1, status: 1 }`
     - `{ instituteId: 1, courseId: 1, chapterNumber: 1, status: 1 }`
     - `{ instituteId: 1, createdBy: 1, status: 1, createdAt: -1 }`
     - `{ instituteId: 1, duplicateSignature: 1, status: 1 }`
     - `{ instituteId: 1, tags: 1, status: 1 }`
     - Text index `{ questionText: 'text', topic: 'text', chapterTitle: 'text', tags: 'text' }` (with tenant filter in queries)
     - Partial unique idempotency index `{ instituteId: 1, createdBy: 1, clientRequestId: 1 }`

2. **`QuestionVersion` (`question_versions`):**
   - Immutable historical snapshots: `instituteId`, `questionId`, `version`, `snapshot` (full content, options, answerKey, marks, academic mapping, attachments), `changeType` (`'created' | 'updated' | 'restored' | 'archived'`), `changeNote`, `changedBy`, `createdAt`.
   - Unique index `{ instituteId: 1, questionId: 1, version: 1 }`.
   - Preserves historical question integrity even if the live question is updated after assessment usage.

3. **`QuestionBank` (`question_banks`):**
   - Reusable named collections: `instituteId`, `branchId`, `name`, `description`, `academicSessionId`, `courseId`, `subjectId`, `ownerId`, `visibility` (`'private' | 'department' | 'institute'`), `questionCount`, `status` (`'active' | 'archived'`), `archivedAt`, `archivedBy`, `createdBy`, `updatedBy`, `clientRequestId`.

4. **`QuestionBankItem` (`question_bank_items`):**
   - Scalable M:N join linking `Question` across multiple `QuestionBank`s without duplication: `instituteId`, `questionBankId`, `questionId`, `order`, `addedBy`, `addedAt`.
   - Unique index `{ instituteId: 1, questionBankId: 1, questionId: 1 }`.

---

## 3. Permissions & Role Matrix (`permissions.js`)

| Role | Question Permissions | Question Bank Permissions | Answer Keys |
|---|---|---|---|
| **INSTITUTE_ADMIN** | create, read, update, archive, import, export | create, read, update, archive, manage_items | Full institute access |
| **BRANCH_ADMIN** | create, read, update, archive, import, export | create, read, update, archive, manage_items | Scoped to granted branches & institute-level items |
| **TUTOR** | create, read, update, archive, import, export | create, read, update, archive, manage_items | Own questions/banks + visible department/institute banks (read-only for others' items) |
| **STUDENT / PARENT** | None (`403`) | None (`403`) | Strictly denied (`403`) |
| **SUPER_ADMIN** | None on tenant private questions (`403`) | None on tenant private banks (`403`) | Strictly denied (`403`) |

---

## 4. API Surface

### `/api/questions`
- `GET /meta` — Metadata (subjects, courses, sessions, branches, question types, difficulty levels, statuses)
- `GET /summary` — Aggregate question counts by type, difficulty, subject, and status
- `POST /check-duplicate` — Check normalized duplicate signature against existing institute questions
- `POST /import` — Validated bulk JSON import (`1mb` JSON limit on this route, max 200 items)
- `POST /import-file` — Validated bulk `.json` / `.csv` multipart upload import
- `GET /export` — Authorized bulk export (`format=json|csv`) with CSV formula-injection neutralization
- `POST /` — Create question + initial `QuestionVersion` v1
- `GET /` — Search, filter, sort, and paginate questions
- `GET /:id` — Get question details (with `answerKey` only for authorized question managers)
- `GET /:id/preview` — Safe preview DTO (optionally strips answer key when `includeAnswerKey=false`)
- `PATCH /:id` — Update question (optimistic concurrency `expectedUpdatedAt`, creates new `QuestionVersion`)
- `POST /:id/archive` — Archive question
- `POST /:id/restore` — Restore archived question to `draft`
- `GET /:id/versions` — List immutable version history
- `GET /:id/versions/:version` — Inspect specific historical version snapshot
- `POST /:id/versions/:version/restore` — Restore a historical snapshot as a **new** forward version

### `/api/question-banks`
- `POST /` — Create question bank collection
- `GET /` — List accessible collections with filters & pagination
- `GET /:id` — Get collection details + paginated items
- `PATCH /:id` — Update collection metadata/visibility
- `POST /:id/archive` — Archive collection
- `POST /:id/restore` — Restore collection
- `POST /:id/questions` — Add question IDs to collection (validating tenant + permissions)
- `DELETE /:id/questions/:questionId` — Remove question from collection (does not delete underlying `Question`)
- `PATCH /:id/questions/reorder` — Reorder questions inside collection

---

## 5. Module 21 Attachment Security

- Extend `File.js` with category `'question_bank'` and `RESOURCE_TYPE_REFS` `'Question'`.
- `fileAccess.service.js` restricts `'question_bank'` files strictly to authorized staff (`INSTITUTE_ADMIN`, granted `BRANCH_ADMIN`, and `TUTOR` who uploaded or can read the linked question); `STUDENT`, `PARENT`, and `SUPER_ADMIN` are denied.
- `fileStorage.service.js` blocks deletion of files referenced by active (`draft`/`published`) questions.
