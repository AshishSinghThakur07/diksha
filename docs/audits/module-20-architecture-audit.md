# Module 20 — Batch Community & Discussion System: Architecture Audit Report

**Audit Date:** 2026-11-27  
**Baseline Audited:** `main` (`99d001e`, Sprints 01–10 complete)  
**Prerequisite Audit:** [`docs/audits/module-01-to-19-audit.md`](./module-01-to-19-audit.md) (**PASS** across Modules 01–19)  
**Final Decision:** **PASS — MODULE 20 COMPLETE, VERIFIED & INTEGRATED ON `main`**

---

## 1. Previous Modules 01–19 Audit Reference

- Audited read-only prior to Module 20 development in [`docs/audits/module-01-to-19-audit.md`](./module-01-to-19-audit.md).
- Baseline confirmed `1,923/1,923` tests passing across `404` suites, `0` ESLint errors, clean Vite PWA build (`3,079` modules), and `./tools/verify-diksha.ps1` `55` PASS / `0` FAIL.
- Batch membership (`Batch.students`, `Batch.tutors`), student linkage (`User.linkedStudentId`), tutor linkage (`Tutor.linkedUserId` + `TutorBranchAssignment`), parent guardianship (`StudentGuardian`), and shared attachment validation (`announcementAttachments.service.js`) were preserved without duplicating core domain tables.

---

## 2. Module 20 Architecture Overview

- **Strict MERN Stack Only:** React `18.3.1` + Vite `5.3.4` + Tailwind CSS + Axios + Lucide React (client `.jsx`/`.js`) paired with Node.js + Express `4.19.2` + Mongoose `8.5.1` + MongoDB + Zod + Multer `2.5.0` (server `.js` only).
- Verified via `./tools/verify-diksha.ps1`:
  - `425` `.js` files + `199` `.jsx` files (`624` total JS/JSX files)
  - `0` `.ts` / `.tsx`, `0` Next.js / SQL / Prisma / Supabase / Firebase references
- Backend layers under `server/src/`:
  - Models: `Community`, `CommunityPost`, `CommunityComment`, `CommunityReaction`, `CommunityReport`, `CommunityAttachment`, `CommunityModerationLog`, plus `Institute` settings defaults (`communityPostTypes`, `communityAllowParentReadOnly`)
  - Validator: `community.validator.js`
  - Services: `communityMembership.service.js`, `communityAttachments.service.js`, `community.service.js`, `communityComment.service.js`, `communityReaction.service.js`, `communityModeration.service.js`
  - Controller & Router: `community.controller.js`, `community.routes.js` mounted at `/api/communities` in `server/src/app.js` with `noStore`
- Frontend layers under `client/src/`:
  - API & Helpers: `services/communityService.js`, `utils/communityPresentation.js`
  - Components: `components/community/*` (`CommunityCard`, `CommunityFeed`, `CommunityFilters`, `CommunityPostEditor`, `CommunityPostCard`, `PinnedPost`, `ReactionButton`, `ReactionBar`, `CommentComposer`, `CommunityComment`, `PostDetailsModal`, `CommunityGuidelines`, `ReportDialog`, `ModerationQueue`, `CommunitySettingsPanel`, `CommunityEmptyState`, `CommunityErrorState`, `CommunityLoadingSkeleton`)
  - Pages & Routes: `pages/community/CommunityPage.jsx` at `/dashboard/communities` and `/dashboard/communities/:communityId` (`App.jsx`, `implementedRoutes.js`, `navigation.jsx`, `BatchDetailsPage.jsx`)

---

## 3. Database Models & Indexes

| Model | Collection | Plugins | Key Indexes & Safeguards |
|---|---|---|---|
| `Community` | `communities` | `tenantScope` | `idx_community_batch_unique` (`instituteId + batchId` 1:1 uniqueness), `idx_community_branch_status`, pre-validate batch/branch/session checks |
| `CommunityPost` | `community_posts` | `tenantScope` | `idx_comm_post_feed` (`isPinned: -1, createdAt: -1`), `idx_comm_post_type`, `idx_comm_post_author`, `idx_comm_post_idempotency` partial unique on `clientRequestId` |
| `CommunityComment` | `community_comments` | `tenantScope` | `idx_comm_comment_thread`, `idx_comm_comment_author`, `idx_comm_comment_idempotency` partial unique on `clientRequestId` |
| `CommunityReaction` | `community_reactions` | `tenantScope` | `idx_comm_reaction_unique` (`instituteId + targetType + targetId + userId`), `idx_comm_reaction_counts` |
| `CommunityReport` | `community_reports` | `tenantScope` | `idx_comm_report_unique_pending` (prevents duplicate open reports per reporter/target), `idx_comm_report_queue` |
| `CommunityAttachment` | `community_attachments` | `tenantScope` | `idx_comm_attachment_post`, `select: false` binary buffer, SHA-256 checksum, max `5 MB` |
| `CommunityModerationLog` | `community_moderation_logs` | `tenantScope`, `appendOnly` | `idx_comm_modlog_time`, `idx_comm_modlog_warnings`, immutable once written |

