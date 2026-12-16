import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { nanoid } from 'nanoid';
import {
  type EntityType,
  NoteFrontmatterSchema,
  type NoteFrontmatter,
  ProjectFrontmatterSchema,
  type ProjectFrontmatter,
  SprintFrontmatterSchema,
  type SprintFrontmatter,
  TaskFrontmatterSchema,
  type TaskFrontmatter,
} from './schema.js';
import { VaultValidationError } from './errors.js';

export const ENTITY_FOLDERS: Record<EntityType, string> = {
  project: 'projects',
  task: 'tasks',
  sprint: 'sprints',
  note: 'notes',
};

export const ENTITY_ID_PREFIXES: Record<EntityType, string> = {
  project: 'prj_',
  task: 'tsk_',
  sprint: 'spr_',
  note: 'not_',
};

export const DEFAULT_PROJECT_BODY = '> [!info] Project Description\n> \n';
export const DEFAULT_TASK_BODY = "> [!question] What's up?\n> \n";
export const DEFAULT_SPRINT_BODY = '';
export const DEFAULT_NOTE_BODY = '';

export type EntityFrontmatter =
  | ProjectFrontmatter
  | TaskFrontmatter
  | SprintFrontmatter
  | NoteFrontmatter;

export interface ParsedMarkdownEntity {
  type: EntityType;
  frontmatter: EntityFrontmatter;
  body: string;
  contentHash: string;
}

const WINDOWS_RESERVED_NAMES = new Set([
  'con',
  'prn',
  'aux',
  'nul',
  'com1',
  'com2',
  'com3',
  'com4',
  'com5',
  'com6',
  'com7',
  'com8',
  'com9',
  'lpt1',
  'lpt2',
  'lpt3',
  'lpt4',
  'lpt5',
  'lpt6',
  'lpt7',
  'lpt8',
  'lpt9',
]);

const RETRYABLE_FS_CODES = new Set(['EPERM', 'EACCES', 'EBUSY']);
const SLEEP_BUFFER = new Int32Array(new SharedArrayBuffer(4));

function sleepSync(ms: number): void {
  if (ms > 0) {
    Atomics.wait(SLEEP_BUFFER, 0, 0, ms);
  }
}

export function sha256(content: string | Uint8Array): string {
  return createHash('sha256').update(content).digest('hex');
}

export function generateEntityId(type: EntityType): string {
  return `${ENTITY_ID_PREFIXES[type]}${nanoid(10)}`;
}

export function normalizePath(filePath: string): string {
  return path.resolve(filePath).replace(/\\/g, '/').toLowerCase();
}

function retryOnFsLock(fn: () => void): void {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      fn();
      return;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code && RETRYABLE_FS_CODES.has(code) && attempt < 5) {
        sleepSync(15 * attempt);
        continue;
      }
      throw error;
    }
  }
}

export function safeRenameSync(srcPath: string, destPath: string): void {
  retryOnFsLock(() => fs.renameSync(srcPath, destPath));
}

export function safeUnlinkSync(filePath: string): void {
  if (!fs.existsSync(filePath)) {
    return;
  }
  retryOnFsLock(() => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  });
}

