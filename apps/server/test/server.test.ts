import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  BacklinkItem,
  CalendarResponse,
  NoteWithStats,
  ProjectWithStats,
  SavedAsset,
  SearchResult,
  SprintWithStats,
  SystemInfo,
  SystemVaultConfig,
  TagConfig,
  TaskWithStats,
  TrashItem,
  VaultChangeEvent,
} from '@second-brain/core';
import { buildServer } from '../src/app.js';
import type { ReminderNotificationPayload, ReminderNotifier } from '../src/reminders.js';

interface SseFrame {
  event: string;
  data: VaultChangeEvent;
}

class SseReader {
  private readonly controller = new AbortController();
  private readonly frames: SseFrame[] = [];
  private readonly waiters: Array<() => void> = [];
  private done = false;
  private buffer = '';

  private constructor() {}

  static async connect(url: string): Promise<SseReader> {
    const reader = new SseReader();
    const response = await fetch(url, {
      signal: reader.controller.signal,
      headers: { Accept: 'text/event-stream' },
    });
    if (!response.ok || !response.body) {
      throw new Error(`Failed to connect to SSE stream: ${response.status}`);
    }
    const streamReader = response.body.getReader();
    const decoder = new TextDecoder();

    void (async () => {
      try {
        while (true) {
          const { value, done } = await streamReader.read();
          if (done) {
            break;
          }
          reader.buffer += decoder.decode(value, { stream: true });
          reader.flushFrames();
        }
      } catch {
        // Expected on abort/close.
      } finally {
        reader.done = true;
        reader.notifyWaiters();
      }
    })();

    return reader;
  }

  private flushFrames(): void {
    const normalized = this.buffer.replace(/\r\n/g, '\n');
    const parts = normalized.split('\n\n');
    this.buffer = parts.pop() ?? '';

    for (const part of parts) {
      const lines = part.split('\n').filter((line) => line.length > 0 && !line.startsWith(':'));
      if (lines.length === 0) {
        continue;
      }
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice('event:'.length).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice('data:'.length).trim());
        }
      }
      if (dataLines.length > 0) {
        const parsed = JSON.parse(dataLines.join('\n')) as VaultChangeEvent;
        this.frames.push({ event: eventName, data: parsed });
        this.notifyWaiters();
      }
    }
  }

  private notifyWaiters(): void {
    while (this.waiters.length > 0) {
      const resolve = this.waiters.shift();
      resolve?.();
    }
  }

  async waitFor(
    predicate: (frame: SseFrame) => boolean,
    timeoutMs = 2000,
  ): Promise<SseFrame> {
    const deadline = Date.now() + timeoutMs;
    while (true) {
      const match = this.frames.find(predicate);
      if (match) {
        return match;
      }
      if (this.done) {
        throw new Error('SSE stream closed before expected event arrived');
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new Error(
          `Timed out waiting for SSE event after ${timeoutMs}ms (received: ${JSON.stringify(this.frames)})`,
        );
      }
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, Math.min(remaining, 100));
        this.waiters.push(() => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  }

  close(): void {
    this.controller.abort();
  }
}

function buildMultipartPayload(fieldName: string, filename: string, mimeType: string, content: Buffer) {
  const boundary = '----SecondBrainTestBoundary7MA4YWxkTrZu0gW';
  const header = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
    'utf8',
  );
  const footer = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat([header, content, footer]),
  };
}

