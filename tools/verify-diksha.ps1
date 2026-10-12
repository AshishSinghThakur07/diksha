# ============================================================
# DIKSHA MASTER ARCHITECTURE VERIFICATION
# MERN + JAVASCRIPT + JSX + PWA
# ============================================================

$ErrorActionPreference = "SilentlyContinue"

$ROOT = (Get-Location).Path

Write-Host ""
Write-Host "============================================================"
Write-Host "        DIKSHA MASTER ARCHITECTURE AUDIT"
Write-Host "============================================================"
Write-Host "Project: $ROOT"
Write-Host "Date   : $(Get-Date)"
Write-Host ""

# ------------------------------------------------------------
# Utility Functions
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
# Counters
# ------------------------------------------------------------

$PASS_COUNT = 0
$WARN_COUNT = 0
$FAIL_COUNT = 0

# ============================================================
# 01. FILE EXTENSION AUDIT
# ============================================================

Write-Section "01. FILE EXTENSION AUDIT"

$files = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.FullName -notmatch "\\node_modules\\" -and
        $_.FullName -notmatch "\\.git\\" -and
        $_.FullName -notmatch "\\.claude\\" -and
        $_.FullName -notmatch "\\dist\\" -and
        $_.FullName -notmatch "\\build\\"
    }

# Source files only (exclude docs/, tools/, markdown files) for contamination scanning
$sourceFiles = @($files | Where-Object {
    $_.FullName -notmatch "\\docs\\" -and
    $_.FullName -notmatch "\\tools\\" -and
    $_.Extension -ne ".md" -and
    $_.Extension -ne ".ps1"
})

$jsFiles  = @($files | Where-Object {$_.Extension -eq ".js"})
$jsxFiles = @($files | Where-Object {$_.Extension -eq ".jsx"})
$tsFiles  = @($files | Where-Object {$_.Extension -eq ".ts"})
$tsxFiles = @($files | Where-Object {$_.Extension -eq ".tsx"})

Write-Host "JavaScript (.js)  : $($jsFiles.Count)"
Write-Host "JSX (.jsx)        : $($jsxFiles.Count)"
Write-Host "TypeScript (.ts)  : $($tsFiles.Count)"
Write-Host "TSX (.tsx)        : $($tsxFiles.Count)"

if (($jsFiles.Count + $jsxFiles.Count) -gt 0) {
    PASS "JavaScript source files detected."
    $PASS_COUNT++
}
else {
    FAIL "No JavaScript source files detected."
    $FAIL_COUNT++
}

if (($tsFiles.Count + $tsxFiles.Count) -eq 0) {
    PASS "No TypeScript application source detected."
    $PASS_COUNT++
}
else {
    FAIL "TypeScript/TSX detected. DIKSHA requires JavaScript/JSX."
    $FAIL_COUNT++
}

# ============================================================
# 02. TYPESCRIPT CONTAMINATION
# ============================================================

Write-Section "02. TYPESCRIPT CONTAMINATION CHECK"

$tsConfig = Get-ChildItem -Recurse -File -Filter "tsconfig.json" |
    Where-Object {
        $_.FullName -notmatch "\\node_modules\\"
    }

if ($tsConfig.Count -eq 0) {
    PASS "No tsconfig.json found."
    $PASS_COUNT++
}
else {
    FAIL "tsconfig.json detected."
    $FAIL_COUNT++

    foreach ($file in $tsConfig) {
        Write-Host "  -> $($file.FullName)"
    }
}

# ============================================================
# 03. NEXT.JS DETECTION
# ============================================================

Write-Section "03. NEXT.JS DETECTION"

$nextConfig = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.Name -match "^next\.config" -and
        $_.FullName -notmatch "\\node_modules\\"
    }

if ($nextConfig.Count -eq 0) {
    PASS "No Next.js configuration detected."
    $PASS_COUNT++
}
else {
    FAIL "Next.js configuration detected."
    $FAIL_COUNT++

    foreach ($file in $nextConfig) {
        Write-Host "  -> $($file.FullName)"
    }
}

