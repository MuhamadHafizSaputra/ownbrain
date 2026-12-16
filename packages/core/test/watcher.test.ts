import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase, VaultEngine, VaultIndexer, type VaultChangeEvent } from '../src/index.js';

const tempDirs: string[] = [];

function waitForEvent(
  events: VaultChangeEvent[],
  predicate: (event: VaultChangeEvent) => boolean,
  timeoutMs = 500,
): Promise<VaultChangeEvent> {
  const existing = events.find(predicate);
  if (existing) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const interval = setInterval(() => {
      const found = events.find(predicate);
      if (found) {
        clearInterval(interval);
        resolve(found);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(interval);
        reject(new Error(`Timed out after ${timeoutMs}ms waiting for VaultChangeEvent`));
      }
    }, 10);
  });
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('Chokidar Watcher & SHA-256 Write Loop Guard', () => {
  it('suppresses internal writes from emitting external events while detecting external create, edit, and unlink within 500ms', async () => {
    const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-watch-'));
    tempDirs.push(vaultPath);

    const engine = new VaultEngine({ vaultPath, watch: true });
    await engine.init();

    const events: VaultChangeEvent[] = [];
    const unsubscribe = engine.onVaultChange((ev) => events.push(ev));

    try {
      // 1. Internal create/update/delete must NOT trigger external events.
      const internalTask = await engine.createTask({ title: 'Internal Write' });
      await engine.updateTask(internalTask.id, { judul: 'In Progress' });
      await new Promise((r) => setTimeout(r, 150));

      const externalFromInternal = events.filter((e) => e.source === 'external');
      expect(externalFromInternal).toEqual([]);

      // 2. External .md creation must index and emit source: 'external' within 500ms.
      const extPath = path.join(vaultPath, 'tasks', 'external-created.md');
      const extMarkdown = [
        '---',
        'id: tsk_ext_watch_1',
        'type: task',
        'title: External Task',
        'judul: To-do',
        'created_at: "2026-12-09T00:00:00.000Z"',
        'updated_at: "2026-12-09T00:00:00.000Z"',
        '---',
        'Initial external body',
        '',
      ].join('\n');
      fs.writeFileSync(extPath, extMarkdown, 'utf8');

      const addEvent = await waitForEvent(
        events,
        (e) => e.source === 'external' && e.event === 'upsert' && e.id === 'tsk_ext_watch_1',
        500,
      );
      expect(addEvent.entity_type).toBe('task');
      expect(engine.getTask('tsk_ext_watch_1')?.title).toBe('External Task');

      // 3. External .md edit must re-index and emit source: 'external' within 500ms.
      events.length = 0;
      const editedMarkdown = extMarkdown.replace('judul: To-do', 'judul: Done');
      fs.writeFileSync(extPath, editedMarkdown, 'utf8');

      await waitForEvent(
        events,
        (e) => e.source === 'external' && e.event === 'upsert' && e.id === 'tsk_ext_watch_1',
        500,
      );
      expect(engine.getTask('tsk_ext_watch_1')?.judul).toBe('Done');

      // 4. External .md deletion must remove from index and emit delete within 500ms.
      events.length = 0;
      fs.unlinkSync(extPath);

      const delEvent = await waitForEvent(
        events,
        (e) => e.source === 'external' && e.event === 'delete' && e.id === 'tsk_ext_watch_1',
        500,
      );
      expect(delEvent.entity_type).toBe('task');
      expect(engine.getTask('tsk_ext_watch_1')).toBeNull();
    } finally {
      unsubscribe();
      await engine.close();
    }
  });

  it('removes old task row when a markdown file changes type from task to note in place', async () => {
    const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-retype-'));
    tempDirs.push(vaultPath);

    const engine = new VaultEngine({ vaultPath, watch: true });
    await engine.init();

    const events: VaultChangeEvent[] = [];
    const unsubscribe = engine.onVaultChange((ev) => events.push(ev));

    try {
      const filePath = path.join(vaultPath, 'tasks', 'retype-in-place.md');
      const taskMarkdown = [
        '---',
        'id: tsk_old',
        'type: task',
        'title: Retype In Place',
        'judul: To-do',
        'created_at: "2026-12-09T00:00:00.000Z"',
        'updated_at: "2026-12-09T00:00:00.000Z"',
        '---',
        'Initially a task',
        '',
      ].join('\n');
      fs.writeFileSync(filePath, taskMarkdown, 'utf8');

      await waitForEvent(
        events,
        (e) => e.source === 'external' && e.event === 'upsert' && e.id === 'tsk_old',
        500,
      );
      expect(engine.getTask('tsk_old')?.title).toBe('Retype In Place');

      events.length = 0;
      const noteMarkdown = [
        '---',
        'id: not_new',
        'type: note',
        'title: Retype In Place',
        'created_at: "2026-12-09T00:00:00.000Z"',
        'updated_at: "2026-12-09T01:00:00.000Z"',
        '---',
        'Converted to a note',
        '',
      ].join('\n');
      fs.writeFileSync(filePath, noteMarkdown, 'utf8');

      await waitForEvent(
        events,
        (e) =>
          e.source === 'external' &&
          e.event === 'upsert' &&
          e.entity_type === 'note' &&
          e.id === 'not_new',
        500,
      );

      expect(engine.getTask('tsk_old')).toBeNull();
      expect(
        engine
          .listTasks()
          .filter((t) => t.id === 'tsk_old' || t.file_path.toLowerCase() === filePath.toLowerCase()),
      ).toHaveLength(0);
      expect(engine.getNote('not_new')?.title).toBe('Retype In Place');
      expect(engine.listNotes().filter((n) => n.id === 'not_new')).toHaveLength(1);
    } finally {
      unsubscribe();
      await engine.close();
    }
  });

  it('deleteAllByFilePath and deleteByFilePath remove cross-table rows including toggled Windows casing', () => {
    const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-del-case-'));
    tempDirs.push(vaultPath);
    fs.mkdirSync(path.join(vaultPath, 'tasks'), { recursive: true });
    fs.mkdirSync(path.join(vaultPath, 'notes'), { recursive: true });

    const indexer = new VaultIndexer(vaultPath);
    indexer.init();

    const toggleAsciiCase = (input: string): string =>
      input.replace(/[a-zA-Z]/g, (ch) =>
        ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase(),
      );

    try {
      const taskPath = path.join(vaultPath, 'tasks', 'Case-Sensitive-Check.md');
      fs.writeFileSync(
        taskPath,
        [
          '---',
          'id: tsk_case_1',
          'type: task',
          'title: Case Check Task',
          'judul: To-do',
          'created_at: "2026-12-09T00:00:00.000Z"',
          'updated_at: "2026-12-09T00:00:00.000Z"',
          '---',
          'Body',
          '',
        ].join('\n'),
        'utf8',
      );
      indexer.upsertFile(taskPath);
      expect(indexer.getTask('tsk_case_1')).not.toBeNull();

      // Seed a cross-table duplicate row pointing to the same file path.
      const dbPath = path.join(vaultPath, '.cache', 'index.db');
      const rawDb = openSqliteDatabase(dbPath);
      try {
        rawDb
          .prepare(
            `INSERT INTO notes (
              id, file_path, title, tags_json, project_ids_json, body, content_hash, created_at, updated_at
            ) VALUES (?, ?, ?, '[]', '[]', '', 'seededhash', '2026-12-09T00:00:00.000Z', '2026-12-09T00:00:00.000Z')`,
          )
          .run('not_seeded_dup', path.resolve(taskPath), 'Seeded Dup Note');
      } finally {
        rawDb.close();
      }
      expect(indexer.getNote('not_seeded_dup')).not.toBeNull();

      const lookupTaskPath =
        process.platform === 'win32' ? toggleAsciiCase(path.resolve(taskPath)) : taskPath;
      const deletedAll = indexer.deleteAllByFilePath(lookupTaskPath);
      expect(deletedAll.map((d) => `${d.type}:${d.id}`).sort()).toEqual([
        'note:not_seeded_dup',
        'task:tsk_case_1',
      ]);
      expect(indexer.getTask('tsk_case_1')).toBeNull();
      expect(indexer.getNote('not_seeded_dup')).toBeNull();

      // Also verify deleteByFilePath removes an entity with toggled Windows casing.
      const notePath = path.join(vaultPath, 'notes', 'Single-Delete-Case.md');
      fs.writeFileSync(
        notePath,
        [
          '---',
          'id: not_case_2',
          'type: note',
          'title: Single Delete Case',
          'created_at: "2026-12-09T00:00:00.000Z"',
          'updated_at: "2026-12-09T00:00:00.000Z"',
          '---',
          'Body',
          '',
        ].join('\n'),
        'utf8',
      );
      indexer.upsertFile(notePath);
      expect(indexer.getNote('not_case_2')).not.toBeNull();

      const lookupNotePath =
        process.platform === 'win32' ? toggleAsciiCase(path.resolve(notePath)) : notePath;
      const deletedOne = indexer.deleteByFilePath(lookupNotePath);
      expect(deletedOne?.id).toBe('not_case_2');
      expect(deletedOne?.type).toBe('note');
      expect(indexer.getNote('not_case_2')).toBeNull();
    } finally {
      indexer.close();
    }
  });

  it('syncFromDisk cleans up offline-deleted files and cross-table ghost rows on startup without altering disk files', async () => {
    const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-sync-'));
    tempDirs.push(vaultPath);

    const engine = new VaultEngine({ vaultPath, watch: false });
    await engine.init();
    const deletedTask = await engine.createTask({ title: 'Offline Deleted Task' });
    const keptNote = await engine.createNote({ title: 'Kept Note', body: 'Keep me intact' });
    const keptNoteRawBefore = fs.readFileSync(keptNote.file_path, 'utf8');
    await engine.close();

    // Offline mutation: delete the task .md file and insert a cross-table ghost row pointing to keptNote's file.
    fs.unlinkSync(deletedTask.file_path);
    const dbPath = path.join(vaultPath, '.cache', 'index.db');
    const rawDb = openSqliteDatabase(dbPath);
    try {
      rawDb
        .prepare(
          `INSERT INTO tasks (
            id, file_path, title, judul, reminder_sent, tags_json, body, content_hash, created_at, updated_at
          ) VALUES (?, ?, ?, 'To-do', 0, '[]', '', 'ghosthash', '2026-12-09T00:00:00.000Z', '2026-12-09T00:00:00.000Z')`,
        )
        .run('tsk_ghost_dup', path.resolve(keptNote.file_path), 'Ghost Cross-Table Task');
    } finally {
      rawDb.close();
    }

    const reopened = new VaultEngine({ vaultPath, watch: false });
    await reopened.init();
    try {
      expect(reopened.getTask(deletedTask.id)).toBeNull();
      expect(reopened.getTask('tsk_ghost_dup')).toBeNull();
      expect(reopened.listTasks()).toHaveLength(0);

      const loadedNote = reopened.getNote(keptNote.id);
      expect(loadedNote?.title).toBe('Kept Note');
      expect(fs.existsSync(deletedTask.file_path)).toBe(false);
      expect(fs.existsSync(keptNote.file_path)).toBe(true);
      expect(fs.readFileSync(keptNote.file_path, 'utf8')).toBe(keptNoteRawBefore);
    } finally {
      await reopened.close();
    }
  });
});
