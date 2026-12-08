import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTE_BODY,
  DEFAULT_PROJECT_BODY,
  DEFAULT_SPRINT_BODY,
  DEFAULT_TASK_BODY,
  VaultEngine,
  type VaultChangeEvent,
  parseMarkdownEntity,
  resolveUniqueFilePath,
  sanitizeFilename,
} from '../src/index.js';

const tempDirs: string[] = [];

async function createTestEngine(watch = false): Promise<{ engine: VaultEngine; vaultPath: string }> {
  const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-md-'));
  tempDirs.push(vaultPath);
  const engine = new VaultEngine({ vaultPath, watch });
  await engine.init();
  return { engine, vaultPath };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Markdown parsing, defaults, exact filenames, wikilinks & SQLite rebuild', () => {
  it('applies exact creation defaults and collision-free title filenames', async () => {
    const { engine, vaultPath } = await createTestEngine();
    try {
      const p = await engine.createProject({ title: 'My Cool Project' });
      expect(p.status).toBe('Planning');
      expect(p.body).toBe(DEFAULT_PROJECT_BODY);
      expect(path.basename(p.file_path)).toBe('My Cool Project.md');
      expect(fs.readdirSync(path.join(vaultPath, 'projects'))).toContain('My Cool Project.md');

      const t1 = await engine.createTask({ title: 'Final Task' });
      const t2 = await engine.createTask({ title: 'Final Task' });
      const t3 = await engine.createTask({ title: 'Final Task' });
      expect(t1.judul).toBe('To-do');
      expect(t1.body).toBe(DEFAULT_TASK_BODY);
      expect(path.basename(t1.file_path)).toBe('Final Task.md');
      expect(path.basename(t2.file_path)).toBe('Final Task (2).md');
      expect(path.basename(t3.file_path)).toBe('Final Task (3).md');

      const s = await engine.createSprint({ title: 'Sprint 1' });
      expect(s.sprint_status).toBe('Future');
      expect(s.body).toBe(DEFAULT_SPRINT_BODY);
      expect(path.basename(s.file_path)).toBe('Sprint 1.md');

      const n = await engine.createNote({ title: 'Architecture Note' });
      expect(n.body).toBe(DEFAULT_NOTE_BODY);
      expect(path.basename(n.file_path)).toBe('Architecture Note.md');

      // No leftover .tmp files in vault folders.
      for (const folder of ['projects', 'tasks', 'sprints', 'notes']) {
        const files = fs.readdirSync(path.join(vaultPath, folder));
        expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);
      }
    } finally {
      await engine.close();
    }
  });

  it('sanitizes Windows-illegal characters, trailing dots, long titles, and reserved names', () => {
    expect(sanitizeFilename('My Cool Project')).toBe('My Cool Project');
    expect(sanitizeFilename('  Project: A / B <test>?*|"\\  \x01  ')).toBe('Project A B test');
    expect(sanitizeFilename('Trailing dots...   ')).toBe('Trailing dots');
    expect(sanitizeFilename('...   :::   ')).toBe('Untitled');
    expect(sanitizeFilename('CON')).toBe('CON (item)');
    expect(sanitizeFilename('lpt9')).toBe('lpt9 (item)');
    expect(sanitizeFilename('nul')).toBe('nul (item)');

    const longInput = `${'A'.repeat(99)}.B${'C'.repeat(20)}`;
    const sanitizedLong = sanitizeFilename(longInput);
    expect(sanitizedLong.length).toBeLessThanOrEqual(100);
    expect(sanitizedLong).toBe('A'.repeat(99));

    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-resolve-'));
    tempDirs.push(tempDir);
    const existingLower = path.join(tempDir, 'my project.md');
    fs.writeFileSync(existingLower, 'test', 'utf8');

    const resolvedCase = resolveUniqueFilePath(tempDir, 'My Project', '.md', existingLower);
    expect(path.basename(resolvedCase)).toBe('My Project.md');

    const resolvedNew = resolveUniqueFilePath(tempDir, 'My Project', '.md');
    expect(path.basename(resolvedNew)).toBe('My Project (2).md');
  });

  it('auto-renames .md files on title change across Projects, Tasks, Notes, and Sprints with zero duplicates or watcher echo', async () => {
    const { engine, vaultPath } = await createTestEngine(true);
    const events: VaultChangeEvent[] = [];
    const unsubscribe = engine.onVaultChange((ev) => events.push(ev));

    try {
      // Project: normal rename + case-only rename + collision rename
      const proj = await engine.createProject({ title: 'Untitled Project' });
      const projInitialPath = proj.file_path;
      expect(path.basename(projInitialPath)).toBe('Untitled Project.md');

      const projRenamed = await engine.updateProject(proj.id, { title: 'Alpha Launch' });
      expect(path.basename(projRenamed.file_path)).toBe('Alpha Launch.md');
      expect(fs.existsSync(projInitialPath)).toBe(false);
      expect(fs.existsSync(projRenamed.file_path)).toBe(true);
      expect(engine.listProjects()).toHaveLength(1);

      const projLower = await engine.updateProject(proj.id, { title: 'alpha launch' });
      expect(path.basename(projLower.file_path)).toBe('alpha launch.md');
      expect(fs.readdirSync(path.join(vaultPath, 'projects'))).toEqual(['alpha launch.md']);
      expect(engine.listProjects()).toHaveLength(1);

      const projUpper = await engine.updateProject(proj.id, { title: 'Alpha Launch' });
      expect(path.basename(projUpper.file_path)).toBe('Alpha Launch.md');
      expect(fs.readdirSync(path.join(vaultPath, 'projects'))).toEqual(['Alpha Launch.md']);
      expect(engine.listProjects()).toHaveLength(1);

      // Collision on rename: second project renamed to Alpha Launch gets (2)
      const proj2 = await engine.createProject({ title: 'Beta Project' });
      const proj2Renamed = await engine.updateProject(proj2.id, { title: 'Alpha Launch' });
      expect(path.basename(proj2Renamed.file_path)).toBe('Alpha Launch (2).md');
      expect(fs.readdirSync(path.join(vaultPath, 'projects')).sort()).toEqual([
        'Alpha Launch (2).md',
        'Alpha Launch.md',
      ]);
      expect(engine.listProjects()).toHaveLength(2);

      // No-op status update on collision entity preserves its (2) filename
      const proj2UpdatedStatus = await engine.updateProject(proj2.id, { status: 'In Progress' });
      expect(path.basename(proj2UpdatedStatus.file_path)).toBe('Alpha Launch (2).md');

      // Task rename
      const task = await engine.createTask({ title: 'Draft Spec', project_id: proj.id });
      const taskOldPath = task.file_path;
      const taskRenamed = await engine.updateTask(task.id, { title: 'Finalize Spec' });
      expect(path.basename(taskRenamed.file_path)).toBe('Finalize Spec.md');
      expect(fs.existsSync(taskOldPath)).toBe(false);
      expect(fs.existsSync(taskRenamed.file_path)).toBe(true);
      expect(engine.listTasks()).toHaveLength(1);

      // Note rename
      const note = await engine.createNote({ title: 'Meeting Notes', project_ids: [proj.id] });
      const noteOldPath = note.file_path;
      const noteRenamed = await engine.updateNote(note.id, { title: 'Architecture Decisions' });
      expect(path.basename(noteRenamed.file_path)).toBe('Architecture Decisions.md');
      expect(fs.existsSync(noteOldPath)).toBe(false);
      expect(fs.existsSync(noteRenamed.file_path)).toBe(true);
      expect(engine.listNotes()).toHaveLength(1);

      // Sprint rename
      const sprint = await engine.createSprint({ title: 'Sprint One' });
      const sprintOldPath = sprint.file_path;
      const sprintRenamed = await engine.updateSprint(sprint.id, { title: 'Sprint Alpha' });
      expect(path.basename(sprintRenamed.file_path)).toBe('Sprint Alpha.md');
      expect(fs.existsSync(sprintOldPath)).toBe(false);
      expect(fs.existsSync(sprintRenamed.file_path)).toBe(true);
      expect(engine.listSprints()).toHaveLength(1);

      // Verify internal events carried updated file_path and watcher produced zero external echoes
      const latestProjEvent = [...events]
        .reverse()
        .find((e) => e.source === 'internal' && e.id === proj.id);
      expect(latestProjEvent?.file_path).toBe(projUpper.file_path);

      await new Promise((r) => setTimeout(r, 200));
      expect(events.filter((e) => e.source === 'external')).toEqual([]);
    } finally {
      unsubscribe();
      await engine.close();
    }
  });

  it('preserves explicit null judul and only defaults omitted judul to To-do', async () => {
    const { engine } = await createTestEngine();
    try {
      const blankTask = await engine.createTask({ title: 'Blank Judul', judul: null });
      expect(blankTask.judul).toBeNull();

      const raw = fs.readFileSync(blankTask.file_path, 'utf8');
      const reparsed = parseMarkdownEntity(blankTask.file_path, raw, 'task');
      expect(reparsed.type).toBe('task');
      if (reparsed.type === 'task') {
        expect(reparsed.frontmatter.judul).toBeNull();
      }

      const omittedTask = await engine.createTask({ title: 'Default Judul' });
      expect(omittedTask.judul).toBe('To-do');

      const updatedToNull = await engine.updateTask(omittedTask.id, { judul: null });
      expect(updatedToNull.judul).toBeNull();
    } finally {
      await engine.close();
    }
  });

  it('resolves [[Title]] wikilinks and IDs across project_id, sprint_id, parent_task_id, and project_ids', async () => {
    const { engine, vaultPath } = await createTestEngine();
    try {
      const project = await engine.createProject({ title: 'Alpha Launch', status: 'In Progress' });
      const sprint = await engine.createSprint({ title: 'Sprint Week 1', sprint_status: 'Current' });
      const parentTask = await engine.createTask({ title: 'Parent Deliverable' });

      const linkedViaWiki = await engine.createTask({
        title: 'Child Deliverable',
        project_id: '[[Alpha Launch]]',
        sprint_id: '[[Sprint Week 1]]',
        parent_task_id: '[[Parent Deliverable]]',
      });

      expect(linkedViaWiki.project_id).toBe(project.id);
      expect(linkedViaWiki.project_title).toBe('Alpha Launch');
      expect(linkedViaWiki.project_status).toBe('In Progress');
      expect(linkedViaWiki.sprint_id).toBe(sprint.id);
      expect(linkedViaWiki.sprint_title).toBe('Sprint Week 1');
      expect(linkedViaWiki.parent_task_id).toBe(parentTask.id);
      expect(linkedViaWiki.parent_task_title).toBe('Parent Deliverable');

      // Also test external markdown file with raw [[Title]] wikilink on disk + rebuild.
      const externalNotePath = path.join(vaultPath, 'notes', 'external-wiki-note.md');
      fs.writeFileSync(
        externalNotePath,
        [
          '---',
          'id: not_ext_wiki_1',
          'type: note',
          'title: External Wiki Note',
          'tags:',
          '  - idea',
          'project_ids:',
          '  - "[[Alpha Launch]]"',
          'created_at: "2026-01-01T00:00:00.000Z"',
          'updated_at: "2026-01-01T00:00:00.000Z"',
          '---',
          'Body referencing Alpha Launch.',
          '',
        ].join('\n'),
        'utf8',
      );

      await engine.rebuildIndex();
      const loadedNote = engine.getNote('not_ext_wiki_1');
      expect(loadedNote).not.toBeNull();
      expect(loadedNote?.project_ids).toEqual([project.id]);
      expect(loadedNote?.project_titles).toEqual(['Alpha Launch']);
    } finally {
      await engine.close();
    }
  });

  it('survives deleting .cache/index.db and full rebuild with zero data loss', async () => {
    const { engine, vaultPath } = await createTestEngine();
    const dbPath = path.join(vaultPath, '.cache', 'index.db');

    const proj = await engine.createProject({
      title: 'Rebuild Project',
      status: 'In Progress',
      priority: 'High',
      tags: 'Project',
      start_date: '2026-12-01',
      end_date: '2026-12-31',
      body: 'Project body content',
    });
    const sprint = await engine.createSprint({
      title: 'Sprint R',
      sprint_status: 'Current',
      start_date: '2026-12-01',
      end_date: '2026-12-14',
    });
    const parent = await engine.createTask({
      title: 'Parent Task',
      project_id: proj.id,
      sprint_id: sprint.id,
      judul: 'Done',
      priority: 'Medium',
      due: '2026-12-10',
      tags: ['Freelance'],
      body: 'Parent task notes',
    });
    const child = await engine.createTask({
      title: 'Child Task',
      project_id: proj.id,
      parent_task_id: parent.id,
      judul: null,
      reminder_at: '2026-12-10T09:00:00.000Z',
    });
    const note = await engine.createNote({
      title: 'Design Spec',
      tags: ['idea', 'meeting'],
      project_ids: [proj.id],
      body: '# Heading\n\nDetails here.',
    });

    await engine.close();

    // Delete disposable SQLite DB and WAL/SHM files.
    for (const suffix of ['', '-wal', '-shm']) {
      const target = `${dbPath}${suffix}`;
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    }
    expect(fs.existsSync(dbPath)).toBe(false);

    const rebuilt = new VaultEngine({ vaultPath, watch: false });
    await rebuilt.init();
    try {
      const pAfter = rebuilt.getProject(proj.id);
      expect(pAfter).toMatchObject({
        id: proj.id,
        title: 'Rebuild Project',
        status: 'In Progress',
        priority: 'High',
        tags: 'Project',
        start_date: '2026-12-01',
        end_date: '2026-12-31',
        body: 'Project body content',
        total_tasks: 2,
        completed_tasks: 1,
        completion: 50,
        linked_notes_count: 1,
      });

      const cAfter = rebuilt.getTask(child.id);
      expect(cAfter).toMatchObject({
        id: child.id,
        judul: null,
        parent_task_id: parent.id,
        parent_task_title: 'Parent Task',
        project_id: proj.id,
        project_status: 'In Progress',
        reminder_at: '2026-12-10T09:00:00.000Z',
      });

      const nAfter = rebuilt.getNote(note.id);
      expect(nAfter).toMatchObject({
        id: note.id,
        title: 'Design Spec',
        tags: ['idea', 'meeting'],
        project_ids: [proj.id],
        project_titles: ['Rebuild Project'],
        body: '# Heading\n\nDetails here.',
      });

      const sAfter = rebuilt.getSprint(sprint.id);
      expect(sAfter).toMatchObject({
        id: sprint.id,
        title: 'Sprint R',
        sprint_status: 'Current',
        total_tasks: 1,
        completed_tasks: 1,
        completion: 100,
      });
    } finally {
      await rebuilt.close();
    }
  });
});
