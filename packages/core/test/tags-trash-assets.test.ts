import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_NOTE_TAGS,
  DEFAULT_PROJECT_TAGS,
  DEFAULT_TASK_TAGS,
  VaultEngine,
} from '../src/index.js';

const tempDirs: string[] = [];

async function createTestEngine(): Promise<{ engine: VaultEngine; vaultPath: string }> {
  const vaultPath = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-core-tta-'));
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

describe('Custom Tags, Soft-Delete Trash, and Asset Uploads', () => {
  it('initializes default tags and persists addTag / removeTag in .second-brain.json', async () => {
    const { engine, vaultPath } = await createTestEngine();
    try {
      const configPath = path.join(vaultPath, '.second-brain.json');
      expect(fs.existsSync(configPath)).toBe(true);

      const initial = engine.getTags();
      expect(initial.project.map((t) => t.name)).toEqual([...DEFAULT_PROJECT_TAGS]);
      expect(initial.task.map((t) => t.name)).toEqual([...DEFAULT_TASK_TAGS]);
      expect(initial.note.map((t) => t.name)).toEqual([...DEFAULT_NOTE_TAGS]);

      const afterAdd = await engine.addTag('task', 'Urgent', '#FF0000');
      expect(afterAdd.task.some((t) => t.name === 'Urgent' && t.color === '#FF0000')).toBe(true);

      const taskWithCustomTag = await engine.createTask({
        title: 'Custom Tagged Task',
        tags: ['Urgent'],
      });
      expect(engine.listTasks({ tag: 'Urgent' }).map((t) => t.id)).toEqual([taskWithCustomTag.id]);

      const afterRemove = await engine.removeTag('task', 'Urgent');
      expect(afterRemove.task.some((t) => t.name === 'Urgent')).toBe(false);

      // Verify persisted on disk
      const persisted = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      expect(persisted.task.some((t: { name: string }) => t.name === 'Urgent')).toBe(false);
    } finally {
      await engine.close();
    }
  });

  it('soft-deletes to .trash/, restores collision-safely, and purges permanently', async () => {
    const { engine, vaultPath } = await createTestEngine();
    try {
      const task = await engine.createTask({
        title: 'Important Task',
        body: 'Important preserved body',
        tags: ['Freelance'],
      });
      const originalPath = task.file_path;

      const trashed = await engine.deleteItem('task', task.id);
      expect(fs.existsSync(originalPath)).toBe(false);
      expect(fs.existsSync(trashed.trash_path)).toBe(true);
      expect(engine.getTask(task.id)).toBeNull();
      expect(engine.listTrash().map((i) => i.trash_id)).toEqual([trashed.trash_id]);

      // Create another task with the same title so restoring tests collision safety.
      const replacement = await engine.createTask({ title: 'Important Task' });
      expect(replacement.file_path).toBe(originalPath);

      const restored = await engine.restoreTrashItem(trashed.trash_id);
      expect(restored.id).toBe(task.id);
      expect(restored.file_path).not.toBe(originalPath);
      expect(path.basename(restored.file_path)).toBe('Important Task (2).md');
      expect(fs.existsSync(restored.file_path)).toBe(true);
      expect(engine.listTrash()).toEqual([]);

      const reloaded = engine.getTask(task.id);
      expect(reloaded?.body).toBe('Important preserved body');
      expect(reloaded?.tags).toEqual(['Freelance']);

      // Soft-delete again and purge permanently.
      const trashedAgain = await engine.deleteItem('task', task.id);
      await engine.purgeTrashItem(trashedAgain.trash_id);
      expect(fs.existsSync(trashedAgain.trash_path)).toBe(false);
      expect(engine.listTrash()).toEqual([]);
      expect(fs.readdirSync(path.join(vaultPath, '.trash'))).toEqual([]);
    } finally {
      await engine.close();
    }
  });

  it('saves binary assets with collision-free filenames and exact link metadata', async () => {
    const { engine, vaultPath } = await createTestEngine();
    try {
      const payload = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
      const first = await engine.saveAsset({
        filename: 'Screenshot 1.PNG',
        data: payload,
        mime_type: 'image/png',
      });
      const second = await engine.saveAsset({
        filename: 'Screenshot 1.PNG',
        data: payload,
        mime_type: 'image/png',
      });

      expect(first).toEqual({
        filename: 'screenshot-1.png',
        relative_path: '../assets/screenshot-1.png',
        markdown_link: '![](../assets/screenshot-1.png)',
        url: '/assets/screenshot-1.png',
        size: payload.byteLength,
      });
      expect(second.filename).toBe('screenshot-1-2.png');
      expect(second.markdown_link).toBe('![](../assets/screenshot-1-2.png)');
      expect(fs.existsSync(path.join(vaultPath, 'assets', first.filename))).toBe(true);
      expect(fs.existsSync(path.join(vaultPath, 'assets', second.filename))).toBe(true);
    } finally {
      await engine.close();
    }
  });
});