---

## 4. Backend API Documentation (`/api/communities`, `noStore` Enforced)

| Method & Path | Access Rule | Purpose |
|---|---|---|
| `GET /api/communities` | `COMMUNITY_READ` or parent read-only policy | List accessible batch communities & institute community metadata |
| `GET /api/communities/:communityId` | Live batch/role read check | Community details, guidelines, settings, live roster counts & capability flags |
| `PATCH /api/communities/:communityId` | `COMMUNITY_MANAGE` | Update rules, guidelines, status (`active|locked|inactive`), and participation controls |
| `GET /api/communities/:communityId/feed` | Live batch/role read check | Searchable, filterable, paginated discussion feed (pinned posts first) |
| `POST /api/communities/:communityId/posts` | `COMMUNITY_POST` | Create post with configurable `postType` & `clientRequestId` retry deduplication |
| `GET /api/communities/:communityId/posts/:postId` | Live batch/role read check | Single discussion post detail |
| `PATCH /api/communities/:communityId/posts/:postId` | `COMMUNITY_POST` / `_PIN` / `_MODERATE` | Optimistically locked edit (`expectedUpdatedAt`), pin/unpin, lock/unlock |
| `DELETE /api/communities/:communityId/posts/:postId` | Author or `COMMUNITY_MODERATE` | Soft-remove post & replies, decrement `postCount`, clean attachments, log event |
| `POST /api/communities/:communityId/posts/:postId/attachments` | Author or `COMMUNITY_MODERATE` | Multipart upload (max 5 files, 5 MB each, magic-byte check) |
| `GET /api/communities/:communityId/attachments/:attachmentId/download` | Live batch/role read check + active post | Authorized download (`nosniff`, `no-store`) |
| `DELETE /api/communities/:communityId/posts/:postId/attachments/:attachmentId` | Author or `COMMUNITY_MODERATE` | Remove attachment binary and reference |
| `GET /api/communities/:communityId/posts/:postId/comments` | Live batch/role read check | Paginated top-level comments with direct 1-level replies |
| `POST /api/communities/:communityId/posts/:postId/comments` | `COMMUNITY_COMMENT` | Add top-level comment or 1-level reply (`clientRequestId` idempotent) |
| `PATCH /api/communities/:communityId/comments/:commentId` | Author or `COMMUNITY_MODERATE` | Optimistically locked comment edit (`editedAt` updated) |
| `DELETE /api/communities/:communityId/comments/:commentId` | Author or `COMMUNITY_MODERATE` | Soft-remove comment + child replies and sync accurate active comment counts |
| `POST /api/communities/:communityId/reactions` | `COMMUNITY_REACT` | Atomic reaction create/switch (`like | helpful | celebrate`) |
| `DELETE /api/communities/:communityId/reactions` | `COMMUNITY_REACT` | Atomic reaction removal (`findOneAndDelete`) |
| `POST /api/communities/:communityId/reports` | `COMMUNITY_REPORT` | Submit post/comment moderation report (`CANNOT_REPORT_OWN_CONTENT`, `409` dup pending) |
| `GET /api/communities/:communityId/moderation` | `COMMUNITY_MODERATE` | Filterable report queue (`pendingCount`) + recent immutable moderation logs |
| `PATCH /api/communities/:communityId/moderation/:reportId` | `COMMUNITY_MODERATE` | Review report (`dismiss`, `warn_author`, `remove_content`, `remove_and_warn`) |

---

## 5. Community Membership Rules (`communityMembership.service.js`)

- Evaluates live `Batch` rosters and `User`/`Tutor`/`Student`/`Parent` links on every request — zero duplicated membership tables.
- **`STUDENT`:** Checked via `User.linkedStudentId` -> non-archived `Student` enrolled in `batch.students`. Live removal from `batch.students` revokes community access immediately.
- **`TUTOR`:** Checked via `Tutor.linkedUserId` + `TutorBranchAssignment` + assignment on `batch.tutors`. Live unassignment revokes access immediately.
- **`BRANCH_ADMIN`:** Scoped strictly to `access.branchGrants`; unassigned admins receive `403 BRANCH_ACCESS_REQUIRED`.
- **`INSTITUTE_ADMIN`:** Full institute community oversight across all active branches.
- **`PARENT`:** Zero write permissions anywhere; read-only visibility requires BOTH `Institute.settings.communityAllowParentReadOnly === true` AND `Community.settings.allowParentReadOnly === true` AND active `StudentGuardian` enrollment in that batch.
- Author objects are sanitized strictly via `sanitizeAuthor` (`{ id, fullName, role, avatarUrl }`); PII fields (`phone`, `email`, `dateOfBirth`, `address`) are never exposed.

