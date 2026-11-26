# ============================================================
# DIKSHA WORKTREE STATUS REPORT
# MERN + JAVASCRIPT + JSX + PWA
# ============================================================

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
}

function WARN($message) {
    Write-Host "[WARN] $message" -ForegroundColor Yellow
}

function FAIL($message) {
    Write-Host "[FAIL] $message" -ForegroundColor Red
}

function INFO($message) {
    Write-Host "[INFO] $message" -ForegroundColor Cyan
}

# ------------------------------------------------------------
# Banner
# ------------------------------------------------------------

Write-Host ""
Write-Host "============================================================"
Write-Host "        DIKSHA WORKTREE STATUS REPORT"
Write-Host "============================================================"
Write-Host "Execution Date : $(Get-Date)"
Write-Host ""

# ------------------------------------------------------------
# Repo Root Resolution
# ------------------------------------------------------------

$REPO_ROOT = (git rev-parse --show-toplevel 2>$null)
if (-not $REPO_ROOT) {
    $REPO_ROOT = (Get-Location).Path
}
INFO "Repository Root: $REPO_ROOT"

# ------------------------------------------------------------
# Worktree Discovery & Parsing
# ------------------------------------------------------------

Write-Section "01. DISCOVERING WORKTREES"

$rawOutput = git worktree list --porcelain 2>$null
if (-not $rawOutput) {
    FAIL "Unable to retrieve git worktree list or not a git repository."
    exit 1
}

$worktrees = @()
$currentEntry = @{}

foreach ($line in $rawOutput) {
    $trimmed = $line.Trim()
    if ($trimmed -eq "") {
        if ($currentEntry.Count -gt 0) {
            $worktrees += [PSCustomObject]$currentEntry
            $currentEntry = @{}
        }
        continue
    }

    if ($trimmed -match "^worktree\s+(.+)$") {
        $currentEntry["Path"] = $matches[1]
    }
    elseif ($trimmed -match "^HEAD\s+([0-9a-fA-F]+)$") {
        $currentEntry["HEAD"] = $matches[1]
    }
    elseif ($trimmed -match "^branch\s+refs/heads/(.+)$") {
        $currentEntry["Branch"] = $matches[1]
    }
    elseif ($trimmed -match "^detached$") {
        $currentEntry["Branch"] = "(detached HEAD)"
    }
    elseif ($trimmed -match "^bare$") {
        $currentEntry["Bare"] = $true
    }
    elseif ($trimmed -match "^prunable\s*(.*)$") {
        $currentEntry["Prunable"] = $true
    }
}

if ($currentEntry.Count -gt 0) {
    $worktrees += [PSCustomObject]$currentEntry
}

INFO "Total registered worktrees found: $($worktrees.Count)"

# Filter out Claude internal worktrees and invalid paths
$evaluatedWorktrees = @()
foreach ($wt in $worktrees) {
    $path = $wt.Path
    if ($path -match "[/\\].claude([/\\]|$)" -or $path -match "claude") {
        continue
    }
    $evaluatedWorktrees += $wt
}

INFO "Module & Target worktrees to evaluate (excluding .claude): $($evaluatedWorktrees.Count)"

# ------------------------------------------------------------
# Worktree Evaluation Loop
# ------------------------------------------------------------

Write-Section "02. WORKTREE DETAILS & STATUS"

$cleanCount = 0
$dirtyCount = 0
$missingCount = 0
$totalCommitsAhead = 0

foreach ($wt in $evaluatedWorktrees) {
    $path = $wt.Path
    $branch = if ($wt.Branch) { $wt.Branch } else { "(unknown)" }
    $head = if ($wt.HEAD) { $wt.HEAD.Substring(0, [System.Math]::Min(7, $wt.HEAD.Length)) } else { "unknown" }

    Write-Host ""
    Write-Host "============================================================" -ForegroundColor DarkGray
    Write-Host "Worktree : $path" -ForegroundColor White

    if (-not (Test-Path $path)) {
        FAIL "Path does not exist on filesystem: $path"
        $missingCount++
        continue
    }

    Write-Host "Branch   : $branch"
    Write-Host "Commit   : $head"

    # 1. Clean / Dirty Check
    $statusOutput = git -C $path status --porcelain 2>$null
    $isClean = ($null -eq $statusOutput -or $statusOutput.Count -eq 0 -or [string]::IsNullOrWhiteSpace($statusOutput))

    if ($isClean) {
        PASS "Working tree is clean."
        $cleanCount++
    }
    else {
        $dirtyFilesCount = @($statusOutput).Count
        WARN "Working tree is DIRTY ($dirtyFilesCount modified/untracked file(s))."
        $dirtyCount++
    }

    # 2. Commits Ahead of Main
    $commitsAhead = 0
    if ($branch -eq "main" -or $branch -eq "refs/heads/main") {
        INFO "Tracking branch: main (base branch)"
    }
    elseif ($branch -eq "(detached HEAD)") {
        INFO "HEAD is detached; calculating ahead of main for commit $head"
        $revCount = git rev-list --count "main..$head" 2>$null
        if ($LASTEXITCODE -eq 0 -and $revCount) {
            $commitsAhead = [int]$revCount
            INFO "Commits ahead of main: $commitsAhead"
            $totalCommitsAhead += $commitsAhead
        }
        else {
            WARN "Could not compute commit count ahead of main for detached HEAD."
        }
    }
    else {
        $revCount = git rev-list --count "main..$branch" 2>$null
        if ($LASTEXITCODE -eq 0 -and $revCount) {
            $commitsAhead = [int]$revCount
            if ($commitsAhead -gt 0) {
                PASS "Commits ahead of main: $commitsAhead"
            }
            else {
                INFO "Commits ahead of main: 0 (up-to-date or behind)"
            }
            $totalCommitsAhead += $commitsAhead
        }
        else {
            WARN "Unable to determine commit divergence from main for branch '$branch'."
        }
    }

    # 3. Last Commit Metadata
    $commitDate = git -C $path log -1 --format="%ci" 2>$null
    $commitMsg = git -C $path log -1 --format="%s" 2>$null

    if ($commitDate) {
        Write-Host "Last Date: $commitDate" -ForegroundColor Gray
    }
    if ($commitMsg) {
        Write-Host "Last Msg : $commitMsg" -ForegroundColor Gray
    }
}

# ------------------------------------------------------------
# Summary Report
# ------------------------------------------------------------

Write-Section "03. SUMMARY REPORT"

Write-Host "Total Worktrees Evaluated : $($evaluatedWorktrees.Count)"
Write-Host "Clean Worktrees           : $cleanCount" -ForegroundColor Green
if ($dirtyCount -gt 0) {
    Write-Host "Dirty Worktrees           : $dirtyCount" -ForegroundColor Yellow
}
else {
    Write-Host "Dirty Worktrees           : 0" -ForegroundColor Green
}

if ($missingCount -gt 0) {
    Write-Host "Missing Worktrees         : $missingCount" -ForegroundColor Red
}

Write-Host "Total Commits Ahead (All) : $totalCommitsAhead" -ForegroundColor Cyan
Write-Host ""

if ($dirtyCount -eq 0 -and $missingCount -eq 0) {
    PASS "All active module worktrees are in a clean state."
}
else {
    WARN "One or more worktrees have uncommitted changes or are missing."
}
Write-Host ""
