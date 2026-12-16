# Architecture Reference (ARCHITECTURE.md)

## 1. Directory Layout

```text
ownbrain/
├── AGENTS.md                        # Mandatory AI agent entrypoint rules
├── ARCHITECTURE.md                  # System schemas, SQLite tables, API & MCP reference
├── CONTRIBUTING.md                  # Contributor guide & verification checklist
├── DECISIONS.md                     # Architectural Decision Records (ADR-001..006)
├── PROGRESS.md                      # Milestone checklist & Handoff Log
├── README.md                        # Project overview, screenshots, Quickstart & MCP setup
├── package.json                     # npm workspaces: packages/*, apps/*
├── tsconfig.base.json               # Shared TypeScript compiler options
├── .env.example                     # VAULT_PATH=./vault, PORT=4747
├── .gitignore                       # Ignores deps/builds/cache & user vault/*.md (keeps .gitkeep)
├── start-ownbrain.bat               # One-click Windows server + Edge/Chrome --app launcher
├── docs/
│   ├── logo.png                     # OwnBrain brand icon
│   └── screenshots/                 # Matte-dark UI showcase screenshots
├── scripts/
│   ├── seed-demo.mjs                # Seeds a demo workspace with sample projects/sprints/tasks/notes
│   ├── sync-hybrid-links.mjs        # Backfills hybrid ID + [[wikilink]] frontmatter relations
│   └── import-from-appflowy.ts      # Optional manual CLI importer (--dry-run, --help)
├── packages/
│   ├── core/                        # Zod schemas, atomic .md engine, SQLite WAL indexer, chokidar watcher, vault config & demo seeder
│   └── mcp/                         # Local stdio MCP server (17 tools on top of @second-brain/core)
├── apps/
│   ├── server/                      # Fastify REST API + SSE live push + Windows Toast scheduler + static web
│   ├── web/                         # React + Vite + Tailwind (Matte Dark) + BlockNote + @dnd-kit + FullCalendar
│   └── desktop/                     # Tauri v2 Windows desktop wrapper, tray icon, splash screen & sidecar bundler
└── vault/                           # Default VAULT_PATH (clean empty skeleton)
    ├── projects/                    # Project .md files (<Exact Title>.md)
    ├── tasks/                       # Task .md files (<Exact Title>.md)
    ├── notes/                       # Note .md files (<Exact Title>.md)
    ├── sprints/                     # Sprint .md files (<Exact Title>.md)
    ├── assets/                      # Uploaded/pasted local images (![](assets/...))
    ├── .trash/                      # Soft-deleted .md files
    ├── .second-brain.json           # Dynamic custom tag definitions & colors
    └── .cache/index.db              # Disposable SQLite WAL index (auto-rebuilt if deleted)
```

---

## 2. Canonical `.md` YAML Frontmatter Schemas

All entities are stored as UTF-8 Markdown files with YAML frontmatter parsed/serialized via `gray-matter` and validated with `zod`.

### Project (`vault/projects/<Exact Title>.md`)
```yaml
id: prj_xxxxxxxxxx
type: project
title: "Project Name"
status: Planning            # 'Planning' | 'In Progress' | 'Done' | 'Archived' (default 'Planning')
priority: null              # 'Low' | 'Medium' | 'High' | null
tags: null                  # string | null (defaults: 'Collegue', 'Project', 'Personal')
start_date: null            # ISO YYYY-MM-DD | null
end_date: null              # ISO YYYY-MM-DD | null
created_at: 2026-01-01T00:00:00.000Z
updated_at: 2026-01-01T00:00:00.000Z
```
Default body: `> [!info] Project Description`

### Task (`vault/tasks/<Exact Title>.md`)
```yaml
id: tsk_xxxxxxxxxx
type: task
title: "Task Name"
judul: To-do                # 'To-do' | 'In Progress' | 'Done' | 'Archived' | null (omitted defaults to 'To-do'; explicit null allowed)
priority: null              # 'Low' | 'Medium' | 'High' | null
due: null                   # YYYY-MM-DD or ISO datetime | null
due_end: null               # YYYY-MM-DD or ISO datetime | null
reminder_at: null           # ISO datetime | null
reminder_sent: false        # boolean (default false)
project_id: null            # Project.id or [[Project Title]] | null
project: null               # Hybrid Obsidian wikilink ("[[projects/Title|Title]]") | null
sprint_id: null             # Sprint.id or [[Sprint Title]] | null (single sprint)
sprint: null                # Hybrid Obsidian wikilink ("[[sprints/Title|Title]]") | null
parent_task_id: null        # Task.id | null (single parent task)
parent_task: null           # Hybrid Obsidian wikilink ("[[tasks/Title|Title]]") | null
tags: []                    # string[] (defaults include 'Freelance', 'Competition', 'Internship', 'Scholarship')
created_at: 2026-01-01T00:00:00.000Z
updated_at: 2026-01-01T00:00:00.000Z
```
Default body: `> [!question] What's up?`

