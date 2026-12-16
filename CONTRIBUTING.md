# Contributing to OwnBrain

Thank you for helping improve **OwnBrain**!

## Core Architecture Principles

Before making changes, please keep these invariants in mind:

1. **Plain Markdown is the single source of truth.** Projects, tasks, notes, and sprints live as human-readable `.md` files with YAML frontmatter. Deleting `.cache/index.db` must always be safe and fully recoverable by re-indexing the vault.
2. **Obsidian compatibility.** External edits to `.md` files (including Obsidian wikilinks like `[[Project Title]]`) must sync smoothly through the file watcher and SQLite index.
3. **Flat matte-dark design language.** Keep the Notion-inspired matte-dark aesthetic (`#191919`, `#202020`, `#252525`, `#2f2f2f`, `#2383e2`, JetBrains Mono). Avoid `backdrop-blur`, `backdrop-filter`, `bg-fixed`, or `<video>` elements in `apps/web/src`.
4. **No hardcoded personal vault paths.** Always resolve vaults dynamically via `@second-brain/core` (`resolveDefaultVaultPath`, `readUserVaultConfig`, `VAULT_PATH`, or `--vault`).

## Development Setup

### Prerequisites

- **Node.js** `22.5.0+` (CI uses **Node 24**, required for `node:sqlite`)
- **npm** `10+`
- **Rust stable + WebView2** (only required when building the Tauri v2 desktop app in `apps/desktop`)

### Getting Started

```powershell
git clone https://github.com/MuhamadHafizSaputra/ownbrain.git
cd ownbrain
npm install
npm run seed:demo
npm run dev
```

The API server listens on `http://127.0.0.1:4747` and the Vite dev UI on `http://localhost:5173`.

## Workspace Layout

- `packages/core` (`@second-brain/core`): Zod schemas, atomic `.md` serialization, SQLite WAL index, `chokidar` watcher, vault config, and demo workspace seeder.
- `packages/mcp` (`@second-brain/mcp`): Stdio MCP server exposing 17 tools over `VaultEngine`.
- `apps/server` (`@second-brain/server`): Fastify REST + SSE server, reminder toast scheduler, and static web host.
- `apps/web` (`@second-brain/web`): React + Vite + Tailwind + BlockNote + FullCalendar UI.
- `apps/desktop` (`@second-brain/desktop`): Tauri v2 Windows desktop wrapper, tray icon, splash screen, and sidecar bundler.

## Verification Checklist

Run these commands before opening a pull request:

```powershell
npm run typecheck
npm run build
npm test
```

Optional checks:

```powershell
# Prepare desktop sidecar bundles (without requiring Rust)
npm run desktop:prepare
node apps/desktop/scripts/prepare-sidecar.mjs

# End-to-end Playwright suite
npm run test:e2e
```

## Pull Requests

1. Fork the repository and create a feature branch from `main`.
2. Keep changes focused and add/update Vitest or Playwright tests for new behavior.
3. Verify `typecheck`, `build`, and `test` all pass cleanly.
4. Open a PR using the repository template.