# ============================================================
# 04. PACKAGE.JSON AUDIT (MONOREPO-AWARE)
# ============================================================

Write-Section "04. PACKAGE.JSON AUDIT"

$packageFiles = Get-ChildItem -Recurse -File -Filter "package.json" |
    Where-Object {
        $_.FullName -notmatch "\\node_modules\\"
    }

if ($packageFiles.Count -eq 0) {
    FAIL "No package.json found."
    $FAIL_COUNT++
}
else {

    foreach ($pkg in $packageFiles) {

        Write-Host ""
        Write-Host "Package: $($pkg.FullName)"

        try {
            $json = Get-Content $pkg.FullName -Raw | ConvertFrom-Json
        }
        catch {
            FAIL "Invalid package.json."
            $FAIL_COUNT++
            continue
        }

        $allDependencies = @()

        if ($json.dependencies) {
            $allDependencies += $json.dependencies.PSObject.Properties.Name
        }

        if ($json.devDependencies) {
            $allDependencies += $json.devDependencies.PSObject.Properties.Name
        }

        # Determine which package type this is (monorepo-aware)
        $isClientPkg  = $pkg.FullName -match "\\client\\package\.json$"
        $isServerPkg  = $pkg.FullName -match "\\server\\package\.json$"
        $isRootPkg    = (-not $isClientPkg) -and (-not $isServerPkg)

        # ----------------------------------------------------
        # Client package: check for frontend deps
        # ----------------------------------------------------
        if ($isClientPkg) {
            $frontendRequired = @("react", "react-dom", "vite")
            foreach ($dep in $frontendRequired) {
                if ($allDependencies -contains $dep) {
                    PASS "$dep detected."
                    $PASS_COUNT++
                } else {
                    FAIL "$dep missing."
                    $FAIL_COUNT++
                }
            }
            $frontendRecommended = @("react-router-dom", "axios")
            foreach ($dep in $frontendRecommended) {
                if ($allDependencies -contains $dep) {
                    PASS "$dep detected."
                    $PASS_COUNT++
                } else {
                    WARN "$dep not detected."
                    $WARN_COUNT++
                }
            }
        }

        # ----------------------------------------------------
        # Server package: check for backend deps
        # ----------------------------------------------------
        elseif ($isServerPkg) {
            $backendRequired = @("express", "mongoose")
            foreach ($dep in $backendRequired) {
                if ($allDependencies -contains $dep) {
                    PASS "$dep detected."
                    $PASS_COUNT++
                } else {
                    FAIL "$dep missing."
                    $FAIL_COUNT++
                }
            }
        }

        # ----------------------------------------------------
        # Root package: just report (no strict required deps for monorepo root)
        # ----------------------------------------------------
        else {
            PASS "Root package.json found (monorepo runner)."
            $PASS_COUNT++
        }

        # ----------------------------------------------------
        # Forbidden / legacy technologies (all packages)
        # ----------------------------------------------------

        $forbidden = @(
            "next",
            "typescript",
            "@supabase/supabase-js",
            "@supabase/ssr",
            "supabase",
            "firebase",
            "firebase-admin",
            "pg",
            "postgres",
            "prisma",
            "@prisma/client"
        )

        foreach ($dep in $forbidden) {

            if ($allDependencies -contains $dep) {
                FAIL "Non-approved dependency detected: $dep"
                $FAIL_COUNT++
            }
        }
    }
}

# ============================================================
# 05. VITE CONFIGURATION
# ============================================================

Write-Section "05. VITE CONFIGURATION"

$viteConfigs = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.Name -match "^vite\.config\." -and
        $_.FullName -notmatch "\\node_modules\\"
    }

if ($viteConfigs.Count -gt 0) {
    PASS "Vite configuration detected."
    $PASS_COUNT++
}
else {
    FAIL "Vite configuration not detected."
    $FAIL_COUNT++
}

