import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Bell, X } from 'lucide-react';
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
import { api } from '../lib/api';
import type { DrawerTarget, RouteState, VaultContextValue } from '../components/contracts';

interface ReminderToast {
  toastId: string;
  taskId?: string;
  message: string;
  timestamp: string;
}

const EMPTY_TAGS: TagConfig = {
  project: [],
  task: [],
  note: [],
};

const VaultContext = createContext<VaultContextValue | null>(null);

function parseRouteFromHash(): RouteState {
  if (typeof window === 'undefined') {
    return { page: 'dashboard' };
  }
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw || raw === 'dashboard') {
    return { page: 'dashboard' };
  }
  const [segment, param] = raw.split('/');
  switch (segment) {
    case 'projects':
      return param ? { page: 'projects', projectId: decodeURIComponent(param) } : { page: 'projects' };
    case 'tasks':
      return param ? { page: 'tasks', taskId: decodeURIComponent(param) } : { page: 'tasks' };
    case 'notes':
      return param ? { page: 'notes', noteId: decodeURIComponent(param) } : { page: 'notes' };
    case 'sprints':
      return param ? { page: 'sprints', sprintId: decodeURIComponent(param) } : { page: 'sprints' };
    case 'trash':
      return { page: 'trash' };
    default:
      return { page: 'dashboard' };
  }
}

function serializeRouteToHash(route: RouteState): string {
  switch (route.page) {
    case 'dashboard':
      return '#/';
    case 'projects':
      return route.projectId ? `#/projects/${encodeURIComponent(route.projectId)}` : '#/projects';
    case 'tasks':
      return route.taskId ? `#/tasks/${encodeURIComponent(route.taskId)}` : '#/tasks';
    case 'notes':
      return route.noteId ? `#/notes/${encodeURIComponent(route.noteId)}` : '#/notes';
    case 'sprints':
      return route.sprintId ? `#/sprints/${encodeURIComponent(route.sprintId)}` : '#/sprints';
    case 'trash':
      return '#/trash';
  }
}

