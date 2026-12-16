import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openSqliteDatabase } from './sqlite.js';

const tempDirs: string[] = [];

function createTempDbPath(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-sqlite-test-'));
  tempDirs.push(dir);
  return path.join(dir, '.cache', 'index.db');
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir && fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('openSqliteDatabase (node:sqlite)', () => {
  it('enables WAL mode and foreign_keys on file-backed database', () => {
    const dbPath = createTempDbPath();
    const db = openSqliteDatabase(dbPath);
    try {
      const mode = db.pragma<string>('journal_mode');
      const fk = db.pragma<number>('foreign_keys');
      expect(String(mode).toLowerCase()).toBe('wal');
      expect(Number(fk)).toBe(1);

      db.exec(`
        CREATE TABLE parents (id TEXT PRIMARY KEY);
        CREATE TABLE children (
          id TEXT PRIMARY KEY,
          parent_id TEXT NOT NULL REFERENCES parents(id) ON DELETE CASCADE
        );
      `);

      db.transaction(() => {
        db.prepare('INSERT INTO parents (id) VALUES (?)').run('p1');
        db.transaction(() => {
          db.prepare('INSERT INTO children (id, parent_id) VALUES (?, ?)').run('c1', 'p1');
        });
      });

      const child = db.prepare<{ id: string; parent_id: string }>('SELECT id, parent_id FROM children WHERE id = ?').get('c1');
      expect(child?.parent_id).toBe('p1');
      expect(() =>
        db.prepare('INSERT INTO children (id, parent_id) VALUES (?, ?)').run('c2', 'missing'),
      ).toThrow();
    } finally {
      db.close();
    }
  });

  it('rolls back failed nested transactions cleanly', () => {
    const db = openSqliteDatabase(':memory:');
    try {
      db.exec('CREATE TABLE items (id TEXT PRIMARY KEY);');
      db.transaction(() => {
        db.prepare('INSERT INTO items (id) VALUES (?)').run('outer');
        expect(() =>
          db.transaction(() => {
            db.prepare('INSERT INTO items (id) VALUES (?)').run('inner');
            throw new Error('boom');
          }),
        ).toThrow('boom');
      });

      const rows = db.prepare<{ id: string }>('SELECT id FROM items').all();
      expect(rows.map((r) => r.id)).toEqual(['outer']);
    } finally {
      db.close();
    }
  });

  it('sets PRAGMA cache_size to -4000 by default and respects cacheSizeKb override', () => {
    const defaultDb = openSqliteDatabase(':memory:');
    try {
      expect(defaultDb.pragma<number>('cache_size')).toBe(-4000);
    } finally {
      defaultDb.close();
    }

    const customDb = openSqliteDatabase(':memory:', { cacheSizeKb: 2048 });
    try {
      expect(customDb.pragma<number>('cache_size')).toBe(-2048);
    } finally {
      customDb.close();
    }
  });
});
