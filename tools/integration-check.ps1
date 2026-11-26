<#
# DIKSHA INTEGRATION PRE-MERGE CHECK
# Usage:
#   .\integration-check.ps1 -Branch "feature/module-13-course-subjects"
#   .\integration-check.ps1 -Branch "feature/module-10-parent-management" -DryRun
#   .\integration-check.ps1 -Branch "feature/module-14-academic-sessions" -RunAudit
#>

[CmdletBinding()]
param(
    [Parameter(Mandatory = $true, Position = 0, HelpMessage = "Candidate branch name (e.g., feature/module-13-course-subjects)")]
    [string]$Branch,

    [Parameter(Mandatory = $false, Position = 1)]
    [string]$TargetBranch = "main",

    [Parameter(Mandatory = $false)]
    [switch]$DryRun,

    [Parameter(Mandatory = $false)]
    [switch]$RunAudit
)

$ErrorActionPreference = "SilentlyContinue"

# ------------------------------------------------------------
# Utility & Output Functions
# ------------------------------------------------------------

function Write-Section($title) {
    Write-Host ""
    Write-Host "------------------------------------------------------------"
    Write-Host $title
    Write-Host "------------------------------------------------------------"
}

function PASS($message) {
    Write-Host "[PASS] $message" -ForegroundColor Green
    $global:PASS_COUNT++
}

function WARN($message) {
    Write-Host "[WARN] $message" -ForegroundColor Yellow
    $global:WARN_COUNT++
}

function FAIL($message) {
    Write-Host "[FAIL] $message" -ForegroundColor Red
    $global:FAIL_COUNT++
}

function INFO($message) {
    Write-Host "[INFO] $message" -ForegroundColor Cyan
}

# ------------------------------------------------------------
# Initialization
# ------------------------------------------------------------

$global:PASS_COUNT = 0
$global:WARN_COUNT = 0
$global:FAIL_COUNT = 0

Write-Host ""
Write-Host "============================================================"
Write-Host "        DIKSHA INTEGRATION PRE-MERGE CHECK"
Write-Host "============================================================"
Write-Host "Candidate Branch : $Branch"
Write-Host "Target Branch    : $TargetBranch"
Write-Host "DryRun Mode      : $(if ($DryRun) { 'ENABLED' } else { 'DISABLED' })"
Write-Host "Architecture Audit: $(if ($RunAudit) { 'ENABLED' } else { 'SKIPPED' })"
Write-Host "Execution Date   : $(Get-Date)"
Write-Host ""

$REPO_ROOT = (git rev-parse --show-toplevel 2>$null)
if (-not $REPO_ROOT) {
    $REPO_ROOT = (Get-Location).Path
}

# ------------------------------------------------------------
# Check 1: Branch Existence
# ------------------------------------------------------------

Write-Section "01. BRANCH EXISTENCE CHECK"

$branchVerify = git rev-parse --verify $Branch 2>$null
if ($LASTEXITCODE -ne 0 -or -not $branchVerify) {
    # Check if remote branch exists
    $remoteVerify = git rev-parse --verify "origin/$Branch" 2>$null
    if ($LASTEXITCODE -eq 0 -and $remoteVerify) {
        WARN "Branch '$Branch' exists only on remote 'origin/$Branch'."
        $branchSha = $remoteVerify.Trim()
    }
    else {
        FAIL "Candidate branch '$Branch' does not exist in local or remote repository."
        Write-Host ""
        Write-Host "Summary: $global:PASS_COUNT PASS, $global:WARN_COUNT WARN, $global:FAIL_COUNT FAIL"
        exit 1
    }
}
else {
    $branchSha = $branchVerify.Trim()
    PASS "Candidate branch '$Branch' verified."
}

Write-Host "Commit SHA: $branchSha"

$targetVerify = git rev-parse --verify $TargetBranch 2>$null
if ($LASTEXITCODE -ne 0 -or -not $targetVerify) {
    FAIL "Target branch '$TargetBranch' does not exist."
    Write-Host ""
    Write-Host "Summary: $global:PASS_COUNT PASS, $global:WARN_COUNT WARN, $global:FAIL_COUNT FAIL"
    exit 1
}
else {
    INFO "Target branch '$TargetBranch' verified (SHA: $($targetVerify.Trim().Substring(0, [System.Math]::Min(7, $targetVerify.Trim().Length))))."
}

# ------------------------------------------------------------
# Check 2: Working Tree State
# ------------------------------------------------------------

Write-Section "02. WORKING TREE STATE"

