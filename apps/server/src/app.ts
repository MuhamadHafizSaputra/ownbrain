import { spawn } from 'node:child_process';
import fs from 'node:fs';
import type { ServerResponse } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import AdmZip from 'adm-zip';
import Fastify, { type FastifyInstance } from 'fastify';
import { z, ZodError } from 'zod';
import {
  CreateNoteInputSchema,
  CreateProjectInputSchema,
  CreateSprintInputSchema,
  CreateTaskInputSchema,
  ENTITY_TYPES,
  PRIORITIES,
  PROJECT_STATUSES,
  readUserVaultConfig,
  recordRecentVault,
  resolveDefaultVaultPath,
  resolveUserConfigPath,
  seedDemoVault,
  SPRINT_STATUSES,
  TAG_SCOPES,
  TASK_JUDUL_VALUES,
  UpdateNoteInputSchema,
  UpdateProjectInputSchema,
  UpdateSprintInputSchema,
  UpdateTaskInputSchema,
  VaultEngine,
  type IVaultEngine,
  type NoteFilter,
  type ProjectFilter,
  type SprintFilter,
  type SystemVaultConfig,
  type TaskFilter,
  type VaultChangeEvent,
} from '@second-brain/core';
import { ReminderScheduler, type ReminderNotifier } from './reminders.js';

export const DEFAULT_PORT = 4747;

export interface BuildServerOptions {
  vaultPath?: string;
  port?: number;
  enableToast?: boolean;
  notifier?: ReminderNotifier;
  reminderIntervalMs?: number;
  watch?: boolean;
  webDistDir?: string;
  engine?: IVaultEngine;
  persistVaultConfig?: boolean;
}

declare module 'fastify' {
  interface FastifyInstance {
    engine: IVaultEngine;
    reminderScheduler: ReminderScheduler;
    broadcastEvent: (event: VaultChangeEvent) => void;
  }
}

const ProjectQuerySchema = z.object({
  status: z.enum(PROJECT_STATUSES).optional(),
  tag: z.string().min(1).optional(),
  priority: z.enum(PRIORITIES).optional(),
  search: z.string().optional(),
  include_body: z.enum(['true', 'false']).optional(),
});

const TaskQuerySchema = z.object({
  judul: z.union([z.enum(TASK_JUDUL_VALUES), z.literal('null')]).optional(),
  project_id: z.string().min(1).optional(),
  sprint_id: z.string().min(1).optional(),
  parent_task_id: z.string().min(1).optional(),
  tag: z.string().min(1).optional(),
  priority: z.enum(PRIORITIES).optional(),
  due_from: z.string().min(1).optional(),
  due_to: z.string().min(1).optional(),
  has_due: z.enum(['true', 'false']).optional(),
  search: z.string().optional(),
  include_body: z.enum(['true', 'false']).optional(),
});

const NoteQuerySchema = z.object({
  tag: z.string().min(1).optional(),
  project_id: z.string().min(1).optional(),
  search: z.string().optional(),
  include_body: z.enum(['true', 'false']).optional(),
});

const SprintQuerySchema = z.object({
  sprint_status: z.enum(SPRINT_STATUSES).optional(),
  search: z.string().optional(),
  include_body: z.enum(['true', 'false']).optional(),
});

const CalendarQuerySchema = z.object({
  start: z.string().min(1).optional(),
  end: z.string().min(1).optional(),
  include_done: z.enum(['true', 'false']).optional(),
});

const SearchQuerySchema = z.object({
  q: z.string().default(''),
  limit: z.coerce.number().int().positive().max(200).optional(),
});

const AddTagBodySchema = z.object({
  scope: z.enum(TAG_SCOPES),
  name: z.string().trim().min(1),
  color: z.string().trim().min(1).optional(),
});

const LinkSubtaskBodySchema = z.object({
  child_id: z.string().min(1),
});

const Base64AssetBodySchema = z.object({
  filename: z.string().trim().min(1),
  base64: z.string().min(1),
  mime_type: z.string().min(1).optional(),
});

const SwitchVaultBodySchema = z.object({
  vault_path: z.string().trim().min(1).optional(),
  create_if_missing: z.boolean().default(true),
  seed_demo: z.boolean().default(false),
});

const ASSET_MIME_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
};

function getAssetContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return ASSET_MIME_TYPES[ext] ?? 'application/octet-stream';
}

function resolveSafeAssetRelativePath(
  rawWildcard: string,
): { ok: true; relPath: string } | { ok: false; statusCode: 400 | 404; error: string } {
  let decoded: string;
  try {
    decoded = decodeURIComponent(rawWildcard);
  } catch {
    return { ok: false, statusCode: 400, error: 'Invalid asset path' };
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return { ok: false, statusCode: 400, error: 'Invalid asset path' };
  }

  const trimmed = decoded.replace(/^\/+/, '');
  if (!trimmed) {
    return { ok: false, statusCode: 404, error: 'Asset not found' };
  }

  const segments = trimmed.split('/');
  if (segments.some((seg) => seg === '..' || seg === '.')) {
    return { ok: false, statusCode: 400, error: 'Invalid asset path' };
  }

  return { ok: true, relPath: trimmed };
}

function resolveSafeFileUnderRoot(rootDir: string, relPath: string): string | null {
  const resolvedRoot = path.resolve(rootDir);
  const candidate = path.resolve(resolvedRoot, relPath);
  if (!candidate.startsWith(`${resolvedRoot}${path.sep}`)) {
    return null;
  }
  try {
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return candidate;
    }
  } catch {
    return null;
  }
  return null;
}

function validateTargetVaultPath(rawVaultPath: string): string {
  if (rawVaultPath.includes('\0')) {
    throw Object.assign(new Error('Invalid vault_path'), { statusCode: 400 });
  }
  const segments = rawVaultPath.split(/[\\/]/);
  if (segments.some((seg) => seg === '..')) {
    throw Object.assign(new Error('Invalid vault_path: path traversal is not allowed'), {
      statusCode: 400,
    });
  }
  return path.resolve(rawVaultPath);
}

function isSamePath(a: string, b: string): boolean {
  const resolvedA = path.resolve(a);
  const resolvedB = path.resolve(b);
  return process.platform === 'win32'
    ? resolvedA.toLowerCase() === resolvedB.toLowerCase()
    : resolvedA === resolvedB;
}

async function browseWindowsFolder(): Promise<{ path: string | null; cancelled: boolean }> {
  const psScript = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$owner = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true }',
    '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
    "$dialog.Description = 'Select OwnBrain Markdown Vault Folder'",
    '$dialog.ShowNewFolderButton = $true',
    'try {',
    '  if ($dialog.ShowDialog($owner) -eq [System.Windows.Forms.DialogResult]::OK) {',
    '    Write-Output $dialog.SelectedPath',
    '  }',
    '} finally {',
    '  $dialog.Dispose()',
    '  $owner.Dispose()',
    '}',
  ].join('\n');

  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-STA', '-WindowStyle', 'Hidden', '-Command', psScript],
      { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] },
    );

    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      child.kill();
      reject(new Error('Folder browser dialog timed out after 120s'));
    }, 120_000);
    timer.unref?.();

    child.stdout.on('data', (chunk: Buffer | string) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk: Buffer | string) => {
      stderr += chunk.toString();
    });

    child.on('error', (err) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        reject(new Error(`Folder browser failed (exit ${code}): ${stderr.trim()}`));
        return;
      }
      const trimmed = stdout.trim();
      resolve({ path: trimmed || null, cancelled: !trimmed });
    });
  });
}

export function resolveVaultPath(explicitPath?: string): string {
  return resolveDefaultVaultPath({ explicitPath });
}

export function resolvePort(explicitPort?: number): number {
  if (explicitPort !== undefined) {
    return explicitPort;
  }
  const envPort = process.env.PORT?.trim();
  if (envPort) {
    const parsed = Number(envPort);
    if (Number.isInteger(parsed) && parsed > 0 && parsed <= 65535) {
      return parsed;
    }
  }
  return DEFAULT_PORT;
}

function resolveDefaultWebDistDir(): string {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(currentDir, '../../web/dist');
}

