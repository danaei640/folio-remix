<#
.SYNOPSIS
    Folio — One-Click Setup & Getting Started Script for Windows (PowerShell)

.DESCRIPTION
    Installs prerequisites, sets up the environment configuration (.env),
    installs project dependencies, and launches Folio in your browser.

.EXAMPLE
    powershell -ExecutionPolicy Bypass -File .\setup.ps1
    powershell -ExecutionPolicy Bypass -File .\setup.ps1 -InstallOnly
    powershell -ExecutionPolicy Bypass -File .\setup.ps1 -Build
#>

param (
    [switch]$InstallOnly,
    [switch]$Build,
    [switch]$Help
)

if ($Help) {
    Write-Host "Folio Windows PowerShell Setup Helper" -ForegroundColor Cyan
    Write-Host "Usage: powershell -ExecutionPolicy Bypass -File .\setup.ps1 [OPTIONS]"
    Write-Host "`nOptions:"
    Write-Host "  -InstallOnly    Install dependencies and configure .env without launching server"
    Write-Host "  -Build          Install dependencies and build production distribution bundle"
    Write-Host "  -Help           Display this help screen"
    exit 0
}

Write-Host ""
Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host "       ✨ Welcome to Folio — Editorial Publishing & Obsidian Studio ✨        " -ForegroundColor Cyan
Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host ""

# ------------------------------------------------------------------------------
# 1. Check Node.js
# ------------------------------------------------------------------------------
Write-Host "[1/5] Checking Node.js installation..." -ForegroundColor Blue
$nodeCmd = Get-Command node -ErrorAction SilentlyContinue

if (-not $nodeCmd) {
    Write-Host "⚠️  Node.js was not detected in your PATH." -ForegroundColor Yellow
    $wingetCmd = Get-Command winget -ErrorAction SilentlyContinue
    
    if ($wingetCmd) {
        Write-Host "📦 Windows Package Manager (winget) found! Installing Node.js 22 LTS..." -ForegroundColor Cyan
        try {
            winget install OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
            $env:Path = [System.Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path","User")
            Write-Host "✓ Node.js installed successfully." -ForegroundColor Green
        } catch {
            Write-Host "❌ Failed to install Node.js automatically via winget." -ForegroundColor Red
        }
    }
    
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        Write-Host "`n❌ Please install Node.js (version 20 or 22 LTS recommended):" -ForegroundColor Red
        Write-Host "   👉 Download installer from: https://nodejs.org/" -ForegroundColor Yellow
        Write-Host "   After running the installer, reopen PowerShell and rerun this script.`n"
        Read-Host "Press Enter to exit"
        exit 1
    }
}

$nodeVersion = node -v
Write-Host "✓ Node.js detected: $nodeVersion" -ForegroundColor Green

# ------------------------------------------------------------------------------
# 2. Check Package Manager (pnpm / npm)
# ------------------------------------------------------------------------------
Write-Host "`n[2/5] Checking package manager..." -ForegroundColor Blue
$pnpmCmd = Get-Command pnpm -ErrorAction SilentlyContinue
$pkgMgr = "pnpm"

if (-not $pnpmCmd) {
    Write-Host "💡 pnpm is recommended for Folio. Installing pnpm globally via npm..." -ForegroundColor Cyan
    try {
        npm install -g pnpm
        $pnpmCmd = Get-Command pnpm -ErrorAction SilentlyContinue
        if ($pnpmCmd) {
            $pnpmVer = pnpm -v
            Write-Host "✓ pnpm installed successfully: v$pnpmVer" -ForegroundColor Green
            $pkgMgr = "pnpm"
        } else {
            Write-Host "⚠️ Could not verify pnpm in current session; using npm." -ForegroundColor Yellow
            $pkgMgr = "npm"
        }
    } catch {
        Write-Host "⚠️ Global pnpm install failed. Falling back to npm." -ForegroundColor Yellow
        $pkgMgr = "npm"
    }
} else {
    $pnpmVer = pnpm -v
    Write-Host "✓ pnpm detected: v$pnpmVer" -ForegroundColor Green
}

