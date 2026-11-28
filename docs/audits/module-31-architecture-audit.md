# Module 31 — Assessment Evaluation Engine: Architecture Audit Report

**Audit Date:** 2026-11-28  
**Baseline Audited:** `main` (`34d9fd6`, Sprints 01–10 complete)  
**Prerequisite Audit:** [`docs/audits/module-01-to-30-audit.md`](./module-01-to-30-audit.md) (**PASS** across Modules 01–30)  
**Final Decision:** **PASS — MODULE 31 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Prerequisite Modules 01–30 Audit Reference

- Audited directly against live source code prior to Sprint 01 in [`docs/audits/module-01-to-30-audit.md`](./module-01-to-30-audit.md) (**2,089 / 2,089** tests passing across 492 suites).
- Module 31 reuses Module 27 `objectiveEvaluation.service.js` & `mcqContracts.js`, Module 28 `TYPE_ADAPTERS` (`EVALUATION_POLICY_VERSION = 'diksha.eval.v2'`), Module 29 `AssessmentQuestion` (`snapshotAnswerKey`, `snapshotExplanation`), and Module 30 `AssessmentAttempt` & `AssessmentResponse`.
- `parentPortal.service.js` continues preserving `assessments: { available: false, status: 'coming_soon' }` intact until Module 33 Result Management completes unified result publishing.

---

## 2. Strict MERN & Stack Compliance

- Audited via `powershell -NoProfile -ExecutionPolicy Bypass -File tools/verify-diksha.ps1`:
  - `JavaScript (.js)`: **656** files | `JSX (.jsx)`: **270** files (**926** total `.js`/`.jsx` files; `0` `.ts`/`.tsx`).
  - `PASS : 50` | `WARN : 1` | `FAIL : 0`.
  - Zero Next.js / TypeScript / Supabase / SQL / Prisma / Firebase artifacts.

---

## 3. Reproducibility, Grading Precision, Manual Queue & Security Guarantees

1. **Idempotent Snapshot-Driven Grading (`AssessmentEvaluation.js`, `QuestionEvaluation.js`, `assessmentEvaluation.service.js`):**
   - Unique index `(instituteId, attemptId)` prevents duplicate evaluations even under concurrent HTTP triggers or background worker retries.
   - Evaluates against frozen `AssessmentAttempt.assessmentSnapshot` + `AssessmentQuestion` + immutable `AssessmentResponse`, ensuring later edits to `Question` or `Assessment` policies never alter historical scores.
2. **Polymorphic Coverage & Marking Schemes (`evaluationPolicy.service.js`, `evaluationGrading.service.js`):**
   - Evaluates all 14 `QUESTION_TYPES`, enforces `use_question_default`, `disabled`, and `custom_ratio` negative marking, `partial_proportional` and `partial_net` partial credit, `unansweredPolicy` deductions (excluding manual subjective items), tolerance/range numerical grading, attachment-backed manual queueing, and graceful `invalid_response` isolation for malformed payloads.
3. **Manual Review Workflow & Re-evaluation History (`evaluationManual.service.js`, `assessmentEvaluation.service.js`):**
   - Branch- and batch-scoped faculty queue (`/api/evaluations/manual-queue`), draft vs final question scoring (`0 <= awardedMarks <= maximumMarks`), explicit finalization blocked until pending/draft count equals zero (`409 PENDING_MANUAL_QUESTIONS`), and authorized re-evaluation requiring an audit reason while preserving append-only `revisionHistory` and `evaluationHistory`.
4. **Auto-Trigger Integration & Access Control (`evaluationAccess.service.js`, `evaluationScheduler.js`):**
   - Module 30 `submitAttempt` and `attemptExpiryScheduler` invoke `processSubmittedAttemptSafely`; `evaluationScheduler.js` reconciles any missed submitted/auto-submitted attempts asynchronously.
   - Students & guardians are strictly blocked on `pending_manual_review`, `manual` release policies, and active `after_close` exams (`403`), and never receive `snapshotAnswerKey` or explanations even with `?includeAnswerKey=true`.

---

## 4. Verification Sprint Results & Git History

- **Server & Test ESLint (`npm run lint`):** `0` errors.
- **Client ESLint (`cd client && npm run lint`):** `0` errors.
- **Vite Production PWA Build (`cd client && npm run build`):** `✓ 3353 modules transformed`, built in `16.74s`, `dist/sw.js` generated.
- **Architecture Audit Script (`tools/verify-diksha.ps1`):** `PASS : 50`, `WARN : 1`, `FAIL : 0`.
- **Full Regression Suite (`npm test`):** **2,102 / 2,102 tests passing** across **501 suites** (`0` failed, `0` skipped, `0` cancelled).
- **Module 31 Git Commits (10 verified commits prior to audit closure on `main`):**
  1. `6529ed4` — `feat(evaluation-engine): audit modules 01-30 and define architecture`
  2. `8f4272d` — `feat(evaluation-engine): create assessment and question evaluation models`
  3. `78dff00` — `feat(evaluation-engine): implement marking policy resolution and bounds`
  4. `821b7b5` — `feat(evaluation-engine): implement objective grading across all question types`
  5. `34f2cce` — `feat(evaluation-engine): enforce negative, partial and rounding marking rules`
  6. `df886e8` — `feat(evaluation-engine): implement manual evaluation queue, drafts and audit history`
  7. `f399cbd` — `feat(evaluation-engine): implement aggregation, status finalization and re-evaluation`
  8. `81d0cab` — `feat(evaluation-engine): expose evaluation REST APIs and background evaluation worker`
  9. `251daf8` — `feat(evaluation-engine): integrate attempt auto-trigger hooks and harden security`
  10. `34d9fd6` — `test(evaluation-engine): verify full evaluation lifecycle and documentation`

---

## 5. Known Limitations & Forward Integration

- Rank computation, grade mapping, official marksheet publication workflow, and unified student/parent result portals belong to **Module 33 (Result Management System)**.
- Dedicated faculty manual grading UI screens integrate alongside quiz/result administration cleanly in **Modules 32–33**.

> **PASS** — Module 31 Assessment Evaluation Engine passes all grading accuracy, idempotency, manual review, security, and full-regression gates and unblocks **Module 32 — Quiz System**.
