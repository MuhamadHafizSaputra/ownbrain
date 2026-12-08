import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VaultEngine } from '../src/index.js';

const tempDirs: string[] = [];

async function createTestEngine(): Promise<{ engine: VaultEngine; vaultPath: string }> {
  const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-rollups-'));
  tempDirs.push(vaultPath);
  const engine = new VaultEngine({ vaultPath, watch: false });
  await engine.init();
  return { engine, vaultPath };
}

afterEach(() => {
  vi.useRealTimers();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Rollups, Isolation, Today Tasks, Sprints, and 5-Minute Threshold', () => {
  it('computes Projects.completion across all edge cases (0 tasks, To-do, Archived, blank)', async () => {
    const { engine } = await createTestEngine();
    try {
      const p0 = await engine.createProject({ title: 'Zero Tasks' });
      expect(engine.getProject(p0.id)?.completion).toBeNull();

      // 1 Done + 1 To-do = 50%
      const p1 = await engine.createProject({ title: 'Done Plus Todo' });
      await engine.createTask({ title: 'T1', project_id: p1.id, judul: 'Done' });
      await engine.createTask({ title: 'T2', project_id: p1.id, judul: 'To-do' });
      expect(engine.getProject(p1.id)?.completion).toBe(50);

      // 1 Done + 1 Archived = 100%
      const p2 = await engine.createProject({ title: 'Done Plus Archived' });
      await engine.createTask({ title: 'T3', project_id: p2.id, judul: 'Done' });
      await engine.createTask({ title: 'T4', project_id: p2.id, judul: 'Archived' });
      expect(engine.getProject(p2.id)?.completion).toBe(100);

      // 1 Done + 1 blank (judul: null) = 50%
      const p3 = await engine.createProject({ title: 'Done Plus Blank' });
      await engine.createTask({ title: 'T5', project_id: p3.id, judul: 'Done' });
      await engine.createTask({ title: 'T6', project_id: p3.id, judul: null });
      const p3Stats = engine.getProject(p3.id);
      expect(p3Stats?.total_tasks).toBe(2);
      expect(p3Stats?.completed_tasks).toBe(1);
      expect(p3Stats?.completion).toBe(50);
    } finally {
      await engine.close();
    }
  });

  it('computes Sprints rollups (excluding null judul from total_tasks) and orders listSprints', async () => {
    const { engine } = await createTestEngine();
    try {
      const sLast = await engine.createSprint({ title: 'S Last', sprint_status: 'Last' });
      const sPast = await engine.createSprint({ title: 'S Past', sprint_status: 'Past' });
      const sFutureLate = await engine.createSprint({
        title: 'S Future Late',
        sprint_status: 'Future',
        start_date: '2026-12-20',
      });
      const sFutureEarly = await engine.createSprint({
        title: 'S Future Early',
        sprint_status: 'Future',
        start_date: '2026-12-10',
      });
      const sNext = await engine.createSprint({ title: 'S Next', sprint_status: 'Next' });
      const sCurrent = await engine.createSprint({ title: 'S Current', sprint_status: 'Current' });

      // 0 tasks -> completion: null
      expect(engine.getSprint(sNext.id)?.completion).toBeNull();
      expect(engine.getSprint(sNext.id)?.total_tasks).toBe(0);

      // 1 Done + 1 To-do + 1 null judul -> total_tasks = 2, completed_tasks = 1, completion = 50%
      await engine.createTask({ title: 'A', sprint_id: sCurrent.id, judul: 'Done' });
      await engine.createTask({ title: 'B', sprint_id: sCurrent.id, judul: 'In Progress' });
      await engine.createTask({ title: 'C', sprint_id: sCurrent.id, judul: null });

      const current = engine.getSprint(sCurrent.id);
      expect(current?.total_tasks).toBe(2);
      expect(current?.completed_tasks).toBe(1);
      expect(current?.completion).toBe(50);

      const ordered = engine.listSprints();
      expect(ordered.map((s) => s.id)).toEqual([
        sCurrent.id,
        sNext.id,
        sFutureEarly.id,
        sFutureLate.id,
        sPast.id,
        sLast.id,
      ]);
    } finally {
      await engine.close();
    }
  });

  it('updates Tasks.project_status live when parent Project.status changes and tracks subtasks', async () => {
    const { engine } = await createTestEngine();
    try {
      const project = await engine.createProject({ title: 'Live Rollup', status: 'Planning' });
      const parent = await engine.createTask({ title: 'Parent', project_id: project.id });
      const child1 = await engine.createTask({ title: 'Sub 1', judul: 'Done' });
      const child2 = await engine.createTask({ title: 'Sub 2', judul: 'To-do' });

      const linked1 = await engine.linkSubtask(parent.id, child1.id);
      await engine.linkSubtask(parent.id, child2.id);
      expect(linked1.parent_task_id).toBe(parent.id);
      expect(linked1.parent_task_title).toBe('Parent');

      expect(engine.getTask(parent.id)?.project_status).toBe('Planning');
      expect(engine.getTask(parent.id)?.subtasks_count).toBe(2);
      expect(engine.getTask(parent.id)?.subtasks_done_count).toBe(1);

      await engine.updateProject(project.id, { status: 'Done' });
      expect(engine.getTask(parent.id)?.project_status).toBe('Done');
    } finally {
      await engine.close();
    }
  });

  it('enforces strict Project A vs Project B isolation', async () => {
    const { engine } = await createTestEngine();
    try {
      const projA = await engine.createProject({
        title: 'Project A',
        status: 'Planning',
        body: 'Original A',
      });
      const projB = await engine.createProject({
        title: 'Project B',
        status: 'Planning',
        priority: 'Low',
        body: 'Original B',
      });

      const taskB = await engine.createTask({
        title: 'Task B1',
        project_id: projB.id,
        judul: 'To-do',
      });
      const taskA = await engine.createTask({
        title: 'Task A1',
        project_id: projA.id,
        judul: 'To-do',
      });

      await engine.updateProject(projA.id, {
        status: 'In Progress',
        priority: 'High',
        body: 'Updated A body',
      });
      await engine.updateTask(taskA.id, { judul: 'Done' });

      expect(engine.getProject(projA.id)?.completion).toBe(100);
      expect(engine.getProject(projB.id)).toMatchObject({
        title: 'Project B',
        status: 'Planning',
        priority: 'Low',
        body: 'Original B',
        completion: 0,
        total_tasks: 1,
      });

      const projBTasks = engine.listTasks({ project_id: projB.id });
      expect(projBTasks.map((t) => t.id)).toEqual([taskB.id]);
      expect(projBTasks[0].judul).toBe('To-do');
      expect(fs.readFileSync(projB.file_path, 'utf8')).toContain('Original B');
    } finally {
      await engine.close();
    }
  });

  it('filters and sorts getTodayTasks strictly To-do -> In Progress -> Done and excludes Archived/null', async () => {
    const { engine } = await createTestEngine();
    try {
      const targetDate = '2026-12-09';
      const done = await engine.createTask({
        title: 'Done Task',
        judul: 'Done',
        due: targetDate,
      });
      const inProgress = await engine.createTask({
        title: 'WIP Task',
        judul: 'In Progress',
        due: `${targetDate}T15:30:00.000Z`,
      });
      const todo = await engine.createTask({
        title: 'Todo Task',
        judul: 'To-do',
        due: targetDate,
      });
      await engine.createTask({
        title: 'Archived Task',
        judul: 'Archived',
        due: targetDate,
      });
      await engine.createTask({
        title: 'Null Judul Task',
        judul: null,
        due: targetDate,
      });
      await engine.createTask({
        title: 'Tomorrow Task',
        judul: 'To-do',
        due: '2026-12-10',
      });

      const today = engine.getTodayTasks(targetDate);
      expect(today.map((t) => t.id)).toEqual([todo.id, inProgress.id, done.id]);
    } finally {
      await engine.close();
    }
  });

  it('evaluates over_5_minutes live at 299s (false) vs 301s (true)', async () => {
    vi.useFakeTimers();
    const baseTime = new Date('2026-12-09T10:00:00.000Z');
    vi.setSystemTime(baseTime);

    const { engine } = await createTestEngine();
    try {
      const task = await engine.createTask({ title: 'Timed Task' });
      const note = await engine.createNote({ title: 'Timed Note' });

      vi.setSystemTime(new Date(baseTime.getTime() + 299_000));
      expect(engine.getTask(task.id)?.over_5_minutes).toBe(false);
      expect(engine.getNote(note.id)?.over_5_minutes).toBe(false);

      vi.setSystemTime(new Date(baseTime.getTime() + 301_000));
      expect(engine.getTask(task.id)?.over_5_minutes).toBe(true);
      expect(engine.getNote(note.id)?.over_5_minutes).toBe(true);
    } finally {
      await engine.close();
    }
  });

  it('supports reminders, calendar queries, and vault search', async () => {
    const { engine } = await createTestEngine();
    try {
      const tDue = await engine.createTask({
        title: 'Send Report',
        due: '2026-12-09',
        reminder_at: '2026-12-09T09:00:00.000Z',
      });
      await engine.createTask({
        title: 'Done With Reminder',
        judul: 'Done',
        reminder_at: '2026-12-09T08:00:00.000Z',
      });
      const tUndated = await engine.createTask({
        title: 'Backlog Idea',
        body: 'Special keyword unicorn',
      });

      const dueReminders = engine.getDueReminders('2026-12-09T09:05:00.000Z');
      expect(dueReminders.map((t) => t.id)).toEqual([tDue.id]);

      const marked = await engine.markReminderSent(tDue.id);
      expect(marked.reminder_sent).toBe(true);
      expect(engine.getDueReminders('2026-12-09T09:05:00.000Z')).toEqual([]);

      const cal = engine.getCalendar({ start: '2026-12-01', end: '2026-12-31' });
      expect(cal.dated_tasks.map((t) => t.id)).toContain(tDue.id);
      expect(cal.undated_tasks.map((t) => t.id)).toContain(tUndated.id);

      const searchHits = engine.searchVault('unicorn');
      expect(searchHits.length).toBe(1);
      expect(searchHits[0].id).toBe(tUndated.id);
    } finally {
      await engine.close();
    }
  });
});
