# Architectural Decision Records (DECISIONS.md)

## ADR-001: Plain Markdown Vault + Disposable SQLite WAL Index

- **Status**: Accepted
- **Context**: The app needs fast relational queries (rollups, calendar ranges, full-text search, dashboard sorting) while keeping all user data 100% local, inspectable, and Obsidian/VS Code compatible with zero lock-in.
- **Decision**:
  - Store every `Project`, `Task`, `Sprint`, and `Note` as an individual `.md` file with YAML frontmatter under `VAULT_PATH`.
  - Maintain a disposable SQLite index at `<VAULT_PATH>/.cache/index.db` in `WAL` mode (`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`).
  - Use Node 24's built-in synchronous `node:sqlite` (`DatabaseSync`) wrapped in `packages/core/src/sqlite.ts` (avoiding C++ native build tool dependencies on Windows when `better-sqlite3` prebuilds are unavailable).
  - If `.cache/index.db` is missing, corrupt, or schema-mismatched, rebuild it automatically from disk `.md` files on startup.
- **Consequences**: Both the Fastify server and the stdio MCP server can safely read/write the vault and query SQLite WAL concurrently, and `.md` files remain the single source of truth.

---

## ADR-002: BlockNote Editor + Obsidian Callout Mapping (`> [!info]` / `> [!question]`)

- **Status**: Accepted
- **Context**: Users expect Notion-style block editing (`/` slash menu, checklists, drag handles, inline images) while `.md` files must remain clean standard Markdown in Obsidian and VS Code.
- **Decision**:
  - Use `@blocknote/core`, `@blocknote/react`, and `@blocknote/mantine` as the rich block editor.
  - Map Notion template callouts (`Project Description` on Projects, `What's up?` on Tasks) to Obsidian-compatible callout syntax (`> [!info] Project Description` and `> [!question] What's up?`).
  - Save pasted/dropped images into `<VAULT_PATH>/assets/` via `POST /api/assets` and embed Obsidian-compatible Markdown links (`![](../assets/<filename>)`).
- **Consequences**: `.md` bodies stay portable across BlockNote, Obsidian, and standard Markdown viewers without proprietary JSON block blobs.

---

## ADR-003: SHA-256 Hash-Based Self-Write Suppression in Chokidar Watcher

- **Status**: Accepted
- **Context**: Two-way live sync watches `<VAULT_PATH>` with `chokidar` so external edits (Obsidian, VS Code, MCP) update SQLite and push SSE events to the browser. Internal app saves also write `.md` files and would otherwise trigger redundant re-index + SSE refresh loops.
- **Decision**:
  - Perform all `.md` writes atomically (`<file>.tmp` then `renameSync`).
  - Compute the SHA-256 hash of every internally written file content and store `(normalizedPath -> { hash, expiresAt })` in an in-memory suppression map.
  - When `chokidar` fires `add` or `change`, hash the disk file; if it matches an active self-write entry, suppress the event and consume the entry; otherwise re-index the `.md` file and broadcast `vault:changed` over SSE.
- **Consequences**: Prevents echo loops without fragile timer-only debounces that could accidentally swallow rapid external edits.

---

## ADR-004: Native Windows Toast Reminders via Local Node Server + SSE

- **Status**: Accepted
- **Context**: Task reminders (`reminder_at`) must fire reliably on Windows even when the browser window is closed, and also alert open UI tabs.
- **Decision**:
  - Run a lightweight 30-second interval scheduler inside `apps/server` querying tasks where `reminder_at <= now()`, `reminder_sent = 0`, and `judul NOT IN ('Done', 'Archived')`.
  - Fire a native Windows Toast notification via `node-notifier` and broadcast a `reminder:due` SSE event to connected browser tabs.
  - Immediately persist `reminder_sent: true` back into the task's `.md` frontmatter (and SQLite) so reminders never double-fire across restarts.
- **Consequences**: Single local server process provides both background OS notifications and live browser updates with no separate background daemon.

---

## ADR-005: Dynamic Custom Tags in `.second-brain.json` & Soft-Delete `.trash/`

- **Status**: Accepted
- **Context**: Users need Notion-like ability to add/remove Tag options directly from inline table/drawer pickers and safely recover accidentally deleted items without hard-deleting `.md` files on first click.
- **Decision**:
  - Persist dynamic Tag definitions (name + hex color) per entity (`project`, `task`, `note`) in `<VAULT_PATH>/.second-brain.json`, pre-seeded with Notion Second Brain defaults (`Collegue`, `Project`, `Personal`; `Freelance`, `Competition`, `Internship`, `Scholarship`; `note`, `idea`, `meeting`).
  - Allow Zod schemas to accept any non-empty custom string tag while exporting the default tag constants.
  - Implement `deleteItem` as a soft-delete that moves the `.md` file into `<VAULT_PATH>/.trash/` (with original path metadata for restoration) and removes it from active SQLite tables; expose Restore and Permanent Purge via Sidebar Trash and `/api/trash`.
- **Consequences**: Vault configuration and deleted items stay human-inspectable, git-friendly (`.second-brain.json` tracked; user notes/trash gitignored), and fully recoverable.

---

## ADR-006: Flat Matte-Dark Notion Workspace, OwnBrain Branding & Tauri v2 Desktop

- **Status**: Accepted
- **Context**: A daily-driver knowledge and task workspace needs crisp contrast, instant view switching, and minimal GPU/compositing overhead during long writing and planning sessions. In addition, public open-source distribution required a turnkey desktop installer, dynamic vault switching without hardcoded local paths, and a distinct brand identity (**OwnBrain**).
- **Decision**:
  - Adopt a flat, matte-dark Notion-inspired design system (`#191919`, `#202020`, `#252525`, `#2f2f2f`, `#2383e2`, JetBrains Mono) with workspace tabs, breadcrumbs, collapsible sidebar, and a strict zero-blur / zero-`<video>` / zero-`bg-fixed` performance invariant enforced in Playwright E2E (`e2e/09-notion-redesign-perf.e2e.ts`).
  - Ship a **Tauri v2** Windows desktop wrapper (`apps/desktop`) with system tray integration, bundled Node/Fastify sidecar, native folder picker, and automated NSIS (`.exe`) + MSI (`.msi`) release builds via GitHub Actions.
  - Resolve vaults dynamically via `VAULT_PATH`, user config (`%APPDATA%\OwnBrain\config.json` / `~/.config/ownbrain/config.json`), and an in-app **Vault Folder Switcher** + **Load Demo Workspace** seeder.
- **Consequences**: Consistently crisp, low-latency desktop & web UX with zero personal path lock-in, ready for public open-source use.