# ============================================================
# 06. REACT ENTRY POINT
# ============================================================

Write-Section "06. REACT ENTRY POINT"

$reactEntry = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.Name -in @("main.jsx", "main.js") -and
        $_.FullName -notmatch "\\node_modules\\"
    }

if ($reactEntry.Count -gt 0) {
    PASS "React JavaScript entry point detected."
    $PASS_COUNT++
}
else {
    FAIL "main.jsx/main.js not detected."
    $FAIL_COUNT++
}

# ============================================================
# 07. EXPRESS SERVER
# ============================================================

Write-Section "07. EXPRESS SERVER"

$serverCandidates = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.Name -in @(
            "server.js",
            "app.js",
            "index.js"
        ) -and
        $_.FullName -notmatch "\\node_modules\\" -and
        $_.FullName -match "\\server\\|\\backend\\"
    }

if ($serverCandidates.Count -gt 0) {

    PASS "Backend entry point detected."
    $PASS_COUNT++

    foreach ($file in $serverCandidates) {
        Write-Host "  -> $($file.FullName)"
    }

}
else {

    WARN "Could not automatically identify Express server entry point."
    $WARN_COUNT++
}

# ============================================================
# 08. EXPRESS CODE SCAN
# ============================================================

Write-Section "08. EXPRESS CODE SCAN"

$expressUsage = Select-String `
    -Path $files.FullName `
    -Pattern "require\(['""]express['""]\)|from ['""]express['""]" `
    -ErrorAction SilentlyContinue

if ($expressUsage.Count -gt 0) {
    PASS "Express usage detected in source code."
    $PASS_COUNT++
}
else {
    FAIL "Express usage not detected."
    $FAIL_COUNT++
}

# ============================================================
# 09. MONGOOSE CODE SCAN
# ============================================================

Write-Section "09. MONGOOSE CODE SCAN"

$mongooseUsage = Select-String `
    -Path $files.FullName `
    -Pattern "require\(['""]mongoose['""]\)|from ['""]mongoose['""]" `
    -ErrorAction SilentlyContinue

if ($mongooseUsage.Count -gt 0) {
    PASS "Mongoose usage detected."
    $PASS_COUNT++
}
else {
    FAIL "Mongoose usage not detected."
    $FAIL_COUNT++
}

# ============================================================
# 10. MONGODB CODE SCAN
# ============================================================

Write-Section "10. MONGODB CODE SCAN"

$mongoUsage = Select-String `
    -Path $files.FullName `
    -Pattern "mongodb|mongoose.connect|MongoClient" `
    -ErrorAction SilentlyContinue

if ($mongoUsage.Count -gt 0) {
    PASS "MongoDB/Mongoose connection references detected."
    $PASS_COUNT++
}
else {
    FAIL "MongoDB connection references not detected."
    $FAIL_COUNT++
}

# ============================================================
# 11. POSTGRESQL / SUPABASE CONTAMINATION
# ============================================================

Write-Section "11. POSTGRESQL / SUPABASE CONTAMINATION"

$sqlFiles = @($files | Where-Object {$_.Extension -eq ".sql"})

$supabaseUsage = Select-String `
    -Path $sourceFiles.FullName `
    -Pattern "supabase|@supabase|createClient" `
    -ErrorAction SilentlyContinue

