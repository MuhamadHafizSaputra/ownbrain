import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type SQLOutputValue, type StatementSync } from 'node:sqlite';

export type { SQLInputValue, SQLOutputValue };

export interface SqliteRunResult {
  changes: number | bigint;
  lastInsertRowid: number | bigint;
}

export interface SqliteStatement<
  TRow extends Record<string, unknown> = Record<string, SQLOutputValue>,
> {
  get(...params: SQLInputValue[]): TRow | undefined;
  all(...params: SQLInputValue[]): TRow[];
  run(...params: SQLInputValue[]): SqliteRunResult;
  iterate(...params: SQLInputValue[]): IterableIterator<TRow>;
}

export interface SqliteDatabase {
  readonly raw: DatabaseSync;
  readonly path: string;
  exec(sql: string): void;
  prepare<TRow extends Record<string, unknown> = Record<string, SQLOutputValue>>(
    sql: string,
  ): SqliteStatement<TRow>;
  pragma<T = unknown>(clause: string): T;
  transaction<T>(fn: () => T): T;
  close(): void;
}

export interface OpenSqliteOptions {
  /** Enable SQLite WAL journal mode for file-backed databases (default: true). */
  wal?: boolean;
  /** Enforce foreign key constraints (default: true). */
  foreignKeys?: boolean;
  /** Busy timeout in milliseconds when concurrent processes access the DB (default: 5000). */
  busyTimeoutMs?: number;
  /** SQLite page cache size in KB (applied via negative PRAGMA cache_size, default: 4000). */
  cacheSizeKb?: number;
}

/**
 * Opens a synchronous SQLite connection using Node.js 24's built-in `node:sqlite`
 * without requiring native C++ compilation toolchains.
 */
export function openSqliteDatabase(
  dbPath: string,
  options: OpenSqliteOptions = {},
): SqliteDatabase {
  const isMemory = dbPath === ':memory:';
  if (!isMemory) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }

  const raw = new DatabaseSync(dbPath);
  const wal = options.wal ?? true;
  const foreignKeys = options.foreignKeys ?? true;
  const busyTimeoutMs = options.busyTimeoutMs ?? 5000;
  const cacheSizeKb = options.cacheSizeKb ?? 4000;

  raw.exec(`PRAGMA busy_timeout = ${Math.max(0, Math.floor(busyTimeoutMs))};`);
  raw.exec(`PRAGMA cache_size = -${Math.max(256, Math.floor(cacheSizeKb))};`);
  if (!isMemory && wal) {
    raw.exec('PRAGMA journal_mode = WAL;');
    raw.exec('PRAGMA synchronous = NORMAL;');
  }
  raw.exec(`PRAGMA foreign_keys = ${foreignKeys ? 'ON' : 'OFF'};`);

  let txDepth = 0;

  const wrapStatement = <TRow extends Record<string, unknown>>(
    stmt: StatementSync,
  ): SqliteStatement<TRow> => ({
    get(...params: SQLInputValue[]): TRow | undefined {
      return stmt.get(...params) as TRow | undefined;
    },
    all(...params: SQLInputValue[]): TRow[] {
      return stmt.all(...params) as TRow[];
    },
    run(...params: SQLInputValue[]): SqliteRunResult {
      return stmt.run(...params);
    },
    iterate(...params: SQLInputValue[]): IterableIterator<TRow> {
      return stmt.iterate(...params) as IterableIterator<TRow>;
    },
  });

  return {
    raw,
    path: dbPath,
    exec(sql: string): void {
      raw.exec(sql);
    },
    prepare<TRow extends Record<string, unknown> = Record<string, SQLOutputValue>>(
      sql: string,
    ): SqliteStatement<TRow> {
      return wrapStatement<TRow>(raw.prepare(sql));
    },
    pragma<T = unknown>(clause: string): T {
      const row = raw.prepare(`PRAGMA ${clause}`).get() as Record<string, unknown> | undefined;
      if (!row) {
        return undefined as T;
      }
      const keys = Object.keys(row);
      if (keys.length === 1) {
        return row[keys[0]] as T;
      }
      return row as T;
    },
    transaction<T>(fn: () => T): T {
      const depth = txDepth;
      txDepth += 1;
      const savepoint = `sb_sp_${depth}`;
      if (depth === 0) {
        raw.exec('BEGIN IMMEDIATE;');
      } else {
        raw.exec(`SAVEPOINT ${savepoint};`);
      }

      try {
        const result = fn();
        if (depth === 0) {
          raw.exec('COMMIT;');
        } else {
          raw.exec(`RELEASE SAVEPOINT ${savepoint};`);
        }
        return result;
      } catch (error) {
        if (depth === 0) {
          raw.exec('ROLLBACK;');
        } else {
          raw.exec(`ROLLBACK TO SAVEPOINT ${savepoint};`);
          raw.exec(`RELEASE SAVEPOINT ${savepoint};`);
        }
        throw error;
      } finally {
        txDepth -= 1;
      }
    },
    close(): void {
      raw.close();
    },
  };
}
