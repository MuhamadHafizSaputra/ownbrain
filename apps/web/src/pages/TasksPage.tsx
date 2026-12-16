import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type {
  DateClickArg,
  EventResizeDoneArg,
} from '@fullcalendar/interaction';
import type {
  EventClickArg,
  EventDropArg,
  EventInput,
} from '@fullcalendar/core';
import {
  Calendar,
  CalendarX,
  CheckCircle,
  CheckCircle2,
  Copy,
  FolderKanban,
  ListTodo,
  Maximize2,
  PanelRight,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CreateTaskInput,
  Priority,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import { api } from '../lib/api';
import type { TasksPageProps } from '../components/contracts';
import { NotionTaskArrowIcon } from '../components/NotionTaskCard';
import {
  CompletionBar,
  InlineDatePicker,
  InlineSelect,
  StatusBadge,
  TagSelector,
} from '../components/InlinePickers';
import {
  NotionPageHeader,
  NotionSectionBar,
  NotionViewToolbar,
  type NotionViewTab,
} from '../components/NotionPrimitives';
import type { CalendarEventContextMenuPayload } from '../components/TasksCalendarPanel';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';

const TasksCalendarPanel = lazy(() => import('../components/TasksCalendarPanel'));
const CenterTaskModal = lazy(() => import('../components/CenterTaskModal'));
const TaskDetailView = lazy(() => import('./TaskDetailView'));

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];

type TasksTab = 'calendar' | 'by-project' | 'completed' | 'all';

const TAB_TITLES: Record<TasksTab, string> = {
  calendar: 'Calendar',
  'by-project': 'By Project',
  completed: 'Completed Tasks',
  all: 'All Tasks',
};

function normalizeTasksTab(view?: TasksPageProps['initialView']): TasksTab {
  if (view === 'by-project' || view === 'completed' || view === 'all' || view === 'calendar') {
    return view;
  }
  return 'calendar';
}

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatCalendarDate(date: Date | null, allDay: boolean): string | null {
  if (!date) return null;
  if (allDay) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return date.toISOString();
}

function QuickAddTaskRow({
  placeholder,
  onAdd,
}: {
  placeholder: string;
  onAdd: (title: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-1.5 rounded-[4px] px-2 py-1.5 text-left font-mono text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.04] hover:text-[#e8e8e8]"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>New task</span>
      </button>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = title.trim();
        if (!trimmed) return;
        setTitle('');
        setOpen(false);
        void onAdd(trimmed);
      }}
      className="flex items-center gap-2 py-1"
    >
      <input
        autoFocus
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setOpen(false);
            setTitle('');
          }
        }}
        placeholder={placeholder}
        className="flex-1 rounded-[4px] border border-[#373737] bg-[#202020] px-2.5 py-1 font-mono text-[13px] text-[#e8e8e8] placeholder:text-[#6b6b6b] focus:border-[#2383e2] focus:outline-none"
      />
      <button
        type="submit"
        className="rounded-[4px] bg-[#2383e2] px-3 py-1 font-mono text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce]"
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setTitle('');
        }}
        className="rounded-[4px] px-2.5 py-1 font-mono text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
      >
        Cancel
      </button>
    </form>
  );
}

