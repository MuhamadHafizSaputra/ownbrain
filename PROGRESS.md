# OwnBrain — Milestone Progress (PROGRESS.md)

## Milestone 0: Scaffolding, Context Docs & Monorepo Contracts

- [x] **M0.1** Create AI-harness-agnostic docs (`AGENTS.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `PROGRESS.md`), `.env.example`, and `.gitignore`
  - **Verified by**: `git check-ignore -v vault/projects/.gitkeep vault/.trash/.gitkeep vault/projects/test.md vault/.cache/index.db`
- [x] **M0.2** Create clean reusable empty vault skeleton (`vault/projects|tasks|notes|sprints|assets|.trash/.gitkeep`)
  - **Verified by**: Clean empty skeleton tracked via `.gitkeep`
- [x] **M0.3** Initialize Git repo, npm workspaces `package.json`, `tsconfig.base.json`, package manifests, and install dependencies (`npm install`)
  - **Verified by**: `npm install` + `npm run typecheck; npm run build; npm test` (`node:sqlite` WAL verified)
- [x] **M0.4** Define strict Zod schemas, DTOs, `IVaultEngine` contract (`packages/core/src/schema.ts`), web API client (`apps/web/src/lib/api.ts`), and UI contracts (`apps/web/src/components/contracts.ts`)
  - **Verified by**: `npm run typecheck` (exit 0 across all workspaces)

## Milestone 1: Core `.md` Engine, Disposable SQLite Index, Watcher & MCP Server

- [x] **M1.1** Implement SQLite WAL adapter (`packages/core/src/sqlite.ts`) & disposable indexer with exact rollups (`packages/core/src/indexer.ts`)
  - **Verified by**: `npm test` (`sqlite.test.ts`, `rollups.test.ts`)
- [x] **M1.2** Implement atomic `.md` reader/writer, exact `<Title>.md` naming, hybrid `[[wikilink]]` relations, callout defaults, and tag/trash helpers (`packages/core/src/markdown.ts`, `packages/core/src/engine.ts`)
  - **Verified by**: `npm test` (`markdown.test.ts`, `tags-trash-assets.test.ts`, `hybrid-wikilinks.test.ts`, `body-wikilinks.test.ts`)
- [x] **M1.3** Implement `chokidar` live watcher with SHA-256 self-write suppression and external `.md` sync (`packages/core/src/watcher.ts`)
  - **Verified by**: `npm test` (`watcher.test.ts`, `external-md-sync.test.ts`)
- [x] **M1.4** Implement local stdio MCP server with all 17 tools (`packages/mcp/src/index.ts`) and integration tests
  - **Verified by**: `npm test` (`mcp.test.ts`) & `npm run typecheck`

## Milestone 2: Fastify API + Projects Vault, Project Detail, Tasks & Calendar UI

- [x] **M2.1** Implement Fastify REST API, SSE live push, asset upload/serving, trash, tags, vault switcher, demo seeder, and static web hosting (`apps/server/src/index.ts`)
  - **Verified by**: `npm test` (`apps/server/test/server.test.ts`) & `npm run typecheck` & `npm run build`
- [x] **M2.2** Implement flat matte-dark Notion web app shell (`NotionShell`, tabs, breadcrumbs, collapsible `Sidebar`), `VaultContext`, Side-Peek Drawer, BlockNote editor with image paste/drop & callouts, inline table cells, and Trash view (`apps/web/src/`)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e`
- [x] **M2.3** Implement `Projects` dashboard (`Plan -> Board/Archive`, `Active -> Board/Active/All` with cross-board DnD) and `Project Detail` (isolated project tasks & linked notes)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e`
- [x] **M2.4** Implement `Tasks` vault (`Calendar` with FullCalendar, `By Project`, `Completed Tasks`, `All Tasks`, undated popover) and Task Detail drawer/page with reciprocal sub-tasks
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e`

## Milestone 3: Root Dashboard, Notes, Sprints & Windows Toast Reminders

- [x] **M3.1** Implement `OwnBrain` root dashboard (`Daily Tasks` Today/All Today/Table, `Daily Routine` flat editor, `Active Items` Sprints/Projects/Tasks)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e`
- [x] **M3.2** Implement `Notes` (`Recent`, `Projects`, `By Tag`, Side Peek BlockNote editor + live Backlinks) and `Sprints` (`Sprint Planning`, `All`, `Current Sprint`, `Backlog`, Sprint Detail)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e`
- [x] **M3.3** Implement 30-second Windows Toast reminder scheduler via `node-notifier` + SSE + `.md` `reminder_sent` persistence (`apps/server/src/reminders.ts`)
  - **Verified by**: `npm test` (`apps/server/test/server.test.ts`) & `npm run typecheck`

## Milestone 4: Desktop App, Vault Switcher, Demo Seed & Open-Source Release

- [x] **M4.1** Implement `Ctrl+K` command/search palette, keyboard shortcuts, and `Settings` modal (Vault Folder Switcher, Load Demo Workspace, Rebuild Index, Export Vault ZIP Backup)
  - **Verified by**: `npm run build`, `npm run typecheck`, and `npm run test:e2e`
- [x] **M4.2** Create one-click Windows launcher (`start-ownbrain.bat`) and **Tauri v2** Windows desktop app (`apps/desktop`) with tray icon, splash screen, and NSIS/MSI release workflow
  - **Verified by**: `npm run desktop:prepare`, `node apps/desktop/scripts/prepare-sidecar.mjs`, and GitHub Actions `Release Windows Desktop` workflow
- [x] **M4.3** Create standalone optional AppFlowy CLI importer (`scripts/import-from-appflowy.ts`) and demo seeder (`scripts/seed-demo.mjs`)
  - **Verified by**: `npx tsx scripts/import-from-appflowy.ts --help` & `npm test` (`vault-config-demo.test.ts`)
- [x] **M4.4** Ship OwnBrain v1.0.0 Matte-Dark UI, brand identity/icons, refreshed docs & screenshots, and pass full Vitest + Playwright E2E verification against temp vaults
  - **Verified by**: `npm run build` (exit 0), `npm run typecheck` (exit 0), `npm test` (`15` files / `90` tests passed), `node apps/desktop/scripts/prepare-sidecar.mjs` (exit 0), and `e2e/09-notion-redesign-perf.e2e.ts` (passed, zero blur/video/bg-fixed).

---

## Handoff Log

| Timestamp (UTC) | Agent | Summary |
|---|---|---|
| 2026-12-08T19:52:00Z | `docs-ops` | Created M0 docs (`AGENTS.md`, `ARCHITECTURE.md`, `DECISIONS.md`, `PROGRESS.md`), `.env.example`, `.gitignore`, clean empty `vault/` skeleton, launcher, and optional AppFlowy CLI importer. |
| 2026-12-08T20:14:00Z | `e2e-verifier` | Completed initial Playwright E2E suite against isolated temp vaults and verified core engine, Fastify API, MCP server, and web UI (M0–M4). |
| 2026-12-08T20:57:00Z | `rev-verifier` | Implemented exact `<Title>.md` filenames with auto-rename on title change, adjustable Left/Right `SidePeekDrawer`, and hybrid `[[wikilink]]` resolution. |
| 2026-12-16T13:07:00Z | `release-ops` | Shipped OwnBrain v1.0.0: Flat Matte-Dark Notion UI redesign (zero blur/video/bg-fixed), Vault Folder Switcher, Demo Workspace Seeder, Tauri v2 Windows desktop wrapper & NSIS/MSI CI release workflow, and open-source kit (`README.md`, `CONTRIBUTING.md`, `LICENSE`, issue/PR templates). |
| 2026-12-16T15:15:00Z | `promo-polish` | Unified faceted OwnBrain logo across web (`NotionShell`, `Sidebar`, `DashboardPage`, favicons), desktop icons/splash, and `README.md`; fixed Dashboard Sprints column overflow; recaptured all 5 matte-dark screenshots against an isolated demo vault; cleaned up legacy docs/paths for public promotion. |
