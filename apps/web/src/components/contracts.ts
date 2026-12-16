import type { ReactNode } from 'react';
import type { SwitchVaultInput, VaultConfigResponse } from '../lib/api';
import type {
  CreateNoteInput,
  CreateProjectInput,
  CreateSprintInput,
  CreateTaskInput,
  EntityType,
  NoteWithStats,
  ProjectWithStats,
  SavedAsset,
  SprintWithStats,
  SystemInfo,
  TagConfig,
  TagEntityScope,
  TaskWithStats,
  TrashItem,
  UpdateNoteInput,
  UpdateProjectInput,
  UpdateSprintInput,
  UpdateTaskInput,
  VaultChangeEvent,
} from '@second-brain/core';

export type NavSection = 'dashboard' | 'projects' | 'tasks' | 'notes' | 'sprints' | 'trash';

export type RouteState =
  | { page: 'dashboard' }
  | { page: 'projects'; projectId?: string }
  | { page: 'tasks'; view?: 'calendar' | 'by-project' | 'today' | 'completed' | 'all'; taskId?: string }
  | { page: 'notes'; noteId?: string }
  | { page: 'sprints'; sprintId?: string }
  | { page: 'trash' };

export type DrawerTarget = { type: EntityType; id: string } | null;

export interface WorkspaceTab {
  id: string;
  route: RouteState;
  history: RouteState[];
  historyIndex: number;
}

export interface VaultContextValue {
  // Core datasets
  projects: ProjectWithStats[];
  tasks: TaskWithStats[];
  notes: NoteWithStats[];
  sprints: SprintWithStats[];
  todayTasks: TaskWithStats[];
  tags: TagConfig;
  trash: TrashItem[];
  systemInfo: SystemInfo | null;
  recentVaults: string[];
  loading: boolean;
  error: string | null;
  lastEvent: VaultChangeEvent | null;

  // Navigation & side-peek drawer
  route: RouteState;
  navigate: (next: RouteState) => void;
  tabs: WorkspaceTab[];
  activeTabId: string;
  canGoBack: boolean;
  canGoForward: boolean;
  goBack: () => void;
  goForward: () => void;
  openNewTab: (initialRoute?: RouteState) => void;
  selectTab: (tabId: string) => void;
  closeTab: (tabId: string) => void;
  drawerTarget: DrawerTarget;
  openDrawer: (type: EntityType, id: string) => void;
  closeDrawer: () => void;
  openFullPage: (type: EntityType, id: string) => void;

  // CRUD & Vault actions
  refreshAll: () => Promise<void>;
  createProject: (input: CreateProjectInput) => Promise<ProjectWithStats>;
  updateProject: (id: string, patch: UpdateProjectInput) => Promise<ProjectWithStats>;
  createTask: (input: CreateTaskInput) => Promise<TaskWithStats>;
  updateTask: (id: string, patch: UpdateTaskInput) => Promise<TaskWithStats>;
  linkSubtask: (parentId: string, childId: string) => Promise<TaskWithStats>;
  createNote: (input: CreateNoteInput) => Promise<NoteWithStats>;
  updateNote: (id: string, patch: UpdateNoteInput) => Promise<NoteWithStats>;
  createSprint: (input: CreateSprintInput) => Promise<SprintWithStats>;
  updateSprint: (id: string, patch: UpdateSprintInput) => Promise<SprintWithStats>;
  deleteItem: (type: EntityType, id: string) => Promise<TrashItem>;
  restoreTrashItem: (trashId: string) => Promise<void>;
  purgeTrashItem: (trashId: string) => Promise<void>;
  addTag: (scope: TagEntityScope, name: string, color?: string) => Promise<TagConfig>;
  removeTag: (scope: TagEntityScope, name: string) => Promise<TagConfig>;
  uploadAsset: (file: File) => Promise<SavedAsset>;
  rebuildIndex: () => Promise<void>;
  switchVault: (input: SwitchVaultInput) => Promise<VaultConfigResponse>;
}

export interface BlockNoteEditorProps {
  markdown: string;
  onChange: (markdown: string) => void;
  onUploadAsset?: (file: File) => Promise<SavedAsset>;
  placeholder?: string;
  readOnly?: boolean;
  minHeight?: number;
}

export interface SidePeekDrawerProps {
  target: DrawerTarget;
  onClose: () => void;
  onOpenFullPage: (type: EntityType, id: string) => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}

export interface TagSelectorProps {
  scope: TagEntityScope;
  value: string | string[] | null;
  multiple?: boolean;
  onChange: (next: string | string[] | null) => void;
}

export interface InlineSelectProps<T extends string> {
  value: T | null;
  options: readonly T[];
  placeholder?: string;
  allowNull?: boolean;
  onChange: (next: T | null) => void;
}

export interface DashboardPageProps {
  onOpenEntity?: (type: EntityType, id: string) => void;
}

export interface ProjectsPageProps {
  onOpenProject?: (projectId: string) => void;
}

export interface ProjectDetailPageProps {
  projectId: string;
  onBack?: () => void;
}

export interface TasksPageProps {
  initialView?: 'calendar' | 'by-project' | 'today' | 'completed' | 'all';
  selectedTaskId?: string;
}

export interface NotesPageProps {
  selectedNoteId?: string;
}

export interface SprintsPageProps {
  selectedSprintId?: string;
}

export interface TrashPageProps {
  onRestored?: (type: EntityType, id: string) => void;
}
