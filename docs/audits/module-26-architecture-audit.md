# Module 26 — Question Bank Management System: Architecture Audit Report

**Audit Date:** 2026-11-28  
**Baseline Audited:** `main` (`bdad91e`, Sprints 01–10 complete)  
**Prerequisite Audit:** [`docs/audits/module-01-to-25-audit.md`](./module-01-to-25-audit.md) (**PASS** across Modules 01–25)  
**Final Decision:** **PASS — MODULE 26 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Prerequisite Modules 01–25 Audit Reference

- Audited directly against live codebase prior to Sprint 01 in [`docs/audits/module-01-to-25-audit.md`](./module-01-to-25-audit.md) (**2,007 / 2,007** tests passing across 446 suites).
- Zero architectural drift across authentication, tenant scoping (`tenantScope`), branch access controls, SaaS entitlement isolation (`entitlementView.service.js`), Module 11/13/14 academic models, and Module 21 File Management.
- Verified `parentPortal.service.js` maintains `assessments: { available: false, status: 'coming_soon' }` until Modules 29/33 deliver assessments and published results.

---

## 2. Strict MERN & Stack Compliance

- Audited via `powershell -NoProfile -ExecutionPolicy Bypass -File tools/verify-diksha.ps1`:
  - `JavaScript (.js)`: **551** files | `JSX (.jsx)`: **246** files (**797** source/test files; `0` `.ts` / `.tsx`).
  - `PASS : 50` | `WARN : 1` (benign `secret` variable-name regex scan only; zero hardcoded secrets) | `FAIL : 0`.
  - `0` Next.js / TypeScript / Supabase / SQL / Prisma / Firebase artifacts.
- Backend: Node.js + Express 4 + Mongoose 8 + Zod + Multer.
- Frontend: React 18.3.1 + Vite 5.4.21 (`vite-plugin-pwa`) + React Router + Axios + TanStack Query + React Hook Form + Zod + Tailwind CSS.

---

## 3. Data Architecture, Models, Indexes & Integrity

1. **`Question` (`questions`):**
   - Multi-tenant (`tenantScope`), supporting 7 core question types (`single_choice`, `multiple_choice`, `true_false`, `fill_blank`, `short_answer`, `long_answer`, `subjective`) and extensible `typeConfig` / `evaluationMethod` (`auto`, `manual`, `hybrid`) for Modules 27–31.
   - `answerKey` and `explanation` enforce `select: false` at the Mongoose schema layer and `toSafeJSON()` strips internal keys (`duplicateSignature`, `clientRequestId`, and secrets when `includeAnswerKey` is false).
   - Indexes: institute+status+createdAt, institute+subject+difficulty+type+status, institute+course+chapter+status, creator timeline, SHA-256 `duplicateSignature`, tags, full-text index (`questionText`, `topic`, `chapterTitle`, `tags`), and partial unique `clientRequestId` idempotency index.
2. **`QuestionVersion` (`question_versions`):**
   - Immutable historical snapshots (`idx_qver_unique`, `idx_qver_history`, `tenantScope`, `snapshot.answerKey` + `explanation` `select: false`).
   - Preserves historical question state across live edits, archives, restores, and `usageCount > 0` assessment usage; restoring a past version creates a new forward version (`changeType: 'restored'`).
3. **`QuestionBank` (`question_banks`) & `QuestionBankItem` (`question_bank_items`):**
   - Named reusable collections (`private`, `department`, `institute` visibility, partial unique active name per owner) paired with M:N `QuestionBankItem` links so questions appear across multiple collections without document duplication.

---

## 4. Security, RBAC, File Protection & Import/Export Hardening

