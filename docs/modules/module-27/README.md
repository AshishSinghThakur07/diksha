# Module 27 — MCQ Engine (Multiple Choice Question Infrastructure)

## Overview

Module 27 implements DIKSHA's reusable, tamper-proof **Multiple Choice Question (MCQ) Engine** on top of Module 26 `Question` and `QuestionVersion` contracts without duplicating the Question Bank. It supplies deterministic randomization, server-side answer validation, multi-policy scoring, accessible UI rendering, and response-state tracking reused across **Modules 29–32**.

## Backend Architecture (`server/src/services/mcq/`)

- **`mcqContracts.js`**: Canonical enums (`MCQ_QUESTION_TYPES`, `MCQ_RESPONSE_STATUSES`, `PARTIAL_MARKING_MODES`, `UNANSWERED_POLICIES`), rounding helpers (`roundMarks`), Zod validation schemas, immutable `createMcqQuestionSnapshot`, and key-free `sanitizeMcqDeliveryQuestion`.
- **`mcqValidation.service.js`**: Server-side `MCQValidationService` rejecting duplicate option IDs, forged/unknown IDs, non-MCQ types, and single-choice/true-false cardinality violations while safely resolving randomized option aliases.
- **`mcqRandomization.service.js`**: Seeded SHA-256 + Mulberry32 Fisher–Yates shuffler for deterministic question/option ordering and `(seed, questionId, optionId)` masked alias generation.
- **`answerSelection.service.js`**: Server state-machine transitions (`not_visited`, `unanswered`, `answered`, `marked_for_review`, `answered_and_marked`), clear-response, flag toggling, and palette summary counts.
- **`objectiveEvaluation.service.js`**: Authoritative `ObjectiveEvaluationService` implementing `all_or_nothing`, `partial_proportional`, `partial_net`, negative marking, optional unanswered deductions, and decimal precision rounding. Never reads marks from candidate requests.
- **`mcqEngine.service.js` & `/api/mcq-engine`**: Staff sandbox endpoints (`GET /policies`, `POST /delivery-preview`, `POST /validate-response`, `POST /evaluate-preview`) protected by `noStore`, `protect`, `resolveAccess`, and `requirePermission(PERMISSIONS.QUESTION_READ)`.

## Frontend Architecture

- **Reusable Components (`client/src/components/mcq/`):**
  - `SingleChoiceQuestion.jsx` — Accessible ARIA `radiogroup` with keyboard navigation.
  - `MultipleChoiceQuestion.jsx` — Accessible ARIA `checkbox` group with partial marking feedback.
  - `TrueFalseQuestion.jsx` — Responsive two-card segmented radio selector.
  - `MCQQuestionRenderer.jsx` — Unified dispatcher with Module 21 attachment previews, mark-for-review, clear response, and optional post-evaluation explanation panel.
  - `QuestionNavigation.jsx` — Desktop rail + mobile collapsible question palette with arrow/Home/End keyboard controls and status legend.
  - `McqSimulatorModal.jsx` — Interactive staff preview/testing workspace wired directly into `QuestionBankPage.jsx`.
- **State & Client Helpers:** `client/src/stores/useMcqSessionStore.js`, `client/src/utils/mcqSelectionEngine.js`, `client/src/services/mcqEngineService.js`.