# ------------------------------------------------------------------------------
# 3. Configure .env file
# ------------------------------------------------------------------------------
Write-Host "`n[3/5] Setting up environment configuration..." -ForegroundColor Blue
if (-not (Test-Path ".env")) {
    if (Test-Path ".env.example") {
        Copy-Item ".env.example" ".env"
        Write-Host "✓ Created .env configuration file from .env.example" -ForegroundColor Green
    } else {
        $defaultEnv = @"
PORT=3000
APP_URL="http://localhost:3000"
DATABASE_URL="file:./data/folio.db"
AUTH_SECRET="folio_airgapped_hmac_secret_key_2026"
INITIAL_ADMIN_USERNAME="admin"
INITIAL_ADMIN_PASSWORD="AdminPassword123!"
"@
        Set-Content -Path ".env" -Value $defaultEnv
        Write-Host "✓ Created default .env configuration file" -ForegroundColor Green
    }
} else {
    Write-Host "✓ Existing .env configuration file found." -ForegroundColor Green
}

# ------------------------------------------------------------------------------
# 4. Storage Directories
# ------------------------------------------------------------------------------
Write-Host "`n[4/5] Preparing local storage folders..." -ForegroundColor Blue
$vaultPath = "data\minio-bucket\folio-media-vault"
if (-not (Test-Path $vaultPath)) {
    New-Item -ItemType Directory -Force -Path $vaultPath | Out-Null
    Write-Host "✓ Created local vault folder: $vaultPath" -ForegroundColor Green
} else {
    Write-Host "✓ Storage folders ready." -ForegroundColor Green
}

# ------------------------------------------------------------------------------
# 5. Install Dependencies
# ------------------------------------------------------------------------------
Write-Host "`n[5/5] Installing dependencies with $pkgMgr..." -ForegroundColor Blue

if ($pkgMgr -eq "pnpm") {
    & pnpm install
} else {
    & npm install
}

if ($LASTEXITCODE -ne 0) {
    Write-Host "`n❌ Error occurred during dependency installation." -ForegroundColor Red
    Read-Host "Press Enter to exit"
    exit $LASTEXITCODE
}

Write-Host "✓ Dependencies installed successfully!" -ForegroundColor Green

# ------------------------------------------------------------------------------
# Execution / Launch Modes
# ------------------------------------------------------------------------------
if ($InstallOnly) {
    Write-Host "`n🎉 Folio installation completed successfully!" -ForegroundColor Green
    Write-Host "To start Folio later, open PowerShell in this directory and run:"
    Write-Host "   $pkgMgr dev`n" -ForegroundColor Cyan
    exit 0
}

if ($Build) {
    Write-Host "`nBuilding production assets..." -ForegroundColor Cyan
    if ($pkgMgr -eq "pnpm") {
        & pnpm run build
    } else {
        & npm run build
    }
    Write-Host "✓ Production build completed in .\dist`n" -ForegroundColor Green
    exit 0
}

Write-Host ""
Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host "                    🚀 Folio is Ready to Launch!                             " -ForegroundColor Green
Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host "  Web Interface:      http://localhost:3000" -ForegroundColor Cyan
Write-Host "  Default Admin:      admin" -ForegroundColor Yellow
Write-Host "  Default Password:   AdminPassword123!" -ForegroundColor Yellow
Write-Host "  Local Storage:      .\data\folio.db" -ForegroundColor White
Write-Host "==============================================================================" -ForegroundColor Cyan
Write-Host "Starting Folio server... Press Ctrl+C in this terminal to stop.`n" -ForegroundColor Yellow

# Launch browser
Start-Process "http://localhost:3000"

# Start development server
if ($pkgMgr -eq "pnpm") {
    & pnpm dev
} else {
    & npm run dev
}