$postgresUsage = Select-String `
    -Path $sourceFiles.FullName `
    -Pattern "postgres|PostgreSQL|pg_catalog|PL/pgSQL|CREATE TABLE" `
    -ErrorAction SilentlyContinue

if ($supabaseUsage.Count -eq 0) {
    PASS "No Supabase source references detected."
    $PASS_COUNT++
}
else {
    FAIL "Supabase references detected."
    $FAIL_COUNT++
}

if ($sqlFiles.Count -eq 0) {
    PASS "No SQL migration files detected."
    $PASS_COUNT++
}
else {
    FAIL "$($sqlFiles.Count) SQL files detected."
    $FAIL_COUNT++
}

if ($postgresUsage.Count -eq 0) {
    PASS "No obvious PostgreSQL references detected."
    $PASS_COUNT++
}
else {
    FAIL "PostgreSQL references detected."
    $FAIL_COUNT++
}

# ============================================================
# 12. REACT ROUTER
# ============================================================

Write-Section "12. REACT ROUTER"

$routerUsage = Select-String `
    -Path $files.FullName `
    -Pattern "react-router-dom|BrowserRouter|Routes|Route" `
    -ErrorAction SilentlyContinue

if ($routerUsage.Count -gt 0) {
    PASS "React Router usage detected."
    $PASS_COUNT++
}
else {
    WARN "React Router usage not detected."
    $WARN_COUNT++
}

# ============================================================
# 13. AXIOS
# ============================================================

Write-Section "13. AXIOS"

$axiosUsage = Select-String `
    -Path $files.FullName `
    -Pattern "axios" `
    -ErrorAction SilentlyContinue

if ($axiosUsage.Count -gt 0) {
    PASS "Axios usage detected."
    $PASS_COUNT++
}
else {
    WARN "Axios usage not detected."
    $WARN_COUNT++
}

# ============================================================
# 14. PWA DETECTION
# ============================================================

Write-Section "14. PWA DETECTION"

$manifestFiles = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.Name -in @(
            "manifest.json",
            "manifest.webmanifest"
        ) -and
        $_.FullName -notmatch "\\node_modules\\"
    }

$serviceWorkers = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.Name -match "service-worker|sw\.js|serviceWorker" -and
        $_.FullName -notmatch "\\node_modules\\"
    }

$pwaPackages = Select-String `
    -Path $files.FullName `
    -Pattern "vite-plugin-pwa|workbox|serviceWorker|registerSW" `
    -ErrorAction SilentlyContinue

if ($manifestFiles.Count -gt 0) {
    PASS "Web App Manifest detected."
    $PASS_COUNT++
}
else {
    FAIL "PWA manifest not detected."
    $FAIL_COUNT++
}

if (($serviceWorkers.Count -gt 0) -or ($pwaPackages.Count -gt 0)) {
    PASS "Service worker/PWA tooling detected."
    $PASS_COUNT++
}
else {
    FAIL "Service worker/PWA implementation not detected."
    $FAIL_COUNT++
}

# ============================================================
# 15. PWA MANIFEST CONTENT
# ============================================================

Write-Section "15. PWA MANIFEST CONTENT"

foreach ($manifest in $manifestFiles) {

    try {

        $manifestData = Get-Content $manifest.FullName -Raw |
            ConvertFrom-Json

        $requiredManifestFields = @(
            "name",
            "short_name",
            "start_url",
            "display",
            "icons"
        )

        foreach ($field in $requiredManifestFields) {

            if ($null -ne $manifestData.$field) {
                PASS "Manifest field '$field' detected."
                $PASS_COUNT++
            }
            else {
                FAIL "Manifest field '$field' missing."
                $FAIL_COUNT++
            }
        }

    }
    catch {
        WARN "Could not parse manifest: $($manifest.FullName)"
        $WARN_COUNT++
    }
}

# ============================================================
# 16. SERVICE WORKER REGISTRATION
# ============================================================

Write-Section "16. SERVICE WORKER REGISTRATION"

