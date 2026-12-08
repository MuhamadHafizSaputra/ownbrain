import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type {
  CalendarResponse,
  NoteWithStats,
  ProjectWithStats,
  SavedAsset,
  SearchResult,
  SprintWithStats,
  SystemInfo,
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

  function makeTempDir(prefix = 'sb-server-test-'): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
    cleanupDirs.push(dir);
    return dir;
  }

  afterEach(async () => {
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
    expect(getTagsRes.json<TagConfig>().task.some((t) => t.name === 'Freelance')).toBe(true);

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
});
