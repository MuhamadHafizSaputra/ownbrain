import fs from 'node:fs';
import path from 'node:path';
import chokidar, { type FSWatcher } from 'chokidar';
import type { EntityType, VaultChangeEvent } from './schema.js';
import type { ReconciledEntityRef, VaultIndexer } from './indexer.js';
import {
  ENTITY_FOLDERS,
  normalizePath,
  type ParsedMarkdownEntity,
  sha256,
} from './markdown.js';

export type ExternalUpsertHook = (
  absPath: string,
  parsed: ParsedMarkdownEntity,
  rawContent: string,
  reconciled: ReconciledEntityRef[],
) => void;

interface SelfWriteEntry {
  hash: string;
  expiresAt: number;
}

const SELF_GUARD_TTL_MS = 5_000;

export class VaultWatcher {
  readonly vaultPath: string;
  private readonly indexer: VaultIndexer;
  private readonly onEvent: (event: VaultChangeEvent) => void;
  private readonly onExternalUpsert?: ExternalUpsertHook;
  private watcher: FSWatcher | null = null;
  private readonly selfWrites = new Map<string, SelfWriteEntry>();
  private readonly selfDeletes = new Map<string, number>();

  constructor(
    vaultPath: string,
    indexer: VaultIndexer,
    onEvent: (event: VaultChangeEvent) => void,
    onExternalUpsert?: ExternalUpsertHook,
  ) {
    this.vaultPath = path.resolve(vaultPath);
    this.indexer = indexer;
    this.onEvent = onEvent;
    this.onExternalUpsert = onExternalUpsert;
  }

  recordSelfWrite(filePath: string, contentHash: string): void {
    this.pruneExpired();
    this.selfWrites.set(normalizePath(filePath), {
      hash: contentHash,
      expiresAt: Date.now() + SELF_GUARD_TTL_MS,
    });
  }

  recordSelfDelete(filePath: string): void {
    this.pruneExpired();
    this.selfDeletes.set(normalizePath(filePath), Date.now() + SELF_GUARD_TTL_MS);
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.selfWrites) {
      if (entry.expiresAt <= now) {
        this.selfWrites.delete(key);
      }
    }
    for (const [key, expiresAt] of this.selfDeletes) {
      if (expiresAt <= now) {
        this.selfDeletes.delete(key);
      }
    }
  }

  private inferEntityType(filePath: string): EntityType | undefined {
    const rel = path.relative(this.vaultPath, filePath).replace(/\\/g, '/').toLowerCase();
    const firstSegment = rel.split('/')[0];
    if (firstSegment === ENTITY_FOLDERS.project) return 'project';
    if (firstSegment === ENTITY_FOLDERS.task) return 'task';
    if (firstSegment === ENTITY_FOLDERS.sprint) return 'sprint';
    if (firstSegment === ENTITY_FOLDERS.note) return 'note';
    return undefined;
  }

  private isWatchedMarkdownFile(filePath: string): boolean {
    const lower = filePath.toLowerCase();
    return lower.endsWith('.md') && !lower.endsWith('.tmp');
  }

  private handleUpsert(filePath: string): void {
    if (!this.isWatchedMarkdownFile(filePath)) {
      return;
    }

    const absPath = path.resolve(filePath);
    let content: string;
    try {
      content = fs.readFileSync(absPath, 'utf8');
    } catch {
      return;
    }

    const diskHash = sha256(content);
    const key = normalizePath(absPath);
    const guard = this.selfWrites.get(key);
    if (guard) {
      if (guard.expiresAt > Date.now() && guard.hash === diskHash) {
        this.selfWrites.delete(key);
        return;
      }
      if (guard.expiresAt <= Date.now()) {
        this.selfWrites.delete(key);
      }
    }

    try {
      const { parsed, reconciled } = this.indexer.upsertFileWithReconciled(
        absPath,
        content,
        this.inferEntityType(absPath),
      );
      if (this.onExternalUpsert) {
        try {
          this.onExternalUpsert(absPath, parsed, content, reconciled);
        } catch {
          // Isolate enrichment failures so external upsert events still emit.
        }
      }
      this.onEvent({
        event: 'upsert',
        entity_type: parsed.type,
        id: parsed.frontmatter.id,
        file_path: absPath,
        source: 'external',
        timestamp: new Date().toISOString(),
      });
    } catch {
      // Ignore transient/invalid external markdown files until valid.
    }
  }

  private handleUnlink(filePath: string): void {
    if (!this.isWatchedMarkdownFile(filePath)) {
      return;
    }

    const absPath = path.resolve(filePath);
    const key = normalizePath(absPath);
    const guardExpiresAt = this.selfDeletes.get(key);
    if (guardExpiresAt !== undefined) {
      this.selfDeletes.delete(key);
      if (guardExpiresAt > Date.now()) {
        return;
      }
    }

    const deletedItems = this.indexer.deleteAllByFilePath(absPath);
    for (const deleted of deletedItems) {
      this.onEvent({
        event: 'delete',
        entity_type: deleted.type,
        id: deleted.id,
        file_path: deleted.file_path,
        source: 'external',
        timestamp: new Date().toISOString(),
      });
    }
  }

  async start(): Promise<void> {
    if (this.watcher) {
      return;
    }

    const watchDirs = (Object.values(ENTITY_FOLDERS) as string[]).map((folder) => {
      const dir = path.join(this.vaultPath, folder);
      fs.mkdirSync(dir, { recursive: true });
      return dir;
    });

    this.watcher = chokidar.watch(watchDirs, {
      ignoreInitial: true,
      persistent: true,
      awaitWriteFinish: {
        stabilityThreshold: 35,
        pollInterval: 10,
      },
      ignored: (filePath: string) => filePath.toLowerCase().endsWith('.tmp'),
    });

    this.watcher.on('add', (filePath) => this.handleUpsert(filePath));
    this.watcher.on('change', (filePath) => this.handleUpsert(filePath));
    this.watcher.on('unlink', (filePath) => this.handleUnlink(filePath));

    await new Promise<void>((resolve, reject) => {
      if (!this.watcher) {
        resolve();
        return;
      }
      const onReady = () => {
        this.watcher?.off('error', onError);
        resolve();
      };
      const onError = (err: unknown) => {
        this.watcher?.off('ready', onReady);
        reject(err);
      };
      this.watcher.once('ready', onReady);
      this.watcher.once('error', onError);
    });
  }

  async close(): Promise<void> {
    if (!this.watcher) {
      return;
    }
    const instance = this.watcher;
    this.watcher = null;
    await instance.close();
    this.selfWrites.clear();
    this.selfDeletes.clear();
  }
}
