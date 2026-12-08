import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import type { EntityType, TrashItem } from './schema.js';
import { atomicWriteFileSync, ENTITY_FOLDERS, resolveUniqueFilePath } from './markdown.js';
import { VaultNotFoundError, VaultValidationError } from './errors.js';

interface TrashSidecar extends TrashItem {
  relative_original_path: string;
}

export class TrashStore {
  readonly vaultPath: string;
  readonly trashDir: string;

  constructor(vaultPath: string) {
    this.vaultPath = path.resolve(vaultPath);
    this.trashDir = path.join(this.vaultPath, '.trash');
  }

  ensureDir(): void {
    fs.mkdirSync(this.trashDir, { recursive: true });
  }

  private metaPathFor(trashId: string): string {
    return path.join(this.trashDir, `${trashId}.meta.json`);
  }

  moveToTrash(params: {
    id: string;
    type: EntityType;
    title: string;
    filePath: string;
  }): TrashItem {
    const absOriginal = path.resolve(params.filePath);
    if (!fs.existsSync(absOriginal)) {
      throw new VaultNotFoundError(`Source file not found: ${absOriginal}`);
    }

    this.ensureDir();

    const trashId = nanoid(10);
    const stem = path.basename(absOriginal, '.md');
    const trashFileName = `${stem}.${trashId}.md`;
    const trashPath = path.join(this.trashDir, trashFileName);
    const relativeOriginalPath = path.relative(this.vaultPath, absOriginal).replace(/\\/g, '/');

    const rawContent = fs.readFileSync(absOriginal, 'utf8');
    atomicWriteFileSync(trashPath, rawContent);

    const sidecar: TrashSidecar = {
      trash_id: trashId,
      id: params.id,
      type: params.type,
      title: params.title,
      original_path: absOriginal,
      relative_original_path: relativeOriginalPath,
      trash_path: trashPath,
      deleted_at: new Date().toISOString(),
    };

    atomicWriteFileSync(this.metaPathFor(trashId), JSON.stringify(sidecar, null, 2) + '\n');
    fs.unlinkSync(absOriginal);

    return {
      trash_id: sidecar.trash_id,
      id: sidecar.id,
      type: sidecar.type,
      title: sidecar.title,
      original_path: sidecar.original_path,
      trash_path: sidecar.trash_path,
      deleted_at: sidecar.deleted_at,
    };
  }

  listTrash(): TrashItem[] {
    if (!fs.existsSync(this.trashDir)) {
      return [];
    }

    const entries = fs.readdirSync(this.trashDir, { withFileTypes: true });
    const items: TrashItem[] = [];

    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith('.meta.json')) {
        continue;
      }
      const metaPath = path.join(this.trashDir, entry.name);
      try {
        const parsed = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as TrashSidecar;
        if (!parsed.trash_id || !parsed.trash_path || !fs.existsSync(parsed.trash_path)) {
          continue;
        }
        items.push({
          trash_id: parsed.trash_id,
          id: parsed.id,
          type: parsed.type,
          title: parsed.title,
          original_path: parsed.original_path,
          trash_path: parsed.trash_path,
          deleted_at: parsed.deleted_at,
        });
      } catch {
        // Ignore corrupt/incomplete sidecar files.
      }
    }

    items.sort((a, b) => b.deleted_at.localeCompare(a.deleted_at));
    return items;
  }

  restoreTrashItem(trashId: string): {
    type: EntityType;
    id: string;
    file_path: string;
    rawContent: string;
  } {
    const metaPath = this.metaPathFor(trashId);
    if (!fs.existsSync(metaPath)) {
      throw new VaultNotFoundError(`Trash item not found: ${trashId}`);
    }

    let sidecar: TrashSidecar;
    try {
      sidecar = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as TrashSidecar;
    } catch (error) {
      throw new VaultValidationError(`Corrupt trash metadata for ${trashId}`, error);
    }

    if (!fs.existsSync(sidecar.trash_path)) {
      throw new VaultNotFoundError(`Trashed markdown file missing for ${trashId}`);
    }

    const preferredTarget = sidecar.relative_original_path
      ? path.resolve(this.vaultPath, sidecar.relative_original_path)
      : path.resolve(sidecar.original_path);

    const targetDir =
      path.dirname(preferredTarget) ||
      path.join(this.vaultPath, ENTITY_FOLDERS[sidecar.type]);

    let restorePath = preferredTarget;
    if (fs.existsSync(restorePath)) {
      const baseTitle = path.basename(preferredTarget, '.md');
      restorePath = resolveUniqueFilePath(targetDir, baseTitle);
    }

    const rawContent = fs.readFileSync(sidecar.trash_path, 'utf8');
    atomicWriteFileSync(restorePath, rawContent);

    fs.unlinkSync(sidecar.trash_path);
    fs.unlinkSync(metaPath);

    return {
      type: sidecar.type,
      id: sidecar.id,
      file_path: restorePath,
      rawContent,
    };
  }

  purgeTrashItem(trashId: string): void {
    const metaPath = this.metaPathFor(trashId);
    if (!fs.existsSync(metaPath)) {
      throw new VaultNotFoundError(`Trash item not found: ${trashId}`);
    }

    let trashFilePath: string | null = null;
    try {
      const sidecar = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as TrashSidecar;
      trashFilePath = sidecar.trash_path;
    } catch {
      // Proceed to remove metadata even if JSON was malformed.
    }

    if (trashFilePath && fs.existsSync(trashFilePath)) {
      fs.unlinkSync(trashFilePath);
    }
    fs.unlinkSync(metaPath);
  }
}
