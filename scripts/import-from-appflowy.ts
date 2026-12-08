#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

type ProjectStatus = 'Planning' | 'In Progress' | 'Done' | 'Archived';
type TaskStatus = 'To-do' | 'In Progress' | 'Done' | 'Archived' | null;
type Priority = 'Low' | 'Medium' | 'High' | null;
type SprintStatus = 'Current' | 'Next' | 'Future' | 'Past' | 'Last';

interface ImportProject {
  id?: string;
  title: string;
  status?: string | null;
  priority?: string | null;
  tags?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  body?: string;
  created_at?: string;
  updated_at?: string;
}

interface ImportTask {
  id?: string;
  title: string;
  judul?: string | null;
  status?: string | null;
  priority?: string | null;
  due?: string | null;
  due_end?: string | null;
  reminder_at?: string | null;
  reminder_sent?: boolean;
  project?: string | null;
  project_id?: string | null;
  sprint?: string | null;
  sprint_id?: string | null;
  parent_task?: string | null;
  parent_task_id?: string | null;
  tags?: string[] | string | null;
  body?: string;
  created_at?: string;
  updated_at?: string;
}

interface ImportSprint {
  id?: string;
  title: string;
  sprint_status?: string | null;
  status?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  body?: string;
  created_at?: string;
  updated_at?: string;
}

interface ImportNote {
  id?: string;
  title: string;
  tags?: string[] | string | null;
  projects?: string[] | null;
  project_ids?: string[] | null;
  body?: string;
  created_at?: string;
  updated_at?: string;
}

interface AppFlowyPayload {
  projects?: ImportProject[];
  tasks?: ImportTask[];
  sprints?: ImportSprint[];
  notes?: ImportNote[];
}

interface CliOptions {
  help: boolean;
  dryRun: boolean;
  file?: string;
  endpoint?: string;
  token?: string;
  vaultPath: string;
}

const VALID_PROJECT_STATUS = new Set<ProjectStatus>(['Planning', 'In Progress', 'Done', 'Archived']);
const VALID_TASK_STATUS = new Set(['To-do', 'In Progress', 'Done', 'Archived']);
const VALID_PRIORITY = new Set(['Low', 'Medium', 'High']);
const VALID_SPRINT_STATUS = new Set<SprintStatus>(['Current', 'Next', 'Future', 'Past', 'Last']);

function printHelp(): void {
  console.log(`Second Brain — Optional AppFlowy Importer (manual CLI only)

Usage:
  npm run import:appflowy -- [options]
  npx tsx scripts/import-from-appflowy.ts [options]

Options:
  --file, -f <path>       Path to an AppFlowy JSON export file
  --endpoint <url>        AppFlowy API endpoint returning JSON payload
  --token <bearer>        Optional Bearer token for --endpoint (or APPFLOWY_API_TOKEN env)
  --vault <path>          Target VAULT_PATH (default: env VAULT_PATH or ./vault)
  --dry-run               Validate & preview files to create without writing to disk
  --help, -h              Show this help message

Expected JSON shape:
  {
    "projects": [{ "title": "...", "status": "Planning", "priority": "High", "tags": "Project", "body": "..." }],
    "sprints":  [{ "title": "Sprint 1", "sprint_status": "Current", "start_date": "2026-01-01" }],
    "tasks":    [{ "title": "...", "judul": "To-do", "due": "2026-01-10", "project": "Project Title", "tags": ["Freelance"] }],
    "notes":    [{ "title": "...", "tags": ["note"], "project_ids": [], "body": "..." }]
  }
`);
}

function parseArgs(argv: string[]): CliOptions {
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const defaultVault = process.env.VAULT_PATH || path.join(repoRoot, 'vault');
  const opts: CliOptions = {
    help: false,
    dryRun: false,
    token: process.env.APPFLOWY_API_TOKEN,
    endpoint: process.env.APPFLOWY_API_URL,
    vaultPath: defaultVault,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if ((arg === '--file' || arg === '-f') && argv[i + 1]) {
      opts.file = argv[++i];
    } else if (arg === '--endpoint' && argv[i + 1]) {
      opts.endpoint = argv[++i];
    } else if (arg === '--token' && argv[i + 1]) {
      opts.token = argv[++i];
    } else if (arg === '--vault' && argv[i + 1]) {
      opts.vaultPath = argv[++i];
    } else {
      throw new Error(`Unknown or incomplete option: ${arg}`);
    }
  }

  return opts;
}

