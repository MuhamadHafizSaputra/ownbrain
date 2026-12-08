import { z } from 'zod';

export const PROJECT_STATUSES = ['Planning', 'In Progress', 'Done', 'Archived'] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const TASK_JUDUL_VALUES = ['To-do', 'In Progress', 'Done', 'Archived'] as const;
export type TaskJudul = (typeof TASK_JUDUL_VALUES)[number];

export const PRIORITIES = ['Low', 'Medium', 'High'] as const;
export type Priority = (typeof PRIORITIES)[number];

export const SPRINT_STATUSES = ['Current', 'Next', 'Future', 'Past', 'Last'] as const;
export type SprintStatus = (typeof SPRINT_STATUSES)[number];

export const ENTITY_TYPES = ['project', 'task', 'sprint', 'note'] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const TAG_SCOPES = ['project', 'task', 'note'] as const;
export type TagEntityScope = (typeof TAG_SCOPES)[number];

export const DEFAULT_PROJECT_TAGS = ['Collegue', 'Project', 'Personal'] as const;
export const DEFAULT_TASK_TAGS = ['Freelance', 'Competition', 'Internship', 'Scholarship'] as const;
export const DEFAULT_NOTE_TAGS = ['note', 'idea', 'meeting'] as const;

const TagStringSchema = z.string().trim().min(1);
const NullableTagStringSchema = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  TagStringSchema.nullable(),
);

export const ProjectFrontmatterSchema = z.object({
  id: z.string().min(1),
  type: z.literal('project'),
  title: z.string().trim().min(1),
  status: z.enum(PROJECT_STATUSES).default('Planning'),
  priority: z.enum(PRIORITIES).nullable().default(null),
  tags: NullableTagStringSchema.default(null),
  start_date: z.string().nullable().default(null),
  end_date: z.string().nullable().default(null),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});
export type ProjectFrontmatter = z.infer<typeof ProjectFrontmatterSchema>;

export const TaskFrontmatterSchema = z.object({
  id: z.string().min(1),
  type: z.literal('task'),
  title: z.string().trim().min(1),
  // Explicit null/blank frontmatter is allowed for rollup math (e.g. 1 Done + 1 blank = 50%),
  // while omitted judul defaults to 'To-do'.
  judul: z.enum(TASK_JUDUL_VALUES).nullable().default('To-do'),
  priority: z.enum(PRIORITIES).nullable().default(null),
  due: z.string().nullable().default(null),
  due_end: z.string().nullable().default(null),
  reminder_at: z.string().nullable().default(null),
  reminder_sent: z.boolean().default(false),
  project_id: z.string().nullable().default(null),
  sprint_id: z.string().nullable().default(null),
  parent_task_id: z.string().nullable().default(null),
  tags: z.array(TagStringSchema).default([]),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});
export type TaskFrontmatter = z.infer<typeof TaskFrontmatterSchema>;

export const SprintFrontmatterSchema = z.object({
  id: z.string().min(1),
  type: z.literal('sprint'),
  title: z.string().trim().min(1),
  sprint_status: z.enum(SPRINT_STATUSES).default('Future'),
  start_date: z.string().nullable().default(null),
  end_date: z.string().nullable().default(null),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});
export type SprintFrontmatter = z.infer<typeof SprintFrontmatterSchema>;

export const NoteFrontmatterSchema = z.object({
  id: z.string().min(1),
  type: z.literal('note'),
  title: z.string().trim().min(1),
  tags: z.array(TagStringSchema).default([]),
  project_ids: z.array(z.string().min(1)).default([]),
  created_at: z.string().min(1),
  updated_at: z.string().min(1),
});
export type NoteFrontmatter = z.infer<typeof NoteFrontmatterSchema>;

export const CreateProjectInputSchema = z.object({
  title: z.string().trim().min(1),
  status: z.enum(PROJECT_STATUSES).optional(),
  priority: z.enum(PRIORITIES).nullable().optional(),
  tags: NullableTagStringSchema.optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  body: z.string().optional(),
});
export type CreateProjectInput = z.infer<typeof CreateProjectInputSchema>;

