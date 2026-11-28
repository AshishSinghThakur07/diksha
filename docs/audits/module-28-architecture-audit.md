# Module 28 — Advanced Question Types & Response Engine: Architecture Audit Report

**Audit Date:** 2026-11-28  
**Baseline Audited:** `main` (`4299724`, Sprints 01–10 complete)  
**Prerequisite Audit:** [`docs/audits/module-01-to-27-audit.md`](./module-01-to-27-audit.md) (**PASS** across Modules 01–27)  
**Final Decision:** **PASS — MODULE 28 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Prerequisite Modules 01–27 Audit Reference

- Audited directly against live source code prior to Sprint 01 in [`docs/audits/module-01-to-27-audit.md`](./module-01-to-27-audit.md) (**2,043 / 2,043** tests passing across 465 suites).
- Module 28 extends Module 26 `Question` / `QuestionVersion` collections and reuses Module 27 `MCQ` contracts via polymorphic adapters — zero duplicate question collections were created.

---

## 2. Strict MERN & Stack Compliance

- Verified via `powershell -NoProfile -ExecutionPolicy Bypass -File tools/verify-diksha.ps1`:
  - `JavaScript (.js)`: **594** files | `JSX (.jsx)`: **264** files (**858** total `.js`/`.jsx` files; `0` `.ts`/`.tsx`).
  - `PASS : 50` | `WARN : 1` | `FAIL : 0`.
  - `0` Next.js / TypeScript / Supabase / SQL / Prisma / Firebase contamination.
- All frontend editors and renderers use Tailwind CSS, shared `client/src/components` design primitives, React Hook Form + Zod (`questionBankPresentation.js`), and TanStack Query (`questionEngineService.js`).

---

## 3. Data Integrity, Polymorphic Contracts & Evaluation Policies

1. **Structured Typed Subdocuments (`server/src/models/Question.js`, `QuestionVersion.js`):**
   - Strictly typed schemas without unrestricted generic JSON blobs across all 14 `QUESTION_TYPES`: `single_choice`, `multiple_choice`, `true_false`, `fill_blank`, `short_answer`, `long_answer`, `subjective`, `descriptive`, `matching`, `ordering`, `numerical`, `passage`, `image_based`, `multi_part`.
   - `answerKey` and `explanation` remain `select: false` at the Mongoose layer and stripped by `toSafeJSON` and `/api/question-engine/delivery`.
2. **Polymorphic Evaluation Engines (`server/src/services/questions/`):**
   - `fillBlank.engine.js`: single & multi-blank case/whitespace normalization.
   - `textAnswer.engine.js`: deterministic hybrid auto-match for `short_answer`, manual review queue + `applyManualGradeRecord` preserving original `rawResponse` and appending `manualReviewHistory[]` for `long_answer`/`subjective`/`descriptive`.
   - `matchingOrdering.engine.js`: deterministic seeded right-column/item permutation (`matching`/`ordering`), exact & optional partial scoring.
   - `numericalPassage.engine.js`: `exact_tolerance` (`±tolerance`) and closed `range` (`[min, max]`) numeric comparisons plus composite sub-question aggregation for `passage`.
   - `imageMultiPart.engine.js`: `image_based` interaction mode delegation (`single_choice`, `multiple_choice`, `fill_blank`, `numerical`, `short_answer`, `descriptive`) requiring Module 21 attachments, plus `multi_part` composite scoring.
   - `advancedQuestionContracts.js`: unified `RESPONSE_FORMAT_VERSION = 'diksha.response.v2'`, `EVALUATION_POLICY_VERSION = 'diksha.eval.v2'`, and `TYPE_ADAPTERS` registry integrating Module 27 MCQ engines seamlessly.
3. **Historical Integrity & Question Versioning:**
   - Verified end-to-end that editing published/in-use advanced questions increments `version` while preserving v1 snapshots (including `typeConfig` and `answerKey`) in `QuestionVersion`.

---

## 4. Security, Accessibility & Frontend Integration

- **API RBAC & Tenant Isolation (`/api/question-engine`):** Protected by `noStore`, `protect`, `resolveAccess`, `requirePermission(...)`; `STUDENT`, `PARENT`, and `SUPER_ADMIN` return `403`; cross-institute queries return `404` even with forged `X-Institute-Id`.
- **Attachment & XSS Controls:** Nested attachment references inside `matching`, `passage`, and `image_based` items validate tenant ownership and Question Bank allowed categories (`INVALID_FILE_CATEGORY`); unsafe HTML/script payloads rejected via strict Zod validation; zero `dangerouslySetInnerHTML` across all JSX components under `client/src/components/questions/advanced/`.
- **Question Bank UI:** All 14 types supported cleanly in `QuestionBankFilters.jsx`, `QuestionEditorModal.jsx` (via `AdvancedTypeEditorFields.jsx` and `questionBankPresentation.js`), and `QuestionPreviewModal.jsx` (via `UnifiedQuestionRenderer.jsx`).

---

## 5. Verification Sprint Results & Git History

- **Server ESLint (`npm run lint`):** `0` errors.
- **Client ESLint (`cd client && npm run lint`):** `0` errors.
- **Vite Production PWA Build (`cd client && npm run build`):** `✓ 3342 modules transformed`, built in `16.05s`, `dist/sw.js` generated.
- **Architecture Audit Script (`tools/verify-diksha.ps1`):** `PASS : 50`, `WARN : 1`, `FAIL : 0`.
- **Full Regression Suite (`npm test`):** **2,060 / 2,060 tests passing** across **474 suites** (`0` failed, `0` skipped, `0` cancelled).
- **Module 28 Git Commits (10 verified commits prior to audit closure on `main`):**
  1. `ba7cc77` — `feat(advanced-questions): audit modules 01-27 and define architecture`
  2. `fbb7e91` — `feat(advanced-questions): extend models and strict schemas`
  3. `31437c0` — `feat(advanced-questions): implement fill-in-the-blanks engine`
  4. `ecbc4a7` — `feat(advanced-questions): implement short, long and descriptive answers`
  5. `20e6b17` — `feat(advanced-questions): implement matching and ordering engines`
  6. `f5b9808` — `feat(advanced-questions): implement numerical and passage engines`
  7. `b4593a9` — `feat(advanced-questions): implement image-based and multi-part questions`
  8. `0f66c1f` — `feat(advanced-questions): implement unified evaluation adapters and question engine`
  9. `88bb137` — `feat(advanced-questions): integrate frontend editors and enforce security`
  10. `4299724` — `test(advanced-questions): complete documentation and integration tests`

---

## 6. Known Limitations

- Assessment-level assembly, section weighting, scheduling windows, attempt state persistence, and result publishing belong intentionally to **Modules 29–33**.

> **PASS** — Module 28 Advanced Question Types passes all strict MERN, polymorphic schema, evaluation integrity, security, and full-regression gates and unblocks **Module 29 — Assessment Builder**.
