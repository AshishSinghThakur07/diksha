# Module 28 — Advanced Question Types & Response Engine: Architecture & Design

**Date:** 2026-11-28  
**Prerequisite Audit:** [`docs/audits/module-01-to-27-audit.md`](../../audits/module-01-to-27-audit.md) (**PASS**)  
**Stack:** Strict MERN (`Node.js`, `Express 4`, `Mongoose 8`, `Zod`, `React 18`, `Vite 5`, `Zustand`, `TanStack Query`, `React Hook Form`, `Tailwind CSS`, `.js` / `.jsx` only)

---

## 1. Objective & Design Principles

Module 28 extends **Module 26** (`Question`, `QuestionVersion`) and **Module 27** (`MCQ Engine`) with a unified, strongly-typed polymorphic response, validation, rendering, and evaluation architecture covering all 13 supported question formats:
- **Existing MCQ formats (Module 27):** `single_choice`, `multiple_choice`, `true_false` (`auto`)
- **Advanced Text & Descriptive formats:** `fill_blank` (`auto`, single or multi-blank), `short_answer` (`hybrid`/`manual`), `long_answer` (`manual`), `subjective` (`manual`), `descriptive` (`manual`)
- **Structured Interactive Auto-Evaluated formats:** `matching` (`auto`, exact & partial pair scoring), `ordering` (`auto`, exact & partial positional scoring), `numerical` (`auto`, exact/tolerance or closed range comparison)
- **Composite Container formats:** `passage` (`auto`/`hybrid`/`manual` across reading comprehension sub-questions), `image_based` (`auto`/`manual` visual annotation diagram question), `multi_part` (`auto`/`hybrid`/`manual` multi-section problem)

> **Deterministic Policy:** Only deterministic algorithmic matching/numerical/pair/sequence comparisons execute automatically. No unsafe automated "semantic AI" grading is performed or claimed.

---

## 2. Structured Polymorphic Data Architecture (No Unrestricted Blobs)

All new fields live inside typed Mongoose subdocuments (`server/src/models/Question.js` & `QuestionVersion.js`) with explicit limits:
- `typeConfig` structured subdocuments (`select: true` where delivery-safe):
  - `blanks[]`: `[{ blankId, label }]`
  - `matching`: `{ leftItems: [{ itemId, text, attachmentFileId }], rightItems: [{ itemId, text, attachmentFileId }], shuffleRightDefault }`
  - `ordering`: `{ items: [{ itemId, text }], shuffleDefault }`
  - `numerical`: `{ unit, decimalPrecision, allowNegative, step }`
  - `passage`: `{ title, passageText, attachmentFileIds[] }`
  - `imageQuestion`: `{ interactionMode, altText, caption, hotspots: [{ hotspotId, label, xPercent, yPercent }] }`
  - `subQuestions[]`: typed array of nested sub-parts/sub-questions (`subId`, `label`, `questionType`, `questionText`, `options[]`, `blanks[]`, `numerical`, `minWordCount`, `maxWordCount`, `marks`, `negativeMarks`, `partialMarkingAllowed`)
- `answerKey` (`select: false` at Mongoose layer & stripped in unauthorized DTOs):
  - `correctOptionIds[]` (MCQ / choice sub-modes)
  - `acceptedAnswers[]`, `caseSensitive`, `trimWhitespace` (single `fill_blank` / `short_answer`)
  - `blankAnswers[]`: `[{ blankId, acceptedAnswers[], caseSensitive, trimWhitespace }]` (multi-blank `fill_blank`)
  - `matchingPairs[]`: `[{ leftId, rightId }]`
  - `correctOrderIds[]`: ordered `itemId` sequence
  - `numericalKey`: `{ comparisonMode: 'exact_tolerance' | 'range', exactValue, tolerance, minValue, maxValue }`
  - `subQuestionKeys[]`: `[{ subId, correctOptionIds, acceptedAnswers, caseSensitive, trimWhitespace, numericalKey, sampleAnswer, rubric }]`
  - `sampleAnswer`, `rubric`

---

## 3. Shared Response, Evaluation & Versioning Contracts

