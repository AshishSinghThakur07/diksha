# Module 27 — MCQ Engine: Architecture & Design

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-26-audit.md`](../../audits/module-01-to-26-audit.md) (**PASS**)  
**Stack:** Strict MERN (`Node.js` / `Express 4` / `Mongoose 8` / `Zod` / `React 18` / `Vite` / `Zustand` / `TanStack Query` / `Tailwind CSS`, `.js` / `.jsx` only)

---

## 1. Domain Role & Boundary

Module 27 builds the reusable **Multiple Choice Question (MCQ) Engine** directly on top of Module 26 `Question` and `QuestionVersion` contracts (`single_choice`, `multiple_choice`, `true_false`), providing deterministic delivery, validation, navigation/state management, and server-side objective evaluation for:
- Staff interactive MCQ previews & sandbox testing inside Module 26 (`POST /api/mcq-engine/*`)
- Downstream consumption by **Module 29** (Assessment Builder), **Module 30** (Assessment Attempt System), **Module 31** (Evaluation Engine), and **Module 32** (Quiz System).

Module 27 deliberately does **NOT** duplicate the Question Bank and does **NOT** implement timed assessments, student attempt lifecycles, or gradebooks (reserved for Modules 29–33).

---

## 2. Backend Architecture (`server/src/services/mcq/`)

1. **`mcqContracts.js`:**
   - Canonical frozen enums (`MCQ_QUESTION_TYPES`, `MCQ_RESPONSE_STATUSES`, `PARTIAL_MARKING_MODES`, `MCQ_POLICY_DEFAULTS`).
   - Zod schemas validating objective question snapshots (`createMcqQuestionSnapshot`), evaluation policies, and candidate response selections.
   - Precision rounding helper (`roundMarks`) using half-away-from-zero decimal rounding to 2 places.
2. **`mcqRandomization.service.js`:**
   - Deterministic seeded PRNG (`hashSeedToInt` + Fisher–Yates shuffle via SHA-256 seed) so question order and option order remain stable on resume/reload per student attempt without trusting client order.
   - Builds **student-safe delivery payloads** (`buildDeliveryQuestion`) that explicitly strip `answerKey`, `explanation`, and internal fields while tagging display indices (`A`, `B`, `C`, ...) cleanly onto shuffled options.
3. **`mcqValidation.service.js`:**
   - Validates student responses strictly against trusted question snapshots:
     - Rejects non-MCQ types and missing option objects.
     - Rejects unknown/forged `optionId`s.
     - Rejects duplicate selections (`Set` cardinality check).
     - Enforces cardinality: max 1 selection for `single_choice` and `true_false`; 1..N distinct valid selections for `multiple_choice`; empty array `[]` allowed for explicit unanswer/clear.
4. **`answerSelection.service.js`:**
   - Pure state-machine transitions for attempt/simulator response state (`not_visited`, `unanswered`, `answered`, `marked_for_review`, `answered_and_marked`), clear-response, mark-for-review toggle, and palette summary statistics.
5. **`objectiveEvaluation.service.js`:**
   - Authoritative server-side scoring engine reading **only** immutable question snapshot marks & server-side `answerKey`:
     - **Single Choice & True/False:** exact option match -> `+marks`; empty -> `0` (or optional negative mark if `penalizeUnanswered`); wrong -> `-negativeMarks`.
     - **Multiple Choice:**
       - `all_or_nothing`: full marks iff selected set equals correct set; wrong -> `-negativeMarks`.
       - `partial_proportional`: if zero wrong options selected, awards `roundMarks((selectedCorrectCount / totalCorrectCount) * marks, 2)`; if any wrong option selected -> `-negativeMarks` (unless `partialWrongPenaltyMode === 'zero'`).
       - `partial_net`: awards `+marks / totalCorrectCount` per correct option and subtracts `negativeMarks / wrongCount` (or flat per-wrong deduction) clamped at `-negativeMarks` floor.
   - Ignores any client-sent `marks`, `score`, `isCorrect`, or `answerKey`.
6. **Sandbox API (`server/src/routes/mcqEngine.routes.js` mounted at `/api/mcq-engine`):**
   - Authenticated staff (`PERMISSIONS.QUESTION_READ`):
     - `GET /policies` — Return supported marking & evaluation policy presets and defaults.
     - `POST /delivery-preview` — Build randomized, answer-key-stripped MCQ delivery payload from tenant-scoped `Question` IDs.
     - `POST /validate-response` — Server-side validation check of an MCQ selection against a question snapshot.
     - `POST /evaluate-preview` — Server-side scoring of responses against trusted server `Question` / `QuestionVersion` records (strictly denies students/parents/super_admin with `403`, isolates tenants `404`).

---

## 3. Frontend Architecture (`client/src/components/mcq/`, `client/src/stores/`, `client/src/utils/`)

- **`client/src/utils/mcqSelectionEngine.js`:** Pure UI state-derivation helpers (`deriveQuestionResponseStatus`, palette status styling, summary counts, accessible option labels).
- **`client/src/stores/useMcqSessionStore.js`:** Zustand store driving multi-question MCQ navigation, current index, selection updates, clear response, toggle flag-for-review, and visited tracking.
- **Reusable Question & Navigation Components (`client/src/components/mcq/`):**
  - `SingleChoiceQuestion.jsx` — Accessible ARIA `radiogroup` with keyboard arrow / number shortcut navigation & clear option highlight.
  - `MultipleChoiceQuestion.jsx` — Accessible checkbox group respecting option IDs with partial-marking indicator & clear count feedback.
  - `TrueFalseQuestion.jsx` — Responsive two-card segmented radio selector (`True` / `False`).
  - `MCQQuestionRenderer.jsx` — Unified dispatcher rendering the appropriate MCQ component + stem + attachments + per-question clear/flag actions.
  - `QuestionNavigation.jsx` — Desktop sticky sidebar + tablet/mobile bottom/collapsible question palette (`not_visited`, `unanswered`, `answered`, `marked_for_review`, `answered_and_marked`), Previous / Next / Save & Next controls, legend, and full keyboard support.
- **`client/src/services/mcqEngineService.js`:** Axios client for `/api/mcq-engine/*`.

---

## 4. Planned 10 Sprints

1. Audit Modules 01–26 & design MCQ Engine architecture (`module-01-to-26-audit.md`, `module-27/ARCHITECTURE.md`)
2. Objective question & answer contracts (`mcqContracts.js` + unit tests)
3. Single-choice rendering & validation (`mcqValidation.service.js`, `SingleChoiceQuestion.jsx`)
4. Multiple-choice rendering & validation (`MultipleChoiceQuestion.jsx` + multi-select validation)
5. True/false rendering & validation (`TrueFalseQuestion.jsx`, `MCQQuestionRenderer.jsx`)
6. Question navigation & response-state components (`answerSelection.service.js`, `mcqSelectionEngine.js`, `useMcqSessionStore.js`, `QuestionNavigation.jsx`)
7. Objective evaluation & marking policies (`mcqRandomization.service.js`, `objectiveEvaluation.service.js` + comprehensive matrix unit tests)
8. Integrate MCQ engine with Module 26 Question Bank (`mcqEngine.routes.js`, `mcqEngine.controller.js`, `mcqEngineService.js`, Interactive MCQ Simulator inside `QuestionPreviewModal` / `QuestionBankPage`)
9. Security, accessibility & responsive hardening (`mcqEngine.security.test.js`, keyboard/ARIA invariants)
10. End-to-end integration tests, hardening & documentation (`mcqEngine.integration.test.js`, `module-27/README.md`)
