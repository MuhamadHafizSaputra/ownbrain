import fs from 'node:fs';
import path from 'node:path';
import { nanoid } from 'nanoid';
import {
  type CalendarQuery,
  type CalendarResponse,
  type CreateNoteInput,
  CreateNoteInputSchema,
  type CreateProjectInput,
  CreateProjectInputSchema,
  type CreateSprintInput,
  CreateSprintInputSchema,
  type CreateTaskInput,
  CreateTaskInputSchema,
  type EntityType,
  type IVaultEngine,
  type NoteFilter,
  type NoteFrontmatter,
  type NoteWithStats,
  type ProjectFilter,
  type ProjectFrontmatter,
  type ProjectWithStats,
  type SaveAssetInput,
  type SavedAsset,
  type SearchResult,
  type SprintFilter,
  type SprintFrontmatter,
  type SprintWithStats,
  type SystemInfo,
  type TagConfig,
  type TagEntityScope,
  type TaskFilter,
  type TaskFrontmatter,
  type TaskWithStats,
  type TrashItem,
  type UpdateNoteInput,
  UpdateNoteInputSchema,
  type UpdateProjectInput,
  UpdateProjectInputSchema,
  type UpdateSprintInput,
  UpdateSprintInputSchema,
  type UpdateTaskInput,
  UpdateTaskInputSchema,
  type VaultChangeEvent,
} from './schema.js';
import { VaultNotFoundError, VaultValidationError } from './errors.js';
import {
  atomicWriteFileSync,
  defaultBodyForType,
  ENTITY_FOLDERS,
  type EntityFrontmatter,
  generateEntityId,
  normalizePath,
  resolveUniqueFilePath,
  safeRenameSync,
  safeUnlinkSync,
  serializeMarkdownEntity,
  sha256,
  slugify,
} from './markdown.js';
import { VaultIndexer } from './indexer.js';
import { TagStore } from './tags.js';
import { TrashStore } from './trash.js';
import { VaultWatcher } from './watcher.js';

export interface VaultEngineOptions {
  vaultPath: string;
  port?: number;
  watch?: boolean;
}

function nextUpdatedAt(previousUpdatedAt?: string): string {
  const nowMs = Date.now();
  if (previousUpdatedAt) {
    const prevMs = Date.parse(previousUpdatedAt);
    if (Number.isFinite(prevMs) && nowMs <= prevMs) {
      return new Date(prevMs + 1).toISOString();
    }
  }
  return new Date(nowMs).toISOString();
}

export class VaultEngine implements IVaultEngine {
  readonly vaultPath: string;
  readonly port: number;
  readonly watchEnabled: boolean;

  private readonly indexer: VaultIndexer;
  private readonly tagStore: TagStore;
  private readonly trashStore: TrashStore;
  private readonly watcher: VaultWatcher | null;
  private readonly listeners = new Set<(event: VaultChangeEvent) => void>();
  private initialized = false;

  constructor(options: VaultEngineOptions);
  constructor(vaultPath: string, options?: Omit<VaultEngineOptions, 'vaultPath'>);
  constructor(
    vaultPathOrOptions: string | VaultEngineOptions,
    options?: Omit<VaultEngineOptions, 'vaultPath'>,
  ) {
    const resolvedOptions: VaultEngineOptions =
      typeof vaultPathOrOptions === 'string'
        ? { vaultPath: vaultPathOrOptions, ...options }
        : vaultPathOrOptions;

    if (!resolvedOptions.vaultPath || !resolvedOptions.vaultPath.trim()) {
      throw new VaultValidationError('vaultPath is required');
    }

    this.vaultPath = path.resolve(resolvedOptions.vaultPath);
    this.port = resolvedOptions.port ?? 4747;
    this.watchEnabled = resolvedOptions.watch ?? true;

    this.indexer = new VaultIndexer(this.vaultPath);
    this.tagStore = new TagStore(this.vaultPath);
    this.trashStore = new TrashStore(this.vaultPath);
    this.watcher = this.watchEnabled
      ? new VaultWatcher(this.vaultPath, this.indexer, (event) => this.emitChange(event))
      : null;
  }

