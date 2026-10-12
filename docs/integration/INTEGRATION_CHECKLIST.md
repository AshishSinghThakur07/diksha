# DIKSHA Integration Gate Checklist

**Target Branch:** `main`  
**Tooling Script:** `tools/verify-diksha.ps1`  
**Protocol Version:** 1.0.0

---

## 1. Overview & Verification Lifecycle

Before any feature branch or worktree can be merged into `main`, it must successfully clear all **7 Quality & Security Gates** in sequence. Failure at any gate immediately halts the integration process and returns the module to `NEEDS_REWORK` status.

---

## 2. The 7-Gate Checklist Specification

### Gate 1: Isolation Verification
Verify that the worktree is completely clean, has zero untracked or uncommitted changes, and is positioned on the correct feature branch.

- [ ] Worktree is on the designated feature branch.
- [ ] No uncommitted modifications or untracked artifacts exist.

```powershell
# Command:
git -C <worktree> status --porcelain
git -C <worktree> branch --show-current

# Expected Outcome:
# Output of 'status --porcelain' must be completely empty.
# 'branch --show-current' must match feature/<module-name>.
```

---

### Gate 2: Dependency Verification
Confirm that all upstream prerequisite modules have reached `MERGED` status on `main` within `MODULE_REGISTRY.md`.

- [ ] All upstream dependencies listed in `docs/integration/DEPENDENCY_GRAPH.md` are verified as `MERGED`.
- [ ] No temporary mocks or stubs are used in place of merged upstream models.

```powershell
# Command:
# Inspect docs/integration/MODULE_REGISTRY.md and DEPENDENCY_GRAPH.md

# Expected Outcome:
# Upstream modules must show status: MERGED.
```

---

### Gate 3: Contract Compatibility
Examine all modified files against `docs/integration/SHARED_CONTRACTS.md` to identify collision risks.

- [ ] All changes to HIGH-risk shared files (`server/src/app.js`, `client/src/App.jsx`, `permissions.js`) are purely additive.
- [ ] Permissions follow the `resource.action` convention.
- [ ] Shared files are coordinated with the Integration Manager.

```powershell
# Command:
git -C <canonical_root> diff --name-only main..<branch>

# Expected Outcome:
# Modified shared files are identified and confirmed to follow additive-only coordination rules.
```

---

### Gate 4: Module Verification
Execute static analysis, type checking, production bundle builds, automated tests, and DIKSHA environment validation.

- [ ] Client production build succeeds without warnings/errors.
- [ ] Linter passes with zero violations.
- [ ] Automated unit and integration test suites pass.
- [ ] Platform verification script succeeds.

```powershell
# Commands:
cd <worktree>/client
npm run build
npm run lint
npm test

cd <worktree>
powershell -ExecutionPolicy Bypass -File tools/verify-diksha.ps1

# Expected Outcome:
# Build creates production dist successfully; tests and verify-diksha.ps1 pass with exit code 0.
```

---

### Gate 5: Security Verification
Perform architectural security audits focusing on multi-tenancy, RBAC, parameter sanitization, and credential handling.

- [ ] **Multi-Tenant Isolation**: All database queries strictly filter by `tenantId` (and `branchId` where applicable).
- [ ] **Authorization & RBAC**: Every exposed API route enforces authentication and required permissions middleware.
- [ ] **Input Validation**: Request bodies, params, and queries are validated with schemas before processing.
- [ ] **Secrets & Privacy**: No API keys, credentials, or secrets committed.

```powershell
# Commands:
git -C <worktree> diff main..<branch> | Select-String -Pattern "(tenantId|branchId|authenticate|authorize)"
git -C <worktree> diff main..<branch> | Select-String -Pattern "(password|secret|key|token)"

# Expected Outcome:
# Tenant scoping verified on models/queries; no plaintext secrets found.
```

---

### Gate 6: Merge Conflict Review (Rehearsal)
Execute a non-committing, non-fast-forward trial merge against `main` to verify zero conflicts.

- [ ] Merge rehearsal completes without merge conflicts.
- [ ] Staged diff contains expected module additions.
- [ ] Abort rehearsal cleanly to maintain branch state.

```powershell
# Commands:
cd <canonical_root>
git checkout main
git merge --no-commit --no-ff <branch>
git diff --cached
git merge --abort

# Expected Outcome:
# Merge executes cleanly with NO CONFLICT markers. Staged diff reviewed and merge cleanly aborted.
```

---

### Gate 7: Post-Merge Verification
Finalize the merge into `main`, execute verification across the integrated codebase, and update documentation.

- [ ] Merge committed to `main`.
- [ ] Full platform build and automated verification passes on `main`.
- [ ] `docs/integration/MODULE_REGISTRY.md` updated with `MERGED` status and commit SHA.

```powershell
# Commands:
cd <canonical_root>
git checkout main
git merge --no-ff <branch> -m "feat(integration): merge <branch> into main"
cd client && npm run build
powershell -ExecutionPolicy Bypass -File tools/verify-diksha.ps1

# Expected Outcome:
# Build, tests, and verify-diksha.ps1 exit with code 0 on the newly integrated main branch.
```

---

## 3. Copy-Paste Merge Execution Template

Use the template below for every module integration run. Record it in integration audit logs or PR descriptions.

```markdown
# Module Integration Execution Record

**Module ID & Name:** Module __ — ________________________  
**Branch:** `feature/________________________`  
**Worktree Path:** `________________________`  
**Commit SHA:** `________`  
**Integration Manager:** ________________________  
**Date:** YYYY-MM-DD  

---

### Gate Sign-off

- [ ] **Gate 1: Isolation Verification**
  - Command: `git -C <worktree> status --porcelain`
  - Result: Clean (exit 0, empty output)
  - Current Branch: ________________________

- [ ] **Gate 2: Dependency Verification**
  - Required Upstream Modules: ________________________
  - Status in `MODULE_REGISTRY.md`: Verified `MERGED`

- [ ] **Gate 3: Contract Compatibility**
  - Shared files modified: ________________________
  - Additive only: Yes / No
  - Coordination sign-off: Approved

- [ ] **Gate 4: Module Verification**
  - `client` build: PASS
  - `npm run lint`: PASS
  - `npm test`: PASS
  - `tools/verify-diksha.ps1`: PASS

- [ ] **Gate 5: Security Verification**
  - Tenant isolation audited: PASS
  - RBAC permissions enforced: PASS
  - Input validation confirmed: PASS
  - Zero secrets committed: PASS

- [ ] **Gate 6: Merge Conflict Review (Rehearsal)**
  - `git merge --no-commit --no-ff <branch>`: CLEAN / NO CONFLICTS
  - Rehearsal aborted: `git merge --abort` executed

- [ ] **Gate 7: Post-Merge Verification**
  - Integrated into `main` (Merge Commit: ________)
  - Post-merge build & `verify-diksha.ps1`: PASS
  - `MODULE_REGISTRY.md` updated to `MERGED`: Yes
```
