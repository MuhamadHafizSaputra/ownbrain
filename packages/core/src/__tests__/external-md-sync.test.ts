import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VaultEngine } from '../engine.js';
import type { VaultChangeEvent } from '../schema.js';

function formatLocalToday(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function waitForCondition(
  predicate: () => boolean,
  timeoutMs = 3000,
  intervalMs = 30,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  if (!predicate()) {
    throw new Error(`Condition not met within ${timeoutMs}ms`);
  }
}

describe('External Markdown (.md) Sync — TC-01 through TC-19', () => {
  let tmpVault: string;
  let engine: VaultEngine;
  let events: VaultChangeEvent[];

  beforeEach(async () => {
    tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-ext-md-'));
    events = [];
    engine = new VaultEngine({ vaultPath: tmpVault, watch: true });
    await engine.init();
    engine.onVaultChange((ev) => events.push(ev));
  });

  afterEach(async () => {
    await engine.close();
    fs.rmSync(tmpVault, { recursive: true, force: true });
  });

  // ── Group A: Creating New .md Files Externally ──────────────────────────

  it('TC-01: creates a minimal zero-frontmatter project .md file externally', async () => {
    const filePath = path.join(tmpVault, 'projects', 'External Zero FM.md');
    fs.writeFileSync(filePath, '# Notes\n- [ ] Step 1\n', 'utf8');

    await waitForCondition(() =>
      engine.listProjects().some((p) => p.title === 'External Zero FM'),
    );

    const project = engine.listProjects().find((p) => p.title === 'External Zero FM')!;
    expect(project.id).toMatch(/^prj_/);
    expect(project.status).toBe('Planning');
    expect(project.priority).toBeNull();
    expect(project.tags).toBeNull();
    expect(project.body).toContain('- [ ] Step 1');
  });

  it('TC-02: creates a full-frontmatter project .md with unquoted YAML dates', async () => {
    const filePath = path.join(tmpVault, 'projects', 'Launch Q1.md');
    fs.writeFileSync(
      filePath,
      [
        '---',
        'title: Launch Q1',
        'status: In Progress',
        'priority: High',
        'tags: Work',
        'start_date: 2026-01-10',
        'end_date: 2026-03-31',
        '---',
        '',
        '- [x] Scope defined',
        '- [ ] Ship MVP',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() =>
      engine.listProjects().some((p) => p.title === 'Launch Q1'),
    );

    const project = engine.listProjects().find((p) => p.title === 'Launch Q1')!;
    expect(project.status).toBe('In Progress');
    expect(project.priority).toBe('High');
    expect(project.tags).toBe('Work');
    expect(project.start_date).toBe('2026-01-10');
    expect(project.end_date).toBe('2026-03-31');
    expect(project.body).toContain('- [ ] Ship MVP');
  });

  it('TC-03: creates a minimal zero-frontmatter task .md file externally', async () => {
    const filePath = path.join(tmpVault, 'tasks', 'Buy Coffee.md');
    fs.writeFileSync(filePath, 'Pick up medium roast beans.\n', 'utf8');

    await waitForCondition(() =>
      engine.listTasks().some((t) => t.title === 'Buy Coffee'),
    );

    const task = engine.listTasks().find((t) => t.title === 'Buy Coffee')!;
    expect(task.id).toMatch(/^tsk_/);
    expect(task.judul).toBe('To-do');
    expect(task.priority).toBeNull();
    expect(task.due).toBeNull();
    expect(task.tags).toEqual([]);
    expect(engine.searchVault('medium roast').some((r) => r.title === 'Buy Coffee')).toBe(true);
  });

  it('TC-04: creates a full-frontmatter task due today and returns it in today + calendar APIs', async () => {
    const today = formatLocalToday();
    const filePath = path.join(tmpVault, 'tasks', 'Submit Proposal.md');
    fs.writeFileSync(
      filePath,
      [
        '---',
        'title: Submit Proposal',
        'judul: In Progress',
        'priority: High',
        `due: ${today}`,
        'tags:',
        '  - Urgent',
        '  - Thesis',
        '---',
        '',
        'Final check before submission.',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() =>
      engine.listTasks().some((t) => t.title === 'Submit Proposal'),
    );

    const task = engine.listTasks().find((t) => t.title === 'Submit Proposal')!;
    expect(task.judul).toBe('In Progress');
    expect(task.priority).toBe('High');
    expect(task.due).toBe(today);
    expect(task.tags).toEqual(['Urgent', 'Thesis']);
    expect(engine.getTodayTasks().some((t) => t.title === 'Submit Proposal')).toBe(true);
    const cal = engine.getCalendar({ start: today, end: today });
    expect(cal.dated_tasks.some((e) => e.title === 'Submit Proposal')).toBe(true);
  });

  it('TC-05: preserves explicit judul: null and blank judul: "" without defaulting to To-do', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Backlog Null.md'),
      '---\ntitle: Backlog Null\njudul: null\n---\nBacklog item.\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Backlog Blank.md'),
      '---\ntitle: Backlog Blank\njudul: ""\n---\nBlank status item.\n',
      'utf8',
    );

    await waitForCondition(
      () =>
        engine.listTasks().some((t) => t.title === 'Backlog Null') &&
        engine.listTasks().some((t) => t.title === 'Backlog Blank'),
    );

    expect(engine.listTasks().find((t) => t.title === 'Backlog Null')!.judul).toBeNull();
    expect(engine.listTasks().find((t) => t.title === 'Backlog Blank')!.judul).toBeNull();
  });

  it('TC-06: creates minimal and full-frontmatter notes externally', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'notes', 'Meeting Recap.md'),
      'Discussed Q2 roadmap.\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'notes', 'Architecture Spec.md'),
      [
        '---',
        'title: Architecture Spec',
        'tags: [spec, design]',
        '---',
        '',
        '> [!info] Core Design',
        '```ts',
        'export const ok = true;',
        '```',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(
      () =>
        engine.listNotes().some((n) => n.title === 'Meeting Recap') &&
        engine.listNotes().some((n) => n.title === 'Architecture Spec'),
    );

    const spec = engine.listNotes().find((n) => n.title === 'Architecture Spec')!;
    expect(spec.tags).toEqual(['spec', 'design']);
    expect(spec.body).toContain('export const ok = true;');
    expect(engine.searchVault('roadmap').some((r) => r.title === 'Meeting Recap')).toBe(true);
  });

  it('TC-07: creates a sprint .md file externally', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'sprints', 'Sprint Alpha.md'),
      [
        '---',
        'title: Sprint Alpha',
        'sprint_status: Current',
        'start_date: 2026-12-01',
        'end_date: 2026-12-14',
        '---',
        '',
        'Focus on external sync.',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() =>
      engine.listSprints().some((s) => s.title === 'Sprint Alpha'),
    );

    const sprint = engine.listSprints().find((s) => s.title === 'Sprint Alpha')!;
    expect(sprint.sprint_status).toBe('Current');
    expect(sprint.start_date).toBe('2026-12-01');
    expect(sprint.end_date).toBe('2026-12-14');
  });

  // ── Group B: Relations, Wikilinks & Rollup Math ─────────────────────────

  it('TC-08: computes accurate project and sprint rollups for tasks linked by explicit ID', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'projects', 'Rollup Project.md'),
      '---\nid: prj_rollup01\ntitle: Rollup Project\nstatus: In Progress\n---\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'sprints', 'Rollup Sprint.md'),
      '---\nid: spr_rollup01\ntitle: Rollup Sprint\nsprint_status: Current\n---\n',
      'utf8',
    );

    await waitForCondition(
      () =>
        engine.listProjects().some((p) => p.id === 'prj_rollup01') &&
        engine.listSprints().some((s) => s.id === 'spr_rollup01'),
    );

    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Task Done.md'),
      '---\ntitle: Task Done\njudul: Done\nproject_id: prj_rollup01\nsprint_id: spr_rollup01\n---\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Task Todo.md'),
      '---\ntitle: Task Todo\njudul: To-do\nproject_id: prj_rollup01\nsprint_id: spr_rollup01\n---\n',
      'utf8',
    );

    await waitForCondition(() => {
      const p = engine.listProjects().find((x) => x.id === 'prj_rollup01');
      return p !== undefined && p.total_tasks === 2;
    });

    const project = engine.listProjects().find((p) => p.id === 'prj_rollup01')!;
    const sprint = engine.listSprints().find((s) => s.id === 'spr_rollup01')!;
    expect(project.total_tasks).toBe(2);
    expect(project.completed_tasks).toBe(1);
    expect(project.completion).toBe(50);
    expect(sprint.total_tasks).toBe(2);
    expect(sprint.completed_tasks).toBe(1);
    expect(sprint.completion).toBe(50);
  });

  it('TC-09: resolves Obsidian wikilink relations for tasks and notes', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'projects', 'Wiki Project.md'),
      '---\nid: prj_wiki0001\ntitle: Wiki Project\nstatus: In Progress\n---\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'sprints', 'Wiki Sprint.md'),
      '---\nid: spr_wiki0001\ntitle: Wiki Sprint\nsprint_status: Current\n---\n',
      'utf8',
    );

    await waitForCondition(
      () =>
        engine.listProjects().some((p) => p.id === 'prj_wiki0001') &&
        engine.listSprints().some((s) => s.id === 'spr_wiki0001'),
    );

    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Wiki Task.md'),
      [
        '---',
        'title: Wiki Task',
        'judul: Done',
        'project_id: "[[Projects/Wiki Project|Wiki Project]]"',
        'sprint_id: "[[Wiki Sprint]]"',
        '---',
        '',
      ].join('\n'),
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'notes', 'Wiki Note.md'),
      [
        '---',
        'title: Wiki Note',
        'project_ids:',
        '  - "[[Wiki Project]]"',
        '---',
        'Linked via wikilink.',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(
      () =>
        engine.listTasks().some((t) => t.title === 'Wiki Task') &&
        engine.listNotes().some((n) => n.title === 'Wiki Note'),
    );

    const task = engine.listTasks().find((t) => t.title === 'Wiki Task')!;
    const note = engine.listNotes().find((n) => n.title === 'Wiki Note')!;
    const project = engine.listProjects().find((p) => p.id === 'prj_wiki0001')!;
    expect(task.project_id).toBe('prj_wiki0001');
    expect(task.sprint_id).toBe('spr_wiki0001');
    expect(note.project_ids).toEqual(['prj_wiki0001']);
    expect(project.linked_notes_count).toBe(1);
    expect(project.total_tasks).toBe(1);
    expect(project.completed_tasks).toBe(1);
  });

  it('TC-10: resolves subtasks (parent_task_id by ID and wikilink) and computes subtask counts', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Parent Goal.md'),
      '---\nid: tsk_parent01\ntitle: Parent Goal\njudul: In Progress\n---\n',
      'utf8',
    );

    await waitForCondition(() =>
      engine.listTasks().some((t) => t.id === 'tsk_parent01'),
    );

    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Child One.md'),
      '---\ntitle: Child One\njudul: Done\nparent_task_id: tsk_parent01\n---\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Child Two.md'),
      '---\ntitle: Child Two\njudul: To-do\nparent_task_id: "[[Parent Goal]]"\n---\n',
      'utf8',
    );

    await waitForCondition(() => {
      const parent = engine.listTasks().find((t) => t.id === 'tsk_parent01');
      return parent !== undefined && parent.subtasks_count === 2;
    });

    const parent = engine.listTasks().find((t) => t.id === 'tsk_parent01')!;
    const childTwo = engine.listTasks().find((t) => t.title === 'Child Two')!;
    expect(parent.subtasks_count).toBe(2);
    expect(parent.subtasks_done_count).toBe(1);
    expect(childTwo.parent_task_id).toBe('tsk_parent01');
    expect(childTwo.parent_task_title).toBe('Parent Goal');
  });

  it('TC-11: resolves out-of-order wikilink when task is created before its target project', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Early Task.md'),
      '---\ntitle: Early Task\njudul: To-do\nproject_id: "[[Projects/Late Project]]"\n---\n',
      'utf8',
    );

    await waitForCondition(() =>
      engine.listTasks().some((t) => t.title === 'Early Task'),
    );

    fs.writeFileSync(
      path.join(tmpVault, 'projects', 'Late Project.md'),
      '---\nid: prj_late0001\ntitle: Late Project\nstatus: Planning\n---\n',
      'utf8',
    );

    await waitForCondition(() =>
      engine.listProjects().some((p) => p.id === 'prj_late0001'),
    );

    await waitForCondition(() => {
      const t = engine.listTasks().find((x) => x.title === 'Early Task');
      return t?.project_id === 'prj_late0001';
    });

    const project = engine.listProjects().find((p) => p.id === 'prj_late0001')!;
    const task = engine.listTasks().find((t) => t.title === 'Early Task')!;
    expect(task.project_id).toBe('prj_late0001');
    expect(project.total_tasks).toBe(1);
  });

  // ── Group C: External Edits, Renames, Deletions & Round-Trip ────────────

  it('TC-12: live external edit updates task status, body, and recalculates project rollup', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'projects', 'Live Project.md'),
      '---\nid: prj_live0001\ntitle: Live Project\nstatus: In Progress\n---\n',
      'utf8',
    );
    await waitForCondition(() => engine.listProjects().some((p) => p.id === 'prj_live0001'));

    const taskPath = path.join(tmpVault, 'tasks', 'Live Task.md');
    fs.writeFileSync(
      taskPath,
      '---\nid: tsk_live0001\ntitle: Live Task\njudul: To-do\npriority: Low\nproject_id: prj_live0001\n---\nInitial body.\n',
      'utf8',
    );
    await waitForCondition(() => engine.listTasks().some((t) => t.id === 'tsk_live0001'));
    expect(engine.listProjects().find((p) => p.id === 'prj_live0001')!.completion).toBe(0);

    // Edit externally on disk
    fs.writeFileSync(
      taskPath,
      '---\nid: tsk_live0001\ntitle: Live Task\njudul: Done\npriority: High\nproject_id: prj_live0001\n---\nUpdated body externally.\n',
      'utf8',
    );

    await waitForCondition(() => {
      const t = engine.listTasks().find((x) => x.id === 'tsk_live0001');
      return t?.judul === 'Done' && t?.priority === 'High';
    });

    const updatedTask = engine.listTasks().find((t) => t.id === 'tsk_live0001')!;
    const updatedProj = engine.listProjects().find((p) => p.id === 'prj_live0001')!;
    expect(updatedTask.body).toContain('Updated body externally.');
    expect(updatedProj.completed_tasks).toBe(1);
    expect(updatedProj.completion).toBe(100);
    expect(events.some((e) => e.event === 'upsert' && e.id === 'tsk_live0001' && e.source === 'external')).toBe(true);
  });

  it('TC-13: external file rename on disk leaves zero duplicate rows', async () => {
    const oldPath = path.join(tmpVault, 'notes', 'Old Title.md');
    const newPath = path.join(tmpVault, 'notes', 'Renamed Externally.md');
    fs.writeFileSync(oldPath, 'Plain external note content.\n', 'utf8');

    await waitForCondition(() => engine.listNotes().some((n) => n.title === 'Old Title'));

    fs.renameSync(oldPath, newPath);

    await waitForCondition(
      () =>
        engine.listNotes().some((n) => n.title === 'Renamed Externally') &&
        !engine.listNotes().some((n) => n.title === 'Old Title'),
    );

    expect(engine.listNotes().filter((n) => n.body.includes('Plain external note content'))).toHaveLength(1);
  });

  it('TC-14: external file deletion removes item from SQLite, FTS5, and emits delete event', async () => {
    const taskPath = path.join(tmpVault, 'tasks', 'Temp Delete Me.md');
    fs.writeFileSync(taskPath, 'UniqueSearchTokenDeleteMe\n', 'utf8');

    await waitForCondition(() => engine.listTasks().some((t) => t.title === 'Temp Delete Me'));
    expect(engine.searchVault('UniqueSearchTokenDeleteMe')).toHaveLength(1);

    fs.unlinkSync(taskPath);

    await waitForCondition(() => !engine.listTasks().some((t) => t.title === 'Temp Delete Me'));
    expect(engine.searchVault('UniqueSearchTokenDeleteMe')).toHaveLength(0);
    expect(events.some((e) => e.event === 'delete' && e.source === 'external')).toBe(true);
  });

  it('TC-15: round-trip external zero-frontmatter create followed by in-app rename & status update', async () => {
    const extPath = path.join(tmpVault, 'projects', 'Obsidian Draft.md');
    fs.writeFileSync(extPath, 'Draft notes from Obsidian.\n', 'utf8');

    await waitForCondition(() => engine.listProjects().some((p) => p.title === 'Obsidian Draft'));
    const created = engine.listProjects().find((p) => p.title === 'Obsidian Draft')!;

    const updated = await engine.updateProject(created.id, {
      title: 'Promoted Project',
      status: 'In Progress',
    });

    expect(updated.id).toBe(created.id);
    expect(updated.title).toBe('Promoted Project');
    expect(updated.status).toBe('In Progress');
    expect(fs.existsSync(extPath)).toBe(false);
    expect(fs.existsSync(path.join(tmpVault, 'projects', 'Promoted Project.md'))).toBe(true);
    expect(engine.listProjects().filter((p) => p.id === created.id)).toHaveLength(1);
  });

  // ── Group D: Edge Cases, Unicode, Malformed YAML & Rebuild ──────────────

  it('TC-16: handles special characters, punctuation, and emoji filenames externally', async () => {
    fs.writeFileSync(
      path.join(tmpVault, 'projects', '🚀 R&D (2026) — Alpha, Beta.md'),
      'Emoji project body.\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'notes', 'Catatan #1 (Penting).md'),
      'Isi catatan penting.\n',
      'utf8',
    );

    await waitForCondition(
      () =>
        engine.listProjects().some((p) => p.title.includes('R&D')) &&
        engine.listNotes().some((n) => n.title === 'Catatan #1 (Penting)'),
    );

    expect(engine.searchVault('Penting').some((r) => r.title === 'Catatan #1 (Penting)')).toBe(true);
  });

  it('TC-17: survives malformed YAML and invalid enum, then recovers when fixed on disk', async () => {
    const brokenPath = path.join(tmpVault, 'projects', 'Broken.md');
    fs.writeFileSync(brokenPath, '---\ntitle: [unclosed\n---\nOops\n', 'utf8');
    await new Promise((r) => setTimeout(r, 150));

    // Watcher did not crash; write invalid enum next
    fs.writeFileSync(brokenPath, '---\ntitle: Broken\nstatus: NotARealStatus\n---\nStill bad\n', 'utf8');
    await new Promise((r) => setTimeout(r, 150));
    expect(engine.listProjects().some((p) => p.title === 'Broken')).toBe(false);

    // Fix the file on disk
    fs.writeFileSync(brokenPath, '---\ntitle: Broken\nstatus: Planning\n---\nNow valid!\n', 'utf8');

    await waitForCondition(() => engine.listProjects().some((p) => p.title === 'Broken'));
    expect(engine.listProjects().find((p) => p.title === 'Broken')!.body).toContain('Now valid!');
  });

  it('TC-18: ignores .tmp and non-.md files inside entity folders', async () => {
    fs.writeFileSync(path.join(tmpVault, 'tasks', 'draft.md.tmp'), 'Temporary swap file\n', 'utf8');
    fs.writeFileSync(path.join(tmpVault, 'notes', 'readme.txt'), 'Plain text file\n', 'utf8');
    await new Promise((r) => setTimeout(r, 200));

    expect(engine.listTasks()).toHaveLength(0);
    expect(engine.listNotes()).toHaveLength(0);
  });

  it('TC-19: offline .md additions + deleted .cache/index.db rebuilds identically on restart', async () => {
    await engine.close();

    // Delete SQLite cache and write files while engine is offline
    fs.rmSync(path.join(tmpVault, '.cache'), { recursive: true, force: true });
    fs.writeFileSync(
      path.join(tmpVault, 'projects', 'Offline Project.md'),
      '---\nid: prj_offline1\ntitle: Offline Project\nstatus: In Progress\n---\nCreated offline.\n',
      'utf8',
    );
    fs.writeFileSync(
      path.join(tmpVault, 'tasks', 'Offline Task.md'),
      '---\ntitle: Offline Task\njudul: Done\nproject_id: "[[Offline Project]]"\n---\nOfflineBodyToken\n',
      'utf8',
    );

    engine = new VaultEngine({ vaultPath: tmpVault, watch: true });
    await engine.init();
    const proj = engine.listProjects().find((p) => p.id === 'prj_offline1');
    const task = engine.listTasks().find((t) => t.title === 'Offline Task');
    expect(proj).toBeDefined();
    expect(proj!.total_tasks).toBe(1);
    expect(proj!.completed_tasks).toBe(1);
    expect(proj!.completion).toBe(100);
    expect(task).toBeDefined();
    expect(task!.project_id).toBe('prj_offline1');
    expect(engine.searchVault('OfflineBodyToken')).toHaveLength(1);
  });
});
