import fs from 'node:fs';
import path from 'node:path';
import type {
  BacklinkItem,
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
  extractBodyWikilinks,
  formatEntityWikilink,
  normalizePath,
  type ParsedMarkdownEntity,
  parseMarkdownEntity,
  parseWikilink,
  sha256,
} from './markdown.js';

export interface ReconciledEntityRef {
  type: 'task' | 'note';
  id: string;
  file_path: string;
}

const SCHEMA_VERSION = '2';
const FIVE_MINUTES_MS = 300_000;
const IS_WINDOWS = process.platform === 'win32';
const ENTITY_TABLES: ReadonlyArray<{ table: string; type: EntityType }> = [
  { table: 'projects', type: 'project' },
  { table: 'sprints', type: 'sprint' },
  { table: 'tasks', type: 'task' },
  { table: 'notes', type: 'note' },
];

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
  project_file_path: string | null;
  project_status: ProjectStatus | null;
  sprint_title: string | null;
  sprint_file_path: string | null;
  parent_task_title: string | null;
  parent_task_file_path: string | null;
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

  if (lookup.byId.has(baseTarget.trim())) {
    return baseTarget.trim();
  }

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

type AllEntityLookups = Record<EntityType, RefLookup>;

const FOLDER_TO_ENTITY_TYPE: Record<string, EntityType> = {
  projects: 'project',
  tasks: 'task',
  notes: 'note',
  sprints: 'sprint',
};

const ENTITY_RESOLUTION_ORDER: EntityType[] = ['project', 'task', 'note', 'sprint'];

function resolveBodyWikilinkTarget(
  rawTarget: string,
  lookups: AllEntityLookups,
): { type: EntityType; id: string } | null {
  const cleaned = rawTarget
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\.\//, '')
    .replace(/^\/+/, '')
    .replace(/\.md$/i, '');
  if (!cleaned) {
    return null;
  }

  let restrictedType: EntityType | null = null;
  let candidate = cleaned;

  const slashIdx = cleaned.indexOf('/');
  if (slashIdx !== -1) {
    const prefix = cleaned.slice(0, slashIdx).toLowerCase();
    const mappedType = FOLDER_TO_ENTITY_TYPE[prefix];
    if (mappedType) {
      restrictedType = mappedType;
      candidate = cleaned.slice(slashIdx + 1).trim();
    }
  }

  const baseCandidate = candidate.includes('/')
    ? candidate.slice(candidate.lastIndexOf('/') + 1).trim()
    : candidate.trim();
  if (!baseCandidate) {
    return null;
  }

  const types = restrictedType ? [restrictedType] : ENTITY_RESOLUTION_ORDER;
  const lowerKey = baseCandidate.toLowerCase();

  for (const type of types) {
    if (lookups[type].byId.has(baseCandidate)) {
      return { type, id: baseCandidate };
    }
  }
  for (const type of types) {
    const byTitle = lookups[type].byTitle.get(lowerKey);
    if (byTitle) {
      return { type, id: byTitle };
    }
  }
  for (const type of types) {
    const bySlug = lookups[type].bySlug.get(lowerKey);
    if (bySlug) {
      return { type, id: bySlug };
    }
  }

  return null;
}

function resolveHybridRef(
  rawId: string | null | undefined,
  rawWiki: string | null | undefined,
  lookup: RefLookup,
): string | null {
  const resolvedWiki = resolveRefWithLookup(rawWiki, lookup);
  const resolvedId = resolveRefWithLookup(rawId, lookup);

  if (resolvedWiki && lookup.byId.has(resolvedWiki)) {
    return resolvedWiki;
  }
  if (resolvedId) {
    return resolvedId;
  }
  if (resolvedWiki) {
    return resolvedWiki;
  }
  return null;
}

