# Module 28 — Advanced Question Types & Response Engine

## 1. Overview
Module 28 extends DIKSHA's Module 26 Question Bank and Module 27 MCQ Engine with a polymorphic, strongly-typed advanced question ecosystem covering all **14** question types supported across assessment authoring, previewing, key-stripped delivery, validation, and auto/hybrid/manual evaluation pipelines.

- **Prerequisites:** Modules 01–27 audited ([`docs/audits/module-01-to-27-audit.md`](../../audits/module-01-to-27-audit.md)).
- **Shared Response Format:** `diksha.response.v2`
- **Shared Evaluation Policy:** `diksha.eval.v2`

---

## 2. Supported Question Types (14 Total)

| Type | Evaluation Method | Storage / Key Structure | Notes |
|---|---|---|---|
| `single_choice` | `auto` | `options[]`, `answerKey.correctOptionIds[]` | Module 27 MCQ Engine |
| `multiple_choice` | `auto` | `options[]`, `answerKey.correctOptionIds[]` | Supports `partialMarkingAllowed` |
| `true_false` | `auto` | 2 fixed options (`opt_true`, `opt_false`) | Module 27 MCQ Engine |
| `fill_blank` | `auto` | `typeConfig.blanks[]`, `answerKey.acceptedAnswers[]` or `blankAnswers[]` | Single & multi-blank case/whitespace normalization |
| `short_answer` | `hybrid` / `manual` | `answerKey.acceptedAnswers[]`, `sampleAnswer`, `rubric` | Deterministic match if `acceptedAnswers` configured; else manual |
| `long_answer` | `manual` | `typeConfig.{minWordCount,maxWordCount}`, `sampleAnswer`, `rubric` | Preserves `rawResponse` and word count |
| `subjective` | `manual` | `typeConfig.{minWordCount,maxWordCount}`, `sampleAnswer`, `rubric` | Derivation/subjective manual workflow |
| `descriptive` | `manual` | `typeConfig.{minWordCount,maxWordCount}`, `sampleAnswer`, `rubric` | Essay / multi-step proof |
| `matching` | `auto` | `typeConfig.matching.{leftItems,rightItems}`, `answerKey.matchingPairs[]` | Seeded right-column shuffle on delivery; optional partial marks |
| `ordering` | `auto` | `typeConfig.ordering.items[]`, `answerKey.correctOrderIds[]` | Seeded item shuffle on delivery; exact & partial positional scoring |
| `numerical` | `auto` | `typeConfig.numerical.{unit,decimalPrecision,allowNegative}`, `answerKey.numericalKey` | Supports `exact_tolerance` (`±tolerance`) and closed interval `range` (`[min,max]`) |
| `passage` | `auto` / `hybrid` / `manual` | `typeConfig.passage`, `typeConfig.subQuestions[]`, `answerKey.subQuestionKeys[]` | Comprehension passage with mixed sub-questions |
| `image_based` | `auto` / `hybrid` / `manual` | Requires Module 21 `attachmentFileIds[]`, `typeConfig.imageQuestion` | Modes: `single_choice`, `multiple_choice`, `fill_blank`, `numerical`, `short_answer`, `descriptive` |
| `multi_part` | `auto` / `hybrid` / `manual` | Requires >= 2 `typeConfig.subQuestions[]`, `answerKey.subQuestionKeys[]` | Composite structured exam problem |

---

## 3. Architecture & File Map

### Backend Engine & Models
- **Models:** [`server/src/models/Question.js`](../../../server/src/models/Question.js), [`server/src/models/QuestionVersion.js`](../../../server/src/models/QuestionVersion.js)
- **Validators:** [`server/src/validators/questionBank.validator.js`](../../../server/src/validators/questionBank.validator.js), [`server/src/validators/advancedEngine.validator.js`](../../../server/src/validators/advancedEngine.validator.js)
- **Domain Engines (`server/src/services/questions/`):**
  - `fillBlank.engine.js`
  - `textAnswer.engine.js` (includes `applyManualGradeRecord` preserving `rawResponse` and `manualReviewHistory`)
  - `matchingOrdering.engine.js`
  - `numericalPassage.engine.js`
  - `imageMultiPart.engine.js`
  - `advancedQuestionContracts.js` (`TYPE_ADAPTERS`, `sanitizeQuestionForDelivery`, `getAdapterForType`)
  - `advancedQuestionEngine.service.js`
- **HTTP API (`/api/question-engine`):** [`server/src/routes/questionEngine.routes.js`](../../../server/src/routes/questionEngine.routes.js)
  - `GET /api/question-engine/metadata` (`QUESTION_READ`)
  - `POST /api/question-engine/delivery` (`QUESTION_READ`) — strips `answerKey`/`explanation`, applies deterministic option/matching/ordering shuffles
  - `POST /api/question-engine/validate` (`QUESTION_READ`)
  - `POST /api/question-engine/evaluate` (`QUESTION_READ`)
  - `POST /api/question-engine/manual-grade-preview` (`QUESTION_UPDATE`)

### Frontend Renderers & Editors
- **Components (`client/src/components/questions/advanced/`):**
  - `FillBlankRenderer.jsx`, `ShortAnswerRenderer.jsx`, `LongAnswerRenderer.jsx`, `MatchingRenderer.jsx`, `OrderingRenderer.jsx`, `NumericalRenderer.jsx`, `PassageRenderer.jsx`, `ImageQuestionRenderer.jsx`, `MultiPartQuestionRenderer.jsx`, `SubQuestionField.jsx`, `UnifiedQuestionRenderer.jsx`, `AdvancedTypeEditorFields.jsx`, `index.js`
- **Question Bank UI Integration:**
  - `client/src/utils/questionBankPresentation.js`
  - `client/src/components/questionBank/QuestionEditorModal.jsx`
  - `client/src/components/questionBank/QuestionPreviewModal.jsx`
  - `client/src/components/questionBank/QuestionBankFilters.jsx`
  - `client/src/services/questionEngineService.js`

---

## 4. Security & Historical Integrity Guarantees
1. **Answer-Key Secrecy:** `answerKey` (`select: false`) and `explanation` (`select: false`) are stripped on delivery DTOs; students, parents, and Super Admin are strictly blocked (`403`) on `/api/question-engine/*`.
2. **Institute & Attachment Isolation:** Nested file references inside `matching.leftItems/rightItems`, `passage.attachmentFileIds`, and `image_based.attachmentFileIds` are validated against the active tenant and approved Question Bank file categories (`question_bank`, `study_material`).
3. **XSS & Payload Hardening:** Strict Zod validation rejects unsafe script/event-handler markup server-side; all React renderers avoid `dangerouslySetInnerHTML`.
4. **Original Submission Preservation:** Manual grading updates `evaluationStatus`, `awardedMarks`, and `manualReviewHistory[]` without overwriting `rawResponse`.
5. **Version History:** Question edits continue preserving immutable historical snapshots in `QuestionVersion`.