---

## 6. RBAC Verification (`permissions.js`, `accessContext.js`)

- Added 9 granular permissions under `COMMUNITY` (`community.read`, `community.read_child_feed`, `community.manage`, `community.post`, `community.comment`, `community.react`, `community.pin`, `community.moderate`, `community.report`).
- Added community write permissions to `WRITE_PERMISSIONS` in `accessContext.js` so branch suspension (`BRANCH_SUSPENDED`) and archival (`BRANCH_ARCHIVED`) block mutations cleanly.
- Excluded `COMMUNITY_PERMISSIONS` from SaaS entitlement UI list (`entitlementView.service.js`).
- `SUPER_ADMIN` holds zero community permissions; `tests/unit/authorization.test.js` and `tests/api/branch.context.test.js` pass completely.

---

## 7. Multi-Tenant Verification

- All 7 community collections plugin `tenantScope` rejecting unscoped queries with `TenantScopeError` (`tests/unit/community.model.test.js`).
- Cross-tenant probes (`ownerB`, `adminB1`) and cross-branch probes (`adminA2` targeting `a1`) return `404` across all community, post, comment, reaction, moderation, and attachment routes (`tests/security/community.security.test.js`).

---

## 8. Comment and Reaction Architecture

- Comments live in dedicated `community_comments` collection with **strictly 1-level controlled replies** (`parentCommentId !== null` requires parent's `parentCommentId === null` on the SAME post, rejecting deeper nesting with `400 MAX_COMMENT_DEPTH_EXCEEDED`).
- Background denormalized counters (`postCount`, `commentCount`, `replyCount`, `reactionCounts`) update with `{ timestamps: false }` so peer replies/reactions never invalidate authors' `expectedUpdatedAt` edit tokens.
- Reactions use separate `community_reactions` collection (`idx_comm_reaction_unique`) with linearizable `findOneAndUpdate({ new: false })` + `findOneAndDelete` + commutative atomic `$inc` counts — proven race-safe under simultaneous burst tests without multi-document transaction requirements.

---

## 9. Moderation Architecture

- Non-author members can report active posts/comments with controlled reasons (`spam`, `harassment`, `inappropriate_content`, `misleading_information`, `academic_misconduct`, `other`). Duplicate open reports return `409 REPORT_ALREADY_PENDING`; self-reports return `400 CANNOT_REPORT_OWN_CONTENT`.
- Teachers (assigned batch) and authorized admins can dismiss reports, remove target content safely (with cascading comment soft-deletion & attachment purge), warn authors, lock/unlock individual discussions, lock communities, and edit community guidelines — all recorded in append-only `CommunityModerationLog`.

---

## 10. Attachment Security

- Reuses Module 19 strict upload limits (`5 MB` file cap, max `5` files per post), filename sanitization, allowed MIME/extension allowlist (`.pdf`, `.png`, `.jpg`, `.jpeg`, `.webp`, `.txt`, `.csv`, `.doc`, `.docx`), and magic-byte header validation (`validateAttachmentFile`).
- Rejects client-supplied attachment URLs; streams downloads strictly after verifying community membership + active owning post status, setting `X-Content-Type-Options: nosniff` and `Cache-Control: no-store`.

---

## 11. Error-Handling Verification

- **Frontend:** `ReactionBar` executes reversible optimistic state and automatically rolls back to authoritative server counts on API errors; `CommunityPostEditor` preserves saved drafts and displays itemized failures if an attachment upload fails post-creation; `CommunityErrorState`, `PostDetailsModal`, `ModerationQueue`, and `CommunityPage` provide clear retry controls, confirmation dialogs, and inline form validation.
- **Backend & DB:** Invalid ObjectIds (`400`), Zod strict unknown-key rejection (`400`), missing entities (`404`), `CONCURRENT_MODIFICATION` (`409`), `PIN_LIMIT_REACHED` (`409`), `DISCUSSION_LOCKED` / `COMMUNITY_LOCKED` / `COMMUNITY_INACTIVE` (`409`), duplicate retry keys (`clientRequestId` deduplication), `INVALID_FILE_SIGNATURE` (`400`), `ATTACHMENT_LIMIT_REACHED` (`400`), `FILE_TOO_LARGE` (`413`), and `DATABASE_UNAVAILABLE` (`503`).

---

## 12. Functional Test Results (`node server/scripts/run-tests.js community.`)

- `tests/unit/community.model.test.js`: **3/3 passed**
- `tests/api/community.api.test.js`: **1/1 passed** (sync, CRUD, deduplication, concurrency lock, pinning order, attachments)
- `tests/api/community.comments.test.js`: **1/1 passed** (comments, 1-level replies, depth limit, cross-post block, deduplication, edit, locks, cascading delete)
- `tests/api/community.reactions.test.js`: **1/1 passed** (add, switch, remove, concurrent burst reconciliation, policy disable)
- `tests/api/community.moderation.test.js`: **1/1 passed** (reports, dup/self-report guards, queue review, `USER_WARNED` log, lock controls)
- `tests/unit/community.client-presentation.test.js`: **1/1 passed**

---

## 13. Integration Test Results

- **`dashboard.client-logic.test.js`:** Passed cleanly inside full suite confirming `/dashboard/communities`, `implementedRoutes.js`, 5-role `navigation.jsx`, `BatchDetailsPage.jsx` links, PWA service worker `noStore` guarantees, and zero `dangerouslySetInnerHTML`.
- **Full Backend Regression (`npm --prefix server test`):** **1,937/1,937 passed** across **412 suites** (`0` failed, `0` skipped, `0` cancelled, duration `411373.3729ms`).
- **Lint & Vite Production Build:** Server ESLint `0` errors; Client ESLint `0` errors; `vite build` transformed `3,101` modules in `14.21s` generating `dist/sw.js` (`1486.91 KiB` precache).

---

## 14. Security Test Results (`tests/security/community.security.test.js`)

- **3/3 security suites passed**, proving anonymous `401 + no-store`, `superAdmin`/`adminNoBranch` blocking, author PII stripping, student/teacher batch isolation + instant access loss on removal/unassignment, conservative opt-in parent read-only enforcement + guardian unlink revocation, cross-tenant `404`, and `BRANCH_SUSPENDED`/`BRANCH_ARCHIVED` write enforcement.

---

## 15. Performance Considerations

- Feed (`idx_comm_post_feed`), comment thread (`idx_comm_comment_thread`), reaction (`idx_comm_reaction_unique`), and moderation queue (`idx_comm_report_queue`) queries use leading `instituteId` compound indexes and explicit pagination (`feed` capped at `50/page`, comments at `100/page`).
- Reactions and comments reside in separate collections rather than unbounded embedded arrays, bounding `CommunityPost` document size permanently.
- `hydratePosts` batches author user queries (`$in`) and user reaction lookups cleanly in `O(1)` DB roundtrips per feed page.

---

## 16. Git Commit History Verification (`>= 10` Meaningful Commits)

1. `98ae8aa` — `feat(module-20): establish community architecture` (Sprint 01)
2. `81db8eb` — `feat(module-20): add community database models` (Sprint 02)
3. `72e32f4` — `feat(module-20): implement community and post APIs` (Sprint 03)
4. `8776e74` — `feat(module-20): implement comments and replies` (Sprint 04)
5. `009c627` — `feat(module-20): add community reactions` (Sprint 05)
6. `93f803f` — `feat(module-20): build community feed interface` (Sprint 06)
7. `7df6246` — `feat(module-20): implement discussion UI and attachments` (Sprint 07)
8. `d71801e` — `feat(module-20): add moderation and community controls` (Sprint 08)
9. `120ba0d` — `feat(module-20): integrate permissions and improve UX` (Sprint 09)
10. `99d001e` — `feat(module-20): complete integration and stabilization` (Sprint 10)
11. Final audit/registry verification commit containing this report and `MODULE_REGISTRY.md` update.

Zero empty commits, zero fabricated commits, zero committed `.env` or secret files.

---

## 17. Remaining Issues

- Pre-existing Vite chunk-size warning (`dist/assets/index-xtZfREe9.js` at `1,451.50 kB`) can be improved later via route-level `React.lazy()` splitting across existing dashboard modules without altering backend or client contracts.
- Optional direct Cloudinary remote object cleanup hook can be plugged into `communityAttachments.service.js` / `announcementAttachments.service.js` when cloud object storage is enabled outside private MongoDB binary mode.

---

## 18. Final Decision

> **PASS** — Module 20 (Batch Community & Discussion System) satisfies every strict MERN, database integrity, multi-tenant isolation, RBAC, batch membership, moderation, error-handling, automated verification (`1,937/1,937`), Vite PWA build, and Git commit discipline requirement on `main`, and is **authorized to proceed to Module 21**.