### Sprint (`vault/sprints/<Exact Title>.md`)
```yaml
id: spr_xxxxxxxxxx
type: sprint
title: "Sprint Name"
sprint_status: Future       # 'Current' | 'Next' | 'Future' | 'Past' | 'Last' (default 'Future')
start_date: null            # ISO YYYY-MM-DD | null
end_date: null              # ISO YYYY-MM-DD | null
created_at: 2026-01-01T00:00:00.000Z
updated_at: 2026-01-01T00:00:00.000Z
```

### Note (`vault/notes/<Exact Title>.md`)
```yaml
id: not_xxxxxxxxxx
type: note
title: "Note Title"
tags: []                    # string[] (defaults include 'note', 'idea', 'meeting')
project_ids: []             # string[] (multi-project links)
projects: []                # string[] (hybrid Obsidian wikilinks)
created_at: 2026-01-01T00:00:00.000Z
updated_at: 2026-01-01T00:00:00.000Z
```

---

## 3. Disposable SQLite Index (`.cache/index.db`) & Exact Rollup Formulas

SQLite runs in `WAL` mode (`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`).

### Core Tables
- `projects (id PRIMARY KEY, file_path UNIQUE, title, status, priority, tags, start_date, end_date, body, content_hash, created_at, updated_at)`
- `sprints (id PRIMARY KEY, file_path UNIQUE, title, sprint_status, start_date, end_date, body, content_hash, created_at, updated_at)`
- `tasks (id PRIMARY KEY, file_path UNIQUE, title, judul, priority, due, due_end, reminder_at, reminder_sent, project_id, sprint_id, parent_task_id, tags_json, body, content_hash, created_at, updated_at)`
- `notes (id PRIMARY KEY, file_path UNIQUE, title, tags_json, project_ids_json, body, content_hash, created_at, updated_at)`
- `note_projects (note_id, project_id, PRIMARY KEY (note_id, project_id))`
- `vault_meta (key PRIMARY KEY, value)` (stores `schema_version`, `last_rebuild_at`)

### Exact Computed Rollups
- **`Projects.completion`**:
  - `CASE WHEN COUNT(t.id) = 0 THEN NULL ELSE COUNT(CASE WHEN t.judul IN ('Done', 'Archived') THEN 1 END) * 100.0 / COUNT(t.id) END`
  - Examples: `0` linked tasks -> `null` (blank), `1 Done + 1 To-do` -> `50`, `1 Done + 1 Archived` -> `100`, `1 Done + 1 null/blank` -> `50`.
- **`Sprints.total_tasks`**:
  - `COUNT(CASE WHEN t.judul IS NOT NULL THEN 1 END)`
- **`Sprints.completed_tasks` & `Sprints.completion`**:
  - `completed_tasks`: `COUNT(CASE WHEN t.judul IN ('Done', 'Archived') THEN 1 END)`
  - `completion`: `CASE WHEN total_tasks = 0 THEN NULL ELSE completed_tasks * 100.0 / total_tasks END`
- **`Tasks.project_status`** (`Project Rollup`):
  - `LEFT JOIN projects p ON t.project_id = p.id` -> `p.status`
- **`Tasks/Notes.over_5_minutes`**:
  - `(Date.now() - Date.parse(created_at)) > 300_000` (299s = `false`, 301s = `true`).
- **Today Tasks (`GET /api/dashboard/today`)**:
  - Filters `substr(due, 1, 10) = :today` AND `judul IN ('To-do', 'In Progress', 'Done')` (excludes `Archived` and `null`), sorted strictly `To-do -> In Progress -> Done`.

---