export const UpdateProjectInputSchema = CreateProjectInputSchema.partial();
export type UpdateProjectInput = z.infer<typeof UpdateProjectInputSchema>;

export const CreateTaskInputSchema = z.object({
  title: z.string().trim().min(1),
  judul: z.enum(TASK_JUDUL_VALUES).nullable().optional(),
  priority: z.enum(PRIORITIES).nullable().optional(),
  due: z.string().nullable().optional(),
  due_end: z.string().nullable().optional(),
  reminder_at: z.string().nullable().optional(),
  reminder_sent: z.boolean().optional(),
  project_id: z.string().nullable().optional(),
  sprint_id: z.string().nullable().optional(),
  parent_task_id: z.string().nullable().optional(),
  tags: z.array(TagStringSchema).optional(),
  body: z.string().optional(),
});
export type CreateTaskInput = z.infer<typeof CreateTaskInputSchema>;

export const UpdateTaskInputSchema = CreateTaskInputSchema.partial();
export type UpdateTaskInput = z.infer<typeof UpdateTaskInputSchema>;

export const CreateSprintInputSchema = z.object({
  title: z.string().trim().min(1),
  sprint_status: z.enum(SPRINT_STATUSES).optional(),
  start_date: z.string().nullable().optional(),
  end_date: z.string().nullable().optional(),
  body: z.string().optional(),
});
export type CreateSprintInput = z.infer<typeof CreateSprintInputSchema>;

export const UpdateSprintInputSchema = CreateSprintInputSchema.partial();
export type UpdateSprintInput = z.infer<typeof UpdateSprintInputSchema>;

export const CreateNoteInputSchema = z.object({
  title: z.string().trim().min(1),
  tags: z.array(TagStringSchema).optional(),
  project_ids: z.array(z.string().min(1)).optional(),
  body: z.string().optional(),
});
export type CreateNoteInput = z.infer<typeof CreateNoteInputSchema>;

export const UpdateNoteInputSchema = CreateNoteInputSchema.partial();
export type UpdateNoteInput = z.infer<typeof UpdateNoteInputSchema>;

export const TagOptionSchema = z.object({
  name: TagStringSchema,
  color: z.string().min(1),
});
export type TagOption = z.infer<typeof TagOptionSchema>;

export const TagConfigSchema = z.object({
  project: z.array(TagOptionSchema).default([]),
  task: z.array(TagOptionSchema).default([]),
  note: z.array(TagOptionSchema).default([]),
});
export type TagConfig = z.infer<typeof TagConfigSchema>;

export interface ProjectWithStats extends ProjectFrontmatter {
  body: string;
  file_path: string;
  completion: number | null;
  total_tasks: number;
  completed_tasks: number;
  linked_notes_count: number;
}

export interface TaskWithStats extends TaskFrontmatter {
  body: string;
  file_path: string;
  project_title: string | null;
  project_status: ProjectStatus | null;
  sprint_title: string | null;
  parent_task_title: string | null;
  subtasks_count: number;
  subtasks_done_count: number;
  over_5_minutes: boolean;
}

export interface SprintWithStats extends SprintFrontmatter {
  body: string;
  file_path: string;
  total_tasks: number;
  completed_tasks: number;
  completion: number | null;
}

export interface NoteWithStats extends NoteFrontmatter {
  body: string;
  file_path: string;
  over_5_minutes: boolean;
  project_titles: string[];
}

export interface TrashItem {
  trash_id: string;
  id: string;
  type: EntityType;
  title: string;
  original_path: string;
  trash_path: string;
  deleted_at: string;
}

export interface VaultChangeEvent {
  event: 'upsert' | 'delete' | 'rebuild' | 'tags' | 'reminder';
  entity_type?: EntityType;
  id?: string;
  file_path?: string;
  source: 'internal' | 'external' | 'mcp' | 'system';
  timestamp: string;
  message?: string;
}

