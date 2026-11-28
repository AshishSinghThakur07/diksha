# Module 27 — MCQ Engine: Architecture Audit Report

**Audit Date:** 2026-11-28  
**Baseline Audited:** `main` (`2ca9ddb`, Sprints 01–10 complete)  
**Prerequisite Audit:** [`docs/audits/module-01-to-26-audit.md`](./module-01-to-26-audit.md) (**PASS** across Modules 01–26)  
**Final Decision:** **PASS — MODULE 27 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Prerequisite Modules 01–26 Audit Reference

- Audited directly against live codebase prior to Sprint 01 in [`docs/audits/module-01-to-26-audit.md`](./module-01-to-26-audit.md) (**2,027 / 2,027** tests passing across 456 suites).
- Module 27 reuses Module 26 `Question` and `QuestionVersion` collections directly — zero duplicate question bank tables were created.

---

## 2. Strict MERN & Stack Compliance

- Audited via `powershell -NoProfile -ExecutionPolicy Bypass -File tools/verify-diksha.ps1`:
  - `JavaScript (.js)`: **573** files | `JSX (.jsx)`: **252** files (**825** total `.js`/`.jsx` files; `0` `.ts`/`.tsx`).
  - `PASS : 50` | `WARN : 1` (benign `secret` variable-name regex heuristic only; zero hardcoded secrets) | `FAIL : 0`.
  - `0` Next.js / TypeScript / Supabase / SQL / Prisma / Firebase contamination.
- Reusable client state powered by approved Zustand (`useMcqSessionStore.js`) and TanStack Query; styling in Tailwind CSS with accessible ARIA roles.

---

## 3. MCQ Engine Architecture, Contracts & Evaluation Policies

1. **Snapshot Contracts (`server/src/services/mcq/mcqContracts.js`):**
   - Frozen immutable snapshots built from Module 26 `Question` or historical `QuestionVersion` (`createMcqQuestionSnapshot`).
   - Explicit delivery sanitizer (`sanitizeMcqDeliveryQuestion`) omits `answerKey` and `explanation` completely.
   - Rounding (`roundMarks`) enforces consistent half-away-from-zero rounding to configured decimal precision (default 2 decimals).
2. **Deterministic Randomization (`mcqRandomization.service.js`):**
   - SHA-256 + Mulberry32 Fisher–Yates shuffler ensures deterministic question and option order per seed.
   - Masked delivery option aliases (`opt_d_<hash>`) depend purely on `(seed, questionId, optionId)` so single-question validation and full-set evaluation remain consistent regardless of subset filtering or question shuffle order.
3. **Authoritative Validation & State (`mcqValidation.service.js`, `answerSelection.service.js`):**
   - Rejects duplicate selections (`DUPLICATE_OPTION_SELECTION`), unknown/forged IDs (`INVALID_OPTION_ID`), and cardinality violations on `single_choice`/`true_false` (`MULTIPLE_SELECTION_NOT_ALLOWED`).
   - State machine cleanly tracks `not_visited`, `unanswered`, `answered`, `marked_for_review`, and `answered_and_marked` with parity between `answerSelection.service.js` and `client/src/utils/mcqSelectionEngine.js`.
4. **Server-Side Evaluation (`objectiveEvaluation.service.js`):**
   - Supports `single_choice`, `true_false`, and `multiple_choice` (`all_or_nothing`, `partial_proportional`, `partial_net`), negative marking, optional unanswered deductions, and historical `QuestionVersion` snapshots.
   - Strictly forbids partial marking overrides if `partialMarkingAllowed === false` on the question snapshot. Client-supplied marks/scores are rejected at Zod `strictObject` layer and never read by evaluation logic.

---

## 4. Security, Accessibility & Responsive Verification

- **RBAC & Tenant Isolation (`/api/mcq-engine`):** Protected by `noStore`, `protect`, `resolveAccess`, `requirePermission(PERMISSIONS.QUESTION_READ)`; `STUDENT`, `PARENT`, `SUPER_ADMIN` blocked (`403`); cross-institute & inaccessible drafts return `404`.
- **Frontend Accessibility (`client/src/components/mcq/`):** `SingleChoiceQuestion`, `MultipleChoiceQuestion`, `TrueFalseQuestion`, `MCQQuestionRenderer`, `QuestionNavigation`, and `McqSimulatorModal` use WAI-ARIA `radiogroup`/`radio`/`group`/`checkbox`, `aria-current="step"`, keyboard arrow/Home/End navigation, responsive grid/sticky breakpoints, minimum 48 px option touch targets, and zero `dangerouslySetInnerHTML`.

---

## 5. Verification Sprint Results & Git History

- **Server ESLint (`npm run lint`):** `0` errors.
- **Client ESLint (`cd client && npm run lint`):** `0` errors.
- **Vite Production PWA Build (`cd client && npm run build`):** `✓ 3329 modules transformed`, `dist/sw.js` generated.
- **Architecture Audit Script (`tools/verify-diksha.ps1`):** `PASS : 50`, `WARN : 1`, `FAIL : 0`.
- **Full Regression Suite (`npm test`):** **2,043 / 2,043 tests passing** across **465 suites** (`0` failed, `0` skipped, `0` cancelled).
  - Module 27 added **16 tests across 9 suites** (`mcqContracts.test.js`, `mcqValidation.singleChoice.test.js`, `mcqValidation.multipleChoice.test.js`, `mcqValidation.trueFalse.test.js`, `mcqNavigationState.test.js`, `mcqEvaluation.test.js`, `mcqEngine.api.test.js`, `mcqEngine.security.test.js`, `mcqEngine.integration.test.js`).
- **Module 27 Git Commits (10 verified commits prior to audit closure on `main`):**
  1. `a11b9bb` — `feat(mcq-engine): audit modules 01-26 and define mcq architecture`
  2. `de15a0d` — `feat(mcq-engine): define objective question and answer contracts`
  3. `01e1d50` — `feat(mcq-engine): implement single-choice rendering and validation`
  4. `2530c87` — `feat(mcq-engine): implement multiple-choice rendering and validation`
  5. `f255696` — `feat(mcq-engine): implement true-false rendering and validation`
  6. `9f32f99` — `feat(mcq-engine): implement question navigation and response-state components`
  7. `a328915` — `feat(mcq-engine): implement objective evaluation and marking policies`
  8. `aaa3bca` — `feat(mcq-engine): integrate mcq engine with module 26 question bank`
  9. `ecd2981` — `feat(mcq-engine): enforce security, accessibility and responsive behavior`
  10. `2ca9ddb` — `test(mcq-engine): verify integration workflows and documentation`

---

## 6. Known Limitations

- Advanced non-MCQ formats (fill-blank evaluation adapter, numerical tolerance, matching pairs, ordering, passage/multi-part/image-based evaluation, full subjective workflows) are implemented in **Module 28**.
- Full student-facing timed attempt persistence and release controls belong intentionally to **Modules 29–33**.

> **PASS** — Module 27 MCQ Engine passes all strict MERN, evaluation correctness, security, accessibility, and integration gates and unblocks **Module 28 — Advanced Question Types**.
