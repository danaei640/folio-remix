#!/usr/bin/env bash
# ==============================================================================
# Folio — One-Click Setup & Getting Started Script (macOS & Linux)
# ==============================================================================
# This script installs all prerequisites, sets up configuration files,
# installs dependencies, and launches Folio in your default browser.
#
# Usage:
#   bash setup.sh               # Install & start development server
#   bash setup.sh --install-only # Install dependencies and exit without starting
#   bash setup.sh --build        # Install and build production bundle
# ==============================================================================

set -e

# Terminal colors
BOLD='\033[1m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
CYAN='\033[0;36m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
NC='\033[0m' # No Color

# Parse flags
MODE="start"
for arg in "$@"; do
  case $arg in
    --install-only|--no-start)
      MODE="install-only"
      shift
      ;;
    --build)
      MODE="build"
      shift
      ;;
    --help|-h)
      echo "Folio Setup Helper"
      echo "Usage: ./setup.sh [OPTIONS]"
      echo ""
      echo "Options:"
      echo "  --install-only, --no-start   Install dependencies & set up config, but don't start the server"
      echo "  --build                      Install dependencies and run production build"
      echo "  --help, -h                   Show this help message"
      exit 0
      ;;
  esac
done

echo ""
echo -e "${CYAN}${BOLD}==============================================================================${NC}"
echo -e "${CYAN}${BOLD}       ✨ Welcome to Folio — Editorial Publishing & Obsidian Studio ✨        ${NC}"
echo -e "${CYAN}${BOLD}==============================================================================${NC}"
echo ""

# ------------------------------------------------------------------------------
# 1. Detect Operating System
# ------------------------------------------------------------------------------
OS="$(uname -s)"
case "${OS}" in
  Darwin*)  OS_NAME="macOS" ;;
  Linux*)   OS_NAME="Linux" ;;
  *)        OS_NAME="Unknown (${OS})" ;;
esac

echo -e "${BLUE}[1/5]${NC} Detecting system platform: ${BOLD}${OS_NAME} ($(uname -m))${NC}"

# ------------------------------------------------------------------------------
# 2. Check for Node.js
# ------------------------------------------------------------------------------
echo -e "${BLUE}[2/5]${NC} Checking Node.js environment..."

if ! command -v node >/dev/null 2>&1; then
  echo -e "${YELLOW}⚠️  Node.js was not found on your system.${NC}"
  
  if [ "${OS_NAME}" = "macOS" ]; then
    if command -v brew >/dev/null 2>&1; then
      echo -e "${CYAN}🍺 Homebrew detected. Installing Node.js LTS via Homebrew...${NC}"
      brew install node
    else
      echo -e "${RED}❌ Please install Node.js (version 20 or 22 LTS recommended):${NC}"
      echo -e "   👉 Download installer from: ${BOLD}https://nodejs.org/${NC}"
      echo -e "   or install Homebrew first from https://brew.sh and rerun this script."
      exit 1
    fi
  elif [ "${OS_NAME}" = "Linux" ]; then
    echo -e "${RED}❌ Please install Node.js (version 20 or 22 LTS recommended):${NC}"
    echo -e "   👉 Debian/Ubuntu: ${BOLD}sudo apt update && sudo apt install -y nodejs npm${NC}"
    echo -e "   👉 Fedora/RHEL:   ${BOLD}sudo dnf install -y nodejs npm${NC}"
    echo -e "   👉 Arch Linux:    ${BOLD}sudo pacman -S nodejs npm${NC}"
    echo -e "   👉 Or download from: ${BOLD}https://nodejs.org/${NC}"
    exit 1
  else
    echo -e "${RED}❌ Please install Node.js (v20+ or v22 LTS) from https://nodejs.org/ and rerun.${NC}"
    exit 1
  fi
fi

NODE_VERSION="$(node -v)"
echo -e "${GREEN}✓ Node.js is installed:${NC} ${BOLD}${NODE_VERSION}${NC}"

# ------------------------------------------------------------------------------
# 3. Check / Configure Package Manager (pnpm preferred, npm supported)
# ------------------------------------------------------------------------------
echo -e "${BLUE}[3/5]${NC} Checking package manager..."

