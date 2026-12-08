import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { VaultEngine, type VaultChangeEvent } from '../src/index.js';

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
});
