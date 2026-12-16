import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  VaultEngine,
  VaultIndexer,
  extractBodyWikilinks,
  openSqliteDatabase,
} from '../src/index.js';

const tempDirs: string[] = [];

async function createTestEngine(): Promise<{ engine: VaultEngine; vaultPath: string }> {
  const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-backlinks-'));
  tempDirs.push(vaultPath);
  const engine = new VaultEngine({ vaultPath, watch: false });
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

describe('extractBodyWikilinks', () => {
  it('extracts wikilinks with optional aliases and single-line trimmed context snippets', () => {
    const body = [
      'Review [[Alpha Project]] and [[notes/Design Spec|the spec]] before launch.',
      '\tTabbed line\twith [[Task One]]\tand more text.',
      `${'A'.repeat(90)} [[Long Target Name]] ${'B'.repeat(90)}`,
    ].join('\n');

    const links = extractBodyWikilinks(body);
    expect(links).toHaveLength(4);
    expect(links[0]).toEqual({
      raw: '[[Alpha Project]]',
      target: 'Alpha Project',
      alias: null,
      snippet: 'Review [[Alpha Project]] and [[notes/Design Spec|the spec]] before launch.',
    });
    expect(links[1]).toEqual({
      raw: '[[notes/Design Spec|the spec]]',
      target: 'notes/Design Spec',
      alias: 'the spec',
      snippet: 'Review [[Alpha Project]] and [[notes/Design Spec|the spec]] before launch.',
    });
    expect(links[2]).toEqual({
      raw: '[[Task One]]',
      target: 'Task One',
      alias: null,
      snippet: 'Tabbed line with [[Task One]] and more text.',
    });
    expect(links[3]?.target).toBe('Long Target Name');
    expect(links[3]?.snippet.length).toBeLessThanOrEqual(120);
    expect(links[3]?.snippet).toContain('[[Long Target Name]]');
    expect(links[3]?.snippet.startsWith('...')).toBe(true);
    expect(links[3]?.snippet.endsWith('...')).toBe(true);
    expect(links[3]?.snippet).not.toMatch(/[\r\n\t]/);
  });

  it('ignores fenced code blocks, inline code spans, and image embeds', () => {
    const body = [
      'Here is an embed ![[diagram.png]] and inline `[[Inline Code]]` and ``[[Double Tick ` Link]]``.',
      '',
      '```ts',
      'const x = "[[Inside Backtick Fence]]";',
      '```',
      '',
      '~~~markdown',
      '[[Inside Tilde Fence]]',
      '~~~',
      '',
      '```inline``` still works and links [[Real Link]].',
    ].join('\n');

    const links = extractBodyWikilinks(body);
    expect(links).toHaveLength(1);
    expect(links[0]).toMatchObject({
      raw: '[[Real Link]]',
      target: 'Real Link',
      alias: null,
    });
  });
});

describe('VaultEngine body wikilinks & backlinks', () => {
  it('resolves cross-entity links by title, folder prefix, id, and filename stem, excludes self-links, deduplicates, and sorts by updated_at DESC', async () => {
    const { engine } = await createTestEngine();
    try {
      const project = await engine.createProject({ title: 'Life' });
      const sprint = await engine.createSprint({ title: 'Sprint 42' });
      const noteSameTitle = await engine.createNote({
        title: 'Life',
        body: 'Note titled Life links to [[projects/Life]] and [[Life]] (self-link if note, wait: projects/Life resolves to project).',
      });

      // Self-links on project should be excluded
      await engine.updateProject(project.id, {
        body: 'Self reference [[Life]] and [[projects/Life]] should be excluded.',
      });

      const task1 = await engine.createTask({
        title: 'Task Alpha',
        body: [
          'First mention of [[projects/life]] in task1.',
          'Second mention of [[Life]] in task1 should keep first snippet.',
        ].join('\n'),
      });

      // Wait 2ms so task2 has strictly newer updated_at than task1
      await new Promise((r) => setTimeout(r, 5));

      const task2 = await engine.createTask({
        title: 'Task Beta',
        body: `Link by id [[${project.id}|Life Project]] and sprint [[Sprint 42.md]].`,
      });

      await new Promise((r) => setTimeout(r, 5));

      const noteByStem = await engine.createNote({
        title: 'Daily Log',
        body: `Referencing [[Task Alpha]] and [[${sprint.id}]] and [[${noteSameTitle.id}]].`,
      });

      const projectBacklinks = engine.getBacklinks('project', project.id);
      expect(projectBacklinks.map((b) => `${b.source_type}:${b.source_id}`)).toEqual([
        `task:${task2.id}`,
        `task:${task1.id}`,
        `note:${noteSameTitle.id}`,
      ]);
      // Deduplicated per source keeping first snippet
      const task1Backlink = projectBacklinks.find((b) => b.source_id === task1.id);
      expect(task1Backlink?.snippet).toBe('First mention of [[projects/life]] in task1.');
      expect(task1Backlink?.raw_target).toBe('projects/life');

      const task1Backlinks = engine.getBacklinks('task', task1.id);
      expect(task1Backlinks).toHaveLength(1);
      expect(task1Backlinks[0]).toMatchObject({
        source_type: 'note',
        source_id: noteByStem.id,
        source_title: 'Daily Log',
        raw_target: 'Task Alpha',
      });

      const sprintBacklinks = engine.getBacklinks('sprint', sprint.id);
      expect(sprintBacklinks.map((b) => b.source_id)).toEqual([noteByStem.id, task2.id]);

      // Self-links must never appear
      expect(projectBacklinks.some((b) => b.source_id === project.id)).toBe(false);
    } finally {
      await engine.close();
    }
  });

  it('reconciles out-of-order links, handles rename, rebuild, and cleans up deleted sources and targets', async () => {
    const { engine } = await createTestEngine();
    try {
      // Source created BEFORE target exists
      const note = await engine.createNote({
        title: 'Forward Reference Note',
        body: 'Looking ahead to [[Future Project]] and [[Missing Note]].',
      });

      // Create target afterwards -> should reconcile unresolved entity_links row
      const futureProject = await engine.createProject({ title: 'Future Project' });
      expect(engine.getBacklinks('project', futureProject.id)).toHaveLength(1);
      expect(engine.getBacklinks('project', futureProject.id)[0]?.source_id).toBe(note.id);

      // Renaming target updates/unresolves stale title links consistently with rebuild
      await engine.updateProject(futureProject.id, { title: 'Renamed Project' });
      expect(engine.getBacklinks('project', futureProject.id)).toHaveLength(0);

      // Update note to link to Renamed Project
      await engine.updateNote(note.id, {
        body: 'Now pointing to [[Renamed Project]].',
      });
      expect(engine.getBacklinks('project', futureProject.id)).toHaveLength(1);

      // Delete target -> soft-deleted target has no backlinks, and link becomes unresolved cleanly
      const trashed = await engine.deleteItem('project', futureProject.id);
      expect(engine.getBacklinks('project', futureProject.id)).toHaveLength(0);

      // Restore target -> out-of-order reconciliation resolves the link again!
      await engine.restoreTrashItem(trashed.trash_id);
      expect(engine.getBacklinks('project', futureProject.id)).toHaveLength(1);

      // Delete source -> backlink removed
      await engine.deleteItem('note', note.id);
      expect(engine.getBacklinks('project', futureProject.id)).toHaveLength(0);

      // Create another source and verify rebuildIndex preserves backlinks
      const task = await engine.createTask({
        title: 'Rebuild Checker',
        body: 'Connected to [[Renamed Project]].',
      });
      await engine.rebuildIndex();
      const rebuiltBacklinks = engine.getBacklinks('project', futureProject.id);
      expect(rebuiltBacklinks).toHaveLength(1);
      expect(rebuiltBacklinks[0]?.source_id).toBe(task.id);
    } finally {
      await engine.close();
    }
  });

  it('migrates/backfills entity_links when opening an existing index.db without entity_links', async () => {
    const { engine, vaultPath } = await createTestEngine();
    let projectId = '';
    let noteId = '';
    try {
      const project = await engine.createProject({ title: 'Legacy Target' });
      const note = await engine.createNote({
        title: 'Legacy Source',
        body: 'Points to [[Legacy Target]].',
      });
      projectId = project.id;
      noteId = note.id;
    } finally {
      await engine.close();
    }

    // Simulate an existing index.db missing the entity_links table
    const dbPath = path.join(vaultPath, '.cache', 'index.db');
    const db = openSqliteDatabase(dbPath);
    db.exec('DROP TABLE IF EXISTS entity_links;');
    db.close();

    const reopened = new VaultEngine({ vaultPath, watch: false });
    await reopened.init();
    try {
      const backlinks = reopened.getBacklinks('project', projectId);
      expect(backlinks).toHaveLength(1);
      expect(backlinks[0]?.source_id).toBe(noteId);

      // Also verify deleteByFilePath cleans up entity_links directly
      const indexer = new VaultIndexer(vaultPath);
      indexer.init();
      try {
        const noteItem = reopened.getNote(noteId);
        expect(noteItem).not.toBeNull();
        indexer.deleteByFilePath(noteItem!.file_path);
        expect(indexer.getBacklinks('project', projectId)).toHaveLength(0);
      } finally {
        indexer.close();
      }
    } finally {
      await reopened.close();
    }
  });
});