export function atomicWriteFileSync(filePath: string, content: string | Uint8Array): void {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${nanoid(8)}.tmp`;

  try {
    if (typeof content === 'string') {
      fs.writeFileSync(tmpPath, content, 'utf8');
    } else {
      fs.writeFileSync(tmpPath, content);
    }

    try {
      retryOnFsLock(() => fs.renameSync(tmpPath, filePath));
      return;
    } catch (lastError) {
      // Fallback when renameSync repeatedly hits Windows AV/indexer EPERM/EACCES locks.
      try {
        fs.copyFileSync(tmpPath, filePath);
        safeUnlinkSync(tmpPath);
        return;
      } catch {
        throw lastError;
      }
    }
  } finally {
    safeUnlinkSync(tmpPath);
  }
}

export function slugify(input: string, fallback = 'untitled'): string {
  const normalized = input
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');

  const base = normalized || fallback;
  if (WINDOWS_RESERVED_NAMES.has(base)) {
    return `${base}-item`;
  }
  return base;
}

/**
 * Sanitizes an entity title into a safe exact filename while preserving casing and spaces.
 */
export function sanitizeFilename(input: string, fallback = 'Untitled'): string {
  const cleanPart = (value: string): string =>
    value
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/[\s.]+$/g, '');

  const cleaned = cleanPart(input).slice(0, 100).replace(/[\s.]+$/g, '');
  const base = cleaned || cleanPart(fallback) || 'Untitled';
  const reservedStem = (base.split('.')[0] ?? base).toLowerCase();
  if (WINDOWS_RESERVED_NAMES.has(reservedStem)) {
    return `${base} (item)`;
  }
  return base;
}

function isSameTargetFile(candidate: string, currentFilePath?: string): boolean {
  if (!currentFilePath) {
    return false;
  }
  const absCandidate = path.resolve(candidate);
  const absCurrent = path.resolve(currentFilePath);
  if (absCandidate === absCurrent) {
    return true;
  }
  if (normalizePath(absCandidate) !== normalizePath(absCurrent)) {
    return false;
  }
  try {
    const statCandidate = fs.statSync(absCandidate);
    const statCurrent = fs.statSync(absCurrent);
    return statCandidate.dev === statCurrent.dev && statCandidate.ino === statCurrent.ino;
  } catch {
    return process.platform === 'win32' || process.platform === 'darwin';
  }
}

export function resolveUniqueFilePath(
  dir: string,
  title: string,
  ext = '.md',
  currentFilePath?: string,
): string {
  fs.mkdirSync(dir, { recursive: true });
  const baseName = sanitizeFilename(title);
  let candidate = path.join(dir, `${baseName}${ext}`);
  if (!fs.existsSync(candidate) || isSameTargetFile(candidate, currentFilePath)) {
    return candidate;
  }

  let counter = 2;
  while (true) {
    candidate = path.join(dir, `${baseName} (${counter})${ext}`);
    if (!fs.existsSync(candidate) || isSameTargetFile(candidate, currentFilePath)) {
      return candidate;
    }
    counter += 1;
  }
}

export function parseWikilink(value: string): { target: string; alias: string | null } | null {
  const trimmed = value.trim();
  const match = /^\[\[([^\]]+)\]\]$/.exec(trimmed);
  if (!match) {
    return null;
  }
  const inner = match[1].trim();
  if (!inner) {
    return null;
  }
  const pipeIdx = inner.indexOf('|');
  if (pipeIdx === -1) {
    return { target: inner, alias: null };
  }
  const target = inner.slice(0, pipeIdx).trim();
  const alias = inner.slice(pipeIdx + 1).trim() || null;
  return { target, alias };
}

export function formatEntityWikilink(
  folder: string,
  filePath: string,
  title: string,
): string {
  const stem = path.basename(filePath, path.extname(filePath));
  return `[[${folder}/${stem}|${title}]]`;
}

export interface ExtractedBodyWikilink {
  raw: string;
  target: string;
  alias: string | null;
  snippet: string;
}

function maskInlineCodeSpans(line: string): string {
  if (!line.includes('`')) {
    return line;
  }
  const chars = line.split('');
  let i = 0;
  while (i < line.length) {
    if (line[i] !== '`') {
      i += 1;
      continue;
    }
    // Skip backslash-escaped backtick outside code spans.
    if (i > 0 && line[i - 1] === '\\') {
      let slashCount = 0;
      for (let s = i - 1; s >= 0 && line[s] === '\\'; s -= 1) {
        slashCount += 1;
      }
      if (slashCount % 2 === 1) {
        i += 1;
        continue;
      }
    }

    let openEnd = i;
    while (openEnd < line.length && line[openEnd] === '`') {
      openEnd += 1;
    }
    const tickCount = openEnd - i;

    let search = openEnd;
    let closeStart = -1;
    while (search < line.length) {
      if (line[search] !== '`') {
        search += 1;
        continue;
      }
      let closeEnd = search;
      while (closeEnd < line.length && line[closeEnd] === '`') {
        closeEnd += 1;
      }
      if (closeEnd - search === tickCount) {
        closeStart = search;
        break;
      }
      search = closeEnd;
    }

    if (closeStart !== -1) {
      const closeEnd = closeStart + tickCount;
      for (let k = i; k < closeEnd; k += 1) {
        chars[k] = ' ';
      }
      i = closeEnd;
    } else {
      i = openEnd;
    }
  }
  return chars.join('');
}