function addDirectoryToZip(zip: AdmZip, rootVaultPath: string, currentDir: string): void {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === '.cache' || entry.name.endsWith('.tmp')) {
      continue;
    }
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      addDirectoryToZip(zip, rootVaultPath, fullPath);
      continue;
    }
    if (!entry.isFile()) {
      continue;
    }
    const relPath = path.relative(rootVaultPath, fullPath).split(path.sep).join('/');
    const zipDir = path.posix.dirname(relPath);
    zip.addLocalFile(fullPath, zipDir === '.' ? '' : zipDir);
  }
}

function buildVaultBackupBuffer(vaultPath: string): Buffer {
  const zip = new AdmZip();
  if (fs.existsSync(vaultPath)) {
    addDirectoryToZip(zip, vaultPath, vaultPath);
  }
  return zip.toBuffer();
}

function decodeBase64Payload(rawBase64: string): Buffer {
  const commaIdx = rawBase64.indexOf(',');
  const cleaned =
    rawBase64.startsWith('data:') && commaIdx !== -1 ? rawBase64.slice(commaIdx + 1) : rawBase64;
  return Buffer.from(cleaned.trim(), 'base64');
}

function mapErrorResponse(err: unknown): { statusCode: number; payload: { error: string; details?: unknown } } {
  if (err instanceof ZodError) {
    return {
      statusCode: 400,
      payload: {
        error: 'Validation error',
        details: err.issues,
      },
    };
  }

  if (typeof err === 'object' && err !== null) {
    const candidate = err as { statusCode?: unknown; message?: unknown; details?: unknown };
    if (typeof candidate.statusCode === 'number' && candidate.statusCode >= 400 && candidate.statusCode < 600) {
      return {
        statusCode: candidate.statusCode,
        payload: {
          error: typeof candidate.message === 'string' ? candidate.message : 'Request failed',
          ...(candidate.details !== undefined ? { details: candidate.details } : {}),
        },
      };
    }
  }

  if (err instanceof Error) {
    if (/not found/i.test(err.message)) {
      return { statusCode: 404, payload: { error: err.message } };
    }
    return { statusCode: 500, payload: { error: err.message } };
  }

  return { statusCode: 500, payload: { error: 'Internal server error' } };
}