$worktreeRaw = git worktree list --porcelain 2>$null
$worktreeMap = @{}
$currentPath = ""

foreach ($line in $worktreeRaw) {
    $trimmed = $line.Trim()
    if ($trimmed -match "^worktree\s+(.+)$") {
        $currentPath = $matches[1]
    }
    elseif ($trimmed -match "^branch\s+refs/heads/(.+)$") {
        $bName = $matches[1]
        if ($currentPath) {
            $worktreeMap[$bName] = $currentPath
        }
    }
}

$matchedWorktree = $worktreeMap[$Branch]

if ($matchedWorktree -and (Test-Path $matchedWorktree)) {
    INFO "Found active worktree for '$Branch': $matchedWorktree"
    $wtStatus = git -C $matchedWorktree status --porcelain 2>$null
    if ($null -eq $wtStatus -or $wtStatus.Count -eq 0 -or [string]::IsNullOrWhiteSpace($wtStatus)) {
        PASS "Working tree for branch '$Branch' is clean."
    }
    else {
        $dirtyCount = @($wtStatus).Count
        FAIL "Working tree at '$matchedWorktree' is DIRTY ($dirtyCount uncommitted file(s)). Must be clean before merge."
    }
}
else {
    WARN "No dedicated worktree found for branch '$Branch'. (Changes may only exist in git ref history)."
}

# ------------------------------------------------------------
# Check 3: Commits Analysis
# ------------------------------------------------------------

Write-Section "03. COMMITS ANALYSIS"

$revCount = git rev-list --count "$TargetBranch..$Branch" 2>$null
if ($LASTEXITCODE -eq 0 -and $revCount) {
    $commitsAhead = [int]$revCount
    Write-Host "Commits ahead of '$TargetBranch': $commitsAhead"
    if ($commitsAhead -gt 0) {
        PASS "Branch has $commitsAhead commit(s) ready for integration."
    }
    else {
        WARN "Branch '$Branch' is 0 commits ahead of '$TargetBranch' (no new commits to merge)."
    }
}
else {
    WARN "Unable to count commits between '$TargetBranch' and '$Branch'."
}

$changedFiles = git diff --name-only "$TargetBranch..$Branch" 2>$null
$changedFilesList = @()
if ($changedFiles) {
    $changedFilesList = @($changedFiles | Where-Object { -not [string]::IsNullOrWhiteSpace($_) })
}

Write-Host "Total files changed: $($changedFilesList.Count)"
if ($changedFilesList.Count -gt 0) {
    INFO "Changed files summary:"
    foreach ($f in $changedFilesList | Select-Object -First 10) {
        Write-Host "  - $f" -ForegroundColor Gray
    }
    if ($changedFilesList.Count -gt 10) {
        Write-Host "  ... and $($changedFilesList.Count - 10) more" -ForegroundColor Gray
    }
}

# ------------------------------------------------------------
# Check 4: Shared File Detection
# ------------------------------------------------------------

Write-Section "04. SHARED FILE DETECTION"

$detectedSharedFiles = @()