function makeId(prefix: 'prj' | 'tsk' | 'spr' | 'not'): string {
  const token = crypto.randomBytes(8).toString('base64url').slice(0, 10);
  return `${prefix}_${token}`;
}

function slugify(input: string, fallback: string): string {
  const cleaned = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || fallback;
}

function uniqueFilePath(dir: string, baseSlug: string): string {
  let candidate = path.join(dir, `${baseSlug}.md`);
  let counter = 2;
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, `${baseSlug}-${counter}.md`);
    counter += 1;
  }
  return candidate;
}

function writeAtomic(filePath: string, content: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, content, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function yamlValue(value: unknown): string {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]';
    return `[${value.map((v) => JSON.stringify(String(v))).join(', ')}]`;
  }
  return JSON.stringify(String(value));
}

function serializeMarkdown(frontmatter: Record<string, unknown>, body: string): string {
  const lines = ['---'];
  for (const [key, val] of Object.entries(frontmatter)) {
    lines.push(`${key}: ${yamlValue(val)}`);
  }
  lines.push('---', '');
  const trimmedBody = body.trim();
  if (trimmedBody) {
    lines.push(trimmedBody, '');
  }
  return lines.join('\n');
}

function normalizePriority(raw?: string | null): Priority {
  if (!raw) return null;
  const match = [...VALID_PRIORITY].find((p) => p.toLowerCase() === raw.trim().toLowerCase());
  return (match as Priority) ?? null;
}

function normalizeProjectStatus(raw?: string | null): ProjectStatus {
  if (!raw) return 'Planning';
  const match = [...VALID_PROJECT_STATUS].find((s) => s.toLowerCase() === raw.trim().toLowerCase());
  return match ?? 'Planning';
}

function normalizeTaskStatus(raw?: string | null): TaskStatus {
  if (raw === null) return null;
  if (raw === undefined || raw.trim() === '') return 'To-do';
  const match = [...VALID_TASK_STATUS].find((s) => s.toLowerCase() === raw.trim().toLowerCase());
  return (match as TaskStatus) ?? 'To-do';
}

function normalizeSprintStatus(raw?: string | null): SprintStatus {
  if (!raw) return 'Future';
  const match = [...VALID_SPRINT_STATUS].find((s) => s.toLowerCase() === raw.trim().toLowerCase());
  return match ?? 'Future';
}

function normalizeTags(raw?: string[] | string | null): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((t) => String(t).trim()).filter(Boolean);
  return raw
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