## 4. Fastify REST & SSE Endpoints (`http://127.0.0.1:4747`)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/projects` | List projects (`ProjectWithStats[]`) with computed `completion`, `total_tasks`, `completed_tasks` |
| `POST` | `/api/projects` | Create project `.md` file + index |
| `GET` | `/api/projects/:id` | Get project (`ProjectWithStats`) |
| `PATCH` | `/api/projects/:id` | Update project frontmatter/body |
| `DELETE` | `/api/projects/:id` | Soft-delete project (moves `.md` to `vault/.trash/`) |
| `GET` | `/api/tasks` | List tasks (`TaskWithStats[]`; filterable by `project_id`, `sprint_id`, `parent_task_id`, `judul`, `tag`, `priority`, `due_from`, `due_to`, `has_due`, `search`) |
| `POST` | `/api/tasks` | Create task `.md` file + index |
| `GET` | `/api/tasks/:id` | Get task (`TaskWithStats`) with `project_status`, `subtasks_count`, `over_5_minutes` |
| `PATCH` | `/api/tasks/:id` | Update task frontmatter/body |
| `DELETE` | `/api/tasks/:id` | Soft-delete task (moves `.md` to `vault/.trash/`) |
| `POST` | `/api/tasks/:id/subtasks` | Link child sub-task (`{ child_id }`) via `parent_task_id` |
| `GET` | `/api/notes` | List notes (`NoteWithStats[]`, sorted `updated_at` desc) |
| `POST` | `/api/notes` | Create note `.md` file + index |
| `GET` | `/api/notes/:id` | Get note (`NoteWithStats`) with `over_5_minutes` |
| `PATCH` | `/api/notes/:id` | Update note frontmatter/body |
| `DELETE` | `/api/notes/:id` | Soft-delete note (moves `.md` to `vault/.trash/`) |
| `GET` | `/api/sprints` | List sprints (`SprintWithStats[]`) with computed `total_tasks`, `completed_tasks`, `completion` |
| `POST` | `/api/sprints` | Create sprint `.md` file + index |
| `GET` | `/api/sprints/:id` | Get sprint (`SprintWithStats`) |
| `PATCH` | `/api/sprints/:id` | Update sprint frontmatter/body |
| `DELETE` | `/api/sprints/:id` | Soft-delete sprint (moves `.md` to `vault/.trash/`) |
| `GET` | `/api/dashboard/today` | Today tasks (`To-do -> In Progress -> Done`) |
| `GET` | `/api/dashboard/sprints` | Sprints sorted `Current -> Next -> Future -> Past -> Last` |
| `GET` | `/api/calendar` | Returns `{ dated_tasks, undated_tasks, range }` |
| `GET` | `/api/search` | Full-text search across title, tags, body (`?q=...&limit=...`) |
| `GET` | `/api/tags` | Read custom & default tags from `vault/.second-brain.json` |
| `POST` | `/api/tags` | Add custom tag `{ scope, name, color }` |
| `DELETE` | `/api/tags/:scope/:name` | Remove custom tag |
| `GET` | `/api/trash` | List soft-deleted items (`TrashItem[]`) in `vault/.trash/` |
| `POST` | `/api/trash/:trashId/restore` | Restore item from `vault/.trash/` back to vault & index |
| `DELETE` | `/api/trash/:trashId` | Permanently delete item from `vault/.trash/` |
| `POST` | `/api/assets` | Multipart image upload -> `vault/assets/` (served at `/assets/*`) |
| `GET` | `/api/events` | SSE stream (`vault:changed`, `reminder`) emitting `VaultChangeEvent` |
| `GET` | `/api/system/info` | Active `vault_path`, `db_path`, `port`, entity `counts`, `last_indexed_at`, `recent_vaults` |
| `POST` | `/api/system/vault` | Hot-switch active vault folder and persist in OS user config |
| `POST` | `/api/system/seed-demo` | Populate an empty/demo vault with sample Projects, Sprints, Tasks, and Notes |
| `POST` | `/api/system/rebuild` | Force full SQLite rebuild from `.md` files |
| `GET` | `/api/system/backup` | Stream ZIP backup of `VAULT_PATH` |

---

## 5. Local MCP Server Tools (`packages/mcp`, 17 Tools)

1. `list_projects(filter?: { status?, tags? })`
2. `create_project({ title, status?, priority?, tags?, start_date?, end_date?, body? })`
3. `update_project({ id, title?, status?, priority?, tags?, start_date?, end_date?, body? })`
4. `list_tasks(filter?: { project_id?, sprint_id?, judul?, due?, backlog? })`
5. `create_task({ title, judul?, priority?, due?, due_end?, reminder_at?, project_id?, sprint_id?, parent_task_id?, tags?, body? })`
6. `update_task({ id, title?, judul?, priority?, due?, due_end?, reminder_at?, reminder_sent?, project_id?, sprint_id?, parent_task_id?, tags?, body? })`
7. `link_subtask({ parent_task_id, child_task_id })`
8. `get_today_tasks(date?: string)`
9. `get_calendar({ start?: string, end?: string })`
10. `list_notes(filter?: { project_id?, tag? })`
11. `create_note({ title, tags?, project_ids?, body? })`
12. `update_note({ id, title?, tags?, project_ids?, body? })`
13. `list_sprints(filter?: { sprint_status? })`
14. `create_sprint({ title, sprint_status?, start_date?, end_date?, body? })`
15. `update_sprint({ id, title?, sprint_status?, start_date?, end_date?, body? })`
16. `search_vault({ query, types? })`
17. `delete_item({ type, id })` — soft-deletes by moving `.md` into `vault/.trash/`.
