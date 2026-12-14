# Folio — Editorial Publishing & Obsidian Studio

> **Air-gapped, self-hosted editorial publishing platform, Obsidian vault importer, and collaborative knowledge studio with SQLite FTS5 search and content-addressed media storage.**

---

## ⚡ Quick Start (Copy & Paste for Your OS)

Non-developer friendly! If you have cloned or downloaded this repository, open your terminal / command prompt in this folder and **copy-paste the single command for your operating system below**.

The helper script handles everything automatically:
1. Verifies your Node.js installation (offers 1-click install via Homebrew, package manager, or winget if missing).
2. Sets up `pnpm` package manager.
3. Generates your `.env` configuration file with preconfigured defaults.
4. Initializes local storage directories.
5. Installs all required dependencies.
6. Opens `http://localhost:3000` in your browser and starts the app!

---

### 🍏 macOS

Open **Terminal** (`Command + Space` → type `Terminal`), navigate into the cloned folder, and paste:

```bash
bash setup.sh
```

*(Or make executable and run: `./setup.sh`)*

<details>
<summary><strong>Alternative: Single inline terminal command (no script file)</strong></summary>

```bash
cp -n .env.example .env && mkdir -p data/minio-bucket/folio-media-vault && npx pnpm install && (sleep 2 && open http://localhost:3000 &) && npx pnpm dev
```
</details>

---

### 🐧 Linux (Ubuntu, Debian, Fedora, Arch, etc.)

Open your terminal in the cloned folder and paste:

```bash
bash setup.sh
```

*(Or make executable and run: `./setup.sh`)*

<details>
<summary><strong>Alternative: Single inline terminal command (no script file)</strong></summary>

```bash
cp -n .env.example .env && mkdir -p data/minio-bucket/folio-media-vault && npx pnpm install && (sleep 2 && xdg-open http://localhost:3000 2>/dev/null &) && npx pnpm dev
```
</details>

---

### 🪟 Windows

You have two convenient options on Windows:

#### Option 1: Double-Click (Easiest)
Simply double-click the **`setup.bat`** file in your File Explorer!

#### Option 2: PowerShell
Open **PowerShell** in the cloned folder and run:

```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```

#### Option 3: Command Prompt (cmd)
```cmd
setup.bat
```

<details>
<summary><strong>Alternative: Single inline PowerShell command</strong></summary>

```powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }; New-Item -ItemType Directory -Force -Path "data\minio-bucket\folio-media-vault" | Out-Null; npx pnpm install; Start-Process "http://localhost:3000"; npx pnpm dev
```
</details>

---

### 🐳 Docker (Cross-Platform / Zero-Install)

If you already have [Docker Desktop](https://www.docker.com/products/docker-desktop/) installed, you can start Folio with zero runtime setup:

```bash
docker compose up --build
```

Then visit **[http://localhost:3000](http://localhost:3000)** in your browser.

---

## 🔑 Default Login Credentials

Once the setup completes, open **[http://localhost:3000](http://localhost:3000)** and sign in with the initial administrative account:

| Field | Value |
| :--- | :--- |
| **URL** | `http://localhost:3000` |
| **Admin Username** | `admin` |
| **Admin Password** | `AdminPassword123!` |
| **Database File** | `./data/folio.db` (local SQLite) |

> 🔒 **Security Notice:** Change your password and `AUTH_SECRET` in `.env` before deploying to a public server.

---

## 🌟 Key Features

- **Zero External Database Setup:** Embedded SQLite with WAL mode and SQLite FTS5 for instant full-text search across all essays, notes, and taxonomies.
- **Obsidian Vault Import:** Drag-and-drop or batch import Markdown folders with automatic frontmatter parsing and bidirectional wiki-links.
- **Air-Gapped & Offline Ready:** Completely self-contained storage for media and offline HTML vault export.
- **Plate.js Collaborative Studio:** Rich WYSIWYG block editor with custom callouts, typography tokens, and BiDi RTL/LTR isolation.
- **Multi-Role Publishing:** Built-in editorial workflows with Authors, Editors, and Administrators.
- **Desktop Ready:** Built-in Tauri support for compiling native desktop apps for macOS, Windows, and Linux.

---

## ⚙️ Advanced Helper Script Options

The helper scripts (`setup.sh` and `setup.ps1`) also support additional flags for advanced users and CI/CD environments:

| Flag | Description | Example |
| :--- | :--- | :--- |
| `--install-only` / `-InstallOnly` | Installs dependencies and creates `.env` without starting the server. | `./setup.sh --install-only` |
| `--build` / `-Build` | Installs dependencies and compiles the production bundle in `dist/`. | `./setup.sh --build` |
| `--help` / `-Help` | Displays help message and available parameters. | `./setup.sh --help` |

---

## 💻 Developer & Production Commands

| Command | Action |
| :--- | :--- |
| `pnpm dev` | Starts fresh development server with hot module replacement (HMR) (clean slate: 0 posts, 0 tags) |
| `pnpm dev:mock` | Starts development server pre-loaded with mock test data for UI development & testing |
| `pnpm seed` | Seeds mock posts, tags, media assets, and analytics into `./data/folio.db` |
| `pnpm db:reset` | Wipes local SQLite database back to a clean fresh state |
| `pnpm build` | Compiles frontend assets with Vite into `dist/` |
| `pnpm start` | Launches full-stack server using compiled assets |
| `pnpm test` | Runs test suite via Vitest |
| `pnpm lint` | Type checks codebase (`tsc --noEmit`) |
| `pnpm docker:dev` | Runs full-stack environment with Docker Compose |
| `pnpm tauri:dev` | Launches native desktop application in development |

---

## ❓ Frequently Asked Questions & Troubleshooting

### Which Node.js version is required?
Node.js **v20 LTS** or **v22 LTS** is recommended. The setup helper will detect your version and notify you if an upgrade is needed.

### Port 3000 is already in use?
You can start Folio on another port by defining the `PORT` environment variable:
- **macOS / Linux:** `PORT=3001 pnpm dev`
- **Windows (PowerShell):** `$env:PORT="3001"; pnpm dev`

### Windows: "Running scripts is disabled on this system"?
Windows restricts running downloaded PowerShell scripts by default. Use the bypass command:
```powershell
powershell -ExecutionPolicy Bypass -File .\setup.ps1
```
Or simply double-click **`setup.bat`**, which does not require PowerShell script execution permissions.

---

## 📄 License

Folio is open-source software licensed under the MIT License.