$swRegistration = Select-String `
    -Path $files.FullName `
    -Pattern "navigator.serviceWorker|registerSW|serviceWorker.register" `
    -ErrorAction SilentlyContinue

if ($swRegistration.Count -gt 0) {
    PASS "Service worker registration detected."
    $PASS_COUNT++
}
else {
    WARN "Explicit service-worker registration not detected."
    $WARN_COUNT++
}

# ============================================================
# 17. CLIENT / SERVER STRUCTURE
# ============================================================

Write-Section "17. CLIENT / SERVER STRUCTURE"

$clientFolder = Test-Path ".\client"
$serverFolder = Test-Path ".\server"

if ($clientFolder) {
    PASS "client/ directory detected."
    $PASS_COUNT++
}
else {
    FAIL "client/ directory missing."
    $FAIL_COUNT++
}

if ($serverFolder) {
    PASS "server/ directory detected."
    $PASS_COUNT++
}
else {
    FAIL "server/ directory missing."
    $FAIL_COUNT++
}

# ============================================================
# 18. ENVIRONMENT SECURITY
# ============================================================

Write-Section "18. ENVIRONMENT SECURITY"

$gitignore = Test-Path ".\.gitignore"

if ($gitignore) {

    PASS ".gitignore detected."
    $PASS_COUNT++

    $ignoreContent = Get-Content ".\.gitignore" -Raw

    if ($ignoreContent -match "\.env") {
        PASS ".env appears in .gitignore."
        $PASS_COUNT++
    }
    else {
        FAIL ".env is not clearly ignored."
        $FAIL_COUNT++
    }

}
else {

    FAIL ".gitignore missing."
    $FAIL_COUNT++
}

# ============================================================
# 19. HARDCODED SECRET SCAN
# ============================================================

Write-Section "19. BASIC SECRET SCAN"

$secretPatterns = @(
    "mongodb\+srv://",
    "password\s*=",
    "JWT_SECRET\s*=",
    "api[_-]?key\s*=",
    "secret\s*="
)

$secretHits = @()

foreach ($pattern in $secretPatterns) {

    $hits = Select-String `
        -Path $files.FullName `
        -Pattern $pattern `
        -ErrorAction SilentlyContinue

    $secretHits += $hits
}

if ($secretHits.Count -eq 0) {
    PASS "No obvious hardcoded secret patterns detected."
    $PASS_COUNT++
}
else {
    WARN "Potential hardcoded secrets detected. Manual review required."
    $WARN_COUNT++

    foreach ($hit in $secretHits) {
        Write-Host "  -> $($hit.Path):$($hit.LineNumber)"
    }
}

# ============================================================
# 20. API DIRECTORY CHECK
# ============================================================

Write-Section "20. BACKEND ARCHITECTURE DIRECTORIES"

$backendDirectories = @(
    "server\src\routes",
    "server\src\controllers",
    "server\src\models",
    "server\src\middleware",
    "server\src\services"
)

foreach ($dir in $backendDirectories) {

    if (Test-Path ".\$dir") {
        PASS "$dir"
        $PASS_COUNT++
    }
    else {
        WARN "$dir not detected."
        $WARN_COUNT++
    }
}

# ============================================================
# 21. FRONTEND ARCHITECTURE DIRECTORIES
# ============================================================

Write-Section "21. FRONTEND ARCHITECTURE DIRECTORIES"

$frontendDirectories = @(
    "client\src\components",
    "client\src\pages",
    "client\src\layouts",
    "client\src\services",
    "client\src\hooks",
    "client\src\utils"
)

foreach ($dir in $frontendDirectories) {

    if (Test-Path ".\$dir") {
        PASS "$dir"
        $PASS_COUNT++
    }
    else {
        WARN "$dir not detected."
        $WARN_COUNT++
    }
}

# ============================================================
# 22. SQL / DATABASE CONTAMINATION
# ============================================================

Write-Section "22. DATABASE CONTAMINATION"

$databaseFolders = Get-ChildItem -Recurse -Directory |
    Where-Object {
        $_.FullName -notmatch "\\node_modules\\" -and
        $_.Name -match "database|migrations"
    }

foreach ($folder in $databaseFolders) {

    $sqlInside = Get-ChildItem $folder.FullName -Recurse -File |
        Where-Object {$_.Extension -eq ".sql"}

    if ($sqlInside.Count -gt 0) {
        FAIL "SQL migrations detected in $($folder.FullName)"
        $FAIL_COUNT++
    }
}