PKG_MGR="pnpm"
if ! command -v pnpm >/dev/null 2>&1; then
  echo -e "${YELLOW}💡 pnpm is recommended for Folio. Attempting to activate or install pnpm...${NC}"
  
  if command -v corepack >/dev/null 2>&1; then
    echo "Enabling corepack..."
    corepack enable 2>/dev/null || true
  fi

  if ! command -v pnpm >/dev/null 2>&1; then
    if command -v npm >/dev/null 2>&1; then
      echo "Installing pnpm globally via npm..."
      npm install -g pnpm 2>/dev/null || true
    fi
  fi

  if command -v pnpm >/dev/null 2>&1; then
    PKG_MGR="pnpm"
    echo -e "${GREEN}✓ pnpm successfully installed:${NC} $(pnpm -v)"
  elif command -v npm >/dev/null 2>&1; then
    echo -e "${YELLOW}⚠️ Could not install pnpm globally. Falling back to npm.${NC}"
    PKG_MGR="npm"
  else
    echo -e "${RED}❌ Neither pnpm nor npm was found. Please install Node.js with npm.${NC}"
    exit 1
  fi
else
  echo -e "${GREEN}✓ pnpm detected:${NC} $(pnpm -v)"
fi

# ------------------------------------------------------------------------------
# 4. Environment File (.env) & Directory Setup
# ------------------------------------------------------------------------------
echo -e "${BLUE}[4/5]${NC} Configuring environment and storage..."

if [ ! -f ".env" ]; then
  if [ -f ".env.example" ]; then
    cp .env.example .env
    echo -e "${GREEN}✓ Created .env configuration file from .env.example${NC}"
  else
    cat << 'EOF' > .env
PORT=3000
APP_URL="http://localhost:3000"
DATABASE_URL="file:./data/folio.db"
AUTH_SECRET="folio_airgapped_hmac_secret_key_2026"
INITIAL_ADMIN_USERNAME="admin"
INITIAL_ADMIN_PASSWORD="AdminPassword123!"
EOF
    echo -e "${GREEN}✓ Created default .env configuration file${NC}"
  fi
else
  echo -e "${GREEN}✓ Existing .env configuration file found${NC}"
fi

# Ensure storage directory structure exists
mkdir -p data/minio-bucket/folio-media-vault
echo -e "${GREEN}✓ Verified local data storage directory (data/)${NC}"

# ------------------------------------------------------------------------------
# 5. Install Dependencies
# ------------------------------------------------------------------------------
echo -e "${BLUE}[5/5]${NC} Installing dependencies with ${BOLD}${PKG_MGR}${NC}..."

if [ "${PKG_MGR}" = "pnpm" ]; then
  pnpm install
else
  npm install
fi

echo -e "${GREEN}✓ Dependencies installed successfully!${NC}"

# ------------------------------------------------------------------------------
# Completion / Execution Mode
# ------------------------------------------------------------------------------
if [ "${MODE}" = "install-only" ]; then
  echo ""
  echo -e "${GREEN}${BOLD}🎉 Folio installation completed successfully!${NC}"
  echo -e "To start the application later, run:"
  echo -e "   ${CYAN}${BOLD}${PKG_MGR} dev${NC}"
  echo ""
  exit 0
fi

if [ "${MODE}" = "build" ]; then
  echo ""
  echo -e "${CYAN}Building production assets...${NC}"
  if [ "${PKG_MGR}" = "pnpm" ]; then
    pnpm run build
  else
    npm run build
  fi
  echo -e "${GREEN}${BOLD}✓ Production build complete in ./dist${NC}"
  exit 0
fi

# Default mode: Launch application & open browser
echo ""
echo -e "${CYAN}${BOLD}==============================================================================${NC}"
echo -e "${GREEN}${BOLD}                    🚀 Folio is Ready to Launch!                             ${NC}"
echo -e "${CYAN}${BOLD}==============================================================================${NC}"
echo -e "  ${BOLD}Web Interface:${NC}      ${CYAN}http://localhost:3000${NC}"
echo -e "  ${BOLD}Default Admin:${NC}      ${YELLOW}admin${NC}"
echo -e "  ${BOLD}Default Password:${NC}   ${YELLOW}AdminPassword123!${NC}"
echo -e "  ${BOLD}Local Storage:${NC}      ${BLUE}./data/folio.db${NC}"
echo -e "${CYAN}${BOLD}==============================================================================${NC}"
echo -e "${YELLOW}Starting Folio server... Press Ctrl+C in this terminal to stop.${NC}"
echo ""

# Open browser automatically after a short delay
(
  sleep 2
  if [ "${OS_NAME}" = "macOS" ]; then
    open "http://localhost:3000" 2>/dev/null || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:3000" 2>/dev/null || true
  fi
) &

# Run the dev server
if [ "${PKG_MGR}" = "pnpm" ]; then
  pnpm dev
else
  npm run dev
fi
