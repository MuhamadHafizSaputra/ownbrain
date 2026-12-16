<p align="center">
  <img src="docs/logo.png" alt="OwnBrain Logo" width="96" height="96" />
</p>

<h1 align="center">OwnBrain</h1>

**Your local-first Second Brain — Notion-style project, sprint, task, and note workspaces backed 100% by plain Obsidian-compatible Markdown files, a disposable SQLite WAL index, a Tauri v2 Windows desktop app, and a 17-tool MCP server.**

[![CI](https://github.com/MuhamadHafizSaputra/ownbrain/actions/workflows/ci.yml/badge.svg)](https://github.com/MuhamadHafizSaputra/ownbrain/actions/workflows/ci.yml)
[![Release Windows](https://github.com/MuhamadHafizSaputra/ownbrain/actions/workflows/release-windows.yml/badge.svg)](https://github.com/MuhamadHafizSaputra/ownbrain/actions/workflows/release-windows.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-2383e2.svg)](LICENSE)
[![Node.js](https://img.shields.io/badge/Node.js-22.5%2B%20%2F%2024-339933.svg)](https://nodejs.org/)
[![Tauri v2](https://img.shields.io/badge/Desktop-Tauri%20v2-ffc131.svg)](https://v2.tauri.app/)
[![MCP](https://img.shields.io/badge/MCP-17%20Tools-e8e8e8.svg)](packages/mcp/src/server.ts)

---

## Why OwnBrain?

| Capability | OwnBrain | Notion | Obsidian |
|---|---|---|---|
| **Source of truth** | Plain `.md` + YAML frontmatter on disk | Proprietary cloud database | Plain `.md` on disk |
| **Offline & local-first** | 100% local, zero cloud lock-in | Cloud-first | 100% local |
| **Projects, Sprints & Rollups** | Built-in relational rollups (`completion`, `total_tasks`, `project_status`) | Built-in databases & rollups | Requires community plugins |
| **Block Editor + Kanban + Calendar** | Built-in BlockNote, `@dnd-kit` Kanban, FullCalendar | Built-in | Requires plugins |
| **Native AI Integration (MCP)** | Built-in 17-tool stdio MCP server | Cloud API / integrations | Third-party plugins |
| **Instant Cross-App Sync** | Live `chokidar` watcher + SSE push | Real-time cloud sync | File watcher |
| **Database Corruption Risk** | Zero — `.cache/index.db` is disposable & rebuildable | Cloud managed | Plugin cache dependent |

---

## Screenshots

### Home Dashboard & Today Focus
![OwnBrain Home Dashboard](docs/screenshots/home.png)

### Projects Board & Completion Rollups
![OwnBrain Projects](docs/screenshots/projects.png)

### Tasks & Interactive FullCalendar
![OwnBrain Tasks and Calendar](docs/screenshots/tasks-calendar.png)

### Notes & Side Peek BlockNote Editor
![OwnBrain Notes Side Peek](docs/screenshots/notes-sidepeek.png)

### Sprints & Timeline Planning
![OwnBrain Sprints Planning](docs/screenshots/sprints-planning.png)

---

## Quickstart

### Option 1: Windows Desktop Installer (Recommended)

1. Download the latest Windows installer (`.exe` NSIS or `.msi`) from [GitHub Releases](https://github.com/MuhamadHafizSaputra/ownbrain/releases).
2. Run the installer and launch **OwnBrain** from the Start Menu or Desktop shortcut.
3. On first launch, choose an existing Markdown / Obsidian vault folder or click **Load Demo Workspace** to explore sample Projects, Sprints, Tasks, and Notes.

OwnBrain runs quietly in your **Windows System Tray** (`Open OwnBrain`, `Vault Settings...`, `Quit OwnBrain`) and sends native reminder notifications for scheduled tasks.

### Option 2: Run From Source

**Prerequisites:**
- **Node.js `22.5.0+`** (tested and built in CI with **Node 24**, required for built-in `node:sqlite`)
- **npm `10+`**

```powershell
git clone https://github.com/MuhamadHafizSaputra/ownbrain.git
cd ownbrain
npm install
npm run seed:demo
npm run dev
```

- Web UI (Vite dev server): `http://localhost:5173`
- Local Fastify API & SSE server: `http://127.0.0.1:4747`

For a production local build or one-click Windows app-window launch:

```powershell
npm run build
.\start-ownbrain.bat
```

*(Need to configure a custom vault or port? Copy `.env.example` to `.env` and adjust `VAULT_PATH=./vault` and `PORT=4747`.)*

---

## Vault Folder Switcher & Obsidian Compatibility

OwnBrain treats any folder with `projects/`, `tasks/`, `notes/`, and `sprints/` subdirectories as a live vault — including an existing **Obsidian** vault.

- **Switch Vault Anytime:** Open **Settings -> Vault Folder** (or click **Vault Settings...** in the system tray), type or browse to any directory with the native folder picker, and click **Switch Vault**. Recent vaults are remembered automatically in your OS user config (`%APPDATA%\OwnBrain\config.json` on Windows, `~/.config/ownbrain/config.json` on macOS/Linux).
- **Plain Markdown + YAML Frontmatter:** Every project, task, note, and sprint is an ordinary UTF-8 `.md` file:
  ```markdown
  ---
  id: tsk_ab12cd34ef
  type: task
  title: "Ship OwnBrain v1.0.0"
  judul: In Progress
  priority: High
  due: "2026-12-20"
  project_id: "[[OwnBrain Launch]]"
  tags:
    - Deep Work
  ---

  > [!question] What's up?
  ```
- **Wikilink Resolution:** `project_id` and `sprint_id` accept either canonical IDs (`prj_...`, `spr_...`) or Obsidian wikilinks (`[[Project Title]]`).
- **Live Two-Way Sync:** Editing any `.md` file in Obsidian, VS Code, or Notepad triggers `chokidar`, updates `.cache/index.db`, and pushes an SSE `vault:changed` event to the UI immediately.
- **Safe Soft Deletes & Disposable Index:** Deleted items move to `vault/.trash/` for instant restore. Deleting `vault/.cache/index.db` never loses data — OwnBrain rebuilds the SQLite WAL index automatically from your `.md` files.

---

## Architecture

```mermaid
flowchart LR
  UI["React + Vite Web UI / Tauri v2 Desktop"] -->|REST + SSE| API["Fastify Server (apps/server)"]
  API --> Core["VaultEngine (packages/core)"]
  MCP["Stdio MCP Server (packages/mcp)"] --> Core
  AI["Claude Desktop / Cursor / Antigravity"] -->|MCP stdio| MCP
  Core -->|Atomic .md Read & Write| Vault["Markdown Vault (projects, tasks, notes, sprints, .trash)"]
  Core -->|chokidar Watch| Vault
  Core -->|Disposable WAL Index| SQLite["SQLite Index (.cache/index.db)"]
  Obsidian["Obsidian / External Editors"] -->|Direct .md Edits| Vault
```

---

## MCP Setup (Claude Desktop, Cursor & Antigravity)

OwnBrain ships a local **stdio MCP server** (`packages/mcp`) exposing **17 tools** (`list_projects`, `create_project`, `update_project`, `list_tasks`, `create_task`, `update_task`, `link_subtask`, `get_today_tasks`, `get_calendar`, `list_notes`, `create_note`, `update_note`, `list_sprints`, `create_sprint`, `update_sprint`, `search_vault`, `delete_item`).

Replace `D:/path/to/ownbrain` and `D:/path/to/your-vault` with your local paths.

### Option A: Zero-Build (`npx tsx`, Source Checkout)

Works immediately after `npm install` without building `dist/`:

```json
{
  "mcpServers": {
    "ownbrain": {
      "command": "npx",
      "args": [
        "-y",
        "tsx",
        "D:/path/to/ownbrain/packages/mcp/src/index.ts",
        "--vault",
        "D:/path/to/your-vault"
      ]
    }
  }
}
```

### Option B: Built Production Entry (`node`, Fastest Startup)

Run `npm run build` first, then point your client directly to `packages/mcp/dist/index.js`:

```json
{
  "mcpServers": {
    "ownbrain": {
      "command": "node",
      "args": [
        "D:/path/to/ownbrain/packages/mcp/dist/index.js",
        "--vault",
        "D:/path/to/your-vault"
      ]
    }
  }
}
```

<details>
<summary>Where to paste this config in Claude Desktop, Cursor, and Antigravity</summary>

- **Claude Desktop (Windows):** `%APPDATA%\Claude\claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`)
- **Cursor:** Project `.cursor/mcp.json` or global `~/.cursor/mcp.json`
- **Antigravity:** Open MCP Servers settings (`mcp_config.json`) and add the `"ownbrain"` entry inside `"mcpServers"`

*(Note: If `--vault` is omitted, `packages/mcp` automatically uses your active vault configured in OwnBrain's Settings or `VAULT_PATH`.)*

</details>

---

## Building the Windows Desktop Installer Locally

Requires **Rust stable toolchain** and **WebView2** (included on Windows 10/11):

```powershell
npm install
npm run build
node apps/desktop/scripts/prepare-sidecar.mjs --bundle-node
npx --workspace=@second-brain/desktop tauri build
```

Generated NSIS (`.exe`) and MSI (`.msi`) installers are written to `apps/desktop/src-tauri/target/release/bundle/`.

---

## Contributing & License

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) for architecture rules, development commands, and PR guidelines.

Licensed under the [MIT License](LICENSE) — Copyright (c) 2026 Muhamad Hafiz Saputra.