foreach ($file in $changedFilesList) {
    $normFile = $file.Replace("\", "/")
    
    # Check server/src/app.js
    if ($normFile -ieq "server/src/app.js") {
        $detectedSharedFiles += $file
        WARN "Shared file modified: $file (Coordinate with Integration Manager for route registration)"
        continue
    }

    # Check client/src/App.jsx
    if ($normFile -ieq "client/src/App.jsx") {
        $detectedSharedFiles += $file
        WARN "Shared file modified: $file (Coordinate with Integration Manager for navigation/routing)"
        continue
    }

    # Check server/src/authorization/*
    if ($normFile -imatch "^server/src/authorization/") {
        $detectedSharedFiles += $file
        WARN "Shared file modified: $file (Core authorization modified; coordinate with Integration Manager)"
        continue
    }

    # Files in server/src/models/ not in a subdirectory (e.g. server/src/models/User.js)
    if ($normFile -imatch "^server/src/models/[^/]+\.js$") {
        $detectedSharedFiles += $file
        WARN "Shared root model modified: $file (Root schema change; coordinate with Integration Manager)"
        continue
    }
}

if ($detectedSharedFiles.Count -eq 0) {
    PASS "No restricted shared files modified. Branch is fully isolated."
}
else {
    WARN "Total shared file(s) requiring integration coordination: $($detectedSharedFiles.Count)"
}

# ------------------------------------------------------------
# Check 5: Conflict Detection
# ------------------------------------------------------------

Write-Section "05. CONFLICT DETECTION"

if ($DryRun) {
    $mergeBase = git merge-base $TargetBranch $Branch 2>$null
    if ($mergeBase) {
        INFO "Common ancestor (merge-base): $($mergeBase.Trim())"
        $divergenceCount = git rev-list --count "$mergeBase..$TargetBranch" 2>$null
        INFO "Target branch '$TargetBranch' is $divergenceCount commit(s) ahead of merge base."
    }
    WARN "Conflict merge simulation skipped due to -DryRun switch."
}
else {
    # Perform non-destructive merge simulation
    INFO "Simulating merge into '$TargetBranch'..."

    $originalBranch = (git rev-parse --abbrev-ref HEAD 2>$null).Trim()
    $statusPreCheck = git status --porcelain 2>$null
    $hasUncommittedChanges = ($null -ne $statusPreCheck -and $statusPreCheck.Count -gt 0 -and -not [string]::IsNullOrWhiteSpace($statusPreCheck))

    $stashed = $false
    if ($hasUncommittedChanges) {
        INFO "Stashing local uncommitted changes before merge simulation..."
        git stash push -m "integration-check-temporary-stash" 2>$null | Out-Null
        $stashed = $true
    }

    $switched = $false
    if ($originalBranch -ne $TargetBranch) {
        git checkout $TargetBranch 2>$null | Out-Null
        $switched = $true
    }

    # Attempt merge with --no-commit --no-ff
    $mergeOutput = git merge --no-commit --no-ff $Branch 2>&1
    $mergeExitCode = $LASTEXITCODE

    # Check for unmerged files / conflicts
    $unmergedFiles = git diff --name-only --diff-filter=U 2>$null
    $hasConflicts = ($mergeExitCode -ne 0 -or ($null -ne $unmergedFiles -and $unmergedFiles.Count -gt 0))

    if ($hasConflicts) {
        FAIL "Merge conflicts detected when merging '$Branch' into '$TargetBranch'."
        if ($unmergedFiles) {
            foreach ($uf in $unmergedFiles) {
                Write-Host "  [CONFLICT] $uf" -ForegroundColor Red
            }
        }
        else {
            Write-Host "  $mergeOutput" -ForegroundColor Red
        }
        git merge --abort 2>$null | Out-Null
    }
    else {
        PASS "Clean merge simulated successfully into '$TargetBranch' (no conflicts detected)."
        git merge --abort 2>$null | Out-Null
    }

    # Restore initial state
    if ($switched) {
        git checkout $originalBranch 2>$null | Out-Null
    }

    if ($stashed) {
        INFO "Restoring stashed changes..."
        git stash pop 2>$null | Out-Null
    }
}

# ------------------------------------------------------------
# Check 6: Architecture Audit
# ------------------------------------------------------------

if ($RunAudit) {
    Write-Section "06. ARCHITECTURE AUDIT"

    $auditScript = Join-Path $REPO_ROOT "tools\verify-diksha.ps1"
    if (Test-Path $auditScript) {
        INFO "Executing verify-diksha.ps1..."
        powershell -ExecutionPolicy Bypass -File $auditScript
        if ($LASTEXITCODE -eq 0) {
            PASS "Architecture verification passed."
        }
        else {
            FAIL "Architecture verification reported compliance issues (exit code $LASTEXITCODE)."
        }
    }
    else {
        WARN "verify-diksha.ps1 not found at '$auditScript'."
    }
}

# ------------------------------------------------------------
# Final Summary
# ------------------------------------------------------------

Write-Section "07. FINAL SUMMARY"

Write-Host "PASS : $global:PASS_COUNT" -ForegroundColor Green
Write-Host "WARN : $global:WARN_COUNT" -ForegroundColor Yellow
Write-Host "FAIL : $global:FAIL_COUNT" -ForegroundColor Red
Write-Host ""

if ($global:FAIL_COUNT -eq 0 -and $global:WARN_COUNT -eq 0) {
    Write-Host "============================================================"
    Write-Host "  STATUS: READY FOR MERGE (ALL CHECKS PASSED)" -ForegroundColor Green
    Write-Host "============================================================"
    exit 0
}
elseif ($global:FAIL_COUNT -eq 0) {
    Write-Host "============================================================"
    Write-Host "  STATUS: READY WITH WARNINGS (COORDINATION REQUIRED)" -ForegroundColor Yellow
    Write-Host "============================================================"
    exit 0
}
else {
    Write-Host "============================================================"
    Write-Host "  STATUS: FAILED (RESOLVE ISSUES BEFORE MERGING)" -ForegroundColor Red
    Write-Host "============================================================"
    exit 1
}
