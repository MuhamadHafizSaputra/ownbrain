import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import matter from 'gray-matter';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { VaultEngine } from '../engine.js';
import type { VaultChangeEvent } from '../schema.js';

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

describe('Hybrid ID + Auto-Synced [[Wikilink]] Frontmatter — HYB-01 through HYB-10', () => {
  let tmpVault: string;
  let engine: VaultEngine;
  let events: VaultChangeEvent[];

  beforeEach(async () => {
    tmpVault = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-hybrid-'));
    events = [];
    engine = new VaultEngine({ vaultPath: tmpVault, watch: true });
    await engine.init();
    engine.onVaultChange((ev) => events.push(ev));
  });

  afterEach(async () => {
    await engine.close();
    fs.rmSync(tmpVault, { recursive: true, force: true });
  });

  it('HYB-01: in-app createTask and createNote serialize both *_id and canonical [[folder/stem|title]] wikilinks', async () => {
    const project = await engine.createProject({ title: 'Final Task', status: 'In Progress' });
    const sprint = await engine.createSprint({ title: 'Sprint 1', sprint_status: 'Current' });
    const parentTask = await engine.createTask({
      title: 'Parent Milestone',
      judul: 'In Progress',
      project_id: project.id,
      sprint_id: sprint.id,
    });
    const childTask = await engine.createTask({
      title: 'First Chapter',
      judul: 'To-do',
      project_id: project.id,
      sprint_id: sprint.id,
      parent_task_id: parentTask.id,
    });
    const note = await engine.createNote({
      title: 'Literature Review',
      project_ids: [project.id],
      body: 'Summary of references.',
    });

    const childRaw = fs.readFileSync(childTask.file_path, 'utf8');
    const childParsed = matter(childRaw);
    expect(childParsed.data.project_id).toBe(project.id);
    expect(childParsed.data.project).toBe('[[projects/Final Task|Final Task]]');
    expect(childParsed.data.sprint_id).toBe(sprint.id);
    expect(childParsed.data.sprint).toBe('[[sprints/Sprint 1|Sprint 1]]');
    expect(childParsed.data.parent_task_id).toBe(parentTask.id);
    expect(childParsed.data.parent_task).toBe('[[tasks/Parent Milestone|Parent Milestone]]');
    // Quoted YAML wikilinks
    expect(childRaw).toContain("'[[projects/Final Task|Final Task]]'");
    expect(childRaw).toContain("'[[sprints/Sprint 1|Sprint 1]]'");
    expect(childRaw).toContain("'[[tasks/Parent Milestone|Parent Milestone]]'");

    const noteRaw = fs.readFileSync(note.file_path, 'utf8');
    const noteParsed = matter(noteRaw);
    expect(noteParsed.data.project_ids).toEqual([project.id]);
    expect(noteParsed.data.projects).toEqual(['[[projects/Final Task|Final Task]]']);
    expect(noteRaw).toContain("'[[projects/Final Task|Final Task]]'");
  });

  it('HYB-02: zero-lookup AI task with only project wikilink resolves project_id, updates rollup, enriches disk .md with 0 echo loops', async () => {
    const project = await engine.createProject({ title: 'Final Task', status: 'In Progress' });
    const taskPath = path.join(tmpVault, 'tasks', 'AI Written Task.md');
    const expectedBody = '## Notes\n\n- [ ] Draft section 1\n- [x] Collect references\n';

    fs.writeFileSync(
      taskPath,
      [
        '---',
        'title: AI Written Task',
        'judul: Done',
        'priority: High',
        'project: "[[Final Task]]"',
        '---',
        '',
        expectedBody,
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() => {
      const raw = fs.readFileSync(taskPath, 'utf8');
      const parsed = matter(raw);
      return (
        typeof parsed.data.id === 'string' &&
        parsed.data.id.startsWith('tsk_') &&
        parsed.data.project_id === project.id &&
        parsed.data.project === '[[projects/Final Task|Final Task]]'
      );
    }, 1500);

    const task = engine.listTasks().find((t) => t.title === 'AI Written Task')!;
    expect(task.project_id).toBe(project.id);
    expect(task.project).toBe('[[projects/Final Task|Final Task]]');

    const proj = engine.listProjects().find((p) => p.id === project.id)!;
    expect(proj.total_tasks).toBe(1);
    expect(proj.completed_tasks).toBe(1);
    expect(proj.completion).toBe(100);

    const diskParsed = matter(fs.readFileSync(taskPath, 'utf8'));
    expect(diskParsed.content.trim()).toBe(expectedBody.trim());

    // Wait briefly to confirm zero echo loops from self-enrichment
    const eventsBefore = events.filter((e) => e.id === task.id).length;
    await new Promise((r) => setTimeout(r, 350));
    const eventsAfter = events.filter((e) => e.id === task.id).length;
    expect(eventsAfter).toBe(eventsBefore);
  });

  it('HYB-03: zero-lookup AI note with projects wikilink resolves project_ids, links in note_projects, and enriches disk .md', async () => {
    const project = await engine.createProject({ title: 'Final Task', status: 'In Progress' });
    const notePath = path.join(tmpVault, 'notes', 'AI Research Note.md');
    const singleStrNotePath = path.join(tmpVault, 'notes', 'AI Single String Note.md');

    fs.writeFileSync(
      notePath,
      [
        '---',
        'title: AI Research Note',
        'projects:',
        '  - "[[Final Task]]"',
        '---',
        '',
        'Key findings from paper A.',
        '',
      ].join('\n'),
      'utf8',
    );

    // Also test single-string coercion
    fs.writeFileSync(
      singleStrNotePath,
      [
        '---',
        'title: AI Single String Note',
        'projects: "[[Final Task]]"',
        '---',
        '',
        'Single string projects field.',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() => {
      const p1 = matter(fs.readFileSync(notePath, 'utf8')).data;
      const p2 = matter(fs.readFileSync(singleStrNotePath, 'utf8')).data;
      return (
        Array.isArray(p1.project_ids) &&
        p1.project_ids.includes(project.id) &&
        Array.isArray(p2.project_ids) &&
        p2.project_ids.includes(project.id)
      );
    }, 2000);

    const linkedNotes = engine.listNotes({ project_id: project.id });
    expect(linkedNotes.map((n) => n.title).sort()).toEqual([
      'AI Research Note',
      'AI Single String Note',
    ]);

    const updatedProj = engine.listProjects().find((p) => p.id === project.id)!;
    expect(updatedProj.linked_notes_count).toBe(2);

    const diskNote = matter(fs.readFileSync(notePath, 'utf8'));
    expect(diskNote.data.id).toMatch(/^not_/);
    expect(diskNote.data.project_ids).toEqual([project.id]);
    expect(diskNote.data.projects).toEqual(['[[projects/Final Task|Final Task]]']);
  });

  it('HYB-04: zero-lookup AI sprint and parent_task wikilinks resolve IDs, update rollups/subtasks_count, and enrich disk .md', async () => {
    const sprint = await engine.createSprint({ title: 'Sprint Alpha', sprint_status: 'Current' });
    const parent = await engine.createTask({
      title: 'Epic Parent',
      judul: 'In Progress',
      sprint_id: sprint.id,
    });

    const subPath = path.join(tmpVault, 'tasks', 'AI Subtask.md');
    fs.writeFileSync(
      subPath,
      [
        '---',
        'title: AI Subtask',
        'judul: Done',
        'sprint: "[[Sprint Alpha]]"',
        'parent_task: "[[Epic Parent]]"',
        '---',
        '',
        'Subtask details.',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() => {
      const parsed = matter(fs.readFileSync(subPath, 'utf8')).data;
      return parsed.sprint_id === sprint.id && parsed.parent_task_id === parent.id;
    }, 2000);

    const sub = engine.listTasks().find((t) => t.title === 'AI Subtask')!;
    expect(sub.sprint_id).toBe(sprint.id);
    expect(sub.parent_task_id).toBe(parent.id);

    const updatedParent = engine.listTasks().find((t) => t.id === parent.id)!;
    expect(updatedParent.subtasks_count).toBe(1);
    expect(updatedParent.subtasks_done_count).toBe(1);

    const updatedSprint = engine.listSprints().find((s) => s.id === sprint.id)!;
    expect(updatedSprint.total_tasks).toBe(2);
    expect(updatedSprint.completed_tasks).toBe(1);
    expect(updatedSprint.completion).toBe(50);

    const diskSub = matter(fs.readFileSync(subPath, 'utf8')).data;
    expect(diskSub.sprint).toBe('[[sprints/Sprint Alpha|Sprint Alpha]]');
    expect(diskSub.parent_task).toBe('[[tasks/Epic Parent|Epic Parent]]');
  });

  it('HYB-05: out-of-order AI write (Task before Project) resolves project_id and enriches Task .md once Project arrives', async () => {
    const taskPath = path.join(tmpVault, 'tasks', 'Early Hybrid Task.md');
    fs.writeFileSync(
      taskPath,
      [
        '---',
        'title: Early Hybrid Task',
        'judul: To-do',
        'project: "[[Delayed Project]]"',
        '---',
        '',
        'Created before its project existed.',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() =>
      engine.listTasks().some((t) => t.title === 'Early Hybrid Task'),
    );

    const projPath = path.join(tmpVault, 'projects', 'Delayed Project.md');
    fs.writeFileSync(
      projPath,
      [
        '---',
        'id: prj_delayed01',
        'title: Delayed Project',
        'status: Planning',
        '---',
        '',
        'Project arrived later.',
        '',
      ].join('\n'),
      'utf8',
    );

    await waitForCondition(() => {
      const task = engine.listTasks().find((t) => t.title === 'Early Hybrid Task');
      const disk = matter(fs.readFileSync(taskPath, 'utf8')).data;
      return (
        task?.project_id === 'prj_delayed01' &&
        disk.project_id === 'prj_delayed01' &&
        disk.project === '[[projects/Delayed Project|Delayed Project]]'
      );
    }, 2500);

    const project = engine.listProjects().find((p) => p.id === 'prj_delayed01')!;
    expect(project.total_tasks).toBe(1);
  });

  it('HYB-06: in-app Project rename updates linked tasks project: and notes projects: on disk with intact project_id and 0 loops', async () => {
    const project = await engine.createProject({ title: 'Final Task', status: 'In Progress' });
    const task = await engine.createTask({
      title: 'Chapter Draft',
      judul: 'To-do',
      project_id: project.id,
    });
    const note = await engine.createNote({
      title: 'Thesis Outline',
      project_ids: [project.id],
      body: 'Outline body.',
    });

    await engine.updateProject(project.id, { title: 'Final Thesis' });

    expect(fs.existsSync(path.join(tmpVault, 'projects', 'Final Task.md'))).toBe(false);
    expect(fs.existsSync(path.join(tmpVault, 'projects', 'Final Thesis.md'))).toBe(true);

    const taskDisk = matter(fs.readFileSync(task.file_path, 'utf8')).data;
    expect(taskDisk.project_id).toBe(project.id);
    expect(taskDisk.project).toBe('[[projects/Final Thesis|Final Thesis]]');

    const noteDisk = matter(fs.readFileSync(note.file_path, 'utf8')).data;
    expect(noteDisk.project_ids).toEqual([project.id]);
    expect(noteDisk.projects).toEqual(['[[projects/Final Thesis|Final Thesis]]']);

    const countBefore = events.length;
    await new Promise((r) => setTimeout(r, 350));
    expect(events.length).toBe(countBefore);
  });

  it('HYB-07: in-app Sprint and Parent Task rename auto-updates linked tasks sprint: and subtasks parent_task: on disk', async () => {
    const sprint = await engine.createSprint({ title: 'Sprint Old', sprint_status: 'Current' });
    const parent = await engine.createTask({
      title: 'Parent Old',
      judul: 'In Progress',
      sprint_id: sprint.id,
    });
    const child = await engine.createTask({
      title: 'Child Item',
      judul: 'To-do',
      sprint_id: sprint.id,
      parent_task_id: parent.id,
    });

    await engine.updateSprint(sprint.id, { title: 'Sprint New' });
    await engine.updateTask(parent.id, { title: 'Parent New' });

    const childDisk = matter(fs.readFileSync(child.file_path, 'utf8')).data;
    expect(childDisk.sprint_id).toBe(sprint.id);
    expect(childDisk.sprint).toBe('[[sprints/Sprint New|Sprint New]]');
    expect(childDisk.parent_task_id).toBe(parent.id);
    expect(childDisk.parent_task).toBe('[[tasks/Parent New|Parent New]]');
  });

  it('HYB-08: external Obsidian wikilink edit takes precedence over stale project_id and syncs project_id on disk', async () => {
    const projA = await engine.createProject({ title: 'Project A', status: 'In Progress' });
    const projB = await engine.createProject({ title: 'Project B', status: 'In Progress' });
    const task = await engine.createTask({
      title: 'Reassignable Task',
      judul: 'To-do',
      project_id: projA.id,
    });

    const taskAbs = task.file_path;
    const original = fs.readFileSync(taskAbs, 'utf8');
    // Simulate user editing only the Obsidian wikilink while leaving stale project_id: projA.id
    const edited = original.replace(
      "'[[projects/Project A|Project A]]'",
      '"[[Project B]]"',
    );
    expect(edited).toContain(`project_id: ${projA.id}`);
    fs.writeFileSync(taskAbs, edited, 'utf8');

    await waitForCondition(() => {
      const t = engine.listTasks().find((x) => x.id === task.id);
      const disk = matter(fs.readFileSync(taskAbs, 'utf8')).data;
      return (
        t?.project_id === projB.id &&
        disk.project_id === projB.id &&
        disk.project === '[[projects/Project B|Project B]]'
      );
    }, 2500);

    expect(engine.listProjects().find((p) => p.id === projA.id)!.total_tasks).toBe(0);
    expect(engine.listProjects().find((p) => p.id === projB.id)!.total_tasks).toBe(1);
  });

  it('HYB-09: legacy files with only project_id index cleanly and syncAllHybridLinks() is idempotent while preserving timestamps & body', async () => {
    await engine.close();

    fs.writeFileSync(
      path.join(tmpVault, 'projects', 'Legacy Proj.md'),
      [
        '---',
        'id: prj_legacy01',
        'type: project',
        'title: Legacy Proj',
        'status: In Progress',
        'created_at: "2026-01-01T00:00:00.000Z"',
        'updated_at: "2026-01-02T00:00:00.000Z"',
        '---',
        'Legacy project body.',
        '',
      ].join('\n'),
      'utf8',
    );
    const legacyTaskPath = path.join(tmpVault, 'tasks', 'Legacy Task.md');
    fs.writeFileSync(
      legacyTaskPath,
      [
        '---',
        'id: tsk_legacy01',
        'type: task',
        'title: Legacy Task',
        'judul: To-do',
        'project_id: prj_legacy01',
        'created_at: "2026-01-05T08:00:00.000Z"',
        'updated_at: "2026-01-06T09:30:00.000Z"',
        '---',
        'Legacy task body stays intact.',
        '',
      ].join('\n'),
      'utf8',
    );
    const legacyNotePath = path.join(tmpVault, 'notes', 'Legacy Note.md');
    fs.writeFileSync(
      legacyNotePath,
      [
        '---',
        'id: not_legacy01',
        'type: note',
        'title: Legacy Note',
        'project_ids:',
        '  - prj_legacy01',
        'created_at: "2026-01-07T10:00:00.000Z"',
        'updated_at: "2026-01-08T11:00:00.000Z"',
        '---',
        'Legacy note body stays intact.',
        '',
      ].join('\n'),
      'utf8',
    );

    engine = new VaultEngine({ vaultPath: tmpVault, watch: false });
    await engine.init();

    expect(engine.listTasks().find((t) => t.id === 'tsk_legacy01')?.project_id).toBe('prj_legacy01');
    expect(engine.listNotes().find((n) => n.id === 'not_legacy01')?.project_ids).toEqual(['prj_legacy01']);

    const run1 = await engine.syncAllHybridLinks();
    expect(run1.updated).toBe(2);

    const taskAfter = matter(fs.readFileSync(legacyTaskPath, 'utf8'));
    expect(taskAfter.data.project).toBe('[[projects/Legacy Proj|Legacy Proj]]');
    expect(taskAfter.data.created_at).toBe('2026-01-05T08:00:00.000Z');
    expect(taskAfter.data.updated_at).toBe('2026-01-06T09:30:00.000Z');
    expect(taskAfter.content.trim()).toBe('Legacy task body stays intact.');

    const noteAfter = matter(fs.readFileSync(legacyNotePath, 'utf8'));
    expect(noteAfter.data.projects).toEqual(['[[projects/Legacy Proj|Legacy Proj]]']);
    expect(noteAfter.data.created_at).toBe('2026-01-07T10:00:00.000Z');
    expect(noteAfter.data.updated_at).toBe('2026-01-08T11:00:00.000Z');
    expect(noteAfter.content.trim()).toBe('Legacy note body stays intact.');

    const run2 = await engine.syncAllHybridLinks();
    expect(run2.updated).toBe(0);
    expect(run2.skipped).toBeGreaterThanOrEqual(2);
  });

  it('HYB-10: YAML and body integrity preserve callouts, Markdown tables, and /assets/*.png links byte-for-byte', async () => {
    const project = await engine.createProject({ title: 'Design, Spec & Docs', status: 'In Progress' });
    const richBody = [
      '> [!important] Architecture Callout',
      '> Keep wikilinks quoted in YAML.',
      '',
      '| Column A | Column B | Status |',
      '| --- | --- | --- |',
      '| Hybrid IDs | `[[wikilink]]` | Ready |',
      '',
      '![Diagram](/assets/architecture-diagram.png)',
    ].join('\n');

    const note = await engine.createNote({
      title: 'Rich Integrity Note',
      project_ids: [project.id],
      body: richBody,
    });

    const absPath = note.file_path;
    const raw = fs.readFileSync(absPath, 'utf8');
    const parsed = matter(raw);

    expect(parsed.data.project_ids).toEqual([project.id]);
    expect(parsed.data.projects).toEqual(['[[projects/Design, Spec & Docs|Design, Spec & Docs]]']);
    expect(parsed.content.trim()).toBe(richBody);

    // Rename project -> verify rewrite keeps richBody byte-for-byte intact
    await engine.updateProject(project.id, { title: 'Design & Architecture' });
    const afterRename = matter(fs.readFileSync(absPath, 'utf8'));
    expect(afterRename.data.projects).toEqual([
      '[[projects/Design & Architecture|Design & Architecture]]',
    ]);
    expect(afterRename.content.trim()).toBe(richBody);
  });
});