- **`RESPONSE_FORMAT_VERSION = 'diksha.response.v2'`**
- **`EVALUATION_POLICY_VERSION = 'diksha.eval.v2'`**
- **Normalized Response Envelope:**
  ```js
  {
    questionId,
    questionVersion,
    questionType,
    responseFormatVersion: 'diksha.response.v2',
    selectedOptionIds: [],   // choice modes
    textResponse: '',        // short_answer, long_answer, subjective, descriptive
    blankResponses: {},      // { [blankId]: string }
    matchingPairs: [],       // [{ leftId, rightId }]
    orderedIds: [],          // [itemId]
    numericalValue: null,    // number | string
    subResponses: {},        // { [subId]: { selectedOptionIds, textResponse, numericalValue, blankResponses } }
    attachmentFileIds: [],   // optional authorized uploaded files for descriptive/subjective
  }
  ```
- **Manual Evaluation History & Original Response Preservation:**
  Manual evaluation returns/updates an explicit evaluation record containing `{ evaluationStatus, evaluationPolicyVersion, marksConfiguration, rawResponse, autoAwardedMarks, finalAwardedMarks, manualReviewHistory[] }` so the original student submission is **never** overwritten during grading revisions.

---

## 4. Reusable Rendering Components (`client/src/components/questions/advanced/`)

- `FillBlankRenderer.jsx` (inline/multi-blank inputs with length bounds)
- `ShortAnswerRenderer.jsx` (bounded input with optional character counter)
- `LongAnswerRenderer.jsx` / `DescriptiveAnswerRenderer` (rich accessible textarea, word/char counter, min/max guidance)
- `MatchingRenderer.jsx` (accessible dropdown/click pair builder linking left items to shuffled right items without exposing key pairings)
- `OrderingRenderer.jsx` (keyboard-accessible move-up / move-down / position selector sequence builder)
- `NumericalRenderer.jsx` (numeric validation, unit badge, precision guidance)
- `PassageRenderer.jsx` (split/stacked reading passage + media + sub-question dispatch)
- `ImageQuestionRenderer.jsx` (safe Module 21 image preview + labeled hotspot overlays + sub-mode answer panel)
- `MultiPartQuestionRenderer.jsx` (multi-part prompt container with per-part marks & sub-input dispatch)
- `UnifiedQuestionRenderer.jsx` (integrates Module 27 MCQ renderers + all Module 28 renderers under one shared contract)

---

## 5. Planned 10 Sprints

1. Audit Modules 01–27 & define advanced question contracts (`module-01-to-27-audit.md`, `module-28/ARCHITECTURE.md`)
2. Extend Mongoose models (`Question.js`, `QuestionVersion.js`) & Zod schemas (`questionBank.validator.js`) with typed subdocuments
3. Implement `fill_blank` backend validation/evaluation & `FillBlankRenderer.jsx`
4. Implement `short_answer`, `long_answer`, `descriptive`, `subjective` contracts & renderers
5. Implement `matching` & `ordering` validation/shuffle/evaluation & `MatchingRenderer.jsx`, `OrderingRenderer.jsx`
6. Implement `numerical` & `passage` tolerance/range & nested sub-question logic & `NumericalRenderer.jsx`, `PassageRenderer.jsx`
7. Implement `image_based` & `multi_part` contracts, safe image rendering & `ImageQuestionRenderer.jsx`, `MultiPartQuestionRenderer.jsx`
8. Implement automatic/manual evaluation adapter service (`advancedEvaluation.service.js`, `advancedQuestionContracts.js`, `/api/question-engine`) & manual evaluation history preservation
9. Integrate unified editor/renderer into Question Bank UI (`QuestionEditorModal`, `QuestionPreviewModal`, `UnifiedQuestionRenderer`, `McqSimulatorModal` / Question Playground) & enforce strict XSS/tenant/tampering/attachment security (`advancedQuestionTypes.security.test.js`)
10. Complete hardening, documentation (`module-28/README.md`), and end-to-end integration tests (`advancedQuestionTypes.integration.test.js`)
