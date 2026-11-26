# DIKSHA Shared Contracts & Coordination Protocol

**Last Updated:** 2026-10-12  
**Canonical Root:** `C:\Users\ASUS\OneDrive\Desktop\DIKSHA`  
**Target Branch:** `main`  
**Governing Authority:** Integration Manager

---

## 1. Purpose

In a distributed, parallel development architecture using git worktrees, shared central configuration files represent primary **collision hotspots**. When multiple feature modules modify common bootstrapping, routing, or permission files simultaneously, merge conflicts, non-deterministic runtime regressions, and broken builds occur.

This document defines the inventory of shared platform files, establishes their risk profiles, and specifies the required coordination protocols for updating shared contracts across modules.

---

## 2. Shared Files Inventory

| File | Risk Level | Modules That May Touch It | Coordination Required |
|:---|:---:|:---|:---|
| `server/src/app.js` | 🔴 HIGH | All modules (route registration) | Integration Manager must coordinate |
| `client/src/App.jsx` | 🔴 HIGH | All modules (client routes) | Integration Manager must coordinate |
| `server/src/authorization/permissions.js` | 🔴 HIGH | All modules (new permissions) | Follow `resource.action` pattern |
| `server/src/authorization/roles.js` | 🟡 MEDIUM | Rarely changed | Integration Manager approval |
| Sidebar / navigation components | 🟡 MEDIUM | All modules with UI | Integration Manager must coordinate |
| `server/src/models/` index | 🟡 MEDIUM | All modules with models | Use module sub-directories |
| `client/src/services/` | 🟢 LOW | Each module has own service | Keep module-specific |
| `client/src/constants/` | 🟡 MEDIUM | Route/API constants | Additive only |

---

## 3. Coordination Protocol: The 5 Rules

All feature development teams and automated subagents must strictly adhere to the following five rules when touching or planning changes to shared files:

### Rule 1: Additive-Only Changes
Modifications to shared contract files (e.g., `permissions.js`, constants, route files) must be strictly additive. Deleting, renaming, or mutating existing keys, middleware order, or shared exported types is prohibited without global architectural review.

### Rule 2: Module Sub-directory Scoping
Never place module-specific controllers, services, models, or components directly in shared root directories.
- Models must reside in `server/src/models/<module_name>/` or export cleanly without naming collisions.
- Services must reside in `client/src/services/<module_name>/` or isolated service files.
- UI views must reside in `client/src/pages/<module_name>/` or `client/src/components/<module_name>/`.

### Rule 3: Uniform Permission Naming Pattern
Permissions introduced into `server/src/authorization/permissions.js` must strictly adhere to the established pattern:
```javascript
MODULE_ACTION: 'module:action' // e.g., COURSE_CREATE: 'course:create', BATCH_ASSIGN: 'batch:assign'
```
Wildcards or non-namespaced permissions are forbidden.

### Rule 4: Clean Mounting in App Bootstrappers
When registering routes in `server/src/app.js` or `client/src/App.jsx`:
- Mount the entire module route router under a single prefixed mount point (e.g., `/api/v1/courses`, `/courses/*`).
- Do not interleave module routes across disparate sections of the file. Group imports alphabetically or by module ID.

### Rule 5: Zero-Interference Sidebar Additions
Sidebar and navigation items must be registered via data-driven configuration objects rather than hardcoded JSX tree alterations. Changes must only append menu entries filtered by the module's corresponding permissions.

---

## 4. How to Request a Shared File Modification

If a module requires changes to a HIGH or MEDIUM risk shared file:

1. **Prepare Diff**: Generate a minimal git diff of the proposed addition against the latest `main`.
2. **Submit Integration Ticket/Issue**: Provide:
   - Module ID and Branch Name.
   - Target shared file(s).
   - Rationale and exact code snippet to be added.
   - Confirmation that the addition is purely additive and non-breaking.
3. **Integration Manager Review**: The Integration Manager verifies whether the change collides with other in-flight modules.
4. **Staging / Cherry-Pick**: If approved, the Integration Manager either:
   - Pre-merges the stub/constant to `main` so all worktrees can pull it cleanly, OR
   - Approves local integration with rehearsal verification planned during Gate 3/Gate 6.

---

## 5. Conflict Resolution Process

If a conflict occurs in a shared file during merge rehearsal or integration:

```
[Conflict Detected]
         │
         ▼
[1. Lock Target Branch] ➔ No further merges permitted until resolved
         │
         ▼
[2. Diff Analysis] ➔ Inspect conflicting regions: verify if change is additive or mutating
         │
         ▼
[3. Rebase onto Latest main] ➔ Module worktree runs `git fetch origin` & `git rebase main`
         │
         ▼
[4. Architectural Review] ➔ If routes/permissions collide, Integration Manager resolves ordering
         │
         ▼
[5. Re-run Verification Suite] ➔ Execute `tools/verify-diksha.ps1` and unit tests
```

- **Resolution Principle**: Under no circumstances should conflict markers (`<<<<<<<`, `=======`, `>>>>>>>`) be resolved by deleting another module's previously integrated code.
- If two modules claim the same route endpoint or permission key, the Integration Manager will assign distinct namespaces before permitting merge completion.
