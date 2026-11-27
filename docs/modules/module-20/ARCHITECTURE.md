# Module 20 — Batch Community & Discussion System: Architecture & Design

**Date:** 2026-11-27  
**Prerequisite Audit:** [`docs/audits/module-01-to-19-audit.md`](../../audits/module-01-to-19-audit.md) (**PASS**)  
**Stack:** Strict MERN (`MongoDB + Mongoose + Express + Node + React 18 + Vite 5 + Tailwind CSS + Axios + Zod + Multer`, `.js` / `.jsx` only)

---

## 1. Domain Scope & Existing Entity Reuse

Module 20 provides batch-isolated discussion spaces integrating directly with existing DIKSHA models without creating duplicate user, membership, or batch stores:

- **`Institute`** (`instituteId` immutable): Extended cleanly with configurable `settings.communityPostTypes` and `settings.communityAllowParentReadOnly` defaults.
- **`Batch`** (`batchId` unique per community inside `instituteId`): Canonical membership source (`students.studentId`, `tutors.tutorId`, `branchId`, `status`, `archivedAt`).
- **`AcademicSession`** (optional `academicSessionId`): Validated inside `instituteId` (resolved from explicit assignment, batch timetables, or current active session).
- **`User` / `Student` / `Tutor` / `Parent` / `StudentGuardian`**: Live authentication & identity lookup on every request (ensuring student transfers, tutor unassignments, user deactivation, or guardian unlinking take effect immediately).

---

## 2. Database Models & Indexes (`server/src/models/`)

All Module 20 collections enforce `tenantScope` (`instituteId` immutable) and explicit named indexes:

1. **`Community` (`communities` collection):**
   - `instituteId`, `branchId`, `batchId` (unique per tenant via `idx_community_batch_unique`), `academicSessionId`, `title`, `description`, `guidelines`, `pinnedGuidelines` (Boolean), `status` (`active | locked | inactive | archived`), `settings`:
     - `allowStudentPosts` (Boolean, default `true`)
     - `allowComments` (Boolean, default `true`)
     - `allowReplies` (Boolean, default `true`)
     - `allowReactions` (Boolean, default `true`)
     - `allowAttachments` (Boolean, default `true`)
     - `allowParentReadOnly` (Boolean, default `false` — explicit opt-in required!)
     - `maxPinnedPosts` (Number, default `3`, max `10`)
   - Auto-provisioned idempotently (or explicitly configured by owner/branch admin/assigned teacher) for active non-archived batches.

2. **`CommunityPost` (`community_posts` collection):**
   - `instituteId`, `communityId`, `batchId`, `branchId`, `authorId` (User ref), `authorRole`, `title` (optional short subject), `content`, `postType` (configurable, defaults to `General Discussion | Academic Question | Study Resource | Doubt | Assignment Discussion | Important Update`), `attachments` (server-validated metadata refs only), `status` (`active | removed | archived`), `isPinned`, `pinnedAt`, `pinnedBy`, `isLocked`, `lockedAt`, `lockedBy`, `editedAt`, bounded `editHistory` (latest 10 revisions capped with snippet), `commentCount`, `reactionCounts` (`{ like, helpful, celebrate }`), `clientRequestId` (optional idempotency key with partial unique index `{ instituteId, authorId, clientRequestId }` to defeat duplicate retry posts).
   - Pinning preserves original `createdAt`, enforces `community.settings.maxPinnedPosts` cleanly (either rejecting cleanly with `409 PIN_LIMIT_REACHED` or supporting explicit unpinning first so staff control what stays pinned).

3. **`CommunityComment` (`community_comments` collection):**
   - `instituteId`, `communityId`, `batchId`, `postId`, `authorId`, `authorRole`, `parentCommentId` (`null` for top-level comments; references a top-level comment on the SAME post only — **strictly 1-level reply depth**, forbidding multi-level recursive chains), `content`, `status` (`active | removed`), `editedAt`, `replyCount`, `reactionCounts` (`{ like, helpful, celebrate }`), `clientRequestId` (partial unique index `{ instituteId, postId, authorId, clientRequestId }`).

4. **`CommunityReaction` (`community_reactions` collection):**
   - Separate scalable collection (never embedded unbounded arrays inside posts/comments).
   - Unique compound index `idx_comm_reaction_unique` on `{ instituteId: 1, targetType: 1, targetId: 1, userId: 1 }` prevents duplicate reactions per user per post/comment while enabling clean atomic add/switch/remove (`like | helpful | celebrate`) and count reconciliation.

5. **`CommunityReport` (`community_reports` collection):**
   - `instituteId`, `communityId`, `batchId`, `targetType` (`post | comment`), `targetId`, `targetAuthorId`, `reporterId`, `reason` (`spam | harassment | inappropriate_content | misleading_information | academic_misconduct | other`), `description`, `status` (`pending | dismissed | content_removed | author_warned`), `reviewedBy`, `reviewedAt`, `resolutionNote`.
   - Partial unique index `idx_comm_report_unique_pending` on `{ instituteId: 1, reporterId: 1, targetType: 1, targetId: 1 }` where `status: 'pending'` prevents duplicate concurrent pending reports by the same user on the same item.

