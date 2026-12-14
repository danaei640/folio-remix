@echo off
setlocal enabledelayedexpansion

title Folio Quick Start Setup
cls
echo ==============================================================================
echo        Welcome to Folio — Editorial Publishing & Obsidian Studio
echo ==============================================================================
echo.

:: 1. Check Node.js
echo [1/5] Checking Node.js installation...
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo [WARN] Node.js is not found in your PATH.
    echo.
    echo Attempting to install Node.js via Windows Package Manager (winget)...
    where winget >nul 2>&1
    if %errorlevel% equ 0 (
        winget install OpenJS.NodeJS.LTS --silent --accept-package-agreements --accept-source-agreements
        echo.
        echo [OK] Node.js has been installed! Please close and reopen this window
        echo      or run setup.bat again to continue.
        echo.
        pause
        exit /b 0
    ) else (
        echo [ERROR] winget was not found.
        echo Please download and install Node.js (v20 or v22 LTS) from:
        echo   https://nodejs.org/
        echo.
        echo After installing Node.js, run setup.bat again.
        echo.
        pause
        exit /b 1
    )
)

for /f "tokens=*" %%v in ('node -v') do set NODE_VERSION=%%v
echo [OK] Node.js detected: %NODE_VERSION%
echo.

:: 2. Check Package Manager (pnpm preferred, fallback npm)
echo [2/5] Checking package manager...
where pnpm >nul 2>&1
if %errorlevel% neq 0 (
    echo [INFO] pnpm is recommended for Folio. Installing pnpm globally via npm...
    call npm install -g pnpm
    where pnpm >nul 2>&1
    if %errorlevel% neq 0 (
        echo [WARN] Global pnpm installation did not succeed. Falling back to npm.
        set PKG_MGR=npm
    ) else (
        set PKG_MGR=pnpm
    )
) else (
    set PKG_MGR=pnpm
)
echo [OK] Using package manager: %PKG_MGR%
echo.

:: 3. Setup .env configuration
echo [3/5] Setting up environment configuration (.env)...
if not exist ".env" (
    if exist ".env.example" (
        copy .env.example .env >nul
        echo [OK] Created .env configuration from .env.example
    ) else (
        (
            echo PORT=3000
            echo APP_URL="http://localhost:3000"
            echo DATABASE_URL="file:./data/folio.db"
            echo AUTH_SECRET="folio_airgapped_hmac_secret_key_2026"
            echo INITIAL_ADMIN_USERNAME="admin"
            echo INITIAL_ADMIN_PASSWORD="AdminPassword123!"
        ) > .env
        echo [OK] Created default .env configuration
    )
) else (
    echo [OK] .env configuration file already exists.
)
echo.

:: 4. Storage Directories
echo [4/5] Preparing data and media directories...
if not exist "data\minio-bucket\folio-media-vault" (
    mkdir "data\minio-bucket\folio-media-vault" >nul 2>&1
    echo [OK] Created local vault directory.
) else (
    echo [OK] Storage directories ready.
)
echo.

:: 5. Install Dependencies
echo [5/5] Installing project dependencies with %PKG_MGR%...
if "%PKG_MGR%"=="pnpm" (
    call pnpm install
) else (
    call npm install
)

if %errorlevel% neq 0 (
    echo.
    echo [ERROR] Dependency installation failed! Check the error log above.
    echo.
    pause
    exit /b %errorlevel%
)
echo [OK] Dependencies installed successfully!
echo.

:: Launch Application
echo ==============================================================================
echo                     Folio is Ready to Launch!
echo ==============================================================================
echo   Web Interface:      http://localhost:3000
echo   Admin Username:     admin
echo   Admin Password:     AdminPassword123!
echo   Local Storage:      data\folio.db
echo ==============================================================================
echo.
echo Launching your browser and starting Folio server...
echo (Press Ctrl+C in this terminal window to stop the server anytime)
echo.

start http://localhost:3000

if "%PKG_MGR%"=="pnpm" (
    call pnpm dev
) else (
    call npm run dev
)

pause
