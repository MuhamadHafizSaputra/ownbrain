import fs from 'node:fs';
import path from 'node:path';
import type {
  CalendarQuery,
  CalendarResponse,
  EntityType,
  NoteFilter,
  NoteFrontmatter,
  NoteWithStats,
  Priority,
  ProjectFilter,
  ProjectFrontmatter,
  ProjectStatus,
  ProjectWithStats,
  SearchResult,
  SprintFilter,
  SprintFrontmatter,
  SprintStatus,
  SprintWithStats,
  TaskFilter,
  TaskFrontmatter,
  TaskJudul,
  TaskWithStats,
} from './schema.js';
import { openSqliteDatabase, type SqliteDatabase, type SQLInputValue } from './sqlite.js';
import {
  ENTITY_FOLDERS,
  type ParsedMarkdownEntity,
  parseMarkdownEntity,
  parseWikilink,
  sha256,
} from './markdown.js';

const SCHEMA_VERSION = '1';
const FIVE_MINUTES_MS = 300_000;

interface ProjectRow extends Record<string, unknown> {
  id: string;
  file_path: string;
  title: string;
  status: ProjectStatus;
  priority: Priority | null;
  tags: string | null;
  start_date: string | null;
  end_date: string | null;
  body: string;
  content_hash: string;
  created_at: string;
  updated_at: string;
  total_tasks: number;
  completed_tasks: number;
  completion: number | null;
  linked_notes_count: number;
}

interface TaskRow extends Record<string, unknown> {
  id: string;
  file_path: string;
  title: string;
  judul: TaskJudul | null;
  priority: Priority | null;
  due: string | null;
  due_end: string | null;
  reminder_at: string | null;
  reminder_sent: number;
  project_id: string | null;
  sprint_id: string | null;
  parent_task_id: string | null;
  tags_json: string;
  body: string;
  content_hash: string;
  created_at: string;
  updated_at: string;
  project_title: string | null;
  project_status: ProjectStatus | null;
  sprint_title: string | null;
  parent_task_title: string | null;
  subtasks_count: number;
  subtasks_done_count: number;
}

interface SprintRow extends Record<string, unknown> {
  id: string;
  file_path: string;
  title: string;
  sprint_status: SprintStatus;
  start_date: string | null;
  end_date: string | null;
  body: string;
  content_hash: string;
  created_at: string;
  updated_at: string;
  total_tasks: number;
  completed_tasks: number;
  completion: number | null;
}

interface NoteRow extends Record<string, unknown> {
  id: string;
  file_path: string;
  title: string;
  tags_json: string;
  project_ids_json: string;
  body: string;
  content_hash: string;
  created_at: string;
  updated_at: string;
}

interface RefLookup {
  byId: Set<string>;
  byTitle: Map<string, string>;
  bySlug: Map<string, string>;
}

function createRefLookup(): RefLookup {
  return {
    byId: new Set(),
    byTitle: new Map(),
    bySlug: new Map(),
  };
}

function addRefLookupEntry(lookup: RefLookup, id: string, title: string, filePath: string): void {
  lookup.byId.add(id);
  const titleKey = title.trim().toLowerCase();
  if (titleKey && !lookup.byTitle.has(titleKey)) {
    lookup.byTitle.set(titleKey, id);
  }
  const slugKey = path.basename(filePath, path.extname(filePath)).trim().toLowerCase();
  if (slugKey && !lookup.bySlug.has(slugKey)) {
    lookup.bySlug.set(slugKey, id);
  }
}

function resolveRefWithLookup(rawRef: string | null | undefined, lookup: RefLookup): string | null {
  if (rawRef === undefined || rawRef === null) {
    return null;
  }
  const trimmed = rawRef.trim();
  if (!trimmed) {
    return null;
  }

  const wikilink = parseWikilink(trimmed);
  if (!wikilink) {
    return trimmed;
  }

  const candidates: string[] = [];
  const targetClean = wikilink.target.replace(/\\/g, '/').replace(/\.md$/i, '');
  const baseTarget = targetClean.includes('/')
    ? targetClean.slice(targetClean.lastIndexOf('/') + 1)
    : targetClean;

  candidates.push(baseTarget.trim().toLowerCase());
  if (wikilink.alias) {
    candidates.push(wikilink.alias.trim().toLowerCase());
  }

  for (const key of candidates) {
    if (lookup.byId.has(key)) {
      return key;
    }
    const byTitle = lookup.byTitle.get(key);
    if (byTitle) {
      return byTitle;
    }
    const bySlug = lookup.bySlug.get(key);
    if (bySlug) {
      return bySlug;
    }
  }

  return trimmed;
}

function isOverFiveMinutes(createdAt: string): boolean {
  const parsed = Date.parse(createdAt);
  if (!Number.isFinite(parsed)) {
    return false;
  }
  return Date.now() - parsed > FIVE_MINUTES_MS;
}

function formatLocalDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseJsonArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function buildSnippet(body: string, query: string): string {
  const clean = body.replace(/\s+/g, ' ').trim();
  if (!clean) {
    return '';
  }
  const lowerClean = clean.toLowerCase();
  const lowerQuery = query.toLowerCase();
  const idx = lowerQuery ? lowerClean.indexOf(lowerQuery) : -1;
  if (idx === -1) {
    return clean.length > 140 ? `${clean.slice(0, 140)}...` : clean;
  }
  const start = Math.max(0, idx - 40);
  const end = Math.min(clean.length, idx + lowerQuery.length + 100);
  const prefix = start > 0 ? '...' : '';
  const suffix = end < clean.length ? '...' : '';
  return `${prefix}${clean.slice(start, end)}${suffix}`;
}

function collectMarkdownFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) {
    return [];
  }
  const files: string[] = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectMarkdownFiles(fullPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      files.push(fullPath);
    }
  }
  return files;
}

