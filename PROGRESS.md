# Second Brain — Milestone Progress (PROGRESS.md)

## Milestone 0: Scaffolding, Context Docs & Monorepo Contracts

- [x] **M0.1** Create AI-harness-agnostic docs (`AGENTS.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `PROGRESS.md`), `.env.example`, and `.gitignore`
  - **Verified by**: `git -C D:\Second-Brain check-ignore -v vault/projects/.gitkeep vault/.trash/.gitkeep vault/.second-brain.json vault/projects/test.md vault/.cache/index.db`
- [x] **M0.2** Create clean reusable empty vault skeleton (`vault/projects|tasks|notes|sprints|assets|.trash/.gitkeep` and `vault/.second-brain.json`)
  - **Verified by**: `Get-ChildItem -Force D:\Second-Brain\vault -Recurse`
- [x] **M0.3** Initialize Git repo, npm workspaces `package.json`, `tsconfig.base.json`, package manifests, and install dependencies (`npm install`)
  - **Verified by**: `npm install` + `npm run typecheck; npm run build; npm test` (`node:sqlite` WAL verified)
- [x] **M0.4** Define strict Zod schemas, DTOs, `IVaultEngine` contract (`packages/core/src/schema.ts`), web API client (`apps/web/src/lib/api.ts`), and UI contracts (`apps/web/src/components/contracts.ts`)
  - **Verified by**: `npm run typecheck` (exit 0 across all 4 workspaces)

## Milestone 1: Core `.md` Engine, Disposable SQLite Index, Watcher & MCP Server

- [x] **M1.1** Implement SQLite WAL adapter (`packages/core/src/sqlite.ts`) & disposable indexer with exact rollups (`packages/core/src/indexer.ts`)
  - **Verified by**: `npm test` (`packages/core/src/sqlite.test.ts` 2/2, `packages/core/test/rollups.test.ts` 7/7)
- [x] **M1.2** Implement atomic `.md` reader/writer, slugifier, callout defaults, and tag/trash helpers (`packages/core/src/markdown.ts`, `packages/core/src/engine.ts`)
  - **Verified by**: `npm test` (`packages/core/test/markdown.test.ts` 4/4, `packages/core/test/tags-trash-assets.test.ts` 3/3)
- [x] **M1.3** Implement `chokidar` live watcher with SHA-256 self-write suppression (`packages/core/src/watcher.ts`)
  - **Verified by**: `npm test` (`packages/core/test/watcher.test.ts` 1/1)
- [x] **M1.4** Implement local stdio MCP server with all 17 tools (`packages/mcp/src/index.ts`) and integration tests
  - **Verified by**: `npm test` (`packages/mcp/test/mcp.test.ts` 3/3) & `npm run typecheck` & live stdio smoke check (`17` tools)

## Milestone 2: Fastify API + Projects Vault, Project Detail, Tasks & Calendar UI

- [x] **M2.1** Implement Fastify REST API, SSE live push, asset upload/serving, trash, tags, and static web hosting (`apps/server/src/index.ts`)
  - **Verified by**: `npm test` (`apps/server/test/server.test.ts` 3/3) & `npm run typecheck` & `npm run build`
- [x] **M2.2** Implement web app shell, dark Notion sidebar, `VaultContext`, Side-Peek Drawer, BlockNote editor with image paste/drop & callouts, inline table cells, and Trash view (`apps/web/src/`)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e` (`5/5` passed)
- [x] **M2.3** Implement `Projects` dashboard (`Plan -> Board/Archive`, `Active -> Board/Active/All`) and `Project Detail` (`D1 + D3a + D3b` isolated project tasks & linked notes)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e` (`01`, `02`, `03`)
- [x] **M2.4** Implement `Tasks` vault (`Calendar` with FullCalendar, `By project`, `Today`, `Completed Tasks`, `All tasks`) and Task Detail drawer/page with reciprocal sub-tasks
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e` (`03`)

## Milestone 3: Root Dashboard, Notes, Sprints & Windows Toast Reminders

- [x] **M3.1** Implement `Second Brain` root dashboard (`daily tasks` sorted `To-do -> In Progress -> Done`, `daily routine`, `active items` sprints)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e` (`03`)
- [x] **M3.2** Implement `Notes` (`Recently edited`, `By Projects`, `Table by category`, `All`, `5 minutes` badge) and `Sprints` (`Current Sprint`, `All`, `Backlog`, Sprint Detail)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e` (`03`)
- [x] **M3.3** Implement 30-second Windows Toast reminder scheduler via `node-notifier` + SSE + `.md` `reminder_sent` persistence (`apps/server/src/reminders.ts`)
  - **Verified by**: `npm test` (`apps/server/test/server.test.ts`) & `npm run typecheck`

## Milestone 4: Polish, Optional Importer, One-Click Launcher & E2E Verification

- [x] **M4.1** Implement `Ctrl+K` command/search palette, keyboard shortcuts, and `Settings` modal (VAULT_PATH, Rebuild Index, Export Vault ZIP Backup)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e` (`03`)
- [x] **M4.2** Create one-click Windows launcher (`start-second-brain.bat`) opening Edge/Chrome `--app` mode after health polling `/api/system/info`
  - **Verified by**: Inspected script syntax & verified target URL/health endpoint path (`http://127.0.0.1:4747/api/system/info`)
- [x] **M4.3** Create standalone optional AppFlowy CLI importer (`scripts/import-from-appflowy.ts`) with `--help` and `--dry-run`
  - **Verified by**: `npx tsx scripts/import-from-appflowy.ts --help` & `--dry-run` (exit 0)
- [x] **M4.4** Run full Playwright E2E suite against temp vault, verify production `D:\Second-Brain\vault\` stays clean, and confirm `npm test` + `npm run typecheck` + `npm run build` pass
  - **Verified by**: `npm run typecheck` (exit 0), `npm run build` (exit 0), `npm test` (`7` files / `23` tests passed), `npm run test:e2e` (`5/5` Playwright Edge tests passed)

---

## Handoff Log

| Timestamp (UTC) | Agent | Summary |
|---|---|---|
| 2026-12-08T19:52:00Z | `docs-ops` | Created M0 docs (`AGENTS.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `PROGRESS.md`), `.env.example`, `.gitignore` (verified via `git check-ignore`), clean empty `vault/` skeleton + `.second-brain.json`, `start-second-brain.bat`, and `scripts/import-from-appflowy.ts`. |
| 2026-12-08T20:14:00Z | `e2e-verifier` | Completed `playwright.config.ts` and `e2e/*.e2e.ts` against isolated temp vault (`msedge`, `1440x900` dark). Verified `npm run typecheck` (exit 0), `npm run build` (exit 0), `npm test` (`7` files, `23/23` passed), and `npm run test:e2e` (`5/5` passed). Confirmed `D:\Second-Brain\vault\` clean (`.gitkeep` + `.second-brain.json` only, zero `.md` or `.cache/`). Marked M0–M4 `[x]`. |
| 2026-12-08T20:57:00Z | `rev-verifier` | Updated `e2e/01-project-isolation-blocknote.e2e.ts`, `e2e/02-project-tasks-isolation-completion.e2e.ts`, and `e2e/03-all-views-ergonomics.e2e.ts` for exact `.md` title filenames + auto-rename on title change, adjustable Left/Right `SidePeekDrawer` resize + dock `localStorage` persistence, and Calm Notion Dark Minimalist UI. Verified `npm run typecheck` (exit 0), `npm run build` (exit 0), `npm test` (`7` files, `25/25` passed), and `npm run test:e2e` (`5/5` passed). Confirmed `D:\Second-Brain\vault\` clean (`.gitkeep` + `.second-brain.json` only, zero `.md` or `.cache/`). |
| 2026-12-08T23:31:00Z | `glass-verifier` | Completed Botanical Glass UI redesign verification. Updated `e2e/*.e2e.ts` for Floating Frosted-Glass Top Nav Pill (`header nav[aria-label="Primary"]`, Settings & Search pills), accessible `role="tab"` view switchers, Dashboard Quick-Capture (`Task`/`Note`/`Project` -> exact `<Title>.md` + live UI), Settings Appearance/Backdrop switcher (`solid` / `botanical` / `video` + `sb_backdrop_mode` persistence), and zero-E2E-leak production vault check. Verified `npm run typecheck` (exit 0), `npm run build` (exit 0), `npm test` (`7` files, `25/25` passed), `npm run test:e2e` (`5/5` passed), and 6 full-window `1440x900` dark screenshots. |