  private ensureVaultDirectories(): void {
    fs.mkdirSync(this.vaultPath, { recursive: true });
    for (const folder of Object.values(ENTITY_FOLDERS)) {
      fs.mkdirSync(path.join(this.vaultPath, folder), { recursive: true });
    }
    fs.mkdirSync(path.join(this.vaultPath, 'assets'), { recursive: true });
    fs.mkdirSync(path.join(this.vaultPath, '.trash'), { recursive: true });
    fs.mkdirSync(path.join(this.vaultPath, '.cache'), { recursive: true });
  }

  private emitChange(event: VaultChangeEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Isolate listener failures so vault operations remain reliable.
      }
    }
  }

  private writeEntityFile(filePath: string, frontmatter: EntityFrontmatter, body: string): void {
    const content = serializeMarkdownEntity(frontmatter, body);
    const hash = sha256(content);
    this.watcher?.recordSelfWrite(filePath, hash);
    atomicWriteFileSync(filePath, content);
    this.indexer.upsertFile(filePath, content, frontmatter.type);
  }

  /**
   * Writes an updated entity file and renames it on disk if its title-derived filename changed.
   */
  private writeOrRenameEntityFile(
    existingFilePath: string,
    folder: string,
    frontmatter: EntityFrontmatter,
    body: string,
  ): string {
    const absExisting = path.resolve(existingFilePath);
    const targetDir = path.join(this.vaultPath, folder);
    const targetPath = path.resolve(
      resolveUniqueFilePath(targetDir, frontmatter.title, '.md', absExisting),
    );

    if (targetPath === absExisting) {
      this.writeEntityFile(absExisting, frontmatter, body);
      return absExisting;
    }

    const content = serializeMarkdownEntity(frontmatter, body);
    const hash = sha256(content);

    if (normalizePath(targetPath) === normalizePath(absExisting)) {
      // Case-only rename on case-insensitive filesystems (e.g. Windows NTFS)
      // must pass through a temporary path so the directory entry casing updates.
      if (fs.existsSync(absExisting)) {
        const tempPath = `${absExisting}.${nanoid(8)}.tmp`;
        this.watcher?.recordSelfDelete(absExisting);
        this.watcher?.recordSelfWrite(targetPath, hash);
        safeRenameSync(absExisting, tempPath);
        try {
          atomicWriteFileSync(targetPath, content);
        } catch (error) {
          if (!fs.existsSync(targetPath) && fs.existsSync(tempPath)) {
            try {
              safeRenameSync(tempPath, absExisting);
            } catch {
              // Best-effort restore of original file if rename failed.
            }
          }
          throw error;
        }
        safeUnlinkSync(tempPath);
      } else {
        this.watcher?.recordSelfWrite(targetPath, hash);
        atomicWriteFileSync(targetPath, content);
      }
      this.indexer.upsertFile(targetPath, content, frontmatter.type);
      return targetPath;
    }

    this.watcher?.recordSelfWrite(targetPath, hash);
    atomicWriteFileSync(targetPath, content);
    if (fs.existsSync(absExisting)) {
      this.watcher?.recordSelfDelete(absExisting);
      safeUnlinkSync(absExisting);
    }
    this.indexer.upsertFile(targetPath, content, frontmatter.type);
    return targetPath;
  }

  async init(): Promise<void> {
    if (this.initialized) {
      return;
    }
    this.ensureVaultDirectories();
    this.tagStore.getTags();
    this.indexer.init();
    if (this.watcher) {
      await this.watcher.start();
    }
    this.initialized = true;
  }

  async close(): Promise<void> {
    if (this.watcher) {
      await this.watcher.close();
    }
    this.indexer.close();
    this.initialized = false;
  }

  async rebuildIndex(): Promise<{ indexed: number; duration_ms: number }> {
    const result = this.indexer.rebuildIndex();
    this.emitChange({
      event: 'rebuild',
      source: 'internal',
      timestamp: new Date().toISOString(),
    });
    return result;
  }

  getSystemInfo(): SystemInfo {
    const counts = this.indexer.getEntityCounts();
    const trash = this.trashStore.listTrash();
    return {
      vault_path: this.vaultPath,
      db_path: this.indexer.dbPath,
      port: this.port,
      counts: {
        ...counts,
        trash: trash.length,
      },
      last_indexed_at: this.indexer.getLastIndexedAt(),
    };
  }

  listProjects(filter?: ProjectFilter): ProjectWithStats[] {
    return this.indexer.listProjects(filter);
  }

  getProject(id: string): ProjectWithStats | null {
    return this.indexer.getProject(id);
  }

  async createProject(input: CreateProjectInput): Promise<ProjectWithStats> {
    const parsed = CreateProjectInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid project input', parsed.error.flatten());
    }
    const data = parsed.data;
    const now = new Date().toISOString();
    const id = generateEntityId('project');
    const frontmatter: ProjectFrontmatter = {
      id,
      type: 'project',
      title: data.title,
      status: data.status ?? 'Planning',
      priority: data.priority ?? null,
      tags: data.tags ?? null,
      start_date: data.start_date ?? null,
      end_date: data.end_date ?? null,
      created_at: now,
      updated_at: now,
    };
    const body = data.body !== undefined ? data.body : defaultBodyForType('project');
    const filePath = resolveUniqueFilePath(
      path.join(this.vaultPath, ENTITY_FOLDERS.project),
      data.title,
    );

    this.writeEntityFile(filePath, frontmatter, body);
    this.emitChange({
      event: 'upsert',
      entity_type: 'project',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: now,
    });

    const created = this.indexer.getProject(id);
    if (!created) {
      throw new Error(`Failed to load created project ${id}`);
    }
    return created;
  }

  async updateProject(id: string, patch: UpdateProjectInput): Promise<ProjectWithStats> {
    const existing = this.indexer.getProject(id);
    if (!existing) {
      throw new VaultNotFoundError(`Project not found: ${id}`);
    }
    const parsed = UpdateProjectInputSchema.safeParse(patch);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid project patch', parsed.error.flatten());
    }
    const data = parsed.data;
    const updatedAt = nextUpdatedAt(existing.updated_at);

    const frontmatter: ProjectFrontmatter = {
      id: existing.id,
      type: 'project',
      title: data.title !== undefined ? data.title : existing.title,
      status: data.status !== undefined ? data.status : existing.status,
      priority: data.priority !== undefined ? data.priority : existing.priority,
      tags: data.tags !== undefined ? data.tags : existing.tags,
      start_date: data.start_date !== undefined ? data.start_date : existing.start_date,
      end_date: data.end_date !== undefined ? data.end_date : existing.end_date,
      created_at: existing.created_at,
      updated_at: updatedAt,
    };
    const body = data.body !== undefined ? data.body : existing.body;

    const filePath = this.writeOrRenameEntityFile(
      existing.file_path,
      ENTITY_FOLDERS.project,
      frontmatter,
      body,
    );
    this.emitChange({
      event: 'upsert',
      entity_type: 'project',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: updatedAt,
    });

    const updated = this.indexer.getProject(id);
    if (!updated) {
      throw new Error(`Failed to load updated project ${id}`);
    }
    return updated;
  }

  listTasks(filter?: TaskFilter): TaskWithStats[] {
    return this.indexer.listTasks(filter);
  }

  getTask(id: string): TaskWithStats | null {
    return this.indexer.getTask(id);
  }

  async createTask(input: CreateTaskInput): Promise<TaskWithStats> {
    const parsed = CreateTaskInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid task input', parsed.error.flatten());
    }
    const data = parsed.data;
    const now = new Date().toISOString();
    const id = generateEntityId('task');

    const resolvedProjectId = this.indexer.resolveReference('project', data.project_id);
    const resolvedSprintId = this.indexer.resolveReference('sprint', data.sprint_id);
    const resolvedParentId = this.indexer.resolveReference('task', data.parent_task_id);

    // Explicit null must be preserved; only undefined defaults to 'To-do'.
    const judul = data.judul === undefined ? 'To-do' : data.judul;

    const frontmatter: TaskFrontmatter = {
      id,
      type: 'task',
      title: data.title,
      judul,
      priority: data.priority ?? null,
      due: data.due ?? null,
      due_end: data.due_end ?? null,
      reminder_at: data.reminder_at ?? null,
      reminder_sent: data.reminder_sent ?? false,
      project_id: resolvedProjectId,
      sprint_id: resolvedSprintId,
      parent_task_id: resolvedParentId,
      tags: data.tags ?? [],
      created_at: now,
      updated_at: now,
    };
    const body = data.body !== undefined ? data.body : defaultBodyForType('task');
    const filePath = resolveUniqueFilePath(
      path.join(this.vaultPath, ENTITY_FOLDERS.task),
      data.title,
    );

    this.writeEntityFile(filePath, frontmatter, body);
    this.emitChange({
      event: 'upsert',
      entity_type: 'task',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: now,
    });

    const created = this.indexer.getTask(id);
    if (!created) {
      throw new Error(`Failed to load created task ${id}`);
    }
    return created;
  }

  async updateTask(id: string, patch: UpdateTaskInput): Promise<TaskWithStats> {
    const existing = this.indexer.getTask(id);
    if (!existing) {
      throw new VaultNotFoundError(`Task not found: ${id}`);
    }
    const parsed = UpdateTaskInputSchema.safeParse(patch);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid task patch', parsed.error.flatten());
    }
    const data = parsed.data;
    const updatedAt = nextUpdatedAt(existing.updated_at);

    const projectId =
      data.project_id !== undefined
        ? this.indexer.resolveReference('project', data.project_id)
        : existing.project_id;
    const sprintId =
      data.sprint_id !== undefined
        ? this.indexer.resolveReference('sprint', data.sprint_id)
        : existing.sprint_id;
    const parentTaskId =
      data.parent_task_id !== undefined
        ? this.indexer.resolveReference('task', data.parent_task_id)
        : existing.parent_task_id;

    if (parentTaskId === id) {
      throw new VaultValidationError('A task cannot be its own parent');
    }

    const frontmatter: TaskFrontmatter = {
      id: existing.id,
      type: 'task',
      title: data.title !== undefined ? data.title : existing.title,
      judul: data.judul !== undefined ? data.judul : existing.judul,
      priority: data.priority !== undefined ? data.priority : existing.priority,
      due: data.due !== undefined ? data.due : existing.due,
      due_end: data.due_end !== undefined ? data.due_end : existing.due_end,
      reminder_at: data.reminder_at !== undefined ? data.reminder_at : existing.reminder_at,
      reminder_sent:
        data.reminder_sent !== undefined ? data.reminder_sent : existing.reminder_sent,
      project_id: projectId,
      sprint_id: sprintId,
      parent_task_id: parentTaskId,
      tags: data.tags !== undefined ? data.tags : existing.tags,
      created_at: existing.created_at,
      updated_at: updatedAt,
    };
    const body = data.body !== undefined ? data.body : existing.body;

    const filePath = this.writeOrRenameEntityFile(
      existing.file_path,
      ENTITY_FOLDERS.task,
      frontmatter,
      body,
    );
    this.emitChange({
      event: 'upsert',
      entity_type: 'task',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: updatedAt,
    });

    const updated = this.indexer.getTask(id);
    if (!updated) {
      throw new Error(`Failed to load updated task ${id}`);
    }
    return updated;
  }

  async linkSubtask(parentId: string, childId: string): Promise<TaskWithStats> {
    if (parentId === childId) {
      throw new VaultValidationError('parentId and childId cannot be the same task');
    }
    const parent = this.indexer.getTask(parentId);
    if (!parent) {
      throw new VaultNotFoundError(`Parent task not found: ${parentId}`);
    }
    const child = this.indexer.getTask(childId);
    if (!child) {
      throw new VaultNotFoundError(`Child task not found: ${childId}`);
    }
    return this.updateTask(childId, { parent_task_id: parentId });
  }

  getTodayTasks(date?: string): TaskWithStats[] {
    return this.indexer.getTodayTasks(date);
  }

  getCalendar(query?: CalendarQuery): CalendarResponse {
    return this.indexer.getCalendar(query);
  }

  getDueReminders(nowIso?: string): TaskWithStats[] {
    return this.indexer.getDueReminders(nowIso);
  }

  async markReminderSent(taskId: string): Promise<TaskWithStats> {
    const existing = this.indexer.getTask(taskId);
    if (!existing) {
      throw new VaultNotFoundError(`Task not found: ${taskId}`);
    }
    const updatedAt = nextUpdatedAt(existing.updated_at);
    const frontmatter: TaskFrontmatter = {
      id: existing.id,
      type: 'task',
      title: existing.title,
      judul: existing.judul,
      priority: existing.priority,
      due: existing.due,
      due_end: existing.due_end,
      reminder_at: existing.reminder_at,
      reminder_sent: true,
      project_id: existing.project_id,
      sprint_id: existing.sprint_id,
      parent_task_id: existing.parent_task_id,
      tags: existing.tags,
      created_at: existing.created_at,
      updated_at: updatedAt,
    };
    this.writeEntityFile(existing.file_path, frontmatter, existing.body);
    this.emitChange({
      event: 'reminder',
      entity_type: 'task',
      id: taskId,
      file_path: existing.file_path,
      source: 'internal',
      timestamp: updatedAt,
      message: `Reminder sent for "${existing.title}"`,
    });

    const updated = this.indexer.getTask(taskId);
    if (!updated) {
      throw new Error(`Failed to load updated task ${taskId}`);
    }
    return updated;
  }

  listNotes(filter?: NoteFilter): NoteWithStats[] {
    return this.indexer.listNotes(filter);
  }

  getNote(id: string): NoteWithStats | null {
    return this.indexer.getNote(id);
  }

  async createNote(input: CreateNoteInput): Promise<NoteWithStats> {
    const parsed = CreateNoteInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid note input', parsed.error.flatten());
    }
    const data = parsed.data;
    const now = new Date().toISOString();
    const id = generateEntityId('note');

    const resolvedProjectIds = Array.from(
      new Set(
        (data.project_ids ?? [])
          .map((ref) => this.indexer.resolveReference('project', ref))
          .filter((pid): pid is string => Boolean(pid)),
      ),
    );

    const frontmatter: NoteFrontmatter = {
      id,
      type: 'note',
      title: data.title,
      tags: data.tags ?? [],
      project_ids: resolvedProjectIds,
      created_at: now,
      updated_at: now,
    };
    const body = data.body !== undefined ? data.body : defaultBodyForType('note');
    const filePath = resolveUniqueFilePath(
      path.join(this.vaultPath, ENTITY_FOLDERS.note),
      data.title,
    );

    this.writeEntityFile(filePath, frontmatter, body);
    this.emitChange({
      event: 'upsert',
      entity_type: 'note',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: now,
    });

    const created = this.indexer.getNote(id);
    if (!created) {
      throw new Error(`Failed to load created note ${id}`);
    }
    return created;
  }

  async updateNote(id: string, patch: UpdateNoteInput): Promise<NoteWithStats> {
    const existing = this.indexer.getNote(id);
    if (!existing) {
      throw new VaultNotFoundError(`Note not found: ${id}`);
    }
    const parsed = UpdateNoteInputSchema.safeParse(patch);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid note patch', parsed.error.flatten());
    }
    const data = parsed.data;
    const updatedAt = nextUpdatedAt(existing.updated_at);

    const projectIds =
      data.project_ids !== undefined
        ? Array.from(
            new Set(
              data.project_ids
                .map((ref) => this.indexer.resolveReference('project', ref))
                .filter((pid): pid is string => Boolean(pid)),
            ),
          )
        : existing.project_ids;

    const frontmatter: NoteFrontmatter = {
      id: existing.id,
      type: 'note',
      title: data.title !== undefined ? data.title : existing.title,
      tags: data.tags !== undefined ? data.tags : existing.tags,
      project_ids: projectIds,
      created_at: existing.created_at,
      updated_at: updatedAt,
    };
    const body = data.body !== undefined ? data.body : existing.body;

    const filePath = this.writeOrRenameEntityFile(
      existing.file_path,
      ENTITY_FOLDERS.note,
      frontmatter,
      body,
    );
    this.emitChange({
      event: 'upsert',
      entity_type: 'note',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: updatedAt,
    });

    const updated = this.indexer.getNote(id);
    if (!updated) {
      throw new Error(`Failed to load updated note ${id}`);
    }
    return updated;
  }

  listSprints(filter?: SprintFilter): SprintWithStats[] {
    return this.indexer.listSprints(filter);
  }

  getSprint(id: string): SprintWithStats | null {
    return this.indexer.getSprint(id);
  }

  async createSprint(input: CreateSprintInput): Promise<SprintWithStats> {
    const parsed = CreateSprintInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid sprint input', parsed.error.flatten());
    }
    const data = parsed.data;
    const now = new Date().toISOString();
    const id = generateEntityId('sprint');

    const frontmatter: SprintFrontmatter = {
      id,
      type: 'sprint',
      title: data.title,
      sprint_status: data.sprint_status ?? 'Future',
      start_date: data.start_date ?? null,
      end_date: data.end_date ?? null,
      created_at: now,
      updated_at: now,
    };
    const body = data.body !== undefined ? data.body : defaultBodyForType('sprint');
    const filePath = resolveUniqueFilePath(
      path.join(this.vaultPath, ENTITY_FOLDERS.sprint),
      data.title,
    );

    this.writeEntityFile(filePath, frontmatter, body);
    this.emitChange({
      event: 'upsert',
      entity_type: 'sprint',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: now,
    });

    const created = this.indexer.getSprint(id);
    if (!created) {
      throw new Error(`Failed to load created sprint ${id}`);
    }
    return created;
  }

  async updateSprint(id: string, patch: UpdateSprintInput): Promise<SprintWithStats> {
    const existing = this.indexer.getSprint(id);
    if (!existing) {
      throw new VaultNotFoundError(`Sprint not found: ${id}`);
    }
    const parsed = UpdateSprintInputSchema.safeParse(patch);
    if (!parsed.success) {
      throw new VaultValidationError('Invalid sprint patch', parsed.error.flatten());
    }
    const data = parsed.data;
    const updatedAt = nextUpdatedAt(existing.updated_at);

    const frontmatter: SprintFrontmatter = {
      id: existing.id,
      type: 'sprint',
      title: data.title !== undefined ? data.title : existing.title,
      sprint_status:
        data.sprint_status !== undefined ? data.sprint_status : existing.sprint_status,
      start_date: data.start_date !== undefined ? data.start_date : existing.start_date,
      end_date: data.end_date !== undefined ? data.end_date : existing.end_date,
      created_at: existing.created_at,
      updated_at: updatedAt,
    };
    const body = data.body !== undefined ? data.body : existing.body;

    const filePath = this.writeOrRenameEntityFile(
      existing.file_path,
      ENTITY_FOLDERS.sprint,
      frontmatter,
      body,
    );
    this.emitChange({
      event: 'upsert',
      entity_type: 'sprint',
      id,
      file_path: filePath,
      source: 'internal',
      timestamp: updatedAt,
    });

    const updated = this.indexer.getSprint(id);
    if (!updated) {
      throw new Error(`Failed to load updated sprint ${id}`);
    }
    return updated;
  }

  searchVault(query: string, limit = 30): SearchResult[] {
    return this.indexer.searchVault(query, limit);
  }

  async deleteItem(type: EntityType, id: string): Promise<TrashItem> {
    let entity: { id: string; title: string; file_path: string } | null = null;
    switch (type) {
      case 'project':
        entity = this.indexer.getProject(id);
        break;
      case 'task':
        entity = this.indexer.getTask(id);
        break;
      case 'note':
        entity = this.indexer.getNote(id);
        break;
      case 'sprint':
        entity = this.indexer.getSprint(id);
        break;
    }

    if (!entity) {
      throw new VaultNotFoundError(`${type} not found: ${id}`);
    }

    this.watcher?.recordSelfDelete(entity.file_path);
    const trashItem = this.trashStore.moveToTrash({
      id: entity.id,
      type,
      title: entity.title,
      filePath: entity.file_path,
    });
    this.indexer.deleteById(type, id);

    this.emitChange({
      event: 'delete',
      entity_type: type,
      id,
      file_path: entity.file_path,
      source: 'internal',
      timestamp: trashItem.deleted_at,
    });

    return trashItem;
  }

  listTrash(): TrashItem[] {
    return this.trashStore.listTrash();
  }

  async restoreTrashItem(
    trashId: string,
  ): Promise<{ type: EntityType; id: string; file_path: string }> {
    const restored = this.trashStore.restoreTrashItem(trashId);
    this.watcher?.recordSelfWrite(restored.file_path, sha256(restored.rawContent));
    this.indexer.upsertFile(restored.file_path, restored.rawContent, restored.type);

    this.emitChange({
      event: 'upsert',
      entity_type: restored.type,
      id: restored.id,
      file_path: restored.file_path,
      source: 'internal',
      timestamp: new Date().toISOString(),
    });

    return {
      type: restored.type,
      id: restored.id,
      file_path: restored.file_path,
    };
  }

  async purgeTrashItem(trashId: string): Promise<void> {
    this.trashStore.purgeTrashItem(trashId);
  }

  getTags(): TagConfig {
    return this.tagStore.getTags();
  }

  async addTag(scope: TagEntityScope, name: string, color?: string): Promise<TagConfig> {
    const config = this.tagStore.addTag(scope, name, color);
    this.emitChange({
      event: 'tags',
      source: 'internal',
      timestamp: new Date().toISOString(),
    });
    return config;
  }

  async removeTag(scope: TagEntityScope, name: string): Promise<TagConfig> {
    const config = this.tagStore.removeTag(scope, name);
    this.emitChange({
      event: 'tags',
      source: 'internal',
      timestamp: new Date().toISOString(),
    });
    return config;
  }

  async saveAsset(input: SaveAssetInput): Promise<SavedAsset> {
    if (!input.filename || !input.filename.trim()) {
      throw new VaultValidationError('Asset filename is required');
    }
    const assetsDir = path.join(this.vaultPath, 'assets');
    fs.mkdirSync(assetsDir, { recursive: true });

    const parsedPath = path.parse(input.filename.trim());
    const safeExt = parsedPath.ext.replace(/[^a-zA-Z0-9.]/g, '').toLowerCase() || '.bin';
    const baseName = slugify(parsedPath.name, 'asset');
    let targetPath = path.join(assetsDir, `${baseName}${safeExt}`);
    if (fs.existsSync(targetPath)) {
      let counter = 2;
      while (true) {
        const candidate = path.join(assetsDir, `${baseName}-${counter}${safeExt}`);
        if (!fs.existsSync(candidate)) {
          targetPath = candidate;
          break;
        }
        counter += 1;
      }
    }
    const filename = path.basename(targetPath);

    atomicWriteFileSync(targetPath, input.data);

    return {
      filename,
      relative_path: `../assets/${filename}`,
      markdown_link: `![](../assets/${filename})`,
      url: `/assets/${filename}`,
      size: input.data.byteLength,
    };
  }

  onVaultChange(listener: (event: VaultChangeEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}