function buildWikilinkContextSnippet(
  line: string,
  matchStart: number,
  matchEnd: number,
  maxLength = 120,
): string {
  const normalized = line.replace(/[\r\n\t]/g, ' ');
  const leadingWs = normalized.length - normalized.trimStart().length;
  const trimmed = normalized.trim();
  if (!trimmed) {
    return '';
  }
  if (trimmed.length <= maxLength) {
    return trimmed;
  }

  const mStart = Math.max(0, matchStart - leadingWs);
  const mEnd = Math.min(trimmed.length, Math.max(mStart, matchEnd - leadingWs));
  const matchLen = mEnd - mStart;

  if (matchLen >= maxLength) {
    return `${trimmed.slice(mStart, mStart + Math.max(1, maxLength - 3)).trimEnd()}...`;
  }

  const extra = Math.max(0, maxLength - matchLen - 6);
  const half = Math.floor(extra / 2);
  let start = Math.max(0, mStart - half);
  let end = Math.min(trimmed.length, mEnd + (extra - (mStart - start)));

  if (start === 0) {
    end = Math.min(trimmed.length, maxLength - 3);
  } else if (end === trimmed.length) {
    start = Math.max(0, trimmed.length - (maxLength - 3));
  }

  const prefix = start > 0 ? '...' : '';
  const suffix = end < trimmed.length ? '...' : '';
  const excerpt = trimmed.slice(start, end).trim();
  return `${prefix}${excerpt}${suffix}`;
}

export function extractBodyWikilinks(body: string): ExtractedBodyWikilink[] {
  if (!body || !body.includes('[[')) {
    return [];
  }

  const results: ExtractedBodyWikilink[] = [];
  const lines = body.split(/\r?\n/);
  let inFence: { char: '`' | '~'; length: number } | null = null;
  const wikilinkRegex = /\[\[([^\]|\n]+?)(?:\|([^\]\n]+?))?\]\]/g;

  for (const line of lines) {
    if (inFence) {
      const closeMatch = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line);
      if (
        closeMatch &&
        closeMatch[1][0] === inFence.char &&
        closeMatch[1].length >= inFence.length
      ) {
        inFence = null;
      }
      continue;
    }

    const openMatch = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
    if (openMatch) {
      const fenceToken = openMatch[1];
      const fenceChar = fenceToken[0] as '`' | '~';
      const infoString = openMatch[2] ?? '';
      // CommonMark: backtick code fences cannot have backticks in the info string.
      if (fenceChar === '~' || !infoString.includes('`')) {
        inFence = { char: fenceChar, length: fenceToken.length };
        continue;
      }
    }

    if (!line.includes('[[')) {
      continue;
    }

    const maskedLine = maskInlineCodeSpans(line);
    wikilinkRegex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = wikilinkRegex.exec(maskedLine)) !== null) {
      const idx = match.index;
      if (idx > 0 && line[idx - 1] === '!') {
        continue;
      }
      const target = match[1].trim();
      if (!target) {
        continue;
      }
      const aliasRaw = match[2];
      const alias = aliasRaw !== undefined ? aliasRaw.trim() || null : null;
      const snippet = buildWikilinkContextSnippet(line, idx, idx + match[0].length);
      results.push({
        raw: match[0],
        target,
        alias,
        snippet,
      });
    }
  }

  return results;
}

export function hasFrontmatterBlock(rawContent: string): boolean {
  const normalized = rawContent.replace(/^\uFEFF/, '');
  return (
    /^---[ \t]*\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.test(normalized) ||
    /^---[ \t]*\r?\n---[ \t]*(?:\r?\n|$)/.test(normalized)
  );
}

