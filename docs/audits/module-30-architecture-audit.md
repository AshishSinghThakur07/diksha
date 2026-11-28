# Module 30 — Assessment Attempt System: Architecture Audit Report

**Audit Date:** 2026-11-28  
**Baseline Audited:** `main` (`3e1039d`, Sprints 01–10 complete)  
**Prerequisite Audit:** [`docs/audits/module-01-to-29-audit.md`](./module-01-to-29-audit.md) (**PASS** across Modules 01–29)  
**Final Decision:** **PASS — MODULE 30 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Prerequisite Modules 01–29 Audit Reference

- Audited directly against live source code prior to Sprint 01 in [`docs/audits/module-01-to-29-audit.md`](./module-01-to-29-audit.md) (**2,072 / 2,072** tests passing across 483 suites).
- Module 30 builds strictly atop Module 29 `Assessment` / `AssessmentQuestion` frozen snapshots and Modules 27–28 `TYPE_ADAPTERS`, `sanitizeQuestionForDelivery`, `UnifiedQuestionRenderer`, and `QuestionNavigation`.
- `parentPortal.service.js` retains `assessments: { available: false, status: 'coming_soon' }` intact until Module 33 Result Management completes full parent result reporting.

---

## 2. Strict MERN & Stack Compliance

- Audited via `powershell -NoProfile -ExecutionPolicy Bypass -File tools/verify-diksha.ps1`:
  - `JavaScript (.js)`: **636** files | `JSX (.jsx)`: **270** files (**906** total `.js`/`.jsx` files; `0` `.ts`/`.tsx`).
  - `PASS : 50` | `WARN : 1` | `FAIL : 0`.
  - Zero Next.js / TypeScript / Supabase / SQL / Prisma / Firebase artifacts.
- Frontend `ExamWorkspacePage.jsx`, `useAttemptStore.js`, and `assessmentAttemptService.js` strictly follow Vite + React JSX + Zustand + TanStack Query + Tailwind CSS architecture, pass two-way route verification, and contain zero dangerous HTML injection (`dangerouslySetInnerHTML`, `eval`).

---

## 3. Server-Authoritative Timing, Isolation & Concurrency Guarantees

1. **Attempt Limits & Active Session Locks (`AssessmentAttempt.js`):**
   - Partial unique index `idx_attempt_single_in_progress_unique` on `(instituteId, assessmentId, studentId)` where `status === 'in_progress'` prevents concurrent duplicate active attempts at the database layer.
   - Unique `(instituteId, assessmentId, studentId, attemptNumber)` & partial unique `clientStartRequestId` handle retries cleanly without leaking extra attempt slots.
2. **Authoritative Clock & Expiry (`assessmentAttemptHelpers.js`, `attemptExpiryScheduler.js`):**
   - `expiresAt` is immutable on creation (`min(startedAt + durationMinutes, assessment.endsAt || Infinity)`).
   - Client countdown syncs against `serverNow - clientNow` drift offset, backed by `GET /:attemptId/timer` heartbeats, lazy reconciliation, and scheduled background sweeps in `server.js`.
   - `strict_auto_submit` expires immediately at `expiresAt`; `grace_buffer` accepts bounded finalization (`<= 15s`) while prohibiting late answer edits after `expiresAt`.
3. **Option Aliasing & Zero Premature Key Leakage:**
   - Objective option IDs are masked deterministically per `attemptSeed` (`opt_d_<hash>`); raw canonical IDs and unmasked options from other attempts are rejected (`400 INVALID_OPTION_ID`).
   - Canonical option IDs are mapped transparently into `AssessmentResponse.responsePayload` for Module 31 deterministic evaluation while every delivery/resume/state/receipt payload strips `snapshotAnswerKey` and `snapshotExplanation`.
4. **Autosave Idempotency, Concurrency & Policy Enforcement (`assessmentAttemptResponse.service.js`):**
   - Validates every Module 26–28 question type via `TYPE_ADAPTERS`, protects newer revisions from stale out-of-order saves (`expectedRevision < currentRevision`), deduplicates retries by `clientSaveId`, verifies tenant file ownership on attachments, and enforces `navigationPolicy: 'sequential'` & `reviewPolicy: 'lock_reviewed'`.

---

## 4. Verification Sprint Results & Git History

- **Server & Test ESLint (`npm run lint`):** `0` errors.
- **Client ESLint (`cd client && npm run lint`):** `0` errors.
- **Vite Production PWA Build (`cd client && npm run build`):** `✓ 3353 modules transformed`, built in `15.77s`, `dist/sw.js` generated.
- **Architecture Audit Script (`tools/verify-diksha.ps1`):** `PASS : 50`, `WARN : 1`, `FAIL : 0`.
- **Full Regression Suite (`npm test`):** **2,089 / 2,089 tests passing** across **492 suites** (`0` failed, `0` skipped, `0` cancelled).
- **Module 30 Git Commits (10 verified commits prior to audit closure on `main`):**
  1. `18068d5` — `feat(assessment-attempt): audit modules 01-29 and define attempt architecture`
  2. `5cbd3c0` — `feat(assessment-attempt): create attempt and response models`
  3. `93f117e` — `feat(assessment-attempt): implement eligibility and atomic start`
  4. `d4809f1` — `feat(assessment-attempt): implement assessment runtime APIs`
  5. `56815d4` — `feat(assessment-attempt): implement response saving and autosave`
  6. `38efef2` — `feat(assessment-attempt): build exam workspace and navigation UI`
  7. `965b684` — `feat(assessment-attempt): implement timer, expiry and recovery`
  8. `83b6117` — `feat(assessment-attempt): implement manual submission and auto-submission`
  9. `764f47c` — `feat(assessment-attempt): enforce security and tenant isolation`
  10. `3e1039d` — `test(assessment-attempt): verify full attempt lifecycle and recovery`

---

## 5. Known Limitations & Forward Integration

- Scoring, negative marking application, manual subjective grading queues, and student/parent result publication belong cleanly to **Module 31 (Assessment Evaluation Engine)** and **Module 33 (Result Management)**.
- Client frontend uses unit tests for Zustand store & countdown logic (`tests/unit/attempt.client-store.test.js`); live end-to-end headless browser simulation across multi-click exam interaction was verified via API integration & bundle/lint compilation checks rather than Playwright browser execution.

> **PASS** — Module 30 Assessment Attempt System passes all strict MERN, timing, concurrency, security, and full-regression gates and unblocks **Module 31 — Assessment Evaluation Engine**.