describe('@second-brain/server integration', () => {
  const cleanupDirs: string[] = [];
  const openApps: FastifyInstance[] = [];
  let originalConfigEnv: string | undefined;

  function makeTempDir(prefix = 'sb-server-test-'): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    cleanupDirs.push(dir);
    return dir;
  }

  beforeEach(() => {
    originalConfigEnv = process.env.OWNBRAIN_CONFIG_PATH;
    const cfgDir = makeTempDir('sb-server-cfg-');
    process.env.OWNBRAIN_CONFIG_PATH = path.join(cfgDir, 'config.json');
  });

  afterEach(async () => {
    if (originalConfigEnv === undefined) {
      delete process.env.OWNBRAIN_CONFIG_PATH;
    } else {
      process.env.OWNBRAIN_CONFIG_PATH = originalConfigEnv;
    }
    while (openApps.length > 0) {
      const app = openApps.pop();
      if (app) {
        await app.close();
      }
    }
    while (cleanupDirs.length > 0) {
      const dir = cleanupDirs.pop();
      if (dir && fs.existsSync(dir)) {
        fs.rmSync(dir, { recursive: true, force: true });
      }
    }
  });

  it('supports full REST CRUD, rollups, subtasks, dashboard, calendar, search, tags, trash, assets, and ZIP backup', async () => {
    const vaultPath = makeTempDir();
    const app = await buildServer({
      vaultPath,
      port: 4848,
      enableToast: false,
      watch: false,
      persistVaultConfig: false,
      webDistDir: path.join(vaultPath, '__missing_web_dist__'),
    });
    openApps.push(app);

    // 1. System info
    const infoRes = await app.inject({ method: 'GET', url: '/api/system/info' });
    expect(infoRes.statusCode).toBe(200);
    const info = infoRes.json<SystemInfo>();
    expect(info.vault_path).toBe(path.resolve(vaultPath));
    expect(info.port).toBe(4848);
    expect(info.counts.projects).toBe(0);

    // 2. Projects CRUD
    const createProjRes = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: {
        title: 'Alpha Project',
        status: 'In Progress',
        priority: 'High',
        tags: 'Project',
      },
    });
    expect(createProjRes.statusCode).toBe(201);
    const project = createProjRes.json<ProjectWithStats>();
    expect(project.id).toMatch(/^prj_/);
    expect(project.completion).toBeNull();

    const getProjRes = await app.inject({ method: 'GET', url: `/api/projects/${project.id}` });
    expect(getProjRes.statusCode).toBe(200);
    expect(getProjRes.json<ProjectWithStats>().title).toBe('Alpha Project');

    const missingProjRes = await app.inject({ method: 'GET', url: '/api/projects/prj_missing' });
    expect(missingProjRes.statusCode).toBe(404);

    // 3. Sprints CRUD & Dashboard order
    const sprintFutureRes = await app.inject({
      method: 'POST',
      url: '/api/sprints',
      payload: { title: 'Sprint Future', sprint_status: 'Future' },
    });
    expect(sprintFutureRes.statusCode).toBe(201);
    const sprintFuture = sprintFutureRes.json<SprintWithStats>();

    const sprintCurrentRes = await app.inject({
      method: 'POST',
      url: '/api/sprints',
      payload: { title: 'Sprint Current', sprint_status: 'Current', start_date: '2026-12-01' },
    });
    expect(sprintCurrentRes.statusCode).toBe(201);
    const sprintCurrent = sprintCurrentRes.json<SprintWithStats>();

    const dashSprintsRes = await app.inject({ method: 'GET', url: '/api/dashboard/sprints' });
    expect(dashSprintsRes.statusCode).toBe(200);
    const dashSprints = dashSprintsRes.json<SprintWithStats[]>();
    expect(dashSprints.map((s) => s.id)).toEqual([sprintCurrent.id, sprintFuture.id]);

    // 4. Tasks CRUD, subtasks, dashboard today, calendar, and project completion rollups
    const today = '2026-12-09';
    const taskDoneRes = await app.inject({
      method: 'POST',
      url: '/api/tasks',
      payload: {
        title: 'Task Done Today',
        judul: 'Done',
        priority: 'High',
        due: today,
        project_id: project.id,
        sprint_id: sprintCurrent.id,
        tags: ['Freelance'],
      },
    });
    expect(taskDoneRes.statusCode).toBe(201);
    const taskDone = taskDoneRes.json<TaskWithStats>();
    expect(taskDone.project_status).toBe('In Progress');

    const taskTodoRes = await app.inject({
      method: 'POST',
      url: '/api/tasks',
      payload: {
        title: 'Task Todo Today',
        judul: 'To-do',
        due: today,
        project_id: project.id,
        sprint_id: sprintCurrent.id,
      },
    });
    expect(taskTodoRes.statusCode).toBe(201);
    const taskTodo = taskTodoRes.json<TaskWithStats>();

    const taskArchivedRes = await app.inject({
      method: 'POST',
      url: '/api/tasks',
      payload: {
        title: 'Task Archived Today',
        judul: 'Archived',
        due: today,
      },
    });
    expect(taskArchivedRes.statusCode).toBe(201);

    const taskUndatedRes = await app.inject({
      method: 'POST',
      url: '/api/tasks',
      payload: {
        title: 'Backlog Undated Task',
        judul: 'In Progress',
      },
    });
    expect(taskUndatedRes.statusCode).toBe(201);
    const taskUndated = taskUndatedRes.json<TaskWithStats>();

    // Link subtask
    const linkSubRes = await app.inject({
      method: 'POST',
      url: `/api/tasks/${taskTodo.id}/subtasks`,
      payload: { child_id: taskUndated.id },
    });
    expect(linkSubRes.statusCode).toBe(200);
    const linkedChild = linkSubRes.json<TaskWithStats>();
    expect(linkedChild.id).toBe(taskUndated.id);
    expect(linkedChild.parent_task_id).toBe(taskTodo.id);

    const parentAfterLinkRes = await app.inject({ method: 'GET', url: `/api/tasks/${taskTodo.id}` });
    expect(parentAfterLinkRes.statusCode).toBe(200);
    expect(parentAfterLinkRes.json<TaskWithStats>().subtasks_count).toBe(1);

    // Check project completion rollup (1 Done + 1 To-do = 50%)
    const projStatsRes = await app.inject({ method: 'GET', url: `/api/projects/${project.id}` });
    expect(projStatsRes.statusCode).toBe(200);
    expect(projStatsRes.json<ProjectWithStats>().completion).toBe(50);

    // Update parent task to Done -> 100%
    const patchTodoRes = await app.inject({
      method: 'PATCH',
      url: `/api/tasks/${taskTodo.id}`,
      payload: { judul: 'Done' },
    });
    expect(patchTodoRes.statusCode).toBe(200);
    const projDoneRes = await app.inject({ method: 'GET', url: `/api/projects/${project.id}` });
    expect(projDoneRes.json<ProjectWithStats>().completion).toBe(100);

    // Revert taskTodo back to To-do so today sort order To-do -> In Progress -> Done is tested
    await app.inject({
      method: 'PATCH',
      url: `/api/tasks/${taskTodo.id}`,
      payload: { judul: 'To-do' },
    });

    // Dashboard today excludes Archived and sorts To-do -> In Progress -> Done
    const todayRes = await app.inject({
      method: 'GET',
      url: `/api/dashboard/today?date=${today}`,
    });
    expect(todayRes.statusCode).toBe(200);
    const todayTasks = todayRes.json<TaskWithStats[]>();
    expect(todayTasks.map((t) => t.id)).toEqual([taskTodo.id, taskDone.id]);

    // Calendar endpoint
    const calRes = await app.inject({
      method: 'GET',
      url: `/api/calendar?start=2026-12-01&end=2026-12-31&include_done=true`,
    });
    expect(calRes.statusCode).toBe(200);
    const cal = calRes.json<CalendarResponse>();
    expect(cal.dated_tasks.some((t) => t.id === taskTodo.id)).toBe(true);
    expect(cal.undated_tasks.some((t) => t.id === taskUndated.id)).toBe(true);

    // 5. Notes CRUD
    const createNoteRes = await app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: {
        title: 'Architecture Notes',
        tags: ['note', 'idea'],
        project_ids: [project.id],
        body: 'Markdown body content for search test',
      },
    });
    expect(createNoteRes.statusCode).toBe(201);
    const note = createNoteRes.json<NoteWithStats>();
    expect(note.project_titles).toEqual(['Alpha Project']);

    const updateNoteRes = await app.inject({
      method: 'PATCH',
      url: `/api/notes/${note.id}`,
      payload: { body: 'Updated architecture notes with searchable keyword quantum-vault' },
    });
    expect(updateNoteRes.statusCode).toBe(200);

    // 6. Search
    const searchRes = await app.inject({
      method: 'GET',
      url: '/api/search?q=quantum-vault&limit=10',
    });
    expect(searchRes.statusCode).toBe(200);
    const searchResults = searchRes.json<SearchResult[]>();
    expect(searchResults.some((r) => r.id === note.id)).toBe(true);

    // 7. Custom Tags
    const getTagsRes = await app.inject({ method: 'GET', url: '/api/tags' });
    expect(getTagsRes.statusCode).toBe(200);
    expect(getTagsRes.json<TagConfig>().task.some((t) => t.name === 'Deep Work')).toBe(true);

    const addTagRes = await app.inject({
      method: 'POST',
      url: '/api/tags',
      payload: { scope: 'task', name: 'Deep Work', color: '#22c55e' },
    });
    expect(addTagRes.statusCode).toBe(201);
    expect(addTagRes.json<TagConfig>().task.some((t) => t.name === 'Deep Work')).toBe(true);

    const delTagRes = await app.inject({
      method: 'DELETE',
      url: `/api/tags/task/${encodeURIComponent('Deep Work')}`,
    });
    expect(delTagRes.statusCode).toBe(200);
    expect(delTagRes.json<TagConfig>().task.some((t) => t.name === 'Deep Work')).toBe(false);

    // 8. Assets (multipart + base64) and GET /assets/*
    const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02]);
    const mp = buildMultipartPayload('file', 'screenshot.png', 'image/png', pngBytes);
    const uploadMpRes = await app.inject({
      method: 'POST',
      url: '/api/assets',
      headers: { 'content-type': mp.contentType },
      payload: mp.payload,
    });
    expect(uploadMpRes.statusCode).toBe(201);
    const savedMp = uploadMpRes.json<SavedAsset>();
    expect(savedMp.url).toMatch(/^\/assets\//);
    expect(savedMp.markdown_link).toContain('../assets/');

    const fetchAssetRes = await app.inject({ method: 'GET', url: savedMp.url });
    expect(fetchAssetRes.statusCode).toBe(200);
    expect(Buffer.compare(fetchAssetRes.rawPayload, pngBytes)).toBe(0);

    const uploadB64Res = await app.inject({
      method: 'POST',
      url: '/api/assets',
      payload: {
        filename: 'diagram.txt',
        base64: Buffer.from('hello-asset').toString('base64'),
        mime_type: 'text/plain',
      },
    });
    expect(uploadB64Res.statusCode).toBe(201);

    // 9. Trash soft-delete, restore, and permanent purge
    const delNoteRes = await app.inject({ method: 'DELETE', url: `/api/notes/${note.id}` });
    expect(delNoteRes.statusCode).toBe(200);
    const trashed = delNoteRes.json<TrashItem>();
    expect(trashed.id).toBe(note.id);

    const listTrashRes = await app.inject({ method: 'GET', url: '/api/trash' });
    expect(listTrashRes.statusCode).toBe(200);
    expect(listTrashRes.json<TrashItem[]>().some((t) => t.trash_id === trashed.trash_id)).toBe(true);

    const restoreRes = await app.inject({
      method: 'POST',
      url: `/api/trash/${encodeURIComponent(trashed.trash_id)}/restore`,
    });
    expect(restoreRes.statusCode).toBe(200);
    expect((await app.inject({ method: 'GET', url: `/api/notes/${note.id}` })).statusCode).toBe(200);

    const delAgainRes = await app.inject({ method: 'DELETE', url: `/api/notes/${note.id}` });
    const trashedAgain = delAgainRes.json<TrashItem>();
    const purgeRes = await app.inject({
      method: 'DELETE',
      url: `/api/trash/${encodeURIComponent(trashedAgain.trash_id)}`,
    });
    expect(purgeRes.statusCode).toBe(204);
    expect(
      (await app.inject({ method: 'GET', url: '/api/trash' }))
        .json<TrashItem[]>()
        .some((t) => t.trash_id === trashedAgain.trash_id),
    ).toBe(false);

    // 10. Rebuild index
    const rebuildRes = await app.inject({ method: 'POST', url: '/api/system/rebuild' });
    expect(rebuildRes.statusCode).toBe(200);
    expect(rebuildRes.json<{ indexed: number }>().indexed).toBeGreaterThanOrEqual(4);

    // 11. ZIP Backup download excludes .cache/ and includes .md, assets/, and .second-brain.json
    const backupRes = await app.inject({ method: 'GET', url: '/api/system/backup' });
    expect(backupRes.statusCode).toBe(200);
    expect(backupRes.headers['content-type']).toContain('application/zip');
    expect(backupRes.headers['content-disposition']).toMatch(/ownbrain-backup-\d{4}-\d{2}-\d{2}\.zip/);

    const zip = new AdmZip(backupRes.rawPayload);
    const entryNames = zip.getEntries().map((e) => e.entryName);
    expect(entryNames.some((n) => n.startsWith('.cache/'))).toBe(false);
    expect(entryNames.some((n) => n === '.second-brain.json')).toBe(true);
    expect(entryNames.some((n) => n.startsWith('projects/') && n.endsWith('.md'))).toBe(true);
    expect(entryNames.some((n) => n.startsWith('assets/'))).toBe(true);
  });

  it('pushes SSE vault:changed within 500ms on external .md edits and fires reminders once without double-firing', async () => {
    const vaultPath = makeTempDir('sb-server-sse-');
    const notifyCalls: ReminderNotificationPayload[] = [];
    const mockNotifier: ReminderNotifier = {
      notify: vi.fn((payload: ReminderNotificationPayload) => {
        notifyCalls.push(payload);
      }),
    };

    const app = await buildServer({
      vaultPath,
      port: 0,
      enableToast: true,
      notifier: mockNotifier,
      reminderIntervalMs: 60_000,
      watch: true,
      webDistDir: path.join(vaultPath, '__missing_web_dist__'),
    });
    openApps.push(app);

    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const sse = await SseReader.connect(`${address}/api/events`);

    try {
      // Create a project via API first
      const createProjRes = await fetch(`${address}/api/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Live Sync Project' }),
      });
      expect(createProjRes.status).toBe(201);
      const createdProj = (await createProjRes.json()) as ProjectWithStats;

      // Modify its .md file externally on disk (simulating Obsidian / VS Code edit)
      const originalMd = fs.readFileSync(createdProj.file_path, 'utf8');
      const editedMd = originalMd.replace('Live Sync Project', 'Live Sync Project Edited');
      const startTime = Date.now();
      fs.writeFileSync(createdProj.file_path, editedMd, 'utf8');

      const changeFrame = await sse.waitFor(
        (frame) =>
          frame.event === 'vault:changed' &&
          frame.data.source === 'external' &&
          frame.data.id === createdProj.id,
        1500,
      );
      const elapsedMs = Date.now() - startTime;
      expect(elapsedMs).toBeLessThan(500);
      expect(changeFrame.data.event).toBe('upsert');

      const afterEditRes = await fetch(`${address}/api/projects/${createdProj.id}`);
      const afterEdit = (await afterEditRes.json()) as ProjectWithStats;
      expect(afterEdit.title).toBe('Live Sync Project Edited');

      // Reminder scheduler single-fire test
      const pastIso = new Date(Date.now() - 120_000).toISOString();
      const dueTaskRes = await fetch(`${address}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Send Weekly Report',
          judul: 'To-do',
          due: '2026-12-09',
          reminder_at: pastIso,
        }),
      });
      const dueTask = (await dueTaskRes.json()) as TaskWithStats;

      // Completed task with past reminder_at must NOT trigger
      await fetch(`${address}/api/tasks`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: 'Already Done Task',
          judul: 'Done',
          reminder_at: pastIso,
        }),
      });

      const firedFirst = await app.reminderScheduler.checkDueReminders();
      expect(firedFirst).toHaveLength(1);
      expect(firedFirst[0]?.id).toBe(dueTask.id);
      expect(notifyCalls).toHaveLength(1);
      expect(notifyCalls[0]?.message).toContain('Send Weekly Report');

      const reminderFrame = await sse.waitFor(
        (frame) => frame.event === 'reminder' && frame.data.id === dueTask.id,
        1000,
      );
      expect(reminderFrame.data.message).toContain('Send Weekly Report');

      // Verify reminder_sent persisted in .md frontmatter and API
      const taskAfter = (await (await fetch(`${address}/api/tasks/${dueTask.id}`)).json()) as TaskWithStats;
      expect(taskAfter.reminder_sent).toBe(true);
      const taskMd = fs.readFileSync(taskAfter.file_path, 'utf8');
      expect(taskMd).toMatch(/reminder_sent:\s*true/);

      // Second tick must NOT double-fire
      const firedSecond = await app.reminderScheduler.checkDueReminders();
      expect(firedSecond).toHaveLength(0);
      expect(notifyCalls).toHaveLength(1);
    } finally {
      sse.close();
    }
  });

  it('serves built web SPA assets and index.html fallback when webDistDir exists', async () => {
    const vaultPath = makeTempDir('sb-server-spa-vault-');
    const webDistDir = makeTempDir('sb-server-spa-dist-');
    fs.mkdirSync(path.join(webDistDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(webDistDir, 'index.html'), '<!doctype html><html><body>SPA Root</body></html>');
    fs.writeFileSync(path.join(webDistDir, 'assets', 'bundle.js'), 'console.log("ok");');

    const app = await buildServer({
      vaultPath,
      port: 0,
      enableToast: false,
      watch: false,
      webDistDir,
    });
    openApps.push(app);

    const rootRes = await app.inject({ method: 'GET', url: '/' });
    expect(rootRes.statusCode).toBe(200);
    expect(rootRes.body).toContain('SPA Root');

    const spaRouteRes = await app.inject({ method: 'GET', url: '/projects/prj_123' });
    expect(spaRouteRes.statusCode).toBe(200);
    expect(spaRouteRes.body).toContain('SPA Root');

    const bundleRes = await app.inject({ method: 'GET', url: '/assets/bundle.js' });
    expect(bundleRes.statusCode).toBe(200);
    expect(bundleRes.body).toContain('console.log("ok")');

    const missingApiRes = await app.inject({ method: 'GET', url: '/api/nonexistent' });
    expect(missingApiRes.statusCode).toBe(404);
  });

  it('supports include_body=false projection on list/today endpoints while preserving metadata, rollups, defaults, and detail bodies', async () => {
    const vaultPath = makeTempDir('sb-server-include-body-');
    const app = await buildServer({
      vaultPath,
      port: 0,
      enableToast: false,
      watch: false,
      webDistDir: path.join(vaultPath, '__missing_web_dist__'),
    });
    openApps.push(app);

    const projectBody = 'Detailed project specification body';
    const sprintBody = 'Sprint planning notes body';
    const taskBody = 'Detailed task checklist body';
    const noteBody = 'Detailed architecture note body';
    const today = '2026-12-09';

    const projRes = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: {
        title: 'Projection Project',
        status: 'In Progress',
        priority: 'High',
        tags: 'Project',
        body: projectBody,
      },
    });
    expect(projRes.statusCode).toBe(201);
    const project = projRes.json<ProjectWithStats>();

    const sprintRes = await app.inject({
      method: 'POST',
      url: '/api/sprints',
      payload: {
        title: 'Projection Sprint',
        sprint_status: 'Current',
        body: sprintBody,
      },
    });
    expect(sprintRes.statusCode).toBe(201);
    const sprint = sprintRes.json<SprintWithStats>();

    const taskRes = await app.inject({
      method: 'POST',
      url: '/api/tasks',
      payload: {
        title: 'Projection Task',
        judul: 'To-do',
        priority: 'Medium',
        due: today,
        project_id: project.id,
        sprint_id: sprint.id,
        tags: ['Freelance'],
        body: taskBody,
      },
    });
    expect(taskRes.statusCode).toBe(201);
    const task = taskRes.json<TaskWithStats>();

    const noteRes = await app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: {
        title: 'Projection Note',
        tags: ['note'],
        project_ids: [project.id],
        body: noteBody,
      },
    });
    expect(noteRes.statusCode).toBe(201);
    const note = noteRes.json<NoteWithStats>();

    // Projects list with include_body=false vs default & detail
    const projSlimRes = await app.inject({ method: 'GET', url: '/api/projects?include_body=false' });
    expect(projSlimRes.statusCode).toBe(200);
    const projSlim = projSlimRes.json<ProjectWithStats[]>();
    expect(projSlim).toHaveLength(1);
    expect(projSlim[0]).toMatchObject({
      id: project.id,
      title: 'Projection Project',
      status: 'In Progress',
      priority: 'High',
      tags: 'Project',
      body: '',
      total_tasks: 1,
      completed_tasks: 0,
      completion: 0,
      linked_notes_count: 1,
    });

    const projDefaultRes = await app.inject({ method: 'GET', url: '/api/projects' });
    expect(projDefaultRes.statusCode).toBe(200);
    expect(projDefaultRes.json<ProjectWithStats[]>()[0]?.body).toBe(projectBody);

    const projDetailRes = await app.inject({ method: 'GET', url: `/api/projects/${project.id}` });
    expect(projDetailRes.statusCode).toBe(200);
    expect(projDetailRes.json<ProjectWithStats>().body).toBe(projectBody);

    // Tasks list with include_body=false vs detail
    const tasksSlimRes = await app.inject({ method: 'GET', url: '/api/tasks?include_body=false' });
    expect(tasksSlimRes.statusCode).toBe(200);
    const tasksSlim = tasksSlimRes.json<TaskWithStats[]>();
    expect(tasksSlim).toHaveLength(1);
    expect(tasksSlim[0]).toMatchObject({
      id: task.id,
      title: 'Projection Task',
      judul: 'To-do',
      priority: 'Medium',
      project_id: project.id,
      project_title: 'Projection Project',
      sprint_id: sprint.id,
      sprint_title: 'Projection Sprint',
      tags: ['Freelance'],
      body: '',
    });

    const taskDetailRes = await app.inject({ method: 'GET', url: `/api/tasks/${task.id}` });
    expect(taskDetailRes.statusCode).toBe(200);
    expect(taskDetailRes.json<TaskWithStats>().body).toBe(taskBody);

    // Notes list with include_body=false vs detail
    const notesSlimRes = await app.inject({ method: 'GET', url: '/api/notes?include_body=false' });
    expect(notesSlimRes.statusCode).toBe(200);
    const notesSlim = notesSlimRes.json<NoteWithStats[]>();
    expect(notesSlim).toHaveLength(1);
    expect(notesSlim[0]).toMatchObject({
      id: note.id,
      title: 'Projection Note',
      tags: ['note'],
      project_ids: [project.id],
      project_titles: ['Projection Project'],
      body: '',
    });

    const noteDetailRes = await app.inject({ method: 'GET', url: `/api/notes/${note.id}` });
    expect(noteDetailRes.statusCode).toBe(200);
    expect(noteDetailRes.json<NoteWithStats>().body).toBe(noteBody);

    // Sprints list with include_body=false vs detail
    const sprintsSlimRes = await app.inject({ method: 'GET', url: '/api/sprints?include_body=false' });
    expect(sprintsSlimRes.statusCode).toBe(200);
    const sprintsSlim = sprintsSlimRes.json<SprintWithStats[]>();
    expect(sprintsSlim).toHaveLength(1);
    expect(sprintsSlim[0]).toMatchObject({
      id: sprint.id,
      title: 'Projection Sprint',
      sprint_status: 'Current',
      body: '',
      total_tasks: 1,
      completed_tasks: 0,
      completion: 0,
    });

    const sprintDetailRes = await app.inject({ method: 'GET', url: `/api/sprints/${sprint.id}` });
    expect(sprintDetailRes.statusCode).toBe(200);
    expect(sprintDetailRes.json<SprintWithStats>().body).toBe(sprintBody);

    // Dashboard today with include_body=false vs default
    const todaySlimRes = await app.inject({
      method: 'GET',
      url: `/api/dashboard/today?date=${today}&include_body=false`,
    });
    expect(todaySlimRes.statusCode).toBe(200);
    const todaySlim = todaySlimRes.json<TaskWithStats[]>();
    expect(todaySlim).toHaveLength(1);
    expect(todaySlim[0]).toMatchObject({
      id: task.id,
      title: 'Projection Task',
      project_title: 'Projection Project',
      sprint_title: 'Projection Sprint',
      body: '',
    });

    const todayDefaultRes = await app.inject({
      method: 'GET',
      url: `/api/dashboard/today?date=${today}`,
    });
    expect(todayDefaultRes.statusCode).toBe(200);
    expect(todayDefaultRes.json<TaskWithStats[]>()[0]?.body).toBe(taskBody);
  });

  it('exposes GET /api/backlinks/:type/:id with entity type validation and live updates', async () => {
    const vaultPath = makeTempDir('sb-server-backlinks-');
    const app = await buildServer({
      vaultPath,
      port: 0,
      enableToast: false,
      watch: false,
      webDistDir: path.join(vaultPath, '__missing_web_dist__'),
    });
    openApps.push(app);

    const invalidTypeRes = await app.inject({
      method: 'GET',
      url: '/api/backlinks/invalid/id_123',
    });
    expect(invalidTypeRes.statusCode).toBe(400);

    const projRes = await app.inject({
      method: 'POST',
      url: '/api/projects',
      payload: { title: 'Knowledge Graph' },
    });
    expect(projRes.statusCode).toBe(201);
    const project = projRes.json<ProjectWithStats>();

    const noteRes = await app.inject({
      method: 'POST',
      url: '/api/notes',
      payload: {
        title: 'Graph Notes',
        body: 'See [[Knowledge Graph|KG]] for architecture details.',
      },
    });
    expect(noteRes.statusCode).toBe(201);
    const note = noteRes.json<NoteWithStats>();

    const backlinksRes = await app.inject({
      method: 'GET',
      url: `/api/backlinks/project/${project.id}`,
    });
    expect(backlinksRes.statusCode).toBe(200);
    const backlinks = backlinksRes.json<BacklinkItem[]>();
    expect(backlinks).toHaveLength(1);
    expect(backlinks[0]).toMatchObject({
      source_type: 'note',
      source_id: note.id,
      source_title: 'Graph Notes',
      raw_target: 'Knowledge Graph',
      snippet: 'See [[Knowledge Graph|KG]] for architecture details.',
    });

    const emptyRes = await app.inject({
      method: 'GET',
      url: `/api/backlinks/note/${note.id}`,
    });
    expect(emptyRes.statusCode).toBe(200);
    expect(emptyRes.json<BacklinkItem[]>()).toEqual([]);
  });

  it('reads and saves freeform daily routine text to daily-routine.md', async () => {
    const vaultPath = makeTempDir('sb-server-routine-');
    const app = await buildServer({
      vaultPath,
      port: 0,
      enableToast: false,
      watch: false,
      webDistDir: path.join(vaultPath, '__missing_web_dist__'),
    });
    openApps.push(app);

    const initialRes = await app.inject({ method: 'GET', url: '/api/dashboard/routine' });
    expect(initialRes.statusCode).toBe(200);
    expect(initialRes.json()).toEqual({ content: '', updated_at: null });

    const sampleRoutine = '06:00 Wake up & water\n06:30 Deep work — Final Task\n17:00 Workout';
    const saveRes = await app.inject({
      method: 'PUT',
      url: '/api/dashboard/routine',
      payload: { content: sampleRoutine },
    });
    expect(saveRes.statusCode).toBe(200);
    const saved = saveRes.json<{ content: string; updated_at: string }>();
    expect(saved.content).toBe(sampleRoutine);
    expect(typeof saved.updated_at).toBe('string');

    const diskPath = path.join(vaultPath, 'daily-routine.md');
    expect(fs.existsSync(diskPath)).toBe(true);
    expect(fs.readFileSync(diskPath, 'utf8')).toBe(sampleRoutine);

    const reloadedRes = await app.inject({ method: 'GET', url: '/api/dashboard/routine' });
    expect(reloadedRes.statusCode).toBe(200);
    expect(reloadedRes.json<{ content: string; updated_at: string }>()).toEqual({
      content: sampleRoutine,
      updated_at: saved.updated_at,
    });
  });

  it('supports GET/POST /api/system/vault with demo seeding, validation, and config persistence', async () => {
    const vaultPath = makeTempDir('sb-server-vault-cfg-');
    const app = await buildServer({
      vaultPath,
      port: 4949,
      enableToast: false,
      watch: false,
      webDistDir: path.join(vaultPath, '__missing_web_dist__'),
    });
    openApps.push(app);

    const initialRes = await app.inject({ method: 'GET', url: '/api/system/vault' });
    expect(initialRes.statusCode).toBe(200);
    const initialCfg = initialRes.json<SystemVaultConfig>();
    expect(initialCfg.vault_path).toBe(path.resolve(vaultPath));
    expect(initialCfg.config_path).toBe(path.resolve(process.env.OWNBRAIN_CONFIG_PATH!));
    expect(initialCfg.is_empty).toBe(true);
    expect(initialCfg.system_info.port).toBe(4949);
    expect(initialCfg.system_info.counts.projects).toBe(0);

    // Seed demo data into empty vault
    const seedRes = await app.inject({
      method: 'POST',
      url: '/api/system/vault',
      payload: { seed_demo: true },
    });
    expect(seedRes.statusCode).toBe(200);
    const seededCfg = seedRes.json<SystemVaultConfig>();
    expect(seededCfg.is_empty).toBe(false);
    expect(seededCfg.system_info.counts.projects).toBe(4);
    expect(seededCfg.system_info.counts.sprints).toBe(2);
    expect(seededCfg.system_info.counts.tasks).toBe(12);
    expect(seededCfg.system_info.counts.notes).toBe(5);
    expect(seededCfg.recent_vaults).toContain(path.resolve(vaultPath));
    expect(fs.existsSync(seededCfg.config_path)).toBe(true);

    // Reject seeding demo data into non-empty vault
    const reseedRes = await app.inject({
      method: 'POST',
      url: '/api/system/vault',
      payload: { seed_demo: true },
    });
    expect(reseedRes.statusCode).toBe(400);

    // Reject path traversal and non-directory file paths
    const traversalRes = await app.inject({
      method: 'POST',
      url: '/api/system/vault',
      payload: { vault_path: '../escaped-vault' },
    });
    expect(traversalRes.statusCode).toBe(400);

    const filePath = path.join(vaultPath, 'not-a-dir.txt');
    fs.writeFileSync(filePath, 'hello', 'utf8');
    const fileRes = await app.inject({
      method: 'POST',
      url: '/api/system/vault',
      payload: { vault_path: filePath },
    });
    expect(fileRes.statusCode).toBe(400);
  });

  it('hot-switches vaults across requests, SSE, reminders, and dynamic /assets/* serving with MIME types', async () => {
    const vaultA = makeTempDir('sb-server-switch-a-');
    const vaultB = makeTempDir('sb-server-switch-b-');
    const webDistDir = makeTempDir('sb-server-switch-dist-');
    fs.mkdirSync(path.join(webDistDir, 'assets'), { recursive: true });
    fs.writeFileSync(path.join(webDistDir, 'index.html'), '<!doctype html><html><body>OwnBrain</body></html>');
    fs.writeFileSync(path.join(webDistDir, 'assets', 'bundle.js'), 'export const ok = true;');
    fs.writeFileSync(path.join(webDistDir, 'assets', 'app.css'), 'body { color: #111; }');

    const notifyCalls: ReminderNotificationPayload[] = [];
    const app = await buildServer({
      vaultPath: vaultA,
      port: 0,
      enableToast: true,
      notifier: {
        notify: (payload) => {
          notifyCalls.push(payload);
        },
      },
      watch: false,
      persistVaultConfig: false,
      webDistDir,
    });
    openApps.push(app);

    const address = await app.listen({ host: '127.0.0.1', port: 0 });
    const sse = await SseReader.connect(`${address}/api/events`);

    try {
      // Populate vaultA with a project and an asset
      const projARes = await app.inject({
        method: 'POST',
        url: '/api/projects',
        payload: { title: 'Vault A Project' },
      });
      expect(projARes.statusCode).toBe(201);

      const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
      const assetARes = await app.inject({
        method: 'POST',
        url: '/api/assets',
        payload: {
          filename: 'alpha.png',
          base64: pngBytes.toString('base64'),
          mime_type: 'image/png',
        },
      });
      expect(assetARes.statusCode).toBe(201);
      const savedAssetA = assetARes.json<SavedAsset>();

      const fetchAssetARes = await app.inject({ method: 'GET', url: savedAssetA.url });
      expect(fetchAssetARes.statusCode).toBe(200);
      expect(fetchAssetARes.headers['content-type']).toBe('image/png');

      // Check webDistDir/assets/*.js and .css MIME types & traversal rejection
      const jsRes = await app.inject({ method: 'GET', url: '/assets/bundle.js' });
      expect(jsRes.statusCode).toBe(200);
      expect(jsRes.headers['content-type']).toBe('application/javascript; charset=utf-8');

      const cssRes = await app.inject({ method: 'GET', url: '/assets/app.css' });
      expect(cssRes.statusCode).toBe(200);
      expect(cssRes.headers['content-type']).toBe('text/css; charset=utf-8');

      const badAssetRes = await app.inject({ method: 'GET', url: '/assets/..%2Fpackage.json' });
      expect(badAssetRes.statusCode).toBe(400);

      // Hot switch to vaultB
      const switchRes = await app.inject({
        method: 'POST',
        url: '/api/system/vault',
        payload: { vault_path: vaultB },
      });
      expect(switchRes.statusCode).toBe(200);
      const switchedCfg = switchRes.json<SystemVaultConfig>();
      expect(switchedCfg.vault_path).toBe(path.resolve(vaultB));
      expect(switchedCfg.is_empty).toBe(true);
      expect(app.engine.getSystemInfo().vault_path).toBe(path.resolve(vaultB));

      const switchFrame = await sse.waitFor(
        (frame) =>
          frame.event === 'vault:changed' &&
          frame.data.event === 'switched' &&
          frame.data.entity_type === 'vault',
        1500,
      );
      expect(switchFrame.data.event).toBe('switched');

      // Vault A entities & assets are no longer served; webDist assets still work
      const listProjectsB = await app.inject({ method: 'GET', url: '/api/projects' });
      expect(listProjectsB.statusCode).toBe(200);
      expect(listProjectsB.json<ProjectWithStats[]>()).toEqual([]);

      const oldAssetAfterSwitch = await app.inject({ method: 'GET', url: savedAssetA.url });
      expect(oldAssetAfterSwitch.statusCode).toBe(404);

      const jsAfterSwitch = await app.inject({ method: 'GET', url: '/assets/bundle.js' });
      expect(jsAfterSwitch.statusCode).toBe(200);
      expect(jsAfterSwitch.headers['content-type']).toBe('application/javascript; charset=utf-8');

      // Upload new asset in vaultB and serve dynamically
      const svgPayload = '<svg xmlns="http://www.w3.org/2000/svg"></svg>';
      const assetBRes = await app.inject({
        method: 'POST',
        url: '/api/assets',
        payload: {
          filename: 'beta.svg',
          base64: Buffer.from(svgPayload, 'utf8').toString('base64'),
          mime_type: 'image/svg+xml',
        },
      });
      expect(assetBRes.statusCode).toBe(201);
      const savedAssetB = assetBRes.json<SavedAsset>();

      const fetchAssetBRes = await app.inject({ method: 'GET', url: savedAssetB.url });
      expect(fetchAssetBRes.statusCode).toBe(200);
      expect(fetchAssetBRes.headers['content-type']).toBe('image/svg+xml');
      expect(fetchAssetBRes.body).toBe(svgPayload);

      // Routine & ReminderScheduler resolve switched vaultB
      const routinePutRes = await app.inject({
        method: 'PUT',
        url: '/api/dashboard/routine',
        payload: { content: '08:00 Switched Vault Routine' },
      });
      expect(routinePutRes.statusCode).toBe(200);
      expect(fs.existsSync(path.join(vaultB, 'daily-routine.md'))).toBe(true);
      expect(fs.existsSync(path.join(vaultA, 'daily-routine.md'))).toBe(false);

      const pastIso = new Date(Date.now() - 60_000).toISOString();
      const dueTaskRes = await app.inject({
        method: 'POST',
        url: '/api/tasks',
        payload: {
          title: 'Vault B Reminder Task',
          judul: 'To-do',
          reminder_at: pastIso,
        },
      });
      expect(dueTaskRes.statusCode).toBe(201);

      const fired = await app.reminderScheduler.checkDueReminders();
      expect(fired).toHaveLength(1);
      expect(fired[0]?.title).toBe('Vault B Reminder Task');
      expect(notifyCalls).toHaveLength(1);
    } finally {
      sse.close();
    }
  });
});
