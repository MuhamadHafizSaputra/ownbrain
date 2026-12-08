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
  PRIORITIES,
  PROJECT_STATUSES,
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
  type TaskFilter,
  type VaultChangeEvent,
} from '@second-brain/core';
import { ReminderScheduler, type ReminderNotifier } from './reminders.js';

export const DEFAULT_VAULT_PATH = 'D:\\Second-Brain\\vault';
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
});

const NoteQuerySchema = z.object({
  tag: z.string().min(1).optional(),
  project_id: z.string().min(1).optional(),
  search: z.string().optional(),
});

const SprintQuerySchema = z.object({
  sprint_status: z.enum(SPRINT_STATUSES).optional(),
  search: z.string().optional(),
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

export function resolveVaultPath(explicitPath?: string): string {
  const candidate = explicitPath?.trim() || process.env.VAULT_PATH?.trim() || DEFAULT_VAULT_PATH;
  return path.resolve(candidate);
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
  const vaultPath = resolveVaultPath(options.vaultPath);
  const port = resolvePort(options.port);
  const assetsDir = path.join(vaultPath, 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });

  const engine: IVaultEngine =
    options.engine ??
    new VaultEngine({
      vaultPath,
      port,
      watch: options.watch ?? true,
    });
  await engine.init();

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

  const unsubscribeVault = engine.onVaultChange((event) => {
    broadcastEvent(event);
  });

  const reminderScheduler = new ReminderScheduler({
    engine,
    onReminder: broadcastEvent,
    enableToast: options.enableToast ?? true,
    notifier: options.notifier,
    intervalMs: options.reminderIntervalMs,
  });

  app.decorate('engine', engine);
  app.decorate('reminderScheduler', reminderScheduler);
  app.decorate('broadcastEvent', broadcastEvent);

  app.setErrorHandler((err, _request, reply) => {
    const mapped = mapErrorResponse(err);
    void reply.code(mapped.statusCode).send(mapped.payload);
  });

  await app.register(cors, {
    origin: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  await app.register(multipart, {
    limits: {
      fileSize: 25 * 1024 * 1024,
      files: 5,
    },
  });

  const webDistDir = options.webDistDir ?? resolveDefaultWebDistDir();
  const hasWebDist = fs.existsSync(path.join(webDistDir, 'index.html'));
  const webAssetsDir = path.join(webDistDir, 'assets');
  const assetRoots =
    hasWebDist && fs.existsSync(webAssetsDir) ? [assetsDir, webAssetsDir] : assetsDir;

  await app.register(fastifyStatic, {
    root: assetRoots,
    prefix: '/assets/',
    decorateReply: false,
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
    const info = engine.getSystemInfo();
    return {
      ...info,
      port,
    };
  });

  app.post('/api/system/rebuild', async () => {
    return engine.rebuildIndex();
  });

  app.get('/api/system/backup', async (_request, reply) => {
    const buffer = buildVaultBackupBuffer(vaultPath);
    const stamp = new Date().toISOString().slice(0, 10);
    return reply
      .header('Content-Type', 'application/zip')
      .header('Content-Disposition', `attachment; filename="second-brain-backup-${stamp}.zip"`)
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
    };
    return engine.listProjects(filter);
  });

  app.post('/api/projects', async (request, reply) => {
    const input = CreateProjectInputSchema.parse(request.body);
    const created = await engine.createProject(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/projects/:id', async (request, reply) => {
    const project = engine.getProject(request.params.id);
    if (!project) {
      return reply.code(404).send({ error: `Project not found: ${request.params.id}` });
    }
    return project;
  });

  app.patch<{ Params: { id: string } }>('/api/projects/:id', async (request) => {
    const patch = UpdateProjectInputSchema.parse(request.body);
    return engine.updateProject(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/projects/:id', async (request) => {
    return engine.deleteItem('project', request.params.id);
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
    };
    return engine.listTasks(filter);
  });

  app.post('/api/tasks', async (request, reply) => {
    const input = CreateTaskInputSchema.parse(request.body);
    const created = await engine.createTask(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/tasks/:id', async (request, reply) => {
    const task = engine.getTask(request.params.id);
    if (!task) {
      return reply.code(404).send({ error: `Task not found: ${request.params.id}` });
    }
    return task;
  });

  app.patch<{ Params: { id: string } }>('/api/tasks/:id', async (request) => {
    const patch = UpdateTaskInputSchema.parse(request.body);
    return engine.updateTask(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/tasks/:id', async (request) => {
    return engine.deleteItem('task', request.params.id);
  });

  app.post<{ Params: { id: string } }>('/api/tasks/:id/subtasks', async (request) => {
    const body = LinkSubtaskBodySchema.parse(request.body);
    return engine.linkSubtask(request.params.id, body.child_id);
  });

  // Dashboard & Calendar
  app.get('/api/dashboard/today', async (request) => {
    const query = z.object({ date: z.string().min(1).optional() }).parse(request.query);
    return engine.getTodayTasks(query.date);
  });

  app.get('/api/dashboard/sprints', async () => {
    return engine.listSprints();
  });

  app.get('/api/calendar', async (request) => {
    const query = CalendarQuerySchema.parse(request.query);
    return engine.getCalendar({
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
    };
    return engine.listNotes(filter);
  });

  app.post('/api/notes', async (request, reply) => {
    const input = CreateNoteInputSchema.parse(request.body);
    const created = await engine.createNote(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/notes/:id', async (request, reply) => {
    const note = engine.getNote(request.params.id);
    if (!note) {
      return reply.code(404).send({ error: `Note not found: ${request.params.id}` });
    }
    return note;
  });

  app.patch<{ Params: { id: string } }>('/api/notes/:id', async (request) => {
    const patch = UpdateNoteInputSchema.parse(request.body);
    return engine.updateNote(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/notes/:id', async (request) => {
    return engine.deleteItem('note', request.params.id);
  });

  // Sprints
  app.get('/api/sprints', async (request) => {
    const query = SprintQuerySchema.parse(request.query);
    const filter: SprintFilter = {
      sprint_status: query.sprint_status,
      search: query.search,
    };
    return engine.listSprints(filter);
  });

  app.post('/api/sprints', async (request, reply) => {
    const input = CreateSprintInputSchema.parse(request.body);
    const created = await engine.createSprint(input);
    return reply.code(201).send(created);
  });

  app.get<{ Params: { id: string } }>('/api/sprints/:id', async (request, reply) => {
    const sprint = engine.getSprint(request.params.id);
    if (!sprint) {
      return reply.code(404).send({ error: `Sprint not found: ${request.params.id}` });
    }
    return sprint;
  });

  app.patch<{ Params: { id: string } }>('/api/sprints/:id', async (request) => {
    const patch = UpdateSprintInputSchema.parse(request.body);
    return engine.updateSprint(request.params.id, patch);
  });

  app.delete<{ Params: { id: string } }>('/api/sprints/:id', async (request) => {
    return engine.deleteItem('sprint', request.params.id);
  });

  // Search
  app.get('/api/search', async (request) => {
    const query = SearchQuerySchema.parse(request.query);
    return engine.searchVault(query.q, query.limit);
  });

  // Tags
  app.get('/api/tags', async () => {
    return engine.getTags();
  });

  app.post('/api/tags', async (request, reply) => {
    const body = AddTagBodySchema.parse(request.body);
    const updated = await engine.addTag(body.scope, body.name, body.color);
    return reply.code(201).send(updated);
  });

  app.delete<{ Params: { scope: string; name: string } }>(
    '/api/tags/:scope/:name',
    async (request) => {
      const scope = z.enum(TAG_SCOPES).parse(request.params.scope);
      const name = z.string().trim().min(1).parse(request.params.name);
      return engine.removeTag(scope, name);
    },
  );

  // Trash
  app.get('/api/trash', async () => {
    return engine.listTrash();
  });

  app.post<{ Params: { id: string } }>('/api/trash/:id/restore', async (request) => {
    return engine.restoreTrashItem(request.params.id);
  });

  app.delete<{ Params: { id: string } }>('/api/trash/:id', async (request, reply) => {
    await engine.purgeTrashItem(request.params.id);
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
      const saved = await engine.saveAsset({
        filename: file.filename || 'asset.bin',
        data: new Uint8Array(buffer),
        mime_type: file.mimetype,
      });
      return reply.code(201).send(saved);
    }

    const body = Base64AssetBodySchema.parse(request.body);
    const buffer = decodeBase64Payload(body.base64);
    const saved = await engine.saveAsset({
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
    unsubscribeVault();
    for (const client of sseClients) {
      if (!client.writableEnded && !client.destroyed) {
        client.end();
      }
    }
    sseClients.clear();
    await engine.close();
  });

  return app;
}