function resolveHybridRefList(
  rawIds: string[] | undefined,
  rawWikis: string[] | undefined,
  lookup: RefLookup,
): string[] {
  const resolvedWikis = (rawWikis ?? [])
    .map((ref) => resolveRefWithLookup(ref, lookup))
    .filter((id): id is string => Boolean(id));
  const resolvedIds = (rawIds ?? [])
    .map((ref) => resolveRefWithLookup(ref, lookup))
    .filter((id): id is string => Boolean(id));

  if (resolvedWikis.some((id) => lookup.byId.has(id))) {
    return Array.from(new Set(resolvedWikis));
  }
  if (resolvedIds.length > 0) {
    return Array.from(new Set(resolvedIds));
  }
  if (resolvedWikis.length > 0) {
    return Array.from(new Set(resolvedWikis));
  }
  return [];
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
      const { entityLinksCreated } = this.ensureSchema();
      this.syncFromDisk();
      if (entityLinksCreated) {
        this.backfillEntityLinks();
      }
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
      DROP TABLE IF EXISTS entity_links;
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

      CREATE TABLE entity_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        raw_target TEXT NOT NULL,
        snippet TEXT NOT NULL
      );
    `);

    this.ensureSchema();
    db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('schema_version', ?)").run(
      SCHEMA_VERSION,
    );
  }

  private ensureSchema(): { entityLinksCreated: boolean } {
    const db = this.requireDb();
    const hadEntityLinks = Boolean(
      db
        .prepare<{ name: string }>(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'entity_links'",
        )
        .get(),
    );

    db.exec(`
      CREATE TABLE IF NOT EXISTS entity_links (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        source_type TEXT NOT NULL,
        source_id TEXT NOT NULL,
        target_type TEXT,
        target_id TEXT,
        raw_target TEXT NOT NULL,
        snippet TEXT NOT NULL
      );
    `);
    this.ensureIndexes();
    return { entityLinksCreated: !hadEntityLinks };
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
      CREATE INDEX IF NOT EXISTS idx_entity_links_target ON entity_links(target_type, target_id);
      CREATE INDEX IF NOT EXISTS idx_entity_links_source ON entity_links(source_type, source_id);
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

  private findRowsByFilePath(
    table: string,
    absPath: string,
  ): Array<{ id: string; file_path: string }> {
    const db = this.requireDb();
    const sql = IS_WINDOWS
      ? `SELECT id, file_path FROM ${table} WHERE LOWER(file_path) = LOWER(?)`
      : `SELECT id, file_path FROM ${table} WHERE file_path = ?`;
    return db.prepare<{ id: string; file_path: string }>(sql).all(absPath);
  }

  private syncFromDisk(): void {
    const db = this.requireDb();
    type ExistingRow = {
      id: string;
      type: EntityType;
      filePath: string;
      normPath: string;
      hash: string;
    };
    const existingRows: ExistingRow[] = [];
    const existingByNormPath = new Map<string, ExistingRow[]>();

    for (const { table, type } of ENTITY_TABLES) {
      const rows = db
        .prepare<{ id: string; file_path: string; content_hash: string }>(
          `SELECT id, file_path, content_hash FROM ${table}`,
        )
        .all();
      for (const row of rows) {
        const abs = path.resolve(row.file_path);
        const normPath = normalizePath(row.file_path);
        const entry: ExistingRow = {
          id: row.id,
          type,
          filePath: abs,
          normPath,
          hash: row.content_hash,
        };
        existingRows.push(entry);
        const bucket = existingByNormPath.get(normPath);
        if (bucket) {
          bucket.push(entry);
        } else {
          existingByNormPath.set(normPath, [entry]);
        }
      }
    }

    const diskByNormPath = new Map<
      string,
      { filePath: string; type: EntityType; raw: string; hash: string }
    >();

    for (const { type } of ENTITY_TABLES) {
      const folder = path.join(this.vaultPath, ENTITY_FOLDERS[type]);
      for (const filePath of collectMarkdownFiles(folder)) {
        const abs = path.resolve(filePath);
        const normPath = normalizePath(abs);
        try {
          const raw = fs.readFileSync(abs, 'utf8');
          const hash = sha256(raw);
          diskByNormPath.set(normPath, { filePath: abs, type, raw, hash });
        } catch {
          // Skip unreadable files during startup sync.
        }
      }
    }

    const toDeleteIds: Array<{ id: string; type: EntityType }> = [];
    for (const row of existingRows) {
      if (!diskByNormPath.has(row.normPath)) {
        toDeleteIds.push({ id: row.id, type: row.type });
      }
    }

    const toUpsert: Array<{ filePath: string; type: EntityType; raw: string }> = [];
    for (const [normPath, diskItem] of diskByNormPath) {
      const matches = existingByNormPath.get(normPath) ?? [];
      if (matches.length !== 1 || matches[0].hash !== diskItem.hash) {
        toUpsert.push({ filePath: diskItem.filePath, type: diskItem.type, raw: diskItem.raw });
      }
    }

    if (toUpsert.length === 0 && toDeleteIds.length === 0) {
      return;
    }

    db.transaction(() => {
      for (const del of toDeleteIds) {
        this.deleteById(del.type, del.id);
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
    const noteLookup = createRefLookup();

    for (const { filePath, parsed } of items) {
      if (parsed.type === 'project') {
        addRefLookupEntry(projectLookup, parsed.frontmatter.id, parsed.frontmatter.title, filePath);
      } else if (parsed.type === 'sprint') {
        addRefLookupEntry(sprintLookup, parsed.frontmatter.id, parsed.frontmatter.title, filePath);
      } else if (parsed.type === 'task') {
        addRefLookupEntry(taskLookup, parsed.frontmatter.id, parsed.frontmatter.title, filePath);
      } else if (parsed.type === 'note') {
        addRefLookupEntry(noteLookup, parsed.frontmatter.id, parsed.frontmatter.title, filePath);
      }
    }

    const allLookups: AllEntityLookups = {
      project: projectLookup,
      task: taskLookup,
      note: noteLookup,
      sprint: sprintLookup,
    };

    db.transaction(() => {
      db.exec(`
        DELETE FROM entity_links;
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
          const resolvedProjectId = resolveHybridRef(fm.project_id, fm.project, projectLookup);
          const resolvedSprintId = resolveHybridRef(fm.sprint_id, fm.sprint, sprintLookup);
          const resolvedParentId = resolveHybridRef(fm.parent_task_id, fm.parent_task, taskLookup);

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
          const uniqueProjectIds = resolveHybridRefList(fm.project_ids, fm.projects, projectLookup);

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

      const insertEntityLink = db.prepare(`
        INSERT INTO entity_links (
          source_type, source_id, target_type, target_id, raw_target, snippet
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const { parsed } of items) {
        const links = extractBodyWikilinks(parsed.body);
        for (const link of links) {
          const resolved = resolveBodyWikilinkTarget(link.target, allLookups);
          insertEntityLink.run(
            parsed.type,
            parsed.frontmatter.id,
            resolved?.type ?? null,
            resolved?.id ?? null,
            link.target,
            link.snippet,
          );
        }
      }

      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('last_rebuild_at', ?)").run(
        new Date().toISOString(),
      );
    });

    const duration_ms = Math.round(performance.now() - start);
    return { indexed: items.length, duration_ms };
  }

  private buildDbLookup(type: EntityType): RefLookup {
    const db = this.requireDb();
    const lookup = createRefLookup();
    const table = ENTITY_FOLDERS[type];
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

  private buildAllEntityLookups(): AllEntityLookups {
    return {
      project: this.buildDbLookup('project'),
      task: this.buildDbLookup('task'),
      note: this.buildDbLookup('note'),
      sprint: this.buildDbLookup('sprint'),
    };
  }

  private refreshEntityLinksForSource(
    sourceType: EntityType,
    sourceId: string,
    body: string,
    allLookups: AllEntityLookups,
  ): void {
    const db = this.requireDb();
    db.prepare('DELETE FROM entity_links WHERE source_type = ? AND source_id = ?').run(
      sourceType,
      sourceId,
    );
    const links = extractBodyWikilinks(body);
    if (links.length === 0) {
      return;
    }
    const insertStmt = db.prepare(`
      INSERT INTO entity_links (
        source_type, source_id, target_type, target_id, raw_target, snippet
      ) VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const link of links) {
      const resolved = resolveBodyWikilinkTarget(link.target, allLookups);
      insertStmt.run(
        sourceType,
        sourceId,
        resolved?.type ?? null,
        resolved?.id ?? null,
        link.target,
        link.snippet,
      );
    }
  }

  private reconcileEntityLinks(
    entityType: EntityType,
    entityId: string,
    allLookups: AllEntityLookups,
  ): void {
    const db = this.requireDb();
    const candidates = db
      .prepare<{
        id: number;
        target_type: EntityType | null;
        target_id: string | null;
        raw_target: string;
      }>(
        'SELECT id, target_type, target_id, raw_target FROM entity_links WHERE target_id IS NULL OR (target_type = ? AND target_id = ?)',
      )
      .all(entityType, entityId);

    if (candidates.length === 0) {
      return;
    }

    const updateStmt = db.prepare(
      'UPDATE entity_links SET target_type = ?, target_id = ? WHERE id = ?',
    );
    for (const row of candidates) {
      const resolved = resolveBodyWikilinkTarget(row.raw_target, allLookups);
      const nextType = resolved?.type ?? null;
      const nextId = resolved?.id ?? null;
      if (nextType !== row.target_type || nextId !== row.target_id) {
        updateStmt.run(nextType, nextId, row.id);
      }
    }
  }

  private backfillEntityLinks(): void {
    const db = this.requireDb();
    const allLookups = this.buildAllEntityLookups();
    db.transaction(() => {
      db.exec('DELETE FROM entity_links;');
      const tables: Array<{ type: EntityType; table: string }> = [
        { type: 'project', table: 'projects' },
        { type: 'task', table: 'tasks' },
        { type: 'note', table: 'notes' },
        { type: 'sprint', table: 'sprints' },
      ];
      const insertStmt = db.prepare(`
        INSERT INTO entity_links (
          source_type, source_id, target_type, target_id, raw_target, snippet
        ) VALUES (?, ?, ?, ?, ?, ?)
      `);
      for (const { type, table } of tables) {
        const rows = db.prepare<{ id: string; body: string }>(`SELECT id, body FROM ${table}`).all();
        for (const row of rows) {
          for (const link of extractBodyWikilinks(row.body)) {
            const resolved = resolveBodyWikilinkTarget(link.target, allLookups);
            insertStmt.run(
              type,
              row.id,
              resolved?.type ?? null,
              resolved?.id ?? null,
              link.target,
              link.snippet,
            );
          }
        }
      }
    });
  }

  private cleanupEntityLinksForDeleted(type: EntityType, id: string): void {
    const db = this.requireDb();
    db.prepare('DELETE FROM entity_links WHERE source_type = ? AND source_id = ?').run(type, id);
    db.prepare(
      'UPDATE entity_links SET target_type = NULL, target_id = NULL WHERE target_type = ? AND target_id = ?',
    ).run(type, id);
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

  resolveHybridReference(
    type: 'project' | 'sprint' | 'task',
    rawId: string | null | undefined,
    rawWiki: string | null | undefined,
  ): string | null {
    const lookup = this.buildDbLookup(type);
    return resolveHybridRef(rawId, rawWiki, lookup);
  }

  resolveHybridProjectList(
    rawIds: string[] | undefined,
    rawWikis: string[] | undefined,
  ): string[] {
    const lookup = this.buildDbLookup('project');
    return resolveHybridRefList(rawIds, rawWikis, lookup);
  }

  upsertFileWithReconciled(
    filePath: string,
    rawContent?: string,
    expectedType?: EntityType,
  ): { parsed: ParsedMarkdownEntity; reconciled: ReconciledEntityRef[] } {
    const absPath = path.resolve(filePath);
    const content = rawContent ?? fs.readFileSync(absPath, 'utf8');
    const parsed = parseMarkdownEntity(absPath, content, expectedType);
    const reconciled = this.upsertParsedEntity(absPath, parsed);
    return { parsed, reconciled };
  }

  upsertFile(filePath: string, rawContent?: string, expectedType?: EntityType): ParsedMarkdownEntity {
    return this.upsertFileWithReconciled(filePath, rawContent, expectedType).parsed;
  }

  upsertParsedEntity(filePath: string, parsed: ParsedMarkdownEntity): ReconciledEntityRef[] {
    const db = this.requireDb();
    const absPath = path.resolve(filePath);
    const reconciledMap = new Map<string, ReconciledEntityRef>();
    const recordReconciled = (ref: ReconciledEntityRef): void => {
      reconciledMap.set(`${ref.type}:${ref.id}`, ref);
    };

    db.transaction(() => {
      // Ensure a markdown file belongs to at most one entity table and has no stale IDs for this path.
      for (const { table, type: tableType } of ENTITY_TABLES) {
        for (const row of this.findRowsByFilePath(table, absPath)) {
          if (tableType !== parsed.type || row.id !== parsed.frontmatter.id) {
            db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(row.id);
            this.cleanupEntityLinksForDeleted(tableType, row.id);
          }
        }
      }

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
          .prepare<{ id: string; file_path: string; project_ids_json: string }>(
            'SELECT id, file_path, project_ids_json FROM notes',
          )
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
            recordReconciled({ type: 'note', id: row.id, file_path: row.file_path });
          }
          if (resolvedIds.includes(fm.id)) {
            insertNp.run(row.id, fm.id);
          }
        }

        const pendingTasks = db
          .prepare<{ id: string; file_path: string; project_id: string }>(
            "SELECT id, file_path, project_id FROM tasks WHERE project_id LIKE '%[[%'",
          )
          .all();
        const updateTaskProject = db.prepare('UPDATE tasks SET project_id = ? WHERE id = ?');
        for (const row of pendingTasks) {
          const resolved = resolveRefWithLookup(row.project_id, projectLookup);
          if (resolved && resolved !== row.project_id) {
            updateTaskProject.run(resolved, row.id);
            recordReconciled({ type: 'task', id: row.id, file_path: row.file_path });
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
          .prepare<{ id: string; file_path: string; sprint_id: string }>(
            "SELECT id, file_path, sprint_id FROM tasks WHERE sprint_id LIKE '%[[%'",
          )
          .all();
        const updateTaskSprint = db.prepare('UPDATE tasks SET sprint_id = ? WHERE id = ?');
        for (const row of pendingSprintTasks) {
          const resolved = resolveRefWithLookup(row.sprint_id, sprintLookup);
          if (resolved && resolved !== row.sprint_id) {
            updateTaskSprint.run(resolved, row.id);
            recordReconciled({ type: 'task', id: row.id, file_path: row.file_path });
          }
        }
      } else if (parsed.type === 'task') {
        const fm = parsed.frontmatter as TaskFrontmatter;
        const projectLookup = this.buildDbLookup('project');
        const sprintLookup = this.buildDbLookup('sprint');
        const taskLookupBefore = this.buildDbLookup('task');
        const resolvedProjectId = resolveHybridRef(fm.project_id, fm.project, projectLookup);
        const resolvedSprintId = resolveHybridRef(fm.sprint_id, fm.sprint, sprintLookup);
        const resolvedParentId = resolveHybridRef(fm.parent_task_id, fm.parent_task, taskLookupBefore);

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
          .prepare<{ id: string; file_path: string; parent_task_id: string }>(
            "SELECT id, file_path, parent_task_id FROM tasks WHERE parent_task_id LIKE '%[[%'",
          )
          .all();
        const updateSubtaskParent = db.prepare(
          'UPDATE tasks SET parent_task_id = ? WHERE id = ?',
        );
        for (const row of pendingSubtasks) {
          const resolved = resolveRefWithLookup(row.parent_task_id, taskLookup);
          if (resolved && resolved !== row.parent_task_id) {
            updateSubtaskParent.run(resolved, row.id);
            recordReconciled({ type: 'task', id: row.id, file_path: row.file_path });
          }
        }
      } else if (parsed.type === 'note') {
        const fm = parsed.frontmatter as NoteFrontmatter;
        const projectLookup = this.buildDbLookup('project');
        const resolvedProjectIds = resolveHybridRefList(fm.project_ids, fm.projects, projectLookup);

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

      const allLookups = this.buildAllEntityLookups();
      this.refreshEntityLinksForSource(parsed.type, parsed.frontmatter.id, parsed.body, allLookups);
      this.reconcileEntityLinks(parsed.type, parsed.frontmatter.id, allLookups);

      db.prepare("INSERT OR REPLACE INTO vault_meta (key, value) VALUES ('last_rebuild_at', ?)").run(
        new Date().toISOString(),
      );
    });

    return Array.from(reconciledMap.values());
  }

  deleteAllByFilePath(filePath: string): Array<{ id: string; type: EntityType; file_path: string }> {
    const db = this.requireDb();
    const absPath = path.resolve(filePath);
    const matches: Array<{ table: string; type: EntityType; id: string; file_path: string }> = [];

    for (const { table, type } of ENTITY_TABLES) {
      for (const row of this.findRowsByFilePath(table, absPath)) {
        matches.push({ table, type, id: row.id, file_path: row.file_path });
      }
    }

    if (matches.length === 0) {
      return [];
    }

    db.transaction(() => {
      for (const match of matches) {
        db.prepare(`DELETE FROM ${match.table} WHERE id = ?`).run(match.id);
        this.cleanupEntityLinksForDeleted(match.type, match.id);
      }
    });

    return matches.map(({ id, type, file_path }) => ({ id, type, file_path }));
  }

  deleteByFilePath(filePath: string): { id: string; type: EntityType; file_path: string } | null {
    const deleted = this.deleteAllByFilePath(filePath);
    return deleted[0] ?? null;
  }

  deleteById(type: EntityType, id: string): void {
    const db = this.requireDb();
    const table = ENTITY_FOLDERS[type];
    db.transaction(() => {
      db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id);
      this.cleanupEntityLinksForDeleted(type, id);
    });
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

  private projectBaseQuery(includeBody = true): string {
    const bodyColumn = includeBody ? 'p.body' : "'' AS body";
    return `
      SELECT
        p.id,
        p.file_path,
        p.title,
        p.status,
        p.priority,
        p.tags,
        p.start_date,
        p.end_date,
        ${bodyColumn},
        p.content_hash,
        p.created_at,
        p.updated_at,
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
      ${this.projectBaseQuery(filter?.include_body !== false)}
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
    const project =
      row.project_id && row.project_file_path && row.project_title
        ? formatEntityWikilink(ENTITY_FOLDERS.project, row.project_file_path, row.project_title)
        : row.project_id && parseWikilink(row.project_id)
          ? row.project_id
          : null;
    const sprint =
      row.sprint_id && row.sprint_file_path && row.sprint_title
        ? formatEntityWikilink(ENTITY_FOLDERS.sprint, row.sprint_file_path, row.sprint_title)
        : row.sprint_id && parseWikilink(row.sprint_id)
          ? row.sprint_id
          : null;
    const parent_task =
      row.parent_task_id && row.parent_task_file_path && row.parent_task_title
        ? formatEntityWikilink(ENTITY_FOLDERS.task, row.parent_task_file_path, row.parent_task_title)
        : row.parent_task_id && parseWikilink(row.parent_task_id)
          ? row.parent_task_id
          : null;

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
      project,
      sprint_id: row.sprint_id ?? null,
      sprint,
      parent_task_id: row.parent_task_id ?? null,
      parent_task,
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

  private taskBaseQuery(includeBody = true): string {
    const bodyColumn = includeBody ? 't.body' : "'' AS body";
    return `
      SELECT
        t.id,
        t.file_path,
        t.title,
        t.judul,
        t.priority,
        t.due,
        t.due_end,
        t.reminder_at,
        t.reminder_sent,
        t.project_id,
        t.sprint_id,
        t.parent_task_id,
        t.tags_json,
        ${bodyColumn},
        t.content_hash,
        t.created_at,
        t.updated_at,
        p.title AS project_title,
        p.file_path AS project_file_path,
        p.status AS project_status,
        s.title AS sprint_title,
        s.file_path AS sprint_file_path,
        pt.title AS parent_task_title,
        pt.file_path AS parent_task_file_path,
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
      ${this.taskBaseQuery(filter?.include_body !== false)}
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

  getTodayTasks(date?: string, options?: { include_body?: boolean }): TaskWithStats[] {
    const db = this.requireDb();
    const targetDate = date ? date.slice(0, 10) : formatLocalDate(new Date());
    const sql = `
      ${this.taskBaseQuery(options?.include_body !== false)}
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

  private getProjectInfoMap(): Map<string, { title: string; file_path: string }> {
    const db = this.requireDb();
    const rows = db
      .prepare<{ id: string; title: string; file_path: string }>(
        'SELECT id, title, file_path FROM projects',
      )
      .all();
    const map = new Map<string, { title: string; file_path: string }>();
    for (const row of rows) {
      map.set(row.id, { title: row.title, file_path: row.file_path });
    }
    return map;
  }

  private mapNoteRow(
    row: NoteRow,
    projectInfoMap: Map<string, { title: string; file_path: string }>,
  ): NoteWithStats {
    const projectIds = parseJsonArray(row.project_ids_json);
    const projectTitles = projectIds
      .map((pid) => projectInfoMap.get(pid)?.title)
      .filter((title): title is string => Boolean(title));
    const projects = projectIds
      .map((pid) => {
        const info = projectInfoMap.get(pid);
        if (info) {
          return formatEntityWikilink(ENTITY_FOLDERS.project, info.file_path, info.title);
        }
        return parseWikilink(pid) ? pid : null;
      })
      .filter((link): link is string => Boolean(link));

    return {
      id: row.id,
      type: 'note',
      title: row.title,
      tags: parseJsonArray(row.tags_json),
      project_ids: projectIds,
      projects,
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

    const bodyColumn = filter?.include_body !== false ? 'n.body' : "'' AS body";
    const where = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = db
      .prepare<NoteRow>(
        `
        SELECT
          n.id,
          n.file_path,
          n.title,
          n.tags_json,
          n.project_ids_json,
          ${bodyColumn},
          n.content_hash,
          n.created_at,
          n.updated_at
        FROM notes n
        ${where}
        ORDER BY n.updated_at DESC, n.created_at DESC
      `,
      )
      .all(...params);

    const projectInfoMap = this.getProjectInfoMap();
    return rows.map((row) => this.mapNoteRow(row, projectInfoMap));
  }

  getNote(id: string): NoteWithStats | null {
    const db = this.requireDb();
    const row = db.prepare<NoteRow>('SELECT n.* FROM notes n WHERE n.id = ?').get(id);
    if (!row) {
      return null;
    }
    return this.mapNoteRow(row, this.getProjectInfoMap());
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

  private sprintBaseQuery(includeBody = true): string {
    const bodyColumn = includeBody ? 's.body' : "'' AS body";
    return `
      SELECT
        s.id,
        s.file_path,
        s.title,
        s.sprint_status,
        s.start_date,
        s.end_date,
        ${bodyColumn},
        s.content_hash,
        s.created_at,
        s.updated_at,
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
      ${this.sprintBaseQuery(filter?.include_body !== false)}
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

  getBacklinks(type: EntityType, id: string): BacklinkItem[] {
    const db = this.requireDb();
    const rows = db
      .prepare<{
        source_type: EntityType;
        source_id: string;
        source_title: string;
        source_file_path: string;
        source_updated_at: string;
        raw_target: string;
        snippet: string;
      }>(
        `
        SELECT
          l.source_type AS source_type,
          l.source_id AS source_id,
          COALESCE(p.title, t.title, n.title, s.title) AS source_title,
          COALESCE(p.file_path, t.file_path, n.file_path, s.file_path) AS source_file_path,
          COALESCE(p.updated_at, t.updated_at, n.updated_at, s.updated_at) AS source_updated_at,
          l.raw_target AS raw_target,
          l.snippet AS snippet
        FROM entity_links l
        LEFT JOIN projects p ON l.source_type = 'project' AND l.source_id = p.id
        LEFT JOIN tasks t ON l.source_type = 'task' AND l.source_id = t.id
        LEFT JOIN notes n ON l.source_type = 'note' AND l.source_id = n.id
        LEFT JOIN sprints s ON l.source_type = 'sprint' AND l.source_id = s.id
        WHERE l.target_type = ?
          AND l.target_id = ?
          AND NOT (l.source_type = l.target_type AND l.source_id = l.target_id)
          AND COALESCE(p.id, t.id, n.id, s.id) IS NOT NULL
        ORDER BY l.id ASC
      `,
      )
      .all(type, id);

    const seen = new Set<string>();
    const items: BacklinkItem[] = [];
    for (const row of rows) {
      const key = `${row.source_type}:${row.source_id}`;
      if (seen.has(key)) {
        continue;
      }
      seen.add(key);
      items.push({
        source_type: row.source_type,
        source_id: row.source_id,
        source_title: row.source_title,
        source_file_path: row.source_file_path,
        source_updated_at: row.source_updated_at,
        raw_target: row.raw_target,
        snippet: row.snippet,
      });
    }

    items.sort((a, b) => b.source_updated_at.localeCompare(a.source_updated_at));
    return items;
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
