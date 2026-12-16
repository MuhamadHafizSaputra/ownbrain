import fs from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { nanoid } from 'nanoid';
import {
  type BacklinkItem,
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
  formatEntityWikilink,
  generateEntityId,
  hasFrontmatterBlock,
  normalizePath,
  type ParsedMarkdownEntity,
  parseMarkdownEntity,
  parseWikilink,
  resolveUniqueFilePath,
  safeRenameSync,
  safeUnlinkSync,
  serializeMarkdownEntity,
  sha256,
  slugify,
} from './markdown.js';
import { type ReconciledEntityRef, VaultIndexer } from './indexer.js';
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
      ? new VaultWatcher(
          this.vaultPath,
          this.indexer,
          (event) => this.emitChange(event),
          (absPath, parsed, rawContent, reconciled) =>
            this.handleExternalUpsert(absPath, parsed, rawContent, reconciled),
        )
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

  private formatEntityLink(type: 'project' | 'sprint' | 'task', ref: string): string | null {
    if (type === 'project') {
      const project = this.indexer.getProject(ref);
      if (project) {
        return formatEntityWikilink(ENTITY_FOLDERS.project, project.file_path, project.title);
      }
    } else if (type === 'sprint') {
      const sprint = this.indexer.getSprint(ref);
      if (sprint) {
        return formatEntityWikilink(ENTITY_FOLDERS.sprint, sprint.file_path, sprint.title);
      }
    } else {
      const task = this.indexer.getTask(ref);
      if (task) {
        return formatEntityWikilink(ENTITY_FOLDERS.task, task.file_path, task.title);
      }
    }
    return parseWikilink(ref) ? ref : null;
  }

  private buildCanonicalTaskRelations(
    projectRef: string | null,
    sprintRef: string | null,
    parentRef: string | null,
  ): {
    project_id: string | null;
    project: string | null;
    sprint_id: string | null;
    sprint: string | null;
    parent_task_id: string | null;
    parent_task: string | null;
  } {
    return {
      project_id: projectRef && !parseWikilink(projectRef) ? projectRef : null,
      project: projectRef ? this.formatEntityLink('project', projectRef) : null,
      sprint_id: sprintRef && !parseWikilink(sprintRef) ? sprintRef : null,
      sprint: sprintRef ? this.formatEntityLink('sprint', sprintRef) : null,
      parent_task_id: parentRef && !parseWikilink(parentRef) ? parentRef : null,
      parent_task: parentRef ? this.formatEntityLink('task', parentRef) : null,
    };
  }

  private buildCanonicalNoteRelations(projectRefs: string[]): {
    project_ids: string[];
    projects: string[];
  } {
    const projectIds: string[] = [];
    const projects: string[] = [];
    for (const ref of projectRefs) {
      if (!parseWikilink(ref)) {
        projectIds.push(ref);
      }
      const link = this.formatEntityLink('project', ref);
      if (link) {
        projects.push(link);
      }
    }
    return {
      project_ids: Array.from(new Set(projectIds)),
      projects: Array.from(new Set(projects)),
    };
  }

  private writeEntityFile(filePath: string, frontmatter: EntityFrontmatter, body: string): void {
    const content = serializeMarkdownEntity(frontmatter, body);
    const hash = sha256(content);
    this.watcher?.recordSelfWrite(filePath, hash);
    atomicWriteFileSync(filePath, content);
    const { reconciled } = this.indexer.upsertFileWithReconciled(
      filePath,
      content,
      frontmatter.type,
    );
    if (reconciled.length > 0) {
      this.enrichReconciledEntities(reconciled);
    }
  }

  private writeEntityFileIfChanged(
    filePath: string,
    frontmatter: EntityFrontmatter,
    body: string,
    currentRawContent?: string,
  ): boolean {
    const nextContent = serializeMarkdownEntity(frontmatter, body);
    const existingContent =
      currentRawContent ?? (fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : null);
    if (existingContent !== null && sha256(existingContent) === sha256(nextContent)) {
      return false;
    }
    this.writeEntityFile(filePath, frontmatter, body);
    return true;
  }

  private syncTaskFileHybridLinks(task: TaskWithStats): boolean {
    if (!fs.existsSync(task.file_path)) {
      return false;
    }
    const relations = this.buildCanonicalTaskRelations(
      task.project_id,
      task.sprint_id,
      task.parent_task_id,
    );
    const frontmatter: TaskFrontmatter = {
      id: task.id,
      type: 'task',
      title: task.title,
      judul: task.judul,
      priority: task.priority,
      due: task.due,
      due_end: task.due_end,
      reminder_at: task.reminder_at,
      reminder_sent: task.reminder_sent,
      ...relations,
      tags: task.tags,
      created_at: task.created_at,
      updated_at: task.updated_at,
    };
    return this.writeEntityFileIfChanged(task.file_path, frontmatter, task.body);
  }

  private syncNoteFileHybridLinks(note: NoteWithStats): boolean {
    if (!fs.existsSync(note.file_path)) {
      return false;
    }
    const relations = this.buildCanonicalNoteRelations(note.project_ids);
    const frontmatter: NoteFrontmatter = {
      id: note.id,
      type: 'note',
      title: note.title,
      tags: note.tags,
      ...relations,
      created_at: note.created_at,
      updated_at: note.updated_at,
    };
    return this.writeEntityFileIfChanged(note.file_path, frontmatter, note.body);
  }

  private syncDependentsForProject(projectId: string): void {
    for (const task of this.indexer.listTasks({ project_id: projectId })) {
      this.syncTaskFileHybridLinks(task);
    }
    for (const note of this.indexer.listNotes({ project_id: projectId })) {
      this.syncNoteFileHybridLinks(note);
    }
  }

  private syncDependentsForSprint(sprintId: string): void {
    for (const task of this.indexer.listTasks({ sprint_id: sprintId })) {
      this.syncTaskFileHybridLinks(task);
    }
  }

  private syncDependentsForTask(taskId: string): void {
    for (const subtask of this.indexer.listTasks({ parent_task_id: taskId })) {
      this.syncTaskFileHybridLinks(subtask);
    }
  }

  private handleExternalUpsert(
    absPath: string,
    parsed: ParsedMarkdownEntity,
    rawContent: string,
    reconciled: ReconciledEntityRef[],
  ): void {
    this.enrichExternalFileIfNeeded(absPath, parsed, rawContent);
    if (reconciled.length > 0) {
      this.enrichReconciledEntities(reconciled);
    }
  }

  private enrichReconciledEntities(reconciled: ReconciledEntityRef[]): void {
    for (const dep of reconciled) {
      if (!fs.existsSync(dep.file_path)) {
        continue;
      }
      try {
        const rawContent = fs.readFileSync(dep.file_path, 'utf8');
        if (!hasFrontmatterBlock(rawContent)) {
          continue;
        }
        const parsed = parseMarkdownEntity(dep.file_path, rawContent, dep.type);
        this.enrichExternalFileIfNeeded(dep.file_path, parsed, rawContent);
      } catch {
        // Never touch malformed files during out-of-order reconciliation enrichment.
      }
    }
  }

  private enrichExternalFileIfNeeded(
    absPath: string,
    parsed: ParsedMarkdownEntity,
    rawContent: string,
  ): boolean {
    if (!hasFrontmatterBlock(rawContent)) {
      return false;
    }

    let rawData: Record<string, unknown>;
    try {
      rawData = (matter(rawContent).data as Record<string, unknown>) ?? {};
    } catch {
      return false;
    }

    const diskIdMissing = typeof rawData.id !== 'string' || rawData.id.trim() === '';
    const normNullable = (v: unknown): string | null =>
      typeof v === 'string' && v.trim() !== '' ? v : null;
    const normStringArray = (v: unknown): string[] => {
      if (Array.isArray(v)) {
        return v.filter((item): item is string => typeof item === 'string' && item.trim() !== '');
      }
      if (typeof v === 'string' && v.trim() !== '') {
        return [v];
      }
      return [];
    };
    const arraysEqual = (a: string[], b: string[]): boolean =>
      a.length === b.length && a.every((val, idx) => val === b[idx]);

    if (parsed.type === 'task') {
      const indexed = this.indexer.getTask(parsed.frontmatter.id);
      if (!indexed) {
        return false;
      }
      const relations = this.buildCanonicalTaskRelations(
        indexed.project_id,
        indexed.sprint_id,
        indexed.parent_task_id,
      );
      const needsEnrich =
        diskIdMissing ||
        normNullable(rawData.project_id) !== relations.project_id ||
        normNullable(rawData.project) !== relations.project ||
        normNullable(rawData.sprint_id) !== relations.sprint_id ||
        normNullable(rawData.sprint) !== relations.sprint ||
        normNullable(rawData.parent_task_id) !== relations.parent_task_id ||
        normNullable(rawData.parent_task) !== relations.parent_task;

      if (!needsEnrich) {
        return false;
      }

      const fm = parsed.frontmatter as TaskFrontmatter;
      const canonicalFrontmatter: TaskFrontmatter = {
        ...fm,
        ...relations,
      };
      return this.writeEntityFileIfChanged(absPath, canonicalFrontmatter, parsed.body, rawContent);
    }

    if (parsed.type === 'note') {
      const indexed = this.indexer.getNote(parsed.frontmatter.id);
      if (!indexed) {
        return false;
      }
      const relations = this.buildCanonicalNoteRelations(indexed.project_ids);
      const needsEnrich =
        diskIdMissing ||
        !arraysEqual(normStringArray(rawData.project_ids), relations.project_ids) ||
        !arraysEqual(normStringArray(rawData.projects), relations.projects);

      if (!needsEnrich) {
        return false;
      }

      const fm = parsed.frontmatter as NoteFrontmatter;
      const canonicalFrontmatter: NoteFrontmatter = {
        ...fm,
        ...relations,
      };
      return this.writeEntityFileIfChanged(absPath, canonicalFrontmatter, parsed.body, rawContent);
    }

    if (!diskIdMissing) {
      return false;
    }

    return this.writeEntityFileIfChanged(absPath, parsed.frontmatter, parsed.body, rawContent);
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

  syncAllHybridLinks(): { updated: number; skipped: number } {
    let updated = 0;
    let skipped = 0;

    for (const task of this.indexer.listTasks()) {
      if (!fs.existsSync(task.file_path)) {
        skipped += 1;
        continue;
      }
      const rawContent = fs.readFileSync(task.file_path, 'utf8');
      if (!hasFrontmatterBlock(rawContent)) {
        skipped += 1;
        continue;
      }
      const relations = this.buildCanonicalTaskRelations(
        task.project_id,
        task.sprint_id,
        task.parent_task_id,
      );
      const frontmatter: TaskFrontmatter = {
        id: task.id,
        type: 'task',
        title: task.title,
        judul: task.judul,
        priority: task.priority,
        due: task.due,
        due_end: task.due_end,
        reminder_at: task.reminder_at,
        reminder_sent: task.reminder_sent,
        ...relations,
        tags: task.tags,
        created_at: task.created_at,
        updated_at: task.updated_at,
      };
      if (this.writeEntityFileIfChanged(task.file_path, frontmatter, task.body, rawContent)) {
        updated += 1;
      } else {
        skipped += 1;
      }
    }

    for (const note of this.indexer.listNotes()) {
      if (!fs.existsSync(note.file_path)) {
        skipped += 1;
        continue;
      }
      const rawContent = fs.readFileSync(note.file_path, 'utf8');
      if (!hasFrontmatterBlock(rawContent)) {
        skipped += 1;
        continue;
      }
      const relations = this.buildCanonicalNoteRelations(note.project_ids);
      const frontmatter: NoteFrontmatter = {
        id: note.id,
        type: 'note',
        title: note.title,
        tags: note.tags,
        ...relations,
        created_at: note.created_at,
        updated_at: note.updated_at,
      };
      if (this.writeEntityFileIfChanged(note.file_path, frontmatter, note.body, rawContent)) {
        updated += 1;
      } else {
        skipped += 1;
      }
    }

    return { updated, skipped };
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
    if (
      frontmatter.title !== existing.title ||
      path.resolve(filePath) !== path.resolve(existing.file_path)
    ) {
      this.syncDependentsForProject(id);
    }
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

    const resolvedProjectId = this.indexer.resolveHybridReference(
      'project',
      data.project_id,
      data.project,
    );
    const resolvedSprintId = this.indexer.resolveHybridReference(
      'sprint',
      data.sprint_id,
      data.sprint,
    );
    const resolvedParentId = this.indexer.resolveHybridReference(
      'task',
      data.parent_task_id,
      data.parent_task,
    );
    const relations = this.buildCanonicalTaskRelations(
      resolvedProjectId,
      resolvedSprintId,
      resolvedParentId,
    );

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
      ...relations,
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
      data.project_id !== undefined || data.project !== undefined
        ? this.indexer.resolveHybridReference('project', data.project_id, data.project)
        : existing.project_id;
    const sprintId =
      data.sprint_id !== undefined || data.sprint !== undefined
        ? this.indexer.resolveHybridReference('sprint', data.sprint_id, data.sprint)
        : existing.sprint_id;
    const parentTaskId =
      data.parent_task_id !== undefined || data.parent_task !== undefined
        ? this.indexer.resolveHybridReference('task', data.parent_task_id, data.parent_task)
        : existing.parent_task_id;

    if (parentTaskId === id) {
      throw new VaultValidationError('A task cannot be its own parent');
    }

    const relations = this.buildCanonicalTaskRelations(projectId, sprintId, parentTaskId);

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
      ...relations,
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
    if (
      frontmatter.title !== existing.title ||
      path.resolve(filePath) !== path.resolve(existing.file_path)
    ) {
      this.syncDependentsForTask(id);
    }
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

  getTodayTasks(date?: string, options?: { include_body?: boolean }): TaskWithStats[] {
    return this.indexer.getTodayTasks(date, options);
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
    const relations = this.buildCanonicalTaskRelations(
      existing.project_id,
      existing.sprint_id,
      existing.parent_task_id,
    );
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
      ...relations,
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

    const resolvedProjectIds = this.indexer.resolveHybridProjectList(
      data.project_ids,
      data.projects,
    );
    const relations = this.buildCanonicalNoteRelations(resolvedProjectIds);

    const frontmatter: NoteFrontmatter = {
      id,
      type: 'note',
      title: data.title,
      tags: data.tags ?? [],
      ...relations,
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
      data.project_ids !== undefined || data.projects !== undefined
        ? this.indexer.resolveHybridProjectList(data.project_ids, data.projects)
        : existing.project_ids;
    const relations = this.buildCanonicalNoteRelations(projectIds);

    const frontmatter: NoteFrontmatter = {
      id: existing.id,
      type: 'note',
      title: data.title !== undefined ? data.title : existing.title,
      tags: data.tags !== undefined ? data.tags : existing.tags,
      ...relations,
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
    if (
      frontmatter.title !== existing.title ||
      path.resolve(filePath) !== path.resolve(existing.file_path)
    ) {
      this.syncDependentsForSprint(id);
    }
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

  getBacklinks(type: EntityType, id: string): BacklinkItem[] {
    return this.indexer.getBacklinks(type, id);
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
    const extraDeleted = this.indexer.deleteAllByFilePath(entity.file_path);

    this.emitChange({
      event: 'delete',
      entity_type: type,
      id,
      file_path: entity.file_path,
      source: 'internal',
      timestamp: trashItem.deleted_at,
    });
    for (const extra of extraDeleted) {
      this.emitChange({
        event: 'delete',
        entity_type: extra.type,
        id: extra.id,
        file_path: extra.file_path,
        source: 'internal',
        timestamp: trashItem.deleted_at,
      });
    }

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
