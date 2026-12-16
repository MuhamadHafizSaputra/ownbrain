import type {
  BacklinkItem,
  CalendarQuery,
  CalendarResponse,
  CreateNoteInput,
  CreateProjectInput,
  CreateSprintInput,
  CreateTaskInput,
  EntityType,
  NoteFilter,
  NoteWithStats,
  ProjectFilter,
  ProjectWithStats,
  SavedAsset,
  SearchResult,
  SprintFilter,
  SprintWithStats,
  SystemInfo,
  SystemVaultConfig,
  TagConfig,
  TagEntityScope,
  TaskFilter,
  TaskWithStats,
  TrashItem,
  UpdateNoteInput,
  UpdateProjectInput,
  UpdateSprintInput,
  UpdateTaskInput,
  VaultChangeEvent,
} from '@second-brain/core';

export type VaultConfigResponse = SystemVaultConfig;

export interface SwitchVaultInput {
  vault_path?: string;
  create_if_missing?: boolean;
  seed_demo?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.details = details;
  }
}

function buildQuery(params?: Record<string, string | number | boolean | null | undefined>): string {
  if (!params) {
    return '';
  }
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value));
    }
  }
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    let details: unknown;
    try {
      const payload = (await response.json()) as { error?: string; message?: string };
      message = payload.error || payload.message || message;
      details = payload;
    } catch {
      // Ignore JSON parse failure on non-JSON error responses.
    }
    throw new ApiError(response.status, message, details);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const api = {
  // System
  getSystemInfo(): Promise<SystemInfo> {
    return request<SystemInfo>('/api/system/info');
  },
  getVaultConfig(): Promise<VaultConfigResponse> {
    return request<VaultConfigResponse>('/api/system/vault');
  },
  switchVault(input: SwitchVaultInput): Promise<VaultConfigResponse> {
    return request<VaultConfigResponse>('/api/system/vault', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  browseFolder(): Promise<{ path: string | null; cancelled: boolean }> {
    return request<{ path: string | null; cancelled: boolean }>('/api/system/browse-folder', {
      method: 'POST',
    });
  },
  rebuildIndex(): Promise<{ indexed: number; duration_ms: number }> {
    return request<{ indexed: number; duration_ms: number }>('/api/system/rebuild', {
      method: 'POST',
    });
  },
  getBackupDownloadUrl(): string {
    return '/api/system/backup';
  },

  // Projects
  listProjects(filter?: ProjectFilter & { include_body?: boolean }): Promise<ProjectWithStats[]> {
    return request<ProjectWithStats[]>(
      `/api/projects${buildQuery(filter as Record<string, string | number | boolean | null | undefined>)}`,
    );
  },
  getProject(id: string): Promise<ProjectWithStats> {
    return request<ProjectWithStats>(`/api/projects/${encodeURIComponent(id)}`);
  },
  createProject(input: CreateProjectInput): Promise<ProjectWithStats> {
    return request<ProjectWithStats>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateProject(id: string, patch: UpdateProjectInput): Promise<ProjectWithStats> {
    return request<ProjectWithStats>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  deleteProject(id: string): Promise<TrashItem> {
    return request<TrashItem>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Tasks
  listTasks(filter?: TaskFilter & { include_body?: boolean }): Promise<TaskWithStats[]> {
    return request<TaskWithStats[]>(
      `/api/tasks${buildQuery(filter as Record<string, string | number | boolean | null | undefined>)}`,
    );
  },
  getTask(id: string): Promise<TaskWithStats> {
    return request<TaskWithStats>(`/api/tasks/${encodeURIComponent(id)}`);
  },
  createTask(input: CreateTaskInput): Promise<TaskWithStats> {
    return request<TaskWithStats>('/api/tasks', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateTask(id: string, patch: UpdateTaskInput): Promise<TaskWithStats> {
    return request<TaskWithStats>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  linkSubtask(parentId: string, childId: string): Promise<TaskWithStats> {
    return request<TaskWithStats>(`/api/tasks/${encodeURIComponent(parentId)}/subtasks`, {
      method: 'POST',
      body: JSON.stringify({ child_id: childId }),
    });
  },
  deleteTask(id: string): Promise<TrashItem> {
    return request<TrashItem>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Dashboard & Calendar
  getTodayTasks(date?: string, includeBody?: boolean): Promise<TaskWithStats[]> {
    return request<TaskWithStats[]>(
      `/api/dashboard/today${buildQuery({ date, include_body: includeBody })}`,
    );
  },
  getDashboardSprints(): Promise<SprintWithStats[]> {
    return request<SprintWithStats[]>('/api/dashboard/sprints');
  },
  getDailyRoutine(): Promise<{ content: string; updated_at: string | null }> {
    return request<{ content: string; updated_at: string | null }>('/api/dashboard/routine');
  },
  saveDailyRoutine(content: string): Promise<{ content: string; updated_at: string }> {
    return request<{ content: string; updated_at: string }>('/api/dashboard/routine', {
      method: 'PUT',
      body: JSON.stringify({ content }),
    });
  },
  getCalendar(query?: CalendarQuery): Promise<CalendarResponse> {
    return request<CalendarResponse>(
      `/api/calendar${buildQuery(query as Record<string, string | boolean | undefined>)}`,
    );
  },

  // Notes
  listNotes(filter?: NoteFilter & { include_body?: boolean }): Promise<NoteWithStats[]> {
    return request<NoteWithStats[]>(
      `/api/notes${buildQuery(filter as Record<string, string | number | boolean | null | undefined>)}`,
    );
  },
  getNote(id: string): Promise<NoteWithStats> {
    return request<NoteWithStats>(`/api/notes/${encodeURIComponent(id)}`);
  },
  createNote(input: CreateNoteInput): Promise<NoteWithStats> {
    return request<NoteWithStats>('/api/notes', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateNote(id: string, patch: UpdateNoteInput): Promise<NoteWithStats> {
    return request<NoteWithStats>(`/api/notes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  deleteNote(id: string): Promise<TrashItem> {
    return request<TrashItem>(`/api/notes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Sprints
  listSprints(filter?: SprintFilter & { include_body?: boolean }): Promise<SprintWithStats[]> {
    return request<SprintWithStats[]>(
      `/api/sprints${buildQuery(filter as Record<string, string | number | boolean | null | undefined>)}`,
    );
  },
  getSprint(id: string): Promise<SprintWithStats> {
    return request<SprintWithStats>(`/api/sprints/${encodeURIComponent(id)}`);
  },
  createSprint(input: CreateSprintInput): Promise<SprintWithStats> {
    return request<SprintWithStats>('/api/sprints', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  updateSprint(id: string, patch: UpdateSprintInput): Promise<SprintWithStats> {
    return request<SprintWithStats>(`/api/sprints/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
  },
  deleteSprint(id: string): Promise<TrashItem> {
    return request<TrashItem>(`/api/sprints/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  // Search
  searchVault(query: string, limit = 30): Promise<SearchResult[]> {
    return request<SearchResult[]>(`/api/search${buildQuery({ q: query, limit })}`);
  },

  // Backlinks
  getBacklinks(type: EntityType, id: string): Promise<BacklinkItem[]> {
    return request<BacklinkItem[]>(`/api/backlinks/${type}/${encodeURIComponent(id)}`);
  },

  // Tags
  getTags(): Promise<TagConfig> {
    return request<TagConfig>('/api/tags');
  },
  addTag(scope: TagEntityScope, name: string, color?: string): Promise<TagConfig> {
    return request<TagConfig>('/api/tags', {
      method: 'POST',
      body: JSON.stringify({ scope, name, color }),
    });
  },
  removeTag(scope: TagEntityScope, name: string): Promise<TagConfig> {
    return request<TagConfig>(
      `/api/tags/${encodeURIComponent(scope)}/${encodeURIComponent(name)}`,
      { method: 'DELETE' },
    );
  },

  // Trash
  listTrash(): Promise<TrashItem[]> {
    return request<TrashItem[]>('/api/trash');
  },
  restoreTrashItem(trashId: string): Promise<{ type: EntityType; id: string; file_path: string }> {
    return request<{ type: EntityType; id: string; file_path: string }>(
      `/api/trash/${encodeURIComponent(trashId)}/restore`,
      { method: 'POST' },
    );
  },
  purgeTrashItem(trashId: string): Promise<void> {
    return request<void>(`/api/trash/${encodeURIComponent(trashId)}`, {
      method: 'DELETE',
    });
  },

  // Assets
  async uploadAsset(file: File): Promise<SavedAsset> {
    const formData = new FormData();
    formData.append('file', file);
    return request<SavedAsset>('/api/assets', {
      method: 'POST',
      body: formData,
    });
  },

  // Generic delete helper by entity type
  deleteEntity(type: EntityType, id: string): Promise<TrashItem> {
    switch (type) {
      case 'project':
        return this.deleteProject(id);
      case 'task':
        return this.deleteTask(id);
      case 'note':
        return this.deleteNote(id);
      case 'sprint':
        return this.deleteSprint(id);
    }
  },

  // Live SSE Subscription
  subscribeEvents(onEvent: (event: VaultChangeEvent) => void): () => void {
    const source = new EventSource('/api/events');
    const handlePayload = (raw: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(raw.data) as VaultChangeEvent;
        onEvent(parsed);
      } catch {
        // Ignore malformed event payloads.
      }
    };

    source.onmessage = handlePayload;
    source.addEventListener('vault:changed', handlePayload as EventListener);
    source.addEventListener('reminder', handlePayload as EventListener);

    return () => {
      source.close();
    };
  },
};