- **Server-Side RBAC (`permissions.js`, `accessContext.js`, `entitlementView.service.js`):**
  - Added `QUESTION_CREATE`, `QUESTION_READ`, `QUESTION_UPDATE`, `QUESTION_ARCHIVE`, `QUESTION_IMPORT`, `QUESTION_EXPORT` and `QUESTION_BANK_CREATE`, `QUESTION_BANK_READ`, `QUESTION_BANK_UPDATE`, `QUESTION_BANK_ARCHIVE`, `QUESTION_BANK_MANAGE_ITEMS`.
  - Scoped exclusively to `INSTITUTE_ADMIN`, `BRANCH_ADMIN`, and `TUTOR`; `STUDENT`, `PARENT`, and `SUPER_ADMIN` receive `403`. Excluded from `SAAS_PERMISSIONS`.
- **Module 21 Integration (`File.js`, `filePolicy.js`, `fileAccess.service.js`, `fileStorage.service.js`):**
  - `question_bank` file category restricted exclusively to authorized staff; students/parents/super_admin blocked from attachment access; deletion blocked while referenced by active `Question` documents.
- **Bulk Import/Export Security:**
  - Dedicated `app.use('/api/questions/import', express.json({ limit: '1mb' }))` preserves the global `10kb` JSON limit across all other routes (verified by `branch.attacks.test.js`).
  - `POST /api/questions/import-file` restricts uploads to `.json`/`.csv` <= 1 MB and <= 200 items per batch with dry-run support and duplicate handling (`skip`/`fail`/`allow`).
  - `GET /api/questions/export` neutralizes CSV spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`) and honors `includeAnswerKey`.

---

## 5. Verification Sprint Results & Git History

- **Server ESLint (`npm run lint`):** `0` errors.
- **Client ESLint (`cd client && npm run lint`):** `0` errors.
- **Vite Production PWA Build (`cd client && npm run build`):** `✓ 3319 modules transformed`, `dist/sw.js` & `dist/workbox-493602a2.js` generated.
- **Architecture Audit Script (`tools/verify-diksha.ps1`):** `PASS : 50`, `WARN : 1`, `FAIL : 0`.
- **Full Regression Suite (`npm test`):** **2,027 / 2,027 tests passing** across **456 suites** (`0` failed, `0` skipped, `0` cancelled).
  - Module 26 added **20 tests across 10 suites** (`questionBank.model.test.js`, `question.crud.test.js`, `question.academic-mapping.test.js`, `questionBank.collections.test.js`, `question.search-duplicates.test.js`, `question.versions-preview.test.js`, `questionBank.client-presentation.test.js`, `question.importExport.test.js`, `questionBank.security.test.js`, `questionBank.integration.test.js`).
- **Module 26 Git Commits (10 verified feature/test commits prior to audit closure on `main`):**
  1. `e49d5ac` — `feat(question-bank): define architecture`
  2. `a520ba5` — `feat(question-bank): add question models`
  3. `264d6cc` — `feat(question-bank): implement question CRUD`
  4. `d3b20e9` — `feat(question-bank): add academic mapping`
  5. `5f640ec` — `feat(question-bank): implement collections`
  6. `ad519d7` — `feat(question-bank): add search and filters`
  7. `3a24676` — `feat(question-bank): build editor and version history`
  8. `14ba932` — `feat(question-bank): add bulk import and export`
  9. `3f9d4bb` — `feat(question-bank): enforce security and tenant isolation`
  10. `bdad91e` — `test(question-bank): verify workflows and integrations`

---

## 6. Known Limitations

- Advanced question types (matching, ordering, numerical range evaluation, comprehension passages, interactive multi-part rendering) are deferred to **Module 28**, though extensible `typeConfig` and `typeAnswerSchema` contracts are already present on `Question` and `QuestionVersion`.
- Client UI components are covered via build/lint and client presentation Zod unit tests (`questionBank.client-presentation.test.js`, `dashboard.client-logic.test.js`); interactive browser E2E testing will accompany full assessment execution in Modules 27–31.

> **PASS** — Module 26 Question Bank Management System passes all strict MERN, security, tenant isolation, functional, and integration gates and unblocks **Module 27 — MCQ Engine**.