export function defaultBodyForType(type: EntityType): string {
  switch (type) {
    case 'project':
      return DEFAULT_PROJECT_BODY;
    case 'task':
      return DEFAULT_TASK_BODY;
    case 'sprint':
      return DEFAULT_SPRINT_BODY;
    case 'note':
      return DEFAULT_NOTE_BODY;
  }
}

function normalizeYamlDate(value: unknown, mode: 'date' | 'datetime' | 'flexible'): unknown {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      return null;
    }
    if (mode === 'date') {
      return value.toISOString().slice(0, 10);
    }
    if (
      mode === 'flexible' &&
      value.getUTCHours() === 0 &&
      value.getUTCMinutes() === 0 &&
      value.getUTCSeconds() === 0 &&
      value.getUTCMilliseconds() === 0
    ) {
      return value.toISOString().slice(0, 10);
    }
    return value.toISOString();
  }
  return value;
}

function inferTypeFromPath(filePath: string): EntityType | undefined {
  const parts = filePath.replace(/\\/g, '/').toLowerCase().split('/');
  for (let i = parts.length - 2; i >= 0; i -= 1) {
    const segment = parts[i];
    if (segment === 'projects') return 'project';
    if (segment === 'tasks') return 'task';
    if (segment === 'sprints') return 'sprint';
    if (segment === 'notes') return 'note';
  }
  return undefined;
}

function getFileTimestamps(filePath: string): { createdAt: string; updatedAt: string } {
  try {
    const stats = fs.statSync(filePath);
    const created = stats.birthtimeMs > 0 ? stats.birthtime : stats.mtime;
    return {
      createdAt: created.toISOString(),
      updatedAt: stats.mtime.toISOString(),
    };
  } catch {
    const now = new Date().toISOString();
    return { createdAt: now, updatedAt: now };
  }
}

function deterministicExternalId(type: EntityType, filePath: string): string {
  return `${ENTITY_ID_PREFIXES[type]}${sha256(normalizePath(filePath)).slice(0, 10)}`;
}

export function parseMarkdownEntity(
  filePath: string,
  rawContent: string,
  expectedType?: EntityType,
): ParsedMarkdownEntity {
  const parsed = matter(rawContent);
  const raw = { ...(parsed.data as Record<string, unknown>) };

  const inferredType =
    (typeof raw.type === 'string' ? raw.type : undefined) ??
    expectedType ??
    inferTypeFromPath(filePath);

  if (
    inferredType !== 'project' &&
    inferredType !== 'task' &&
    inferredType !== 'sprint' &&
    inferredType !== 'note'
  ) {
    throw new VaultValidationError(`Unable to determine entity type for ${filePath}`);
  }

  raw.type = inferredType;

  if (typeof raw.id !== 'string' || raw.id.trim() === '') {
    raw.id = deterministicExternalId(inferredType, filePath);
  }

  if (typeof raw.title !== 'string' || raw.title.trim() === '') {
    raw.title = path.basename(filePath, path.extname(filePath)) || 'Untitled';
  }

  if (raw.created_at === undefined || raw.created_at === null || raw.created_at === '') {
    const ts = getFileTimestamps(filePath);
    raw.created_at = ts.createdAt;
  } else {
    raw.created_at = normalizeYamlDate(raw.created_at, 'datetime');
  }

  if (raw.updated_at === undefined || raw.updated_at === null || raw.updated_at === '') {
    const ts = getFileTimestamps(filePath);
    raw.updated_at = ts.updatedAt;
  } else {
    raw.updated_at = normalizeYamlDate(raw.updated_at, 'datetime');
  }

  if ('start_date' in raw) raw.start_date = normalizeYamlDate(raw.start_date, 'date');
  if ('end_date' in raw) raw.end_date = normalizeYamlDate(raw.end_date, 'date');
  if ('due' in raw) raw.due = normalizeYamlDate(raw.due, 'flexible');
  if ('due_end' in raw) raw.due_end = normalizeYamlDate(raw.due_end, 'flexible');
  if ('reminder_at' in raw) raw.reminder_at = normalizeYamlDate(raw.reminder_at, 'datetime');

  // Support backward-compatible `status` frontmatter alias when `judul` is omitted.
  if (
    inferredType === 'task' &&
    !Object.prototype.hasOwnProperty.call(raw, 'judul') &&
    Object.prototype.hasOwnProperty.call(raw, 'status')
  ) {
    raw.judul = raw.status === '' || raw.status === null ? null : raw.status;
  }

  // Preserve explicit null/blank judul for rollup calculations; only omitted judul defaults to 'To-do'.
  if (inferredType === 'task' && Object.prototype.hasOwnProperty.call(raw, 'judul')) {
    if (raw.judul === '' || raw.judul === null) {
      raw.judul = null;
    }
  }

  let frontmatter: EntityFrontmatter;
  switch (inferredType) {
    case 'project': {
      const result = ProjectFrontmatterSchema.safeParse(raw);
      if (!result.success) {
        throw new VaultValidationError(
          `Invalid project frontmatter in ${filePath}`,
          result.error.flatten(),
        );
      }
      frontmatter = result.data;
      break;
    }
    case 'task': {
      const result = TaskFrontmatterSchema.safeParse(raw);
      if (!result.success) {
        throw new VaultValidationError(
          `Invalid task frontmatter in ${filePath}`,
          result.error.flatten(),
        );
      }
      frontmatter = result.data;
      break;
    }
    case 'sprint': {
      const result = SprintFrontmatterSchema.safeParse(raw);
      if (!result.success) {
        throw new VaultValidationError(
          `Invalid sprint frontmatter in ${filePath}`,
          result.error.flatten(),
        );
      }
      frontmatter = result.data;
      break;
    }
    case 'note': {
      const result = NoteFrontmatterSchema.safeParse(raw);
      if (!result.success) {
        throw new VaultValidationError(
          `Invalid note frontmatter in ${filePath}`,
          result.error.flatten(),
        );
      }
      frontmatter = result.data;
      break;
    }
  }

  return {
    type: inferredType,
    frontmatter,
    body: parsed.content,
    contentHash: sha256(rawContent),
  };
}

