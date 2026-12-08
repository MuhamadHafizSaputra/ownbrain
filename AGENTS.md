# AGENTS.md

Strict entrypoint instructions for any AI agent (Antigravity, Codex, Claude Code, Cursor) working in `D:\Second-Brain\`.

## Mandatory Workflow

1. **Read context first**: Read `PROGRESS.md` and `ARCHITECTURE.md` before making any code or schema changes. Check `DECISIONS.md` when modifying storage, sync, editor, or UI architecture.
2. **Markdown is the single source of truth**:
   - `.md` files in `VAULT_PATH` (default `D:\Second-Brain\vault`) are always canonical.
   - `.cache/index.db` is a disposable SQLite index. **Never** treat `.cache/index.db` as the source of truth or write data only to SQLite without writing the underlying `.md` file atomically.
3. **Atomic file writes & loop guard**:
   - Always write `.md` files via `<file>.tmp` + atomic rename.
   - Record SHA-256 content hashes for internal writes so the `chokidar` watcher suppresses self-write echoes.
4. **Verify before checking off tasks**:
   - Run `npm test` and `npm run typecheck` before marking any milestone task `[x]` in `PROGRESS.md`.
   - Keep `D:\Second-Brain\vault\` clean of test fixtures — automated and E2E tests must run against a temporary vault directory.
5. **Update docs after every completed task**:
   - Update `PROGRESS.md` with the `[x]` status, verified command/output summary, and an entry in `Handoff Log`.
   - Update `DECISIONS.md` if any architectural choice changes.

## Environment & Safety Rules

- **OS / Shell**: Windows PowerShell 5.1 — do **not** use `&&` or `||`; use `;` and check `$LASTEXITCODE`.
- **Optional importer**: `scripts/import-from-appflowy.ts` is strictly manual (`npm run import:appflowy -- --dry-run`). Never invoke it automatically during build, test, or server startup.
- **Soft-delete**: User deletions move `.md` files to `vault/.trash/` rather than permanently deleting them, unless explicitly purged from Trash.