export interface CalendarResponse {
  dated_tasks: TaskWithStats[];
  undated_tasks: TaskWithStats[];
  range: {
    start: string | null;
    end: string | null;
  };
}

export interface SearchResult {
  id: string;
  type: EntityType;
  title: string;
  snippet: string;
  file_path: string;
  updated_at: string;
  tags: string[];
  status_label: string | null;
}

export interface SystemInfo {
  vault_path: string;
  db_path: string;
  port: number;
  counts: {
    projects: number;
    tasks: number;
    notes: number;
    sprints: number;
    trash: number;
  };
  last_indexed_at: string | null;
}

export interface ProjectFilter {
  status?: ProjectStatus;
  tag?: string;
  priority?: Priority;
  search?: string;
}

export interface TaskFilter {
  judul?: TaskJudul | null;
  project_id?: string;
  sprint_id?: string | null;
  parent_task_id?: string | null;
  tag?: string;
  priority?: Priority;
  due_from?: string;
  due_to?: string;
  has_due?: boolean;
  search?: string;
}

export interface NoteFilter {
  tag?: string;
  project_id?: string;
  search?: string;
}

export interface SprintFilter {
  sprint_status?: SprintStatus;
  search?: string;
}

export interface CalendarQuery {
  start?: string;
  end?: string;
  include_done?: boolean;
}

export interface SaveAssetInput {
  filename: string;
  data: Uint8Array;
  mime_type?: string;
}

export interface SavedAsset {
  filename: string;
  relative_path: string;
  markdown_link: string;
  url: string;
  size: number;
}

export interface IVaultEngine {
  init(): Promise<void>;
  close(): Promise<void>;
  rebuildIndex(): Promise<{ indexed: number; duration_ms: number }>;
  getSystemInfo(): SystemInfo;

  listProjects(filter?: ProjectFilter): ProjectWithStats[];
  getProject(id: string): ProjectWithStats | null;
  createProject(input: CreateProjectInput): Promise<ProjectWithStats>;
  updateProject(id: string, patch: UpdateProjectInput): Promise<ProjectWithStats>;

  listTasks(filter?: TaskFilter): TaskWithStats[];
  getTask(id: string): TaskWithStats | null;
  createTask(input: CreateTaskInput): Promise<TaskWithStats>;
  updateTask(id: string, patch: UpdateTaskInput): Promise<TaskWithStats>;
  linkSubtask(parentId: string, childId: string): Promise<TaskWithStats>;
  getTodayTasks(date?: string): TaskWithStats[];
  getCalendar(query?: CalendarQuery): CalendarResponse;
  getDueReminders(nowIso?: string): TaskWithStats[];
  markReminderSent(taskId: string): Promise<TaskWithStats>;

  listNotes(filter?: NoteFilter): NoteWithStats[];
  getNote(id: string): NoteWithStats | null;
  createNote(input: CreateNoteInput): Promise<NoteWithStats>;
  updateNote(id: string, patch: UpdateNoteInput): Promise<NoteWithStats>;

  listSprints(filter?: SprintFilter): SprintWithStats[];
  getSprint(id: string): SprintWithStats | null;
  createSprint(input: CreateSprintInput): Promise<SprintWithStats>;
  updateSprint(id: string, patch: UpdateSprintInput): Promise<SprintWithStats>;

  searchVault(query: string, limit?: number): SearchResult[];
  deleteItem(type: EntityType, id: string): Promise<TrashItem>;
  listTrash(): TrashItem[];
  restoreTrashItem(trashId: string): Promise<{ type: EntityType; id: string; file_path: string }>;
  purgeTrashItem(trashId: string): Promise<void>;

  getTags(): TagConfig;
  addTag(scope: TagEntityScope, name: string, color?: string): Promise<TagConfig>;
  removeTag(scope: TagEntityScope, name: string): Promise<TagConfig>;

  saveAsset(input: SaveAssetInput): Promise<SavedAsset>;
  onVaultChange(listener: (event: VaultChangeEvent) => void): () => void;
}