export function VaultProvider({ children }: { children: ReactNode }) {
  const [projects, setProjects] = useState<ProjectWithStats[]>([]);
  const [tasks, setTasks] = useState<TaskWithStats[]>([]);
  const [notes, setNotes] = useState<NoteWithStats[]>([]);
  const [sprints, setSprints] = useState<SprintWithStats[]>([]);
  const [todayTasks, setTodayTasks] = useState<TaskWithStats[]>([]);
  const [tags, setTags] = useState<TagConfig>(EMPTY_TAGS);
  const [trash, setTrash] = useState<TrashItem[]>([]);
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [lastEvent, setLastEvent] = useState<VaultChangeEvent | null>(null);

  const [route, setRoute] = useState<RouteState>(() => parseRouteFromHash());
  const [drawerTarget, setDrawerTarget] = useState<DrawerTarget>(null);
  const [toasts, setToasts] = useState<ReminderToast[]>([]);

  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const sseRefreshTimerRef = useRef<number | null>(null);

  const refreshAll = useCallback(async () => {
    if (refreshInFlightRef.current) {
      return refreshInFlightRef.current;
    }

    const promise = (async () => {
      try {
        const [
          nextProjects,
          nextTasks,
          nextNotes,
          nextSprints,
          nextToday,
          nextTags,
          nextTrash,
          nextInfo,
        ] = await Promise.all([
          api.listProjects(),
          api.listTasks(),
          api.listNotes(),
          api.listSprints(),
          api.getTodayTasks(),
          api.getTags(),
          api.listTrash(),
          api.getSystemInfo(),
        ]);
        setProjects(nextProjects);
        setTasks(nextTasks);
        setNotes(nextNotes);
        setSprints(nextSprints);
        setTodayTasks(nextToday);
        setTags(nextTags);
        setTrash(nextTrash);
        setSystemInfo(nextInfo);
        setError(null);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to load Second Brain vault';
        setError(message);
      } finally {
        setLoading(false);
        refreshInFlightRef.current = null;
      }
    })();

    refreshInFlightRef.current = promise;
    return promise;
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseRouteFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Subscribe to SSE live vault updates (<200ms refresh) and reminders
  useEffect(() => {
    const unsubscribe = api.subscribeEvents((event) => {
      setLastEvent(event);

      if (event.event === 'reminder') {
        const toastId = `${event.id ?? 'rem'}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        setToasts((prev) => [
          ...prev,
          {
            toastId,
            taskId: event.id,
            message: event.message ?? 'Task reminder due',
            timestamp: event.timestamp,
          },
        ]);
        // Also refresh so reminder_sent flag stays updated
      }

      if (sseRefreshTimerRef.current !== null) {
        window.clearTimeout(sseRefreshTimerRef.current);
      }
      sseRefreshTimerRef.current = window.setTimeout(() => {
        sseRefreshTimerRef.current = null;
        void refreshAll();
      }, 35);
    });

    return () => {
      if (sseRefreshTimerRef.current !== null) {
        window.clearTimeout(sseRefreshTimerRef.current);
      }
      unsubscribe();
    };
  }, [refreshAll]);

  const navigate = useCallback((next: RouteState) => {
    setRoute(next);
    const nextHash = serializeRouteToHash(next);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  }, []);

  const openDrawer = useCallback((type: EntityType, id: string) => {
    setDrawerTarget({ type, id });
  }, []);

  const closeDrawer = useCallback(() => {
    setDrawerTarget(null);
  }, []);

  const openFullPage = useCallback(
    (type: EntityType, id: string) => {
      setDrawerTarget(null);
      switch (type) {
        case 'project':
          navigate({ page: 'projects', projectId: id });
          break;
        case 'task':
          navigate({ page: 'tasks', taskId: id });
          break;
        case 'note':
          navigate({ page: 'notes', noteId: id });
          break;
        case 'sprint':
          navigate({ page: 'sprints', sprintId: id });
          break;
      }
    },
    [navigate],
  );

  const createProject = useCallback(
    async (input: CreateProjectInput): Promise<ProjectWithStats> => {
      const created = await api.createProject(input);
      await refreshAll();
      return created;
    },
    [refreshAll],
  );

  const updateProject = useCallback(
    async (id: string, patch: UpdateProjectInput): Promise<ProjectWithStats> => {
      const updated = await api.updateProject(id, patch);
      await refreshAll();
      return updated;
    },
    [refreshAll],
  );

  const createTask = useCallback(
    async (input: CreateTaskInput): Promise<TaskWithStats> => {
      const created = await api.createTask(input);
      await refreshAll();
      return created;
    },
    [refreshAll],
  );

  const updateTask = useCallback(
    async (id: string, patch: UpdateTaskInput): Promise<TaskWithStats> => {
      const updated = await api.updateTask(id, patch);
      await refreshAll();
      return updated;
    },
    [refreshAll],
  );

  const linkSubtask = useCallback(
    async (parentId: string, childId: string): Promise<TaskWithStats> => {
      const updated = await api.linkSubtask(parentId, childId);
      await refreshAll();
      return updated;
    },
    [refreshAll],
  );

  const createNote = useCallback(
    async (input: CreateNoteInput): Promise<NoteWithStats> => {
      const created = await api.createNote(input);
      await refreshAll();
      return created;
    },
    [refreshAll],
  );

  const updateNote = useCallback(
    async (id: string, patch: UpdateNoteInput): Promise<NoteWithStats> => {
      const updated = await api.updateNote(id, patch);
      await refreshAll();
      return updated;
    },
    [refreshAll],
  );

  const createSprint = useCallback(
    async (input: CreateSprintInput): Promise<SprintWithStats> => {
      const created = await api.createSprint(input);
      await refreshAll();
      return created;
    },
    [refreshAll],
  );

  const updateSprint = useCallback(
    async (id: string, patch: UpdateSprintInput): Promise<SprintWithStats> => {
      const updated = await api.updateSprint(id, patch);
      await refreshAll();
      return updated;
    },
    [refreshAll],
  );

  const deleteItem = useCallback(
    async (type: EntityType, id: string): Promise<TrashItem> => {
      const item = await api.deleteEntity(type, id);
      setDrawerTarget((curr) => (curr && curr.type === type && curr.id === id ? null : curr));
      await refreshAll();
      return item;
    },
    [refreshAll],
  );

  const restoreTrashItem = useCallback(
    async (trashId: string): Promise<void> => {
      await api.restoreTrashItem(trashId);
      await refreshAll();
    },
    [refreshAll],
  );

  const purgeTrashItem = useCallback(
    async (trashId: string): Promise<void> => {
      await api.purgeTrashItem(trashId);
      await refreshAll();
    },
    [refreshAll],
  );

  const addTag = useCallback(
    async (scope: TagEntityScope, name: string, color?: string): Promise<TagConfig> => {
      const updated = await api.addTag(scope, name, color);
      setTags(updated);
      return updated;
    },
    [],
  );

  const removeTag = useCallback(async (scope: TagEntityScope, name: string): Promise<TagConfig> => {
    const updated = await api.removeTag(scope, name);
    setTags(updated);
    return updated;
  }, []);

  const uploadAsset = useCallback(async (file: File): Promise<SavedAsset> => {
    return api.uploadAsset(file);
  }, []);

  const rebuildIndex = useCallback(async (): Promise<void> => {
    await api.rebuildIndex();
    await refreshAll();
  }, [refreshAll]);

  const dismissToast = useCallback((toastId: string) => {
    setToasts((prev) => prev.filter((item) => item.toastId !== toastId));
  }, []);

  const value = useMemo<VaultContextValue>(
    () => ({
      projects,
      tasks,
      notes,
      sprints,
      todayTasks,
      tags,
      trash,
      systemInfo,
      loading,
      error,
      lastEvent,
      route,
      navigate,
      drawerTarget,
      openDrawer,
      closeDrawer,
      openFullPage,
      refreshAll,
      createProject,
      updateProject,
      createTask,
      updateTask,
      linkSubtask,
      createNote,
      updateNote,
      createSprint,
      updateSprint,
      deleteItem,
      restoreTrashItem,
      purgeTrashItem,
      addTag,
      removeTag,
      uploadAsset,
      rebuildIndex,
    }),
    [
      projects,
      tasks,
      notes,
      sprints,
      todayTasks,
      tags,
      trash,
      systemInfo,
      loading,
      error,
      lastEvent,
      route,
      navigate,
      drawerTarget,
      openDrawer,
      closeDrawer,
      openFullPage,
      refreshAll,
      createProject,
      updateProject,
      createTask,
      updateTask,
      linkSubtask,
      createNote,
      updateNote,
      createSprint,
      updateSprint,
      deleteItem,
      restoreTrashItem,
      purgeTrashItem,
      addTag,
      removeTag,
      uploadAsset,
      rebuildIndex,
    ],
  );

  return (
    <VaultContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-4 right-4 z-[60] flex max-w-sm flex-col gap-2"
          role="region"
          aria-label="Reminder notifications"
        >
          {toasts.map((toast) => (
            <div
              key={toast.toastId}
              className="flex items-start gap-3 rounded-lg border border-[#3a3a3a] bg-[#252525] p-3 shadow-2xl"
            >
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-500/15 text-amber-400">
                <Bell className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium uppercase tracking-wider text-amber-400">
                  Reminder
                </div>
                <p className="mt-0.5 text-sm text-[#e6e6e6]">{toast.message}</p>
                {toast.taskId && (
                  <button
                    type="button"
                    onClick={() => {
                      openDrawer('task', toast.taskId!);
                      dismissToast(toast.toastId);
                    }}
                    className="mt-1.5 text-xs font-medium text-blue-400 hover:text-blue-300"
                  >
                    Open task
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.toastId)}
                className="rounded p-1 text-[#8f8f8f] hover:bg-[#2f2f2f] hover:text-white"
                aria-label="Dismiss reminder"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </VaultContext.Provider>
  );
}

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error('useVault must be used within a VaultProvider');
  }
  return ctx;
}