export class VaultIndexer {
  readonly vaultPath: string;
  readonly dbPath: string;
  private db: SqliteDatabase | null = null;

  constructor(vaultPath: string) {
    this.vaultPath = path.resolve(vaultPath);
    this.dbPath = path.join(this.vaultPath, '.cache', 'index.db');
  }

  private requireDb(): SqliteDatabase {
    if (!this.db) {
      throw new Error('VaultIndexer is not initialized; call init() first.');
    }
    return this.db;
  }

  init(): void {
    const dbExisted = fs.existsSync(this.dbPath);
    this.db = openSqliteDatabase(this.dbPath);

    let currentVersion: string | undefined;
    try {
      const hasMeta = this.db
        .prepare<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'vault_meta'",
        )
        .get();
      if (hasMeta) {
        const row = this.db
          .prepare<{ value: string }>("SELECT value FROM vault_meta WHERE key = 'schema_version'")
          .get();
        currentVersion = row?.value;
      }
    } catch {
      currentVersion = undefined;
    }

    if (!dbExisted || currentVersion !== SCHEMA_VERSION) {
      this.recreateSchema();
      this.rebuildIndex();
    } else {
      this.ensureIndexes();
      this.syncFromDisk();
    }
  }

  close(): void {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }

  private recreateSchema(): void {
    const db = this.requireDb();
    db.exec(`
      DROP TABLE IF EXISTS note_projects;
      DROP TABLE IF EXISTS notes;
      DROP TABLE IF EXISTS tasks;
      DROP TABLE IF EXISTS sprints;
      DROP TABLE IF EXISTS projects;
      DROP TABLE IF EXISTS vault_meta;

      CREATE TABLE vault_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE projects (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        status TEXT NOT NULL,
        priority TEXT,
        tags TEXT,
        start_date TEXT,
        end_date TEXT,
        body TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE sprints (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        sprint_status TEXT NOT NULL,
        start_date TEXT,
        end_date TEXT,
        body TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE tasks (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        judul TEXT,
        priority TEXT,
        due TEXT,
        due_end TEXT,
        reminder_at TEXT,
        reminder_sent INTEGER NOT NULL DEFAULT 0,
        project_id TEXT,
        sprint_id TEXT,
        parent_task_id TEXT,
        tags_json TEXT NOT NULL DEFAULT '[]',
        body TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE notes (
        id TEXT PRIMARY KEY,
        file_path TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        tags_json TEXT NOT NULL DEFAULT '[]',
        project_ids_json TEXT NOT NULL DEFAULT '[]',
        body TEXT NOT NULL,
        content_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE note_projects (
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
        PRIMARY KEY (note_id, project_id)
      );
    `);

    this.ensureIndexes();
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('schema_version', ?)").run(
      SCHEMA_VERSION,
    );
  }

  private ensureIndexes(): void {
    const db = this.requireDb();
    db.exec(`
      CREATE INDEX IF NOT EXISTS idx_tasks_project_id ON tasks(project_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_sprint_id ON tasks(sprint_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_parent_task_id ON tasks(parent_task_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_due ON tasks(due);
      CREATE INDEX IF NOT EXISTS idx_tasks_judul ON tasks(judul);
      CREATE INDEX IF NOT EXISTS idx_notes_updated_at ON notes(updated_at);
    `);
  }

  private readAllVaultEntities(): Array<{ filePath: string; parsed: ParsedMarkdownEntity }> {
    const items: Array<{ filePath: string; parsed: ParsedMarkdownEntity }> = [];
    const types: EntityType[] = ['project', 'sprint', 'task', 'note'];

    for (const type of types) {
      const folder = path.join(this.vaultPath, ENTITY_FOLDERS[type]);
      const files = collectMarkdownFiles(folder);
      for (const filePath of files) {
        try {
          const raw = fs.readFileSync(filePath, 'utf8');
          const parsed = parseMarkdownEntity(filePath, raw, type);
          items.push({ filePath: path.resolve(filePath), parsed });
        } catch {
          // Skip unparseable markdown files so a single malformed file does not break indexing.
        }
      }
    }

    return items;
  }

  private syncFromDisk(): void {
    const db = this.requireDb();
    const existingHashes = new Map<string, { id: string; type: EntityType; hash: string }>();

    for (const table of [
      { name: 'projects', type: 'project' as const },
      { name: 'sprints', type: 'sprint' as const },
      { name: 'tasks', type: 'task' as const },
      { name: 'notes', type: 'note' as const },
    ]) {
      const rows = db
        .prepare<{ id: string; file_path: string; content_hash: string }>(
          `SELECT id, file_path, content_hash FROM ${table.name}`,
        )
        .all();
      for (const row of rows) {
        existingHashes.set(path.resolve(row.file_path), {
          id: row.id,
          type: table.type,
          hash: row.content_hash,
        });
      }
    }

    const diskPaths = new Set<string>();
    const toUpsert: Array<{ filePath: string; type: EntityType; raw: string }> = [];

    for (const type of ['project', 'sprint', 'task', 'note'] as const) {
      const folder = path.join(this.vaultPath, ENTITY_FOLDERS[type]);
      for (const filePath of collectMarkdownFiles(folder)) {
        const abs = path.resolve(filePath);
        diskPaths.add(abs);
        const raw = fs.readFileSync(abs, 'utf8');
        const hash = sha256(raw);
        const prev = existingHashes.get(abs);
        if (!prev || prev.hash !== hash) {
          toUpsert.push({ filePath: abs, type, raw });
        }
      }
    }

    const toDelete: Array<{ filePath: string; type: EntityType }> = [];
    for (const [filePath, info] of existingHashes) {
      if (!diskPaths.has(filePath)) {
        toDelete.push({ filePath, type: info.type });
      }
    }

    if (toUpsert.length === 0 && toDelete.length === 0) {
      return;
    }

    db.transaction(() => {
      for (const del of toDelete) {
        this.deleteByFilePath(del.filePath);
      }
      for (const item of toUpsert) {
        try {
          const parsed = parseMarkdownEntity(item.filePath, item.raw, item.type);
          this.upsertParsedEntity(item.filePath, parsed);
        } catch {
          // Ignore malformed files during startup sync.
        }
      }
      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('last_rebuild_at', ?)").run(
        new Date().toISOString(),
      );
    });
  }

  rebuildIndex(): { indexed: number; duration_ms: number } {
    const start = performance.now();
    const db = this.requireDb();
    const items = this.readAllVaultEntities();

    const projectLookup = createRefLookup();
    const sprintLookup = createRefLookup();
    const taskLookup = createRefLookup();

    for (const { filePath, parsed } of items) {
      if (parsed.type === 'project') {
        addRefLookupEntry(projectLookup, parsed.frontmatter.id, parsed.frontmatter.title, filePath);
      } else if (parsed.type === 'sprint') {
        addRefLookupEntry(sprintLookup, parsed.frontmatter.id, parsed.frontmatter.title, filePath);
      } else if (parsed.type === 'task') {
        addRefLookupEntry(taskLookup, parsed.frontmatter.id, parsed.frontmatter.title, filePath);
      }
    }

    db.transaction(() => {
      db.exec(`
        DELETE FROM note_projects;
        DELETE FROM notes;
        DELETE FROM tasks;
        DELETE FROM sprints;
        DELETE FROM projects;
      `);

      const insertProject = db.prepare(`
        INSERT OR REPLACE INTO projects (
          id, file_path, title, status, priority, tags, start_date, end_date,
          body, content_hash, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertSprint = db.prepare(`
        INSERT OR REPLACE INTO sprints (
          id, file_path, title, sprint_status, start_date, end_date,
          body, content_hash, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertTask = db.prepare(`
        INSERT OR REPLACE INTO tasks (
          id, file_path, title, judul, priority, due, due_end, reminder_at, reminder_sent,
          project_id, sprint_id, parent_task_id, tags_json, body, content_hash, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertNote = db.prepare(`
        INSERT OR REPLACE INTO notes (
          id, file_path, title, tags_json, project_ids_json, body, content_hash, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);

      const insertNoteProject = db.prepare(`
        INSERT OR IGNORE INTO note_projects (note_id, project_id) VALUES (?, ?)
      `);

      for (const { filePath, parsed } of items) {
        if (parsed.type === 'project') {
          const fm = parsed.frontmatter as ProjectFrontmatter;
          insertProject.run(
            fm.id,
            filePath,
            fm.title,
            fm.status,
            fm.priority,
            fm.tags,
            fm.start_date,
            fm.end_date,
            parsed.body,
            parsed.contentHash,
            fm.created_at,
            fm.updated_at,
          );
        } else if (parsed.type === 'sprint') {
          const fm = parsed.frontmatter as SprintFrontmatter;
          insertSprint.run(
            fm.id,
            filePath,
            fm.title,
            fm.sprint_status,
            fm.start_date,
            fm.end_date,
            parsed.body,
            parsed.contentHash,
            fm.created_at,
            fm.updated_at,
          );
        }
      }

      for (const { filePath, parsed } of items) {
        if (parsed.type === 'task') {
          const fm = parsed.frontmatter as TaskFrontmatter;
          const resolvedProjectId = resolveRefWithLookup(fm.project_id, projectLookup);
          const resolvedSprintId = resolveRefWithLookup(fm.sprint_id, sprintLookup);
          const resolvedParentId = resolveRefWithLookup(fm.parent_task_id, taskLookup);

          insertTask.run(
            fm.id,
            filePath,
            fm.title,
            fm.judul,
            fm.priority,
            fm.due,
            fm.due_end,
            fm.reminder_at,
            fm.reminder_sent ? 1 : 0,
            resolvedProjectId,
            resolvedSprintId,
            resolvedParentId,
            JSON.stringify(fm.tags),
            parsed.body,
            parsed.contentHash,
            fm.created_at,
            fm.updated_at,
          );
        } else if (parsed.type === 'note') {
          const fm = parsed.frontmatter as NoteFrontmatter;
          const resolvedProjectIds = fm.project_ids
            .map((ref) => resolveRefWithLookup(ref, projectLookup))
            .filter((id): id is string => Boolean(id));
          const uniqueProjectIds = Array.from(new Set(resolvedProjectIds));

          insertNote.run(
            fm.id,
            filePath,
            fm.title,
            JSON.stringify(fm.tags),
            JSON.stringify(uniqueProjectIds),
            parsed.body,
            parsed.contentHash,
            fm.created_at,
            fm.updated_at,
          );

          for (const pid of uniqueProjectIds) {
            if (projectLookup.byId.has(pid)) {
              insertNoteProject.run(fm.id, pid);
            }
          }
        }
      }

      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('last_rebuild_at', ?)").run(
        new Date().toISOString(),
      );
    });

    const duration_ms = Math.round(performance.now() - start);
    return { indexed: items.length, duration_ms };
  }

  private buildDbLookup(type: 'project' | 'sprint' | 'task'): RefLookup {
    const db = this.requireDb();
    const lookup = createRefLookup();
    const table =
      type === 'project' ? 'projects' : type === 'sprint' ? 'sprints' : 'tasks';
    const rows = db
      .prepare<{ id: string; title: string; file_path: string }>(
        `SELECT id, title, file_path FROM ${table}`,
      )
      .all();
    for (const row of rows) {
      addRefLookupEntry(lookup, row.id, row.title, row.file_path);
    }
    return lookup;
  }

  resolveReference(type: 'project' | 'sprint' | 'task', rawRef: string | null | undefined): string | null {
    if (rawRef === undefined || rawRef === null) {
      return null;
    }
    const trimmed = rawRef.trim();
    if (!trimmed) {
      return null;
    }
    if (!parseWikilink(trimmed)) {
      return trimmed;
    }
    const lookup = this.buildDbLookup(type);
    return resolveRefWithLookup(trimmed, lookup);
  }

  upsertFile(filePath: string, rawContent?: string, expectedType?: EntityType): ParsedMarkdownEntity {
    const absPath = path.resolve(filePath);
    const content = rawContent ?? fs.readFileSync(absPath, 'utf8');
    const parsed = parseMarkdownEntity(absPath, content, expectedType);
    this.upsertParsedEntity(absPath, parsed);
    return parsed;
  }

  upsertParsedEntity(filePath: string, parsed: ParsedMarkdownEntity): void {
    const db = this.requireDb();
    const absPath = path.resolve(filePath);

    db.transaction(() => {
      if (parsed.type === 'project') {
        const fm = parsed.frontmatter as ProjectFrontmatter;
        db.prepare(
          `
          INSERT OR REPLACE INTO projects (
            id, file_path, title, status, priority, tags, start_date, end_date,
            body, content_hash, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          fm.id,
          absPath,
          fm.title,
          fm.status,
          fm.priority,
          fm.tags,
          fm.start_date,
          fm.end_date,
          parsed.body,
          parsed.contentHash,
          fm.created_at,
          fm.updated_at,
        );

        // Reconcile any existing notes that reference this project id or wikilink,
        // and any existing tasks created out-of-order with a wikilink to this project.
        const projectLookup = this.buildDbLookup('project');
        const noteRows = db
          .prepare<{ id: string; project_ids_json: string }>('SELECT id, project_ids_json FROM notes')
          .all();
        const updateNoteProjectsJson = db.prepare(
          'UPDATE notes SET project_ids_json = ? WHERE id = ?',
        );
        const insertNp = db.prepare(
          'INSERT OR IGNORE INTO note_projects (note_id, project_id) VALUES (?, ?)',
        );
        for (const row of noteRows) {
          const rawIds = parseJsonArray(row.project_ids_json);
          const resolvedIds = Array.from(
            new Set(
              rawIds
                .map((ref) => resolveRefWithLookup(ref, projectLookup))
                .filter((id): id is string => Boolean(id)),
            ),
          );
          if (JSON.stringify(resolvedIds) !== row.project_ids_json) {
            updateNoteProjectsJson.run(JSON.stringify(resolvedIds), row.id);
          }
          if (resolvedIds.includes(fm.id)) {
            insertNp.run(row.id, fm.id);
          }
        }

        const pendingTasks = db
          .prepare<{ id: string; project_id: string }>(
            "SELECT id, project_id FROM tasks WHERE project_id LIKE '%[[%'",
          )
          .all();
        const updateTaskProject = db.prepare('UPDATE tasks SET project_id = ? WHERE id = ?');
        for (const row of pendingTasks) {
          const resolved = resolveRefWithLookup(row.project_id, projectLookup);
          if (resolved && resolved !== row.project_id) {
            updateTaskProject.run(resolved, row.id);
          }
        }
      } else if (parsed.type === 'sprint') {
        const fm = parsed.frontmatter as SprintFrontmatter;
        db.prepare(
          `
          INSERT OR REPLACE INTO sprints (
            id, file_path, title, sprint_status, start_date, end_date,
            body, content_hash, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          fm.id,
          absPath,
          fm.title,
          fm.sprint_status,
          fm.start_date,
          fm.end_date,
          parsed.body,
          parsed.contentHash,
          fm.created_at,
          fm.updated_at,
        );

        const sprintLookup = this.buildDbLookup('sprint');
        const pendingSprintTasks = db
          .prepare<{ id: string; sprint_id: string }>(
            "SELECT id, sprint_id FROM tasks WHERE sprint_id LIKE '%[[%'",
          )
          .all();
        const updateTaskSprint = db.prepare('UPDATE tasks SET sprint_id = ? WHERE id = ?');
        for (const row of pendingSprintTasks) {
          const resolved = resolveRefWithLookup(row.sprint_id, sprintLookup);
          if (resolved && resolved !== row.sprint_id) {
            updateTaskSprint.run(resolved, row.id);
          }
        }
      } else if (parsed.type === 'task') {
        const fm = parsed.frontmatter as TaskFrontmatter;
        const resolvedProjectId = this.resolveReference('project', fm.project_id);
        const resolvedSprintId = this.resolveReference('sprint', fm.sprint_id);
        const resolvedParentId = this.resolveReference('task', fm.parent_task_id);

        db.prepare(
          `
          INSERT OR REPLACE INTO tasks (
            id, file_path, title, judul, priority, due, due_end, reminder_at, reminder_sent,
            project_id, sprint_id, parent_task_id, tags_json, body, content_hash, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          fm.id,
          absPath,
          fm.title,
          fm.judul,
          fm.priority,
          fm.due,
          fm.due_end,
          fm.reminder_at,
          fm.reminder_sent ? 1 : 0,
          resolvedProjectId,
          resolvedSprintId,
          resolvedParentId,
          JSON.stringify(fm.tags),
          parsed.body,
          parsed.contentHash,
          fm.created_at,
          fm.updated_at,
        );

        const taskLookup = this.buildDbLookup('task');
        const pendingSubtasks = db
          .prepare<{ id: string; parent_task_id: string }>(
            "SELECT id, parent_task_id FROM tasks WHERE parent_task_id LIKE '%[[%'",
          )
          .all();
        const updateSubtaskParent = db.prepare(
          'UPDATE tasks SET parent_task_id = ? WHERE id = ?',
        );
        for (const row of pendingSubtasks) {
          const resolved = resolveRefWithLookup(row.parent_task_id, taskLookup);
          if (resolved && resolved !== row.parent_task_id) {
            updateSubtaskParent.run(resolved, row.id);
          }
        }
      } else if (parsed.type === 'note') {
        const fm = parsed.frontmatter as NoteFrontmatter;
        const projectLookup = this.buildDbLookup('project');
        const resolvedProjectIds = Array.from(
          new Set(
            fm.project_ids
              .map((ref) => resolveRefWithLookup(ref, projectLookup))
              .filter((id): id is string => Boolean(id)),
          ),
        );

        db.prepare(
          `
          INSERT OR REPLACE INTO notes (
            id, file_path, title, tags_json, project_ids_json, body, content_hash, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(
          fm.id,
          absPath,
          fm.title,
          JSON.stringify(fm.tags),
          JSON.stringify(resolvedProjectIds),
          parsed.body,
          parsed.contentHash,
          fm.created_at,
          fm.updated_at,
        );

        db.prepare('DELETE FROM note_projects WHERE note_id = ?').run(fm.id);
        const insertNp = db.prepare(
          'INSERT OR IGNORE INTO note_projects (note_id, project_id) VALUES (?, ?)',
        );
        for (const pid of resolvedProjectIds) {
          if (projectLookup.byId.has(pid)) {
            insertNp.run(fm.id, pid);
          }
        }
      }

      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('last_rebuild_at', ?)").run(
        new Date().toISOString(),
      );
    });
  }

  deleteByFilePath(filePath: string): { id: string; type: EntityType; file_path: string } | null {
    const db = this.requireDb();
    const absPath = path.resolve(filePath);
    const tables: Array<{ table: string; type: EntityType }> = [
      { table: 'projects', type: 'project' },
      { table: 'sprints', type: 'sprint' },
      { table: 'tasks', type: 'task' },
      { table: 'notes', type: 'note' },
    ];

    for (const { table, type } of tables) {
      const row = db
        .prepare<{ id: string; file_path: string }>(
          `SELECT id, file_path FROM ${table} WHERE file_path = ?`,
        )
        .get(absPath);
      if (row) {
        db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(row.id);
        return { id: row.id, type, file_path: row.file_path };
      }
    }
    return null;
  }

  deleteById(type: EntityType, id: string): void {
    const db = this.requireDb();
    const table = ENTITY_FOLDERS[type];
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
  }

  private mapProjectRow(row: ProjectRow): ProjectWithStats {
    return {
      id: row.id,
      type: 'project',
      title: row.title,
      status: row.status,
      priority: row.priority ?? null,
      tags: row.tags ?? null,
      start_date: row.start_date ?? null,
      end_date: row.end_date ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      body: row.body,
      file_path: row.file_path,
      completion: row.completion === null || row.completion === undefined ? null : Number(row.completion),
      total_tasks: Number(row.total_tasks ?? 0),
      completed_tasks: Number(row.completed_tasks ?? 0),
      linked_notes_count: Number(row.linked_notes_count ?? 0),
    };
  }

  private projectBaseQuery(): string {
    return `
      SELECT
        p.*,
        COUNT(t.id) AS total_tasks,
        COUNT(CASE WHEN t.judul IN ('Done', 'Archived') THEN 1 END) AS completed_tasks,
        CASE
          WHEN COUNT(t.id) = 0 THEN NULL
          ELSE COUNT(CASE WHEN t.judul IN ('Done', 'Archived') THEN 1 END) * 100.0 / COUNT(t.id)
        END AS completion,
        (SELECT COUNT(*) FROM note_projects np WHERE np.project_id = p.id) AS linked_notes_count
      FROM projects p
      LEFT JOIN tasks t ON t.project_id = p.id
    `;
  }

  listProjects(filter?: ProjectFilter): ProjectWithStats[] {
    const db = this.requireDb();
    const clauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (filter?.status) {
      clauses.push('p.status = ?');
      params.push(filter.status);
    }
    if (filter?.tag) {
      clauses.push('p.tags = ?');
      params.push(filter.tag);
    }
    if (filter?.priority) {
      clauses.push('p.priority = ?');
      params.push(filter.priority);
    }
    if (filter?.search) {
      const q = `%${filter.search}%`;
      clauses.push(
        "(LOWER(p.title) LIKE LOWER(?) OR LOWER(p.body) LIKE LOWER(?) OR LOWER(COALESCE(p.tags, '')) LIKE LOWER(?))",
      );
      params.push(q, q, q);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const sql = `
      ${this.projectBaseQuery()}
      ${where}
      GROUP BY p.id
      ORDER BY p.updated_at DESC, p.created_at DESC
    `;

    return db
      .prepare<ProjectRow>(sql)
      .all(...params)
      .map((row) => this.mapProjectRow(row));
  }

  getProject(id: string): ProjectWithStats | null {
    const db = this.requireDb();
    const row = db
      .prepare<ProjectRow>(
        `
        ${this.projectBaseQuery()}
        WHERE p.id = ?
        GROUP BY p.id
      `,
      )
      .get(id);
    return row ? this.mapProjectRow(row) : null;
  }

  private mapTaskRow(row: TaskRow): TaskWithStats {
    return {
      id: row.id,
      type: 'task',
      title: row.title,
      judul: row.judul ?? null,
      priority: row.priority ?? null,
      due: row.due ?? null,
      due_end: row.due_end ?? null,
      reminder_at: row.reminder_at ?? null,
      reminder_sent: Boolean(row.reminder_sent),
      project_id: row.project_id ?? null,
      sprint_id: row.sprint_id ?? null,
      parent_task_id: row.parent_task_id ?? null,
      tags: parseJsonArray(row.tags_json),
      created_at: row.created_at,
      updated_at: row.updated_at,
      body: row.body,
      file_path: row.file_path,
      project_title: row.project_title ?? null,
      project_status: row.project_status ?? null,
      sprint_title: row.sprint_title ?? null,
      parent_task_title: row.parent_task_title ?? null,
      subtasks_count: Number(row.subtasks_count ?? 0),
      subtasks_done_count: Number(row.subtasks_done_count ?? 0),
      over_5_minutes: isOverFiveMinutes(row.created_at),
    };
  }

  private taskBaseQuery(): string {
    return `
      SELECT
        t.*,
        p.title AS project_title,
        p.status AS project_status,
        s.title AS sprint_title,
        pt.title AS parent_task_title,
        (SELECT COUNT(*) FROM tasks sub WHERE sub.parent_task_id = t.id) AS subtasks_count,
        (SELECT COUNT(*) FROM tasks sub WHERE sub.parent_task_id = t.id AND sub.judul IN ('Done', 'Archived')) AS subtasks_done_count
      FROM tasks t
      LEFT JOIN projects p ON t.project_id = p.id
      LEFT JOIN sprints s ON t.sprint_id = s.id
      LEFT JOIN tasks pt ON t.parent_task_id = pt.id
    `;
  }

  listTasks(filter?: TaskFilter): TaskWithStats[] {
    const db = this.requireDb();
    const clauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (filter?.judul !== undefined) {
      if (filter.judul === null) {
        clauses.push('t.judul IS NULL');
      } else {
        clauses.push('t.judul = ?');
        params.push(filter.judul);
      }
    }
    if (filter?.project_id) {
      clauses.push('t.project_id = ?');
      params.push(filter.project_id);
    }
    if (filter?.sprint_id !== undefined) {
      if (filter.sprint_id === null) {
        clauses.push('t.sprint_id IS NULL');
      } else {
        clauses.push('t.sprint_id = ?');
        params.push(filter.sprint_id);
      }
    }
    if (filter?.parent_task_id !== undefined) {
      if (filter.parent_task_id === null) {
        clauses.push('t.parent_task_id IS NULL');
      } else {
        clauses.push('t.parent_task_id = ?');
        params.push(filter.parent_task_id);
      }
    }
    if (filter?.tag) {
      clauses.push('EXISTS (SELECT 1 FROM json_each(t.tags_json) WHERE value = ?)');
      params.push(filter.tag);
    }
    if (filter?.priority) {
      clauses.push('t.priority = ?');
      params.push(filter.priority);
    }
    if (filter?.due_from) {
      clauses.push('t.due IS NOT NULL AND substr(t.due, 1, 10) >= substr(?, 1, 10)');
      params.push(filter.due_from);
    }
    if (filter?.due_to) {
      clauses.push('t.due IS NOT NULL AND substr(t.due, 1, 10) <= substr(?, 1, 10)');
      params.push(filter.due_to);
    }
    if (filter?.has_due === true) {
      clauses.push('t.due IS NOT NULL');
    } else if (filter?.has_due === false) {
      clauses.push('t.due IS NULL');
    }
    if (filter?.search) {
      const q = `%${filter.search}%`;
      clauses.push(
        '(LOWER(t.title) LIKE LOWER(?) OR LOWER(t.body) LIKE LOWER(?) OR LOWER(t.tags_json) LIKE LOWER(?))',
      );
      params.push(q, q, q);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const sql = `
      ${this.taskBaseQuery()}
      ${where}
      ORDER BY CASE WHEN t.due IS NULL THEN 1 ELSE 0 END ASC, t.due ASC, t.created_at DESC
    `;

    return db
      .prepare<TaskRow>(sql)
      .all(...params)
      .map((row) => this.mapTaskRow(row));
  }

  getTask(id: string): TaskWithStats | null {
    const db = this.requireDb();
    const row = db
      .prepare<TaskRow>(
        `
        ${this.taskBaseQuery()}
        WHERE t.id = ?
      `,
      )
      .get(id);
    return row ? this.mapTaskRow(row) : null;
  }

  getTodayTasks(date?: string): TaskWithStats[] {
    const db = this.requireDb();
    const targetDate = date ? date.slice(0, 10) : formatLocalDate(new Date());
    const sql = `
      ${this.taskBaseQuery()}
      WHERE t.due IS NOT NULL
        AND substr(t.due, 1, 10) = ?
        AND t.judul IN ('To-do', 'In Progress', 'Done')
      ORDER BY
        CASE t.judul
          WHEN 'To-do' THEN 1
          WHEN 'In Progress' THEN 2
          WHEN 'Done' THEN 3
          ELSE 4
        END ASC,
        t.due ASC,
        t.created_at ASC
    `;

    return db
      .prepare<TaskRow>(sql)
      .all(targetDate)
      .map((row) => this.mapTaskRow(row));
  }

  getCalendar(query?: CalendarQuery): CalendarResponse {
    const db = this.requireDb();
    const includeDone = query?.include_done ?? true;
    const doneFilter = includeDone ? '' : "AND (t.judul IS NULL OR t.judul NOT IN ('Done', 'Archived'))";

    const datedClauses: string[] = ['t.due IS NOT NULL'];
    const datedParams: SQLInputValue[] = [];
    if (!includeDone) {
      datedClauses.push("(t.judul IS NULL OR t.judul NOT IN ('Done', 'Archived'))");
    }
    if (query?.start) {
      datedClauses.push('substr(t.due, 1, 10) >= substr(?, 1, 10)');
      datedParams.push(query.start);
    }
    if (query?.end) {
      datedClauses.push('substr(t.due, 1, 10) <= substr(?, 1, 10)');
      datedParams.push(query.end);
    }

    const dated_tasks = db
      .prepare<TaskRow>(
        `
        ${this.taskBaseQuery()}
        WHERE ${datedClauses.join(' AND ')}
        ORDER BY t.due ASC, t.created_at ASC
      `,
      )
      .all(...datedParams)
      .map((row) => this.mapTaskRow(row));

    const undated_tasks = db
      .prepare<TaskRow>(
        `
        ${this.taskBaseQuery()}
        WHERE t.due IS NULL ${doneFilter}
        ORDER BY t.updated_at DESC, t.created_at DESC
      `,
      )
      .all()
      .map((row) => this.mapTaskRow(row));

    return {
      dated_tasks,
      undated_tasks,
      range: {
        start: query?.start ?? null,
        end: query?.end ?? null,
      },
    };
  }

  getDueReminders(nowIso?: string): TaskWithStats[] {
    const db = this.requireDb();
    const cutoffMs = nowIso ? Date.parse(nowIso) : Date.now();
    const rows = db
      .prepare<TaskRow>(
        `
        ${this.taskBaseQuery()}
        WHERE t.reminder_at IS NOT NULL
          AND t.reminder_sent = 0
          AND (t.judul IS NULL OR t.judul NOT IN ('Done', 'Archived'))
        ORDER BY t.reminder_at ASC
      `,
      )
      .all();

    return rows
      .filter((row) => {
        if (!row.reminder_at) return false;
        const reminderMs = Date.parse(row.reminder_at);
        return Number.isFinite(reminderMs) && reminderMs <= cutoffMs;
      })
      .map((row) => this.mapTaskRow(row));
  }

  private getProjectTitlesMap(): Map<string, string> {
    const db = this.requireDb();
    const rows = db.prepare<{ id: string; title: string }>('SELECT id, title FROM projects').all();
    const map = new Map<string, string>();
    for (const row of rows) {
      map.set(row.id, row.title);
    }
    return map;
  }

  private mapNoteRow(row: NoteRow, projectTitlesMap: Map<string, string>): NoteWithStats {
    const projectIds = parseJsonArray(row.project_ids_json);
    const projectTitles = projectIds
      .map((pid) => projectTitlesMap.get(pid))
      .filter((title): title is string => Boolean(title));

    return {
      id: row.id,
      type: 'note',
      title: row.title,
      tags: parseJsonArray(row.tags_json),
      project_ids: projectIds,
      created_at: row.created_at,
      updated_at: row.updated_at,
      body: row.body,
      file_path: row.file_path,
      over_5_minutes: isOverFiveMinutes(row.created_at),
      project_titles: projectTitles,
    };
  }

  listNotes(filter?: NoteFilter): NoteWithStats[] {
    const db = this.requireDb();
    const clauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (filter?.tag) {
      clauses.push('EXISTS (SELECT 1 FROM json_each(n.tags_json) WHERE value = ?)');
      params.push(filter.tag);
    }
    if (filter?.project_id) {
      clauses.push('EXISTS (SELECT 1 FROM json_each(n.project_ids_json) WHERE value = ?)');
      params.push(filter.project_id);
    }
    if (filter?.search) {
      const q = `%${filter.search}%`;
      clauses.push(
        '(LOWER(n.title) LIKE LOWER(?) OR LOWER(n.body) LIKE LOWER(?) OR LOWER(n.tags_json) LIKE LOWER(?))',
      );
      params.push(q, q, q);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare<NoteRow>(
        `
        SELECT n.*
        FROM notes n
        ${where}
        ORDER BY n.updated_at DESC, n.created_at DESC
      `,
      )
      .all(...params);

    const projectTitlesMap = this.getProjectTitlesMap();
    return rows.map((row) => this.mapNoteRow(row, projectTitlesMap));
  }

  getNote(id: string): NoteWithStats | null {
    const db = this.requireDb();
    const row = db.prepare<NoteRow>('SELECT n.* FROM notes n WHERE n.id = ?').get(id);
    if (!row) {
      return null;
    }
    return this.mapNoteRow(row, this.getProjectTitlesMap());
  }

  private mapSprintRow(row: SprintRow): SprintWithStats {
    return {
      id: row.id,
      type: 'sprint',
      title: row.title,
      sprint_status: row.sprint_status,
      start_date: row.start_date ?? null,
      end_date: row.end_date ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      body: row.body,
      file_path: row.file_path,
      total_tasks: Number(row.total_tasks ?? 0),
      completed_tasks: Number(row.completed_tasks ?? 0),
      completion: row.completion === null || row.completion === undefined ? null : Number(row.completion),
    };
  }

  private sprintBaseQuery(): string {
    return `
      SELECT
        s.*,
        COUNT(CASE WHEN t.judul IS NOT NULL THEN 1 END) AS total_tasks,
        COUNT(CASE WHEN t.judul IN ('Done', 'Archived') THEN 1 END) AS completed_tasks,
        CASE
          WHEN COUNT(CASE WHEN t.judul IS NOT NULL THEN 1 END) = 0 THEN NULL
          ELSE COUNT(CASE WHEN t.judul IN ('Done', 'Archived') THEN 1 END) * 100.0
               / COUNT(CASE WHEN t.judul IS NOT NULL THEN 1 END)
        END AS completion
      FROM sprints s
      LEFT JOIN tasks t ON t.sprint_id = s.id
    `;
  }

  listSprints(filter?: SprintFilter): SprintWithStats[] {
    const db = this.requireDb();
    const clauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (filter?.sprint_status) {
      clauses.push('s.sprint_status = ?');
      params.push(filter.sprint_status);
    }
    if (filter?.search) {
      const q = `%${filter.search}%`;
      clauses.push('(LOWER(s.title) LIKE LOWER(?) OR LOWER(s.body) LIKE LOWER(?))');
      params.push(q, q);
    }

    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const sql = `
      ${this.sprintBaseQuery()}
      ${where}
      GROUP BY s.id
      ORDER BY
        CASE s.sprint_status
          WHEN 'Current' THEN 1
          WHEN 'Next' THEN 2
          WHEN 'Future' THEN 3
          WHEN 'Past' THEN 4
          WHEN 'Last' THEN 5
          ELSE 6
        END ASC,
        CASE WHEN s.start_date IS NULL THEN 1 ELSE 0 END ASC,
        s.start_date ASC,
        s.created_at ASC
    `;

    return db
      .prepare<SprintRow>(sql)
      .all(...params)
      .map((row) => this.mapSprintRow(row));
  }

  getSprint(id: string): SprintWithStats | null {
    const db = this.requireDb();
    const row = db
      .prepare<SprintRow>(
        `
        ${this.sprintBaseQuery()}
        WHERE s.id = ?
        GROUP BY s.id
      `,
      )
      .get(id);
    return row ? this.mapSprintRow(row) : null;
  }

  searchVault(query: string, limit = 30): SearchResult[] {
    const db = this.requireDb();
    const trimmed = query.trim();
    const safeLimit = Math.max(1, Math.min(200, Math.floor(limit)));
    const pattern = `%${trimmed}%`;

    const results: SearchResult[] = [];

    const projects = db
      .prepare<{
        id: string;
        title: string;
        body: string;
        file_path: string;
        updated_at: string;
        tags: string | null;
        status: string;
      }>(
        `
        SELECT id, title, body, file_path, updated_at, tags, status
        FROM projects
        WHERE (? = '' OR LOWER(title) LIKE LOWER(?) OR LOWER(body) LIKE LOWER(?) OR LOWER(COALESCE(tags, '')) LIKE LOWER(?))
        ORDER BY updated_at DESC
        LIMIT ?
      `,
      )
      .all(trimmed, pattern, pattern, pattern, safeLimit);

    for (const row of projects) {
      results.push({
        id: row.id,
        type: 'project',
        title: row.title,
        snippet: buildSnippet(row.body, trimmed),
        file_path: row.file_path,
        updated_at: row.updated_at,
        tags: row.tags ? [row.tags] : [],
        status_label: row.status,
      });
    }

    const tasks = db
      .prepare<{
        id: string;
        title: string;
        body: string;
        file_path: string;
        updated_at: string;
        tags_json: string;
        judul: string | null;
      }>(
        `
        SELECT id, title, body, file_path, updated_at, tags_json, judul
        FROM tasks
        WHERE (? = '' OR LOWER(title) LIKE LOWER(?) OR LOWER(body) LIKE LOWER(?) OR LOWER(tags_json) LIKE LOWER(?))
        ORDER BY updated_at DESC
        LIMIT ?
      `,
      )
      .all(trimmed, pattern, pattern, pattern, safeLimit);

    for (const row of tasks) {
      results.push({
        id: row.id,
        type: 'task',
        title: row.title,
        snippet: buildSnippet(row.body, trimmed),
        file_path: row.file_path,
        updated_at: row.updated_at,
        tags: parseJsonArray(row.tags_json),
        status_label: row.judul,
      });
    }

    const notes = db
      .prepare<{
        id: string;
        title: string;
        body: string;
        file_path: string;
        updated_at: string;
        tags_json: string;
      }>(
        `
        SELECT id, title, body, file_path, updated_at, tags_json
        FROM notes
        WHERE (? = '' OR LOWER(title) LIKE LOWER(?) OR LOWER(body) LIKE LOWER(?) OR LOWER(tags_json) LIKE LOWER(?))
        ORDER BY updated_at DESC
        LIMIT ?
      `,
      )
      .all(trimmed, pattern, pattern, pattern, safeLimit);

    for (const row of notes) {
      results.push({
        id: row.id,
        type: 'note',
        title: row.title,
        snippet: buildSnippet(row.body, trimmed),
        file_path: row.file_path,
        updated_at: row.updated_at,
        tags: parseJsonArray(row.tags_json),
        status_label: null,
      });
    }

    const sprints = db
      .prepare<{
        id: string;
        title: string;
        body: string;
        file_path: string;
        updated_at: string;
        sprint_status: string;
      }>(
        `
        SELECT id, title, body, file_path, updated_at, sprint_status
        FROM sprints
        WHERE (? = '' OR LOWER(title) LIKE LOWER(?) OR LOWER(body) LIKE LOWER(?))
        ORDER BY updated_at DESC
        LIMIT ?
      `,
      )
      .all(trimmed, pattern, pattern, safeLimit);

    for (const row of sprints) {
      results.push({
        id: row.id,
        type: 'sprint',
        title: row.title,
        snippet: buildSnippet(row.body, trimmed),
        file_path: row.file_path,
        updated_at: row.updated_at,
        tags: [],
        status_label: row.sprint_status,
      });
    }

    const lowerQuery = trimmed.toLowerCase();
    results.sort((a, b) => {
      if (lowerQuery) {
        const aTitle = a.title.toLowerCase().includes(lowerQuery) ? 0 : 1;
        const bTitle = b.title.toLowerCase().includes(lowerQuery) ? 0 : 1;
        if (aTitle !== bTitle) return aTitle - bTitle;
      }
      return b.updated_at.localeCompare(a.updated_at);
    });

    return results.slice(0, safeLimit);
  }

  getEntityCounts(): { projects: number; tasks: number; notes: number; sprints: number } {
    const db = this.requireDb();
    const count = (table: string) =>
      Number(db.prepare<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${table}`).get()?.cnt ?? 0);
    return {
      projects: count('projects'),
      tasks: count('tasks'),
      notes: count('notes'),
      sprints: count('sprints'),
    };
  }

  getLastIndexedAt(): string | null {
    const db = this.requireDb();
    const row = db
      .prepare<{ value: string }>("SELECT value FROM vault_meta WHERE key = 'last_rebuild_at'")
      .get();
    return row?.value ?? null;
  }
}