function TasksTable({
  items,
  emptyText,
  quickAddPlaceholder,
  createDefaults,
}: {
  items: TaskWithStats[];
  emptyText: string;
  quickAddPlaceholder: string;
  createDefaults?: Omit<CreateTaskInput, 'title'>;
}) {
  const { projects, sprints } = useVaultData();
  const { updateTask, createTask } = useVaultActions();
  const { openDrawer } = useNavigationActions();

  return (
    <div className="w-full">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left font-mono text-[13px]">
          <thead>
            <tr className="border-b border-[#2f2f2f] text-[#9b9b9b]">
              <th scope="col" className="px-3 py-2 text-[11px] font-medium">
                Task name
              </th>
              <th scope="col" className="px-3 py-2 text-[11px] font-medium">
                Status
              </th>
              <th scope="col" className="px-3 py-2 text-[11px] font-medium">
                Priority
              </th>
              <th scope="col" className="px-3 py-2 text-[11px] font-medium">
                Due
              </th>
              <th scope="col" className="px-3 py-2 text-[11px] font-medium">
                Tags
              </th>
              <th scope="col" className="px-3 py-2 text-[11px] font-medium">
                Project
              </th>
              <th scope="col" className="px-3 py-2 text-[11px] font-medium">
                Sprint
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#2f2f2f]">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-3 py-5 text-[12px] text-[#6b6b6b]">
                  {emptyText}
                </td>
              </tr>
            ) : (
              items.map((task) => (
                <tr
                  key={task.id}
                  className="sb-row-vis group transition-colors duration-120 hover:bg-white/[0.03]"
                >
                  <td className="px-3 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <NotionTaskArrowIcon className="h-3.5 w-3.5" />
                        <button
                          type="button"
                          onClick={() => openDrawer('task', task.id)}
                          className={`truncate text-left text-[13px] font-medium transition-colors duration-120 hover:underline ${
                            task.judul === 'Done'
                              ? 'text-[#6b6b6b] line-through'
                              : 'text-[#e8e8e8]'
                          }`}
                        >
                          {task.title}
                        </button>
                        {task.subtasks_count > 0 && (
                          <span className="shrink-0 rounded-[4px] bg-[#252525] px-1.5 py-0.5 text-[11px] tabular-nums text-[#9b9b9b]">
                            {task.subtasks_done_count}/{task.subtasks_count}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => openDrawer('task', task.id)}
                        className="shrink-0 rounded-[4px] border border-[#373737] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium tracking-wide text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        OPEN
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-2">
                    <InlineSelect<TaskJudul>
                      value={task.judul}
                      options={TASK_JUDUL_VALUES}
                      placeholder="Blank"
                      allowNull={true}
                      onChange={(next) => void updateTask(task.id, { judul: next })}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <InlineSelect<Priority>
                      value={task.priority}
                      options={PRIORITIES}
                      placeholder="—"
                      allowNull={true}
                      onChange={(next) => void updateTask(task.id, { priority: next })}
                    />
                  </td>
                  <td className="px-3 py-2 tabular-nums">
                    <InlineDatePicker
                      value={task.due}
                      placeholder="Set due"
                      onChange={(next) => void updateTask(task.id, { due: next })}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <TagSelector
                      scope="task"
                      value={task.tags}
                      multiple={true}
                      onChange={(next) => {
                        const arr = Array.isArray(next) ? next : next ? [next] : [];
                        void updateTask(task.id, { tags: arr });
                      }}
                    />
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Project for ${task.title}`}
                      value={task.project_id ?? ''}
                      onChange={(e) =>
                        void updateTask(task.id, {
                          project_id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="max-w-[160px] rounded-[4px] bg-transparent px-1.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-white/[0.06] focus:bg-[#252525] focus:outline-none"
                    >
                      <option value="" className="bg-[#252525] text-[#e8e8e8]">
                        —
                      </option>
                      {projects.map((p) => (
                        <option
                          key={p.id}
                          value={p.id}
                          className="bg-[#252525] text-[#e8e8e8]"
                        >
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-3 py-2">
                    <select
                      aria-label={`Sprint for ${task.title}`}
                      value={task.sprint_id ?? ''}
                      onChange={(e) =>
                        void updateTask(task.id, {
                          sprint_id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="max-w-[150px] rounded-[4px] bg-transparent px-1.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-white/[0.06] focus:bg-[#252525] focus:outline-none"
                    >
                      <option value="" className="bg-[#252525] text-[#e8e8e8]">
                        —
                      </option>
                      {sprints.map((s) => (
                        <option
                          key={s.id}
                          value={s.id}
                          className="bg-[#252525] text-[#e8e8e8]"
                        >
                          {s.title}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-[#2f2f2f] px-1 py-1.5">
        <QuickAddTaskRow
          placeholder={quickAddPlaceholder}
          onAdd={async (title) => {
            await createTask({
              judul: 'To-do',
              ...createDefaults,
              title,
            });
          }}
        />
      </div>
    </div>
  );
}

export function TasksPage({ initialView, selectedTaskId }: TasksPageProps) {
  const { tasks, projects } = useVaultData();
  const { createTask, updateTask, deleteItem, purgeTrashItem } = useVaultActions();
  const { navigate, openDrawer } = useNavigationActions();

  const [activeTab, setActiveTab] = useState<TasksTab>(() => normalizeTasksTab(initialView));
  const [noDateOpen, setNoDateOpen] = useState(false);
  const [noDateCoords, setNoDateCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const [centerModalTaskId, setCenterModalTaskId] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<CalendarEventContextMenuPayload | null>(null);

  const noDateButtonRef = useRef<HTMLButtonElement | null>(null);
  const noDatePopoverRef = useRef<HTMLDivElement | null>(null);
  const contextMenuRef = useRef<HTMLDivElement | null>(null);

  const isCalendarDraggingRef = useRef(false);
  const suppressDateClickUntilRef = useRef(0);
  const creatingCalendarTaskRef = useRef(false);
  const calendarDraftTaskIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (initialView) {
      setActiveTab(normalizeTasksTab(initialView));
    }
  }, [initialView]);

  const updateNoDatePosition = useCallback(() => {
    const rect = noDateButtonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 340;
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const left = Math.max(8, Math.min(rect.right - width, viewportW - width - 8));
    const top = Math.min(viewportH - 80, rect.bottom + 6);
    setNoDateCoords({ top, left });
  }, []);

  useEffect(() => {
    if (!noDateOpen) return;
    updateNoDatePosition();

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        noDateButtonRef.current?.contains(target) ||
        noDatePopoverRef.current?.contains(target)
      ) {
        return;
      }
      setNoDateOpen(false);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNoDateOpen(false);
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updateNoDatePosition);
    window.addEventListener('scroll', updateNoDatePosition, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updateNoDatePosition);
      window.removeEventListener('scroll', updateNoDatePosition, true);
    };
  }, [noDateOpen, updateNoDatePosition]);

  useEffect(() => {
    if (!contextMenu) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (contextMenuRef.current?.contains(target)) {
        return;
      }
      setContextMenu(null);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setContextMenu(null);
      }
    };

    const handleDismiss = () => setContextMenu(null);

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [contextMenu]);

  const calendarEvents = useMemo<EventInput[]>(() => {
    return tasks
      .filter((t) => Boolean(t.due))
      .map((t) => ({
        id: t.id,
        title: t.title,
        start: t.due!,
        end: t.due_end ?? undefined,
        allDay: !t.due!.includes('T'),
        backgroundColor: '#252525',
        borderColor:
          t.judul === 'Done'
            ? '#2f4b3c'
            : t.judul === 'In Progress'
              ? '#2a4d69'
              : '#363636',
        textColor: '#e8e8e8',
        extendedProps: { task: t },
      }));
  }, [tasks]);

  const undatedTasks = useMemo(
    () => tasks.filter((t) => !t.due),
    [tasks],
  );

  const completedTasks = useMemo(
    () =>
      tasks
        .filter((t) => t.judul === 'Done')
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [tasks],
  );

  const allTasksSorted = useMemo(() => {
    return [...tasks].sort((a, b) => {
      if (!a.due && !b.due) return a.created_at.localeCompare(b.created_at);
      if (!a.due) return 1;
      if (!b.due) return -1;
      return a.due.localeCompare(b.due);
    });
  }, [tasks]);

  if (selectedTaskId) {
    return (
      <Suspense
        fallback={
          <div className="flex h-64 items-center justify-center font-mono text-[13px] text-[#9b9b9b]">
            Loading task...
          </div>
        }
      >
        <TaskDetailView
          taskId={selectedTaskId}
          onClose={() => navigate({ page: 'tasks', view: activeTab })}
        />
      </Suspense>
    );
  }

  const createCalendarDraftOnDate = async (dateStr: string) => {
    if (creatingCalendarTaskRef.current || centerModalTaskId !== null) {
      return;
    }
    creatingCalendarTaskRef.current = true;
    try {
      const created = await createTask({
        title: 'Untitled',
        due: dateStr,
        judul: 'To-do',
      });
      calendarDraftTaskIdRef.current = created.id;
      setCenterModalTaskId(created.id);
    } finally {
      creatingCalendarTaskRef.current = false;
    }
  };

  const handleDateClick = async (arg: DateClickArg) => {
    if (
      isCalendarDraggingRef.current ||
      Date.now() < suppressDateClickUntilRef.current
    ) {
      return;
    }
    await createCalendarDraftOnDate(arg.dateStr);
  };

  const handleDayAddClick = async (dateIso: string) => {
    if (
      isCalendarDraggingRef.current ||
      Date.now() < suppressDateClickUntilRef.current
    ) {
      return;
    }
    await createCalendarDraftOnDate(dateIso);
  };

  const handleEventDrop = async (arg: EventDropArg) => {
    suppressDateClickUntilRef.current = Date.now() + 500;
    const taskId = arg.event.id;
    const existing = tasks.find((t) => t.id === taskId);
    const nextDue = formatCalendarDate(arg.event.start, arg.event.allDay);
    const nextDueEnd = arg.event.end
      ? formatCalendarDate(arg.event.end, arg.event.allDay)
      : existing?.due_end
        ? null
        : undefined;
    try {
      await updateTask(taskId, {
        due: nextDue,
        ...(nextDueEnd !== undefined ? { due_end: nextDueEnd } : {}),
      });
    } catch {
      arg.revert();
    }
  };

  const handleEventResize = async (arg: EventResizeDoneArg) => {
    suppressDateClickUntilRef.current = Date.now() + 500;
    const taskId = arg.event.id;
    const nextDueEnd = formatCalendarDate(arg.event.end, arg.event.allDay);
    try {
      await updateTask(taskId, { due_end: nextDueEnd });
    } catch {
      arg.revert();
    }
  };

  const handleEventClick = (arg: EventClickArg) => {
    setContextMenu(null);
    calendarDraftTaskIdRef.current = null;
    setCenterModalTaskId(arg.event.id);
  };

  const handleCloseCenterModal = async () => {
    const closingId = centerModalTaskId;
    const draftId = calendarDraftTaskIdRef.current;
    setCenterModalTaskId(null);
    calendarDraftTaskIdRef.current = null;

    if (!closingId || draftId !== closingId) {
      return;
    }

    // Allow any blur-triggered title save on close to settle before inspecting.
    await new Promise((resolve) => setTimeout(resolve, 80));

    let latest = tasks.find((t) => t.id === closingId);
    try {
      latest = await api.getTask(closingId);
    } catch {
      // Fallback to in-memory snapshot if fetch fails or already deleted.
    }
    if (!latest) {
      return;
    }

    const bodyTrimmed = (latest.body ?? '').trim();
    const isDefaultBody =
      bodyTrimmed === '' ||
      bodyTrimmed === "> [!question] What's up?\n>" ||
      bodyTrimmed === "> [!question] What's up?";
    const isUntouched =
      latest.title.trim() === 'Untitled' &&
      !latest.priority &&
      !latest.project_id &&
      !latest.sprint_id &&
      latest.tags.length === 0 &&
      isDefaultBody;

    if (isUntouched) {
      try {
        const trashItem = await deleteItem('task', closingId);
        await purgeTrashItem(trashItem.id);
      } catch {
        // Ignore cleanup errors if task was already removed.
      }
    }
  };

  const handleHeaderCreate = async () => {
    if (activeTab === 'calendar' && (creatingCalendarTaskRef.current || centerModalTaskId !== null)) {
      return;
    }
    creatingCalendarTaskRef.current = true;
    try {
      const created = await createTask({
        title: activeTab === 'calendar' ? 'Untitled' : 'Untitled Task',
        judul: activeTab === 'completed' ? 'Done' : 'To-do',
        due: activeTab === 'calendar' ? getLocalTodayIso() : null,
      });
      if (activeTab === 'calendar') {
        calendarDraftTaskIdRef.current = created.id;
        setCenterModalTaskId(created.id);
      } else {
        openDrawer('task', created.id);
      }
    } finally {
      creatingCalendarTaskRef.current = false;
    }
  };

  const handleDuplicateTask = async (task: TaskWithStats) => {
    setContextMenu(null);
    let bodyText: string | undefined;
    try {
      const full = await api.getTask(task.id);
      if (full.body) {
        bodyText = full.body;
      }
    } catch {
      // Duplicate frontmatter properties even if body fetch fails.
    }
    await createTask({
      title: `${task.title} (Copy)`,
      judul: task.judul ?? 'To-do',
      priority: task.priority,
      due: task.due,
      due_end: task.due_end,
      project_id: task.project_id,
      sprint_id: task.sprint_id,
      tags: task.tags,
      ...(bodyText !== undefined ? { body: bodyText } : {}),
    });
  };

  const tabs: ReadonlyArray<NotionViewTab<TasksTab>> = [
    {
      id: 'calendar',
      label: 'Calendar',
      icon: <Calendar className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'by-project',
      label: 'By Project',
      icon: <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'completed',
      label: 'Completed Tasks',
      icon: <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />,
    },
    {
      id: 'all',
      label: 'All Tasks',
      icon: <ListTodo className="h-3.5 w-3.5" aria-hidden="true" />,
    },
  ];

  const contextMenuPosition = contextMenu
    ? {
        left:
          typeof window !== 'undefined'
            ? Math.max(8, Math.min(contextMenu.x, window.innerWidth - 220))
            : contextMenu.x,
        top:
          typeof window !== 'undefined'
            ? Math.max(8, Math.min(contextMenu.y, window.innerHeight - 170))
            : contextMenu.y,
      }
    : null;

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 px-6 pt-6 pb-16 lg:px-14">
      <NotionPageHeader
        icon={<CheckCircle className="h-5 w-5 text-[#e07b39]" aria-hidden="true" />}
        title="Tasks"
      />

      <div className="space-y-2">
        <NotionSectionBar title={TAB_TITLES[activeTab]} />

        <NotionViewToolbar<TasksTab>
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={(tab) => {
            setActiveTab(tab);
            navigate({ page: 'tasks', view: tab });
          }}
          rightActions={
            <button
              ref={noDateButtonRef}
              type="button"
              data-testid="no-date-toggle"
              aria-expanded={noDateOpen}
              onClick={() => setNoDateOpen((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 font-mono text-[12px] font-medium transition-colors duration-120 ${
                noDateOpen
                  ? 'border-[#4a4a4a] bg-[#2a2a2a] text-[#e8e8e8]'
                  : 'border-[#2f2f2f] bg-[#252525] text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#e8e8e8]'
              }`}
            >
              <CalendarX className="h-3.5 w-3.5" aria-hidden="true" />
              <span>No Date ({undatedTasks.length})</span>
            </button>
          }
          onNewClick={() => void handleHeaderCreate()}
        />
      </div>

      {/* Calendar Tab — 100% full width */}
      {activeTab === 'calendar' && (
        <div className="w-full overflow-hidden rounded-[6px] border border-[#2f2f2f] bg-[#191919] p-4">
          <Suspense
            fallback={
              <div
                aria-busy="true"
                aria-label="Loading calendar"
                className="flex h-[540px] items-center justify-center rounded-[4px] bg-[#202020] font-mono text-[13px] text-[#9b9b9b]"
              >
                Loading calendar...
              </div>
            }
          >
            <TasksCalendarPanel
              events={calendarEvents}
              onDateClick={(arg) => void handleDateClick(arg)}
              onDayAddClick={(dateIso) => void handleDayAddClick(dateIso)}
              onEventClick={handleEventClick}
              onEventContextMenu={(payload) => setContextMenu(payload)}
              onEventDrop={(arg) => void handleEventDrop(arg)}
              onEventResize={(arg) => void handleEventResize(arg)}
              onInteractionStart={() => {
                isCalendarDraggingRef.current = true;
              }}
              onInteractionStop={() => {
                isCalendarDraggingRef.current = false;
                suppressDateClickUntilRef.current = Date.now() + 500;
              }}
            />
          </Suspense>
        </div>
      )}

      {/* By Project */}
      {activeTab === 'by-project' && (
        <div className="space-y-8">
          {projects.map((project) => {
            const projTasks = allTasksSorted.filter(
              (t) => t.project_id === project.id,
            );
            return (
              <section key={project.id} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] bg-[#252525] px-3 py-1.5">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <FolderKanban className="h-4 w-4 text-[#9b9b9b]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ page: 'projects', projectId: project.id })
                      }
                      className="font-mono text-[13px] font-semibold text-[#e8e8e8] hover:underline"
                    >
                      {project.title}
                    </button>
                    <StatusBadge value={project.status} />
                    <span className="font-mono text-[11px] tabular-nums text-[#9b9b9b]">
                      {projTasks.length}
                    </span>
                  </div>
                  <div className="w-36">
                    <CompletionBar
                      completion={project.completion}
                      completedCount={project.completed_tasks}
                      totalCount={project.total_tasks}
                      showLabel={true}
                    />
                  </div>
                </div>
                <TasksTable
                  items={projTasks}
                  emptyText={`No tasks in ${project.title}.`}
                  quickAddPlaceholder={`Add task to ${project.title}...`}
                  createDefaults={{ project_id: project.id }}
                />
              </section>
            );
          })}

          <section className="space-y-2">
            <div className="flex items-center gap-2.5 rounded-[4px] bg-[#252525] px-3 py-1.5">
              <span className="font-mono text-[13px] font-semibold text-[#e8e8e8]">
                Unassigned Project
              </span>
              <span className="font-mono text-[11px] tabular-nums text-[#9b9b9b]">
                {allTasksSorted.filter((t) => !t.project_id).length}
              </span>
            </div>
            <TasksTable
              items={allTasksSorted.filter((t) => !t.project_id)}
              emptyText="No unassigned tasks."
              quickAddPlaceholder="Add unassigned task..."
              createDefaults={{ project_id: null }}
            />
          </section>
        </div>
      )}

      {/* Completed Tasks */}
      {activeTab === 'completed' && (
        <TasksTable
          items={completedTasks}
          emptyText="No completed tasks yet."
          quickAddPlaceholder="Add completed task..."
          createDefaults={{ judul: 'Done' }}
        />
      )}

      {/* All Tasks (sorted due asc) */}
      {activeTab === 'all' && (
        <TasksTable
          items={allTasksSorted}
          emptyText="No tasks yet."
          quickAddPlaceholder="New task..."
          createDefaults={{ judul: 'To-do' }}
        />
      )}

      {/* No Date Popover */}
      {noDateOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={noDatePopoverRef}
            data-testid="no-date-popover"
            role="dialog"
            aria-label="Tasks without a date"
            style={{ top: noDateCoords.top, left: noDateCoords.left }}
            className="fixed z-[75] flex max-h-[460px] w-[340px] flex-col overflow-hidden rounded-[6px] border border-[#333333] bg-[#202020] shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-[#2f2f2f] px-3 py-2">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[12px] font-semibold text-[#e8e8e8]">
                  No Date
                </span>
                <span className="rounded-[4px] bg-[#252525] px-1.5 py-0.5 font-mono text-[11px] tabular-nums text-[#9b9b9b]">
                  {undatedTasks.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setNoDateOpen(false)}
                aria-label="Close No Date popover"
                className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="flex-1 divide-y divide-[#2f2f2f] overflow-y-auto px-3 py-1">
              {undatedTasks.length === 0 ? (
                <div className="py-6 text-center font-mono text-[12px] text-[#6b6b6b]">
                  All tasks have dates.
                </div>
              ) : (
                undatedTasks.map((t) => (
                  <div
                    key={t.id}
                    className="sb-card-vis flex flex-col gap-2 py-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          openDrawer('task', t.id);
                          setNoDateOpen(false);
                        }}
                        className="min-w-0 flex-1 text-left font-mono text-[12px] font-medium text-[#e8e8e8] hover:underline"
                      >
                        {t.title}
                      </button>
                      <StatusBadge value={t.judul} className="shrink-0" />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <InlineDatePicker
                        value={t.due}
                        placeholder="Assign date"
                        onChange={(next) => void updateTask(t.id, { due: next })}
                      />
                      <button
                        type="button"
                        onClick={() =>
                          void updateTask(t.id, { due: getLocalTodayIso() })
                        }
                        className="rounded-[4px] border border-[#373737] bg-[#252525] px-2 py-0.5 font-mono text-[11px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
                      >
                        Today
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>,
          document.body,
        )}

      {/* Calendar Event Right-Click Context Menu */}
      {contextMenu &&
        contextMenuPosition &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={contextMenuRef}
            data-testid="calendar-context-menu"
            role="menu"
            style={{ top: contextMenuPosition.top, left: contextMenuPosition.left }}
            className="fixed z-[85] w-52 rounded-[6px] border border-[#373737] bg-[#252525] p-1 shadow-2xl"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const taskId = contextMenu.task.id;
                setContextMenu(null);
                calendarDraftTaskIdRef.current = null;
                setCenterModalTaskId(taskId);
              }}
              className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left font-mono text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
              <span>Open in Center Modal</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const taskId = contextMenu.task.id;
                setContextMenu(null);
                openDrawer('task', taskId);
              }}
              className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left font-mono text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
            >
              <PanelRight className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
              <span>Open in Side Peek</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => void handleDuplicateTask(contextMenu.task)}
              className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left font-mono text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
            >
              <Copy className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
              <span>Duplicate</span>
            </button>
            <div className="my-1 border-t border-[#2f2f2f]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const taskId = contextMenu.task.id;
                setContextMenu(null);
                void deleteItem('task', taskId);
              }}
              className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left font-mono text-[12px] text-[#ff8a8a] transition-colors duration-120 hover:bg-[#4d2424]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Move to Trash</span>
            </button>
          </div>,
          document.body,
        )}

      {centerModalTaskId !== null && (
        <Suspense fallback={null}>
          <CenterTaskModal
            taskId={centerModalTaskId}
            onClose={() => void handleCloseCenterModal()}
            onOpenFullPage={(taskId) => {
              calendarDraftTaskIdRef.current = null;
              setCenterModalTaskId(null);
              navigate({ page: 'tasks', taskId });
            }}
            onOpenSidePeek={(taskId) => {
              calendarDraftTaskIdRef.current = null;
              setCenterModalTaskId(null);
              openDrawer('task', taskId);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default TasksPage;
