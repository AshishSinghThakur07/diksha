# Module 26 — Question Bank Management System

## Overview

Centralized, multi-tenant Question Bank and reusable Collection manager for authorized institute administrators (`INSTITUTE_ADMIN`, scoped `BRANCH_ADMIN`) and instructors (`TUTOR`). Built strictly on DIKSHA's MERN stack (`.js` / `.jsx` only) with server-side RBAC, `tenantScope`, Zod strict validation, immutable `QuestionVersion` snapshots, Module 21 attachment protection, and formula-safe bulk import/export.

## Backend Components

- **Models:**
  - `server/src/models/Question.js` (`single_choice`, `multiple_choice`, `true_false`, `fill_blank`, `short_answer`, `long_answer`, `subjective`; `select: false` on `answerKey` & `explanation`)
  - `server/src/models/QuestionVersion.js` (immutable snapshot archive indexed per question/version)
  - `server/src/models/QuestionBank.js` (named collections with `private`, `department`, `institute` visibility)
  - `server/src/models/QuestionBankItem.js` (scalable M:N association enabling cross-collection reuse without duplicating questions)
- **Permissions (`server/src/authorization/permissions.js`):**
  - `question.{create,read,update,archive,import,export}`
  - `question_bank.{create,read,update,archive,manage_items}`
  - Granted strictly to `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, and `TUTOR`; denied (`403`) for `STUDENT`, `PARENT`, and `SUPER_ADMIN`.
- **Services & Routes:**
  - `server/src/services/questionBankAccess.service.js`
  - `server/src/services/question.service.js`
  - `server/src/services/questionBank.service.js`
  - `server/src/services/questionImportExport.service.js`
  - `server/src/routes/question.routes.js` mounted at `/api/questions` (with dedicated `1mb` JSON limit on `/api/questions/import` only)
  - `server/src/routes/questionBank.routes.js` mounted at `/api/question-banks`

## Frontend Components

- **Route:** `/dashboard/question-bank` (`client/src/pages/questionBank/QuestionBankPage.jsx`)
- **Services & Validation:** `client/src/services/questionBankService.js`, `client/src/utils/questionBankPresentation.js`
- **UI Components (`client/src/components/questionBank/`):**
  - `QuestionEditorModal.jsx` (React Hook Form + Zod, type switcher, live duplicate checker, Module 21 `FileUploadZone`)
  - `QuestionPreviewModal.jsx` (student simulation vs toggleable protected answer key & attachments preview)
  - `QuestionVersionHistoryModal.jsx` (version timeline, immutable snapshot inspector, forward version restore)
  - `BulkImportExportModal.jsx` (`.csv` / `.json` import with dry-run summary & template download, `.json` / `.csv` export)
  - `QuestionBankCollectionsPanel.jsx`, `QuestionBankFilters.jsx`, `QuestionList.jsx`

## Integrations

- **Module 21 (File Management):** `question_bank` file category, active-question deletion guard, and strict staff-only attachment access.
- **Modules 11 / 13 / 14 (Academic Mapping):** Validates tutor branch assignments, `CourseSubject` syllabus links, `AcademicSession` branch compatibility, and `Branch` status gates.
- **Modules 27–32 Compatibility:** Immutable `QuestionVersion` snapshots, `usageCount`, `typeConfig`, `partialMarkingAllowed`, and `evaluationMethod` prepare direct reuse for MCQ Engine (27), Advanced Question Types (28), Assessment Builder (29), Attempt/Evaluation (30–31), and Quiz System (32).