# ============================================================
# 23. BUILD CONFIGURATION
# ============================================================

Write-Section "23. BUILD CONFIGURATION"

$viteConfig = Get-ChildItem -Recurse -File |
    Where-Object {
        $_.Name -match "^vite\.config\.(js|mjs|cjs)$"
    }

if ($viteConfig.Count -gt 0) {
    PASS "JavaScript-based Vite configuration detected."
    $PASS_COUNT++
}
else {
    WARN "JavaScript Vite configuration not detected."
    $WARN_COUNT++
}

# ============================================================
# 24. JAVASCRIPT / JSX SOURCE ANALYSIS
# ============================================================

Write-Section "24. JAVASCRIPT / JSX SOURCE ANALYSIS"

$sourceFiles = $files |
    Where-Object {
        $_.Extension -in @(".js", ".jsx")
    }

if ($sourceFiles.Count -gt 0) {

    PASS "JavaScript/JSX source is present."
    $PASS_COUNT++

    INFO "Total JS/JSX source files: $($sourceFiles.Count)"

}
else {

    FAIL "No JS/JSX application source found."
    $FAIL_COUNT++
}

# ============================================================
# 25. NEXT APP ROUTER CONTAMINATION
# ============================================================

Write-Section "25. NEXT APP ROUTER CONTAMINATION"

$appFolder = Get-ChildItem -Recurse -Directory |
    Where-Object {
        $_.Name -eq "app" -and
        $_.FullName -notmatch "\\node_modules\\"
    }

$nextImports = Select-String `
    -Path $sourceFiles.FullName `
    -Pattern "next/|from ['""]next" `
    -ErrorAction SilentlyContinue

if (($appFolder.Count -eq 0) -and ($nextImports.Count -eq 0)) {

    PASS "No obvious Next.js App Router contamination."
    $PASS_COUNT++

}
else {

    FAIL "Next.js/App Router traces detected."
    $FAIL_COUNT++
}

# ============================================================
# 26. SERVER ACTION CONTAMINATION
# ============================================================

Write-Section "26. SERVER ACTION CONTAMINATION"

$serverActions = Select-String `
    -Path $sourceFiles.FullName `
    -Pattern "'use server'|""use server""" `
    -ErrorAction SilentlyContinue

if ($serverActions.Count -eq 0) {

    PASS "No Next.js Server Actions detected."
    $PASS_COUNT++

}
else {

    FAIL "Next.js Server Actions detected."
    $FAIL_COUNT++
}

# ============================================================
# 27. FINAL SCORE
# ============================================================

Write-Section "27. FINAL AUDIT RESULT"

Write-Host ""
Write-Host "PASS : $PASS_COUNT" -ForegroundColor Green
Write-Host "WARN : $WARN_COUNT" -ForegroundColor Yellow
Write-Host "FAIL : $FAIL_COUNT" -ForegroundColor Red
Write-Host ""

if ($FAIL_COUNT -eq 0 -and $WARN_COUNT -eq 0) {

    Write-Host "============================================================"
    Write-Host "        DIKSHA ARCHITECTURE: FULL PASS"
    Write-Host "============================================================"

}
elseif ($FAIL_COUNT -eq 0) {

    Write-Host "============================================================"
    Write-Host "        DIKSHA ARCHITECTURE: PASS WITH WARNINGS"
    Write-Host "============================================================"

}
else {

    Write-Host "============================================================"
    Write-Host "        DIKSHA ARCHITECTURE: NOT COMPLIANT"
    Write-Host "============================================================"

}

Write-Host ""
Write-Host "Approved Architecture:"
Write-Host "React + Vite + JavaScript/JSX"
Write-Host "Node.js + Express.js"
Write-Host "MongoDB + Mongoose"
Write-Host "React Router + Axios"
Write-Host "PWA"
Write-Host ""
Write-Host "This audit was READ-ONLY."
Write-Host ""