function orderedFrontmatter(frontmatter: EntityFrontmatter): Record<string, unknown> {
  switch (frontmatter.type) {
    case 'project':
      return {
        id: frontmatter.id,
        type: frontmatter.type,
        title: frontmatter.title,
        status: frontmatter.status,
        priority: frontmatter.priority,
        tags: frontmatter.tags,
        start_date: frontmatter.start_date,
        end_date: frontmatter.end_date,
        created_at: frontmatter.created_at,
        updated_at: frontmatter.updated_at,
      };
    case 'task':
      return {
        id: frontmatter.id,
        type: frontmatter.type,
        title: frontmatter.title,
        judul: frontmatter.judul,
        priority: frontmatter.priority,
        due: frontmatter.due,
        due_end: frontmatter.due_end,
        reminder_at: frontmatter.reminder_at,
        reminder_sent: frontmatter.reminder_sent,
        project_id: frontmatter.project_id,
        project: frontmatter.project,
        sprint_id: frontmatter.sprint_id,
        sprint: frontmatter.sprint,
        parent_task_id: frontmatter.parent_task_id,
        parent_task: frontmatter.parent_task,
        tags: frontmatter.tags,
        created_at: frontmatter.created_at,
        updated_at: frontmatter.updated_at,
      };
    case 'sprint':
      return {
        id: frontmatter.id,
        type: frontmatter.type,
        title: frontmatter.title,
        sprint_status: frontmatter.sprint_status,
        start_date: frontmatter.start_date,
        end_date: frontmatter.end_date,
        created_at: frontmatter.created_at,
        updated_at: frontmatter.updated_at,
      };
    case 'note':
      return {
        id: frontmatter.id,
        type: frontmatter.type,
        title: frontmatter.title,
        tags: frontmatter.tags,
        project_ids: frontmatter.project_ids,
        projects: frontmatter.projects,
        created_at: frontmatter.created_at,
        updated_at: frontmatter.updated_at,
      };
  }
}

export function serializeMarkdownEntity(frontmatter: EntityFrontmatter, body: string): string {
  const data = orderedFrontmatter(frontmatter);
  const header = matter.stringify('', data).replace(/\n+$/, '\n');
  return `${header}${body}`;
}