export async function buildServer(options: BuildServerOptions = {}): Promise<FastifyInstance> {
  let activeVaultPath = resolveVaultPath(options.vaultPath);
  const port = resolvePort(options.port);
  const shouldPersistVaultConfig = options.persistVaultConfig ?? options.engine === undefined;
  fs.mkdirSync(path.join(activeVaultPath, 'assets'), { recursive: true });

  let activeEngine: IVaultEngine =
    options.engine ??
    new VaultEngine({
      vaultPath: activeVaultPath,
      port,
      watch: options.watch ?? true,
    });
  await activeEngine.init();

  const app = Fastify({
    logger: false,
  });

  const sseClients = new Set<ServerResponse>();
  const broadcastEvent = (event: VaultChangeEvent): void => {
    const eventName = event.event === 'reminder' ? 'reminder' : 'vault:changed';
    const chunk = `event: ${eventName}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const client of sseClients) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      try {
        client.write(chunk);
      } catch {
        sseClients.delete(client);
      }
    }
  };

  const keepaliveTimer = setInterval(() => {
    for (const client of sseClients) {
      if (client.writableEnded || client.destroyed) {
        sseClients.delete(client);
        continue;
      }
      try {
        client.write(': keepalive\n\n');
      } catch {
        sseClients.delete(client);
      }
    }
  }, 20_000);
  keepaliveTimer.unref?.();

  let unsubscribeVault = activeEngine.onVaultChange((event) => {
    broadcastEvent(event);
  });

  let switchPromise: Promise<void> | null = null;
  const runWithSwitchLock = async <T>(fn: () => Promise<T>): Promise<T> => {
    const previous = switchPromise;
    let release!: () => void;
    const current = new Promise<void>((resolve) => {
      release = resolve;
    });
    switchPromise = current;
    if (previous) {
      await previous.catch(() => {});
    }
    try {
      return await fn();
    } finally {
      if (switchPromise === current) {
        switchPromise = null;
      }
      release();
    }
  };

  const buildSystemVaultConfig = (): SystemVaultConfig => {
    const info = activeEngine.getSystemInfo();
    const isEmpty =
      info.counts.projects + info.counts.tasks + info.counts.notes + info.counts.sprints === 0;
    return {
      vault_path: activeVaultPath,
      recent_vaults: readUserVaultConfig().recentVaults,
      config_path: resolveUserConfigPath(),
      is_empty: isEmpty,
      system_info: {
        ...info,
        port,
      },
    };
  };

  const reminderScheduler = new ReminderScheduler({
    getEngine: () => activeEngine,
    onReminder: broadcastEvent,
    enableToast: options.enableToast ?? true,
    notifier: options.notifier,
    intervalMs: options.reminderIntervalMs,
  });

  Object.defineProperty(app, 'engine', {
    get: () => activeEngine,
    configurable: true,
  });
  app.decorate('reminderScheduler', reminderScheduler);
  app.decorate('broadcastEvent', broadcastEvent);

  app.setErrorHandler((err, _request, reply) => {
    const mapped = mapErrorResponse(err);
    void reply.code(mapped.statusCode).send(mapped.payload);
  });

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
  });

  await app.register(multipart, {
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 5,
    },
  });

  const webDistDir = path.resolve(
    options.webDistDir?.trim() || process.env.WEB_DIST_DIR?.trim() || resolveDefaultWebDistDir(),
  );
  const hasWebDist = fs.existsSync(path.join(webDistDir, 'index.html'));

  app.get<{ Params: { '*': string } }>('/assets/*', async (request, reply) => {
    const parsed = resolveSafeAssetRelativePath(request.params['*'] ?? '');
    if (!parsed.ok) {
      return reply.code(parsed.statusCode).send({ error: parsed.error });
    }

    const vaultAsset = resolveSafeFileUnderRoot(path.join(activeVaultPath, 'assets'), parsed.relPath);
    const targetFile =
      vaultAsset ?? resolveSafeFileUnderRoot(path.join(webDistDir, 'assets'), parsed.relPath);
    if (!targetFile) {
      return reply.code(404).send({ error: 'Asset not found' });
    }

    return reply
      .header('Content-Type', getAssetContentType(targetFile))
      .send(fs.createReadStream(targetFile));
  });

  if (hasWebDist) {
    await app.register(fastifyStatic, {
      root: webDistDir,
      prefix: '/',
      wildcard: false,
      globIgnore: ['assets/**'],
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const urlPath = request.url.split('?')[0] ?? request.url;
    if (
      hasWebDist &&
      request.method === 'GET' &&
      !urlPath.startsWith('/api/') &&
      urlPath !== '/api' &&
      !urlPath.startsWith('/assets/')
    ) {
      let decodedRel = '';
      try {
        decodedRel = decodeURIComponent(urlPath).replace(/^\/+/, '');
      } catch {
        decodedRel = '';
      }
      if (decodedRel && !decodedRel.includes('..')) {
        const resolvedRoot = path.resolve(webDistDir);
        const candidate = path.resolve(resolvedRoot, decodedRel);
        if (
          candidate.startsWith(`${resolvedRoot}${path.sep}`) &&
          fs.existsSync(candidate) &&
          fs.statSync(candidate).isFile()
        ) {
          return reply.sendFile(decodedRel);
        }
      }
      return reply.sendFile('index.html');
    }
    return reply.code(404).send({ error: `Route ${request.method} ${urlPath} not found` });
  });

  // System endpoints
  app.get('/api/system/info', async () => {
    const info = activeEngine.getSystemInfo();
    return {
      ...info,
      port,
    };
  });

  app.get('/api/system/vault', async () => {
    return buildSystemVaultConfig();
  });

  app.post('/api/system/vault', async (request) => {
    const body = SwitchVaultBodySchema.parse(request.body ?? {});
    return runWithSwitchLock(async () => {
      const targetPath = body.vault_path
        ? validateTargetVaultPath(body.vault_path)
        : activeVaultPath;

      if (fs.existsSync(targetPath)) {
        if (!fs.statSync(targetPath).isDirectory()) {
          throw Object.assign(new Error(`vault_path exists and is not a directory: ${targetPath}`), {
            statusCode: 400,
          });
        }
      } else if (!body.create_if_missing) {
        throw Object.assign(new Error(`Vault directory does not exist: ${targetPath}`), {
          statusCode: 400,
        });
      } else {
        fs.mkdirSync(targetPath, { recursive: true });
      }

      if (!isSamePath(targetPath, activeVaultPath)) {
        const nextEngine = new VaultEngine({
          vaultPath: targetPath,
          port,
          watch: options.watch ?? true,
        });
        await nextEngine.init();

        if (body.seed_demo) {
          const targetInfo = nextEngine.getSystemInfo();
          const entityCount =
            targetInfo.counts.projects +
            targetInfo.counts.tasks +
            targetInfo.counts.notes +
            targetInfo.counts.sprints;
          if (entityCount > 0) {
            await nextEngine.close();
            throw Object.assign(new Error('Cannot seed demo data into a non-empty vault'), {
              statusCode: 400,
            });
          }
        }

        fs.mkdirSync(path.join(targetPath, 'assets'), { recursive: true });

        const prevEngine = activeEngine;
        const prevUnsubscribe = unsubscribeVault;
        prevUnsubscribe();

        activeVaultPath = targetPath;
        activeEngine = nextEngine;
        unsubscribeVault = activeEngine.onVaultChange((event) => {
          broadcastEvent(event);
        });

        await prevEngine.close();
      } else {
        if (body.seed_demo) {
          const currentInfo = activeEngine.getSystemInfo();
          const entityCount =
            currentInfo.counts.projects +
            currentInfo.counts.tasks +
            currentInfo.counts.notes +
            currentInfo.counts.sprints;
          if (entityCount > 0) {
            throw Object.assign(new Error('Cannot seed demo data into a non-empty vault'), {
              statusCode: 400,
            });
          }
        }
        fs.mkdirSync(path.join(activeVaultPath, 'assets'), { recursive: true });
      }

      if (body.seed_demo) {
        await seedDemoVault(activeVaultPath);
        await activeEngine.rebuildIndex();
      }

      if (shouldPersistVaultConfig) {
        recordRecentVault(activeVaultPath);
      }

      broadcastEvent({
        event: 'switched',
        entity_type: 'vault',
        source: 'system',
        timestamp: new Date().toISOString(),
      });

      return buildSystemVaultConfig();
    });
  });

  app.post('/api/system/browse-folder', async (_request, reply) => {
    if (process.platform !== 'win32') {
      return reply.code(501).send({ error: 'Folder picker is only supported on Windows' });
    }
    return browseWindowsFolder();
  });

  app.post('/api/system/rebuild', async () => {
    return activeEngine.rebuildIndex();
  });

  app.get('/api/system/backup', async (_request, reply) => {
    const buffer = buildVaultBackupBuffer(activeVaultPath);
    const stamp = new Date().toISOString().slice(0, 10);
    return reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="ownbrain-backup-${stamp}.zip"`)
      .send(buffer);
  });

  // Projects
  app.get('/api/projects', async (request) => {
    const query = ProjectQuerySchema.parse(request.query);
    const filter: ProjectFilter = {
      status: query.status,
      tag: query.tag,
      priority: query.priority,
      search: query.search,
      include_body: query.include_body === undefined ? undefined : query.include_body === 'true',
    };
    return activeEngine.listProjects(filter);
  });

  app.post('/api/projects', async (request, reply) => {
    const input = CreateProjectInputSchema.parse(request.body);
    const created = await activeEngine.createProject(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (request, reply) => {
    const project = activeEngine.getProject(request.params.id);
    if (!project) {
      return reply.code(404).send({ error: `Project not found: ${request.params.id}` });
    }
    return project;
  });

  app.patch<{ Params: { id: string } }>('/api/projects/:id', async (request) => {
    const patch = UpdateProjectInputSchema.parse(request.body);
    return activeEngine.updateProject(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (request) => {
    return activeEngine.deleteItem('project', request.params.id);
  });

  // Tasks
  app.get('/api/tasks', async (request) => {
    const query = TaskQuerySchema.parse(request.query);
    const filter: TaskFilter = {
      judul: query.judul === undefined ? undefined : query.judul === 'null' ? null : query.judul,
      project_id: query.project_id,
      sprint_id:
        query.sprint_id === undefined ? undefined : query.sprint_id === 'null' ? null : query.sprint_id,
      parent_task_id:
        query.parent_task_id === undefined
          ? undefined
          : query.parent_task_id === 'null'
            ? null
            : query.parent_task_id,
      tag: query.tag,
      priority: query.priority,
      due_from: query.due_from,
      due_to: query.due_to,
      has_due: query.has_due === undefined ? undefined : query.has_due === 'true',
      search: query.search,
      include_body: query.include_body === undefined ? undefined : query.include_body === 'true',
    };
    return activeEngine.listTasks(filter);
  });

  app.post('/api/tasks', async (request, reply) => {
    const input = CreateTaskInputSchema.parse(request.body);
    const created = await activeEngine.createTask(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/tasks/:id', async (request, reply) => {
    const task = activeEngine.getTask(request.params.id);
    if (!task) {
      return reply.code(404).send({ error: `Task not found: ${request.params.id}` });
    }
    return task;
  });

  app.patch<{ Params: { id: string } }>('/api/tasks/:id', async (request) => {
    const patch = UpdateTaskInputSchema.parse(request.body);
    return activeEngine.updateTask(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/tasks/:id', async (request) => {
    return activeEngine.deleteItem('task', request.params.id);
  });

  app.post<{ Params: { id: string } }>('/api/tasks/:id/subtasks', async (request) => {
    const body = LinkSubtaskBodySchema.parse(request.body);
    return activeEngine.linkSubtask(request.params.id, body.child_id);
  });

  // Dashboard & Calendar
  app.get('/api/dashboard/today', async (request) => {
    const query = z
      .object({
        date: z.string().min(1).optional(),
        include_body: z.enum(['true', 'false']).optional(),
      })
      .parse(request.query);
    return activeEngine.getTodayTasks(query.date, {
      include_body: query.include_body === undefined ? undefined : query.include_body === 'true',
    });
  });

  app.get('/api/dashboard/sprints', async () => {
    return activeEngine.listSprints();
  });

  const DailyRoutineBodySchema = z.object({
    content: z.string().max(100_000),
  });

  app.get('/api/dashboard/routine', async () => {
    const routinePath = path.join(activeVaultPath, 'daily-routine.md');
    if (!fs.existsSync(routinePath)) {
      return { content: '', updated_at: null };
    }
    const content = fs.readFileSync(routinePath, 'utf8');
    const updated_at = fs.statSync(routinePath).mtime.toISOString();
    return { content, updated_at };
  });

  app.put('/api/dashboard/routine', async (request) => {
    const { content } = DailyRoutineBodySchema.parse(request.body);
    fs.mkdirSync(activeVaultPath, { recursive: true });
    const routinePath = path.join(activeVaultPath, 'daily-routine.md');
    const tmpPath = path.join(activeVaultPath, 'daily-routine.md.tmp');
    fs.writeFileSync(tmpPath, content, 'utf8');
    fs.renameSync(tmpPath, routinePath);
    const updated_at = fs.statSync(routinePath).mtime.toISOString();
    return { content, updated_at };
  });

  app.get('/api/calendar', async (request) => {
    const query = CalendarQuerySchema.parse(request.query);
    return activeEngine.getCalendar({
      start: query.start,
      end: query.end,
      include_done: query.include_done === undefined ? undefined : query.include_done === 'true',
    });
  });

  // Notes
  app.get('/api/notes', async (request) => {
    const query = NoteQuerySchema.parse(request.query);
    const filter: NoteFilter = {
      tag: query.tag,
      project_id: query.project_id,
      search: query.search,
      include_body: query.include_body === undefined ? undefined : query.include_body === 'true',
    };
    return activeEngine.listNotes(filter);
  });

  app.post('/api/notes', async (request, reply) => {
    const input = CreateNoteInputSchema.parse(request.body);
    const created = await activeEngine.createNote(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/notes/:id', async (request, reply) => {
    const note = activeEngine.getNote(request.params.id);
    if (!note) {
      return reply.code(404).send({ error: `Note not found: ${request.params.id}` });
    }
    return note;
  });

  app.patch<{ Params: { id: string } }>('/api/notes/:id', async (request) => {
    const patch = UpdateNoteInputSchema.parse(request.body);
    return activeEngine.updateNote(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/notes/:id', async (request) => {
    return activeEngine.deleteItem('note', request.params.id);
  });

  // Sprints
  app.get('/api/sprints', async (request) => {
    const query = SprintQuerySchema.parse(request.query);
    const filter: SprintFilter = {
      sprint_status: query.sprint_status,
      search: query.search,
      include_body: query.include_body === undefined ? undefined : query.include_body === 'true',
    };
    return activeEngine.listSprints(filter);
  });

  app.post('/api/sprints', async (request, reply) => {
    const input = CreateSprintInputSchema.parse(request.body);
    const created = await activeEngine.createSprint(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/sprints/:id', async (request, reply) => {
    const sprint = activeEngine.getSprint(request.params.id);
    if (!sprint) {
      return reply.code(404).send({ error: `Sprint not found: ${request.params.id}` });
    }
    return sprint;
  });

  app.patch<{ Params: { id: string } }>('/api/sprints/:id', async (request) => {
    const patch = UpdateSprintInputSchema.parse(request.body);
    return activeEngine.updateSprint(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/sprints/:id', async (request) => {
    return activeEngine.deleteItem('sprint', request.params.id);
  });

  // Search
  app.get('/api/search', async (request) => {
    const query = SearchQuerySchema.parse(request.query);
    return activeEngine.searchVault(query.q, query.limit);
  });

  // Backlinks
  app.get<{ Params: { type: string; id: string } }>(
    '/api/backlinks/:type/:id',
    async (request) => {
      const type = z.enum(ENTITY_TYPES).parse(request.params.type);
      const id = z.string().trim().min(1).parse(request.params.id);
      return activeEngine.getBacklinks(type, id);
    },
  );

  // Tags
  app.get('/api/tags', async () => {
    return activeEngine.getTags();
  });

  app.post('/api/tags', async (request, reply) => {
    const body = AddTagBodySchema.parse(request.body);
    const updated = await activeEngine.addTag(body.scope, body.name, body.color);
    return reply.code(201).send(updated);
  });

  app.delete<{ Params: { scope: string; name: string } }>(
    '/api/tags/:scope/:name',
    async (request) => {
      const scope = z.enum(TAG_SCOPES).parse(request.params.scope);
      const name = z.string().trim().min(1).parse(request.params.name);
      return activeEngine.removeTag(scope, name);
    },
  );

  // Trash
  app.get('/api/trash', async () => {
    return activeEngine.listTrash();
  });

  app.post<{ Params: { id: string } }>('/api/trash/:id/restore', async (request) => {
    return activeEngine.restoreTrashItem(request.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/trash/:id', async (request, reply) => {
    await activeEngine.purgeTrashItem(request.params.id);
    return reply.code(204).send();
  });

  // Assets
  app.post('/api/assets', async (request, reply) => {
    if (request.isMultipart()) {
      const file = await request.file();
      if (!file) {
        return reply.code(400).send({ error: 'Missing multipart file field' });
      }
      const buffer = await file.toBuffer();
      const saved = await activeEngine.saveAsset({
        filename: file.filename || 'asset.bin',
        data: new Uint8Array(buffer),
        mime_type: file.mimetype,
      });
      return reply.code(201).send(saved);
    }

    const body = Base64AssetBodySchema.parse(request.body);
    const buffer = decodeBase64Payload(body.base64);
    const saved = await activeEngine.saveAsset({
      filename: body.filename,
      data: new Uint8Array(buffer),
      mime_type: body.mime_type,
    });
    return reply.code(201).send(saved);
  });

  // SSE Live Events
  app.get('/api/events', async (request, reply) => {
    reply.hijack();
    const res = reply.raw;
    const origin = request.headers.origin;

    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      ...(origin ? { 'Access-Control-Allow-Origin': origin } : { 'Access-Control-Allow-Origin': '*' }),
    });
    res.flushHeaders?.();
    res.write(': connected\n\n');

    sseClients.add(res);
    const cleanup = () => {
      sseClients.delete(res);
    };
    request.raw.on('close', cleanup);
    res.on('close', cleanup);
    res.on('error', cleanup);
  });

  reminderScheduler.start();

  app.addHook('onClose', async () => {
    reminderScheduler.stop();
    clearInterval(keepaliveTimer);
    if (switchPromise) {
      await switchPromise.catch(() => {});
    }
    unsubscribeVault();
    for (const client of sseClients) {
      if (!client.writableEnded && !client.destroyed) {
        client.end();
      }
    }
    sseClients.clear();
    await activeEngine.close();
  });

  return app;
}