async function loadPayload(opts: CliOptions): Promise<AppFlowyPayload> {
  if (opts.file) {
    const resolved = path.resolve(opts.file);
    const raw = fs.readFileSync(resolved, 'utf8').replace(/^\uFEFF/, '');
    return JSON.parse(raw) as AppFlowyPayload;
  }

  if (opts.endpoint) {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.token) {
      headers.Authorization = `Bearer ${opts.token}`;
    }
    const res = await fetch(opts.endpoint, { headers });
    if (!res.ok) {
      throw new Error(`Endpoint ${opts.endpoint} returned HTTP ${res.status} ${res.statusText}`);
    }
    return (await res.json()) as AppFlowyPayload;
  }

  throw new Error('Provide either --file <path> or --endpoint <url>. Run with --help for usage.');
}

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return;
  }

  const payload = await loadPayload(opts);
  const now = new Date().toISOString();
  const projects = payload.projects ?? [];
  const sprints = payload.sprints ?? [];
  const tasks = payload.tasks ?? [];
  const notes = payload.notes ?? [];

  const projectIdByTitle = new Map<string, string>();
  const sprintIdByTitle = new Map<string, string>();
  const plannedWrites: Array<{ path: string; content: string; entity: string }> = [];

  for (const proj of projects) {
    if (!proj.title?.trim()) throw new Error('Project entry is missing required "title".');
    const id = proj.id?.trim() || makeId('prj');
    projectIdByTitle.set(proj.title.trim().toLowerCase(), id);
    const slug = slugify(proj.title, id);
    const targetPath = uniqueFilePath(path.join(opts.vaultPath, 'projects'), slug);
    const body = proj.body?.trim() || '> [!info] Project Description\n';
    const content = serializeMarkdown(
      {
        id,
        type: 'project',
        title: proj.title.trim(),
        status: normalizeProjectStatus(proj.status),
        priority: normalizePriority(proj.priority),
        tags: proj.tags?.trim() || null,
        start_date: proj.start_date ?? null,
        end_date: proj.end_date ?? null,
        created_at: proj.created_at || now,
        updated_at: proj.updated_at || now,
      },
      body
    );
    plannedWrites.push({ path: targetPath, content, entity: `project:${proj.title.trim()}` });
  }

  for (const spr of sprints) {
    if (!spr.title?.trim()) throw new Error('Sprint entry is missing required "title".');
    const id = spr.id?.trim() || makeId('spr');
    sprintIdByTitle.set(spr.title.trim().toLowerCase(), id);
    const slug = slugify(spr.title, id);
    const targetPath = uniqueFilePath(path.join(opts.vaultPath, 'sprints'), slug);
    const content = serializeMarkdown(
      {
        id,
        type: 'sprint',
        title: spr.title.trim(),
        sprint_status: normalizeSprintStatus(spr.sprint_status ?? spr.status),
        start_date: spr.start_date ?? null,
        end_date: spr.end_date ?? null,
        created_at: spr.created_at || now,
        updated_at: spr.updated_at || now,
      },
      spr.body || ''
    );
    plannedWrites.push({ path: targetPath, content, entity: `sprint:${spr.title.trim()}` });
  }

  const taskIdByTitle = new Map<string, string>();
  const resolvedTasks = tasks.map((task) => {
    if (!task.title?.trim()) throw new Error('Task entry is missing required "title".');
    const id = task.id?.trim() || makeId('tsk');
    taskIdByTitle.set(task.title.trim().toLowerCase(), id);
    return { task, id };
  });

  for (const { task, id } of resolvedTasks) {
    const slug = slugify(task.title, id);
    const targetPath = uniqueFilePath(path.join(opts.vaultPath, 'tasks'), slug);
    const projectId =
      task.project_id ??
      (task.project ? projectIdByTitle.get(task.project.trim().toLowerCase()) ?? null : null);
    const sprintId =
      task.sprint_id ??
      (task.sprint ? sprintIdByTitle.get(task.sprint.trim().toLowerCase()) ?? null : null);
    const parentTaskId =
      task.parent_task_id ??
      (task.parent_task ? taskIdByTitle.get(task.parent_task.trim().toLowerCase()) ?? null : null);

    const body = task.body?.trim() || "> [!question] What's up?\n";
    const content = serializeMarkdown(
      {
        id,
        type: 'task',
        title: task.title.trim(),
        judul: normalizeTaskStatus(task.judul !== undefined ? task.judul : task.status),
        priority: normalizePriority(task.priority),
        due: task.due ?? null,
        due_end: task.due_end ?? null,
        reminder_at: task.reminder_at ?? null,
        reminder_sent: Boolean(task.reminder_sent ?? false),
        project_id: projectId,
        sprint_id: sprintId,
        parent_task_id: parentTaskId,
        tags: normalizeTags(task.tags),
        created_at: task.created_at || now,
        updated_at: task.updated_at || now,
      },
      body
    );
    plannedWrites.push({ path: targetPath, content, entity: `task:${task.title.trim()}` });
  }

  for (const note of notes) {
    if (!note.title?.trim()) throw new Error('Note entry is missing required "title".');
    const id = note.id?.trim() || makeId('not');
    const slug = slugify(note.title, id);
    const targetPath = uniqueFilePath(path.join(opts.vaultPath, 'notes'), slug);
    const resolvedProjectIds =
      note.project_ids ??
      (note.projects ?? [])
        .map((p) => projectIdByTitle.get(p.trim().toLowerCase()))
        .filter((v): v is string => Boolean(v));

    const content = serializeMarkdown(
      {
        id,
        type: 'note',
        title: note.title.trim(),
        tags: normalizeTags(note.tags),
        project_ids: resolvedProjectIds,
        created_at: note.created_at || now,
        updated_at: note.updated_at || now,
      },
      note.body || ''
    );
    plannedWrites.push({ path: targetPath, content, entity: `note:${note.title.trim()}` });
  }

  if (opts.dryRun) {
    console.log(
      `[DRY RUN] Validated ${projects.length} projects, ${sprints.length} sprints, ${tasks.length} tasks, ${notes.length} notes.`
    );
    console.log(`[DRY RUN] Target VAULT_PATH: ${opts.vaultPath}`);
    for (const item of plannedWrites) {
      console.log(`  would write ${item.entity} -> ${item.path}`);
    }
    return;
  }

  for (const item of plannedWrites) {
    writeAtomic(item.path, item.content);
  }

  console.log(
    `Imported ${plannedWrites.length} markdown files into ${opts.vaultPath} (${projects.length} projects, ${sprints.length} sprints, ${tasks.length} tasks, ${notes.length} notes).`
  );
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Import failed: ${message}`);
  process.exit(1);
});