6. **`CommunityAttachment` (`community_attachments` collection):**
   - Private tenant-scoped binary attachment storage reusing `announcementAttachments.service.js` validators (`5 MB` limit, `.pdf/.png/.jpg/.jpeg/.webp/.txt/.csv/.doc/.docx`, MIME + magic-byte checks, SHA-256 checksum). Never accepts client URLs. Max `5` files per post.

7. **`CommunityModerationLog` (`community_moderation_logs` collection):**
   - Uses `tenantScope` + `appendOnly` plugins to record every rules change, lock/unlock, pin/unpin, post/comment soft-removal, report resolution, and author warning (`actorId`, `actorRole`, `targetUserId`, `action`, `reason`, `meta`).

---

## 3. Permissions & Role-Based Access Control (`permissions.js`)

New granular permissions under `COMMUNITY` in `server/src/authorization/permissions.js`:

- `community.read` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`)
- `community.read_child_feed` (`PARENT` — explicitly read-only & additionally gated by BOTH `Institute.settings.communityAllowParentReadOnly` / `Community.settings.allowParentReadOnly` AND active `StudentGuardian` enrollment!)
- `community.post` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`)
- `community.comment` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`)
- `community.react` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`)
- `community.report` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`, `STUDENT`)
- `community.pin` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`)
- `community.moderate` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`)
- `community.manage` (`INSTITUTE_ADMIN`, `BRANCH_ADMIN`, `TUTOR`)

`SUPER_ADMIN` holds **ZERO** community permissions (tenant discussion data is strictly isolated from platform admins). Branch admins without assigned branches receive `403 BRANCH_ACCESS_REQUIRED`. Parents hold **NO** write/post/comment/react/report/moderate permissions anywhere.

---

## 4. Author Privacy & Sanitization Rules

Community feeds, comment lists, and reaction summaries sanitize author projections strictly to:
- `{ id, fullName, role, avatarUrl }`
Never expose `phone`, `email`, `dateOfBirth`, `admissionNumber`, `address`, or tutor internal notes.

---

## 5. REST API Surface (`/api/communities`, mounted with `noStore`)

| Method & Route | Purpose & Controls |
|---|---|
| `GET /api/communities` | Lists batches/communities accessible to caller inside tenant scope (plus `meta`: configurable `postTypes`, reaction types, report reasons) |
| `GET /api/communities/:communityId` | Single community metadata, rules/guidelines, settings & caller capability flags |
| `PATCH /api/communities/:communityId` | Update community description, guidelines, status, and permission settings (`community.manage`) |
| `GET /api/communities/:communityId/feed` | Searchable, filterable (`postType`, `pinnedOnly`), paginated feed (pinned first, then `createdAt: -1`) + caller reaction states |
| `POST /api/communities/:communityId/posts` | Create post (`community.post`, checks `allowStudentPosts`, active community, idempotency `clientRequestId`) |
| `GET /api/communities/:communityId/posts/:postId` | Fetch single post detail |
| `PATCH /api/communities/:communityId/posts/:postId` | Edit post (author or authorized moderator), pin/unpin (`community.pin`), lock/unlock (`community.moderate`), optimistic lock `expectedUpdatedAt` |
| `DELETE /api/communities/:communityId/posts/:postId` | Soft-remove post (author or moderator), mark post comments/attachments non-accessible, log moderation action when moderator removes |
| `GET /api/communities/:communityId/posts/:postId/comments` | Paginated top-level comments (`parentCommentId = null`) with embedded latest/bounded replies or reply counts |
| `POST /api/communities/:communityId/posts/:postId/comments` | Create top-level comment or 1-level reply (blocks empty, locked post/community, deep >1 nesting, retry duplicate) |
| `PATCH /api/communities/:communityId/comments/:commentId` | Edit own comment (with `editedAt`) |
| `DELETE /api/communities/:communityId/comments/:commentId` | Soft-remove comment (author or moderator; updates `post.commentCount` accurately) |
| `POST /api/communities/:communityId/reactions` | Upsert/change reaction (`targetType: 'post'|'comment'`, `targetId`, `reactionType: 'like'|'helpful'|'celebrate'`) |
| `DELETE /api/communities/:communityId/reactions` | Remove caller reaction (`targetType`, `targetId`) |
| `POST /api/communities/:communityId/posts/:postId/attachments` | Upload validated attachment (author or moderator, max 5 files / 5 MB each) |
| `GET /api/communities/:communityId/attachments/:attachmentId/download` | Authorized binary download (`nosniff`, `no-store`) |
| `DELETE /api/communities/:communityId/posts/:postId/attachments/:attachmentId` | Remove unused/existing attachment cleanly |
| `POST /api/communities/:communityId/reports` | Report post or comment (`community.report`) |
| `GET /api/communities/:communityId/moderation` | List filtered moderation reports & `CommunityModerationLog` history (`community.moderate`) |
| `PATCH /api/communities/:communityId/moderation/:reportId` | Dismiss, remove target content, warn author (`community.moderate`) |
