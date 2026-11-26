# DIKSHA Merge Protocol — Step-by-Step Reference

This document provides exact Git commands and decision trees for the Integration Manager to follow when merging a module into `main`.

## Prerequisites

- You have read `docs/integration/MODULE_REGISTRY.md` and confirmed the module status
- You have read `docs/integration/DEPENDENCY_GRAPH.md` and confirmed all upstream dependencies are MERGED
- You have read `docs/integration/SHARED_CONTRACTS.md` and identified any shared file risks
- The module's development session has provided a completion handoff report

---

## Step 1: Pre-Merge Discovery

```powershell
# Check current main state
cd C:\Users\ASUS\OneDrive\Desktop\DIKSHA
git status
git log --oneline -5
git branch -a

# Check all worktree states
powershell -ExecutionPolicy Bypass -File .\tools\worktree-status.ps1

# Check the candidate branch
git log --oneline main..feature/module-XX-name
git diff --stat main..feature/module-XX-name
```

**Decision:**
- If `main` is dirty → investigate and resolve before proceeding
- If candidate branch has no commits ahead → nothing to merge
- If candidate branch is dirty → coordinate with module session

## Step 2: Dependency Verification

```powershell
# Read the registry
cat docs\integration\MODULE_REGISTRY.md

# Verify upstream modules are MERGED
# For Module 10: check Module 09 is MERGED
# For Module 11: check Module 09 is MERGED
# For Module 12: check Modules 11, 13, 14 are MERGED
# For Modules 13, 14: no blocking dependencies
```

**Decision:**
- If any required dependency is NOT MERGED → STOP, mark module BLOCKED, report the blocker
- If all dependencies are MERGED → proceed to Step 3

## Step 3: Shared File Conflict Scan

```powershell
# List files changed by the candidate branch
git diff --name-only main..feature/module-XX-name

# Check for high-risk shared files
git diff --name-only main..feature/module-XX-name | Select-String -Pattern "server/src/app.js|client/src/App.jsx|authorization/permissions|authorization/roles"
```

**Decision:**
- If shared files are modified → review each change carefully, ensure it's additive and compatible
- If another module's files are modified → STOP, investigate cross-module contamination

## Step 4: Run Integration Check Script

```powershell
# Quick check (no audit)
powershell -ExecutionPolicy Bypass -File .\tools\integration-check.ps1 -Branch "feature/module-XX-name"

# Full check with architecture audit
powershell -ExecutionPolicy Bypass -File .\tools\integration-check.ps1 -Branch "feature/module-XX-name" -RunAudit
```

**Decision:**
- If any FAIL → STOP, record the failure, send remediation request to module session
- If only WARN → review each warning, decide if acceptable
- If all PASS → proceed to Step 5

## Step 5: Trial Merge

```powershell
# Ensure we're on main and clean
git checkout main
git status

# Attempt merge without committing
git merge --no-commit --no-ff feature/module-XX-name

# Check the result
git diff --cached --stat
git diff --cached  # Review actual changes

# Check for conflict markers in any file
git diff --cached | Select-String -Pattern "^[<>=]{7}"
```

**Decision:**
- If merge conflicts exist:
  ```powershell
  git merge --abort
  ```
  → STOP, record exact conflicting files, send to module session for resolution
- If merge is clean → proceed to Step 6 (do NOT commit yet)

## Step 6: Verify Merged State

```powershell
# While in the merged (uncommitted) state, run verification

# Architecture audit
powershell -ExecutionPolicy Bypass -File .\tools\verify-diksha.ps1

# Build
cd client && npm run build && cd ..

# Lint
npm run lint

# Tests
cd server && npm test && cd ..
```

**Decision:**
- If any check fails:
  ```powershell
  git merge --abort
  ```
  → STOP, record exact failure, send to module session
- If all pass → proceed to Step 7

## Step 7: Complete the Merge

```powershell
# Commit the merge with a descriptive message
git commit -m "Merge module-XX (Name) into main — verified, all gates passed"

# Record the merge commit SHA
git log -1 --format="%H %s"
```

## Step 8: Post-Merge Verification

```powershell
# Full verification on the committed merge
powershell -ExecutionPolicy Bypass -File .\tools\verify-diksha.ps1
cd server && npm test && cd ..
cd client && npm run build && cd ..
npm run lint

# Check that previously merged modules still work
# Run any regression tests
```

**Decision:**
- If post-merge verification fails:
  ```powershell
  # Revert the merge
  git revert -m 1 HEAD
  ```
  → STOP, record failure, investigate

## Step 9: Update Registry

Edit `docs/integration/MODULE_REGISTRY.md`:
- Change module status to `MERGED`
- Record the merge commit SHA
- Update verification status to `POST_MERGE_VERIFIED`
- Update merge readiness to `MERGED`
- Add the integration timestamp

```powershell
# Commit the registry update
git add docs/integration/MODULE_REGISTRY.md
git commit -m "docs(integration): mark module-XX as MERGED"
```

## Step 10: Downstream Re-Evaluation

After merging, check if any blocked modules are now unblocked:

```powershell
# Check the dependency graph
cat docs\integration\DEPENDENCY_GRAPH.md

# Example: After merging Module 09, Modules 10 and 11 become unblocked for merge
# After merging Modules 11, 13, 14 → Module 12 becomes unblocked
```

Update the integration queues and notify the relevant module sessions.

---

## Failure Remediation Template

When a gate fails, send this to the module session:

```
MODULE MERGE BLOCKED — Module XX (Name)

Gate: [which gate failed]
Branch: feature/module-XX-name
Commit: [SHA]

Failure details:
[exact error output]

Required action:
[what needs to be fixed]

After fixing:
1. Commit your fix to your branch
2. Report the new commit SHA
3. The Integration Manager will re-run verification

Current status: NEEDS_REWORK
```

---

## Emergency Procedures

### Revert a Bad Merge
```powershell
git revert -m 1 <merge-commit-SHA>
git commit -m "Revert module-XX merge — [reason]"
```

### Reset to Known Good State
```powershell
# Only if absolutely necessary — requires explicit approval
git log --oneline -20  # Find the last known good commit
git reset --hard <good-commit-SHA>  # DESTRUCTIVE — requires approval
```

### Worktree Recovery
```powershell
# If a worktree is corrupted
git worktree remove <path>
git worktree add <path> <branch>
```
