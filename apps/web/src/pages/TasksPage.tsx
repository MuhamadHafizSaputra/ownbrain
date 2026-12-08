import { useEffect, useMemo, useState } from 'react';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, {
  type DateClickArg,
  type EventResizeDoneArg,
} from '@fullcalendar/interaction';
import type { EventClickArg, EventDropArg, EventInput } from '@fullcalendar/core';
import {
  Calendar as CalendarIcon,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Plus,
} from 'lucide-react';
import type {
  CreateTaskInput,
  Priority,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import type { TasksPageProps } from '../components/contracts';
import {
  CompletionBar,
  InlineDatePicker,
  InlineSelect,
  TagSelector,
} from '../components/InlinePickers';
import { useVault } from '../context/VaultContext';
import { TaskDetailView } from './TaskDetailView';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];

type TasksTab = 'calendar' | 'by-project' | 'today' | 'completed' | 'all';

const TODAY_JUDUL_ORDER: Record<string, number> = {
  'To-do': 0,
  'In Progress': 1,
  Done: 2,
};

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

function getEventStyle(judul: TaskJudul | null): {
  backgroundColor: string;
  borderColor: string;
  textColor: string;
} {
  switch (judul) {
    case 'Done':
      return {
        backgroundColor: '#A0D2AE',
        borderColor: '#A0D2AE',
        textColor: '#05381F',
      };
    case 'In Progress':
      return {
        backgroundColor: '#72D4EE',
        borderColor: '#72D4EE',
        textColor: '#003641',
      };
    case 'Archived':
      return {
        backgroundColor: 'rgba(25, 18, 12, 0.35)',
        borderColor: 'rgba(255, 248, 245, 0.15)',
        textColor: 'rgba(255, 248, 245, 0.6)',
      };
    default:
      return {
        backgroundColor: 'rgba(25, 18, 12, 0.55)',
        borderColor: 'rgba(255, 248, 245, 0.2)',
        textColor: '#FFF8F5',
      };
  }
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
        className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-label-lg text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
      >
        <Plus className="h-3.5 w-3.5" />
        New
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
      className="flex items-center gap-2"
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
        className="flex-1 rounded-md border border-light-surface/20 bg-dark-surface/60 px-2.5 py-1.5 text-body-md text-light-surface placeholder:text-light-surface/50 focus:border-light-surface/40 focus:outline-none"
      />
      <button
        type="submit"
        className="rounded-full bg-light-surface px-3.5 py-1.5 text-label-lg font-medium text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setTitle('');
        }}
        className="rounded-full px-2.5 py-1.5 text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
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
  const { projects, sprints, updateTask, createTask, openDrawer } = useVault();

  return (
    <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35 shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-body-md">
          <thead>
            <tr className="border-b border-light-surface/15 bg-dark-surface/40 text-light-surface/80">
              <th scope="col" className="px-4 py-3 text-label-sm font-medium">Task name</th>
              <th scope="col" className="px-3 py-3 text-label-sm font-medium">Judul</th>
              <th scope="col" className="px-3 py-3 text-label-sm font-medium">Priority</th>
              <th scope="col" className="px-3 py-3 text-label-sm font-medium">Due</th>
              <th scope="col" className="px-3 py-3 text-label-sm font-medium">Tags</th>
              <th scope="col" className="px-3 py-3 text-label-sm font-medium">Project</th>
              <th scope="col" className="px-4 py-3 text-label-sm font-medium">Sprint</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-light-surface/15">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-body-md text-light-surface/65">
                  {emptyText}
                </td>
              </tr>
            ) : (
              items.map((task) => (
                <tr
                  key={task.id}
                  className="transition-colors duration-state-change ease-state-change hover:bg-dark-surface/45"
                >
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDrawer('task', task.id)}
                        className={`text-left text-body-md font-medium transition-colors duration-state-change ease-state-change hover:underline ${
                          task.judul === 'Done'
                            ? 'text-light-surface/60 line-through'
                            : 'text-light-surface'
                        }`}
                      >
                        {task.title}
                      </button>
                      {task.subtasks_count > 0 && (
                        <span className="rounded-full bg-dark-surface/50 px-2 py-0.5 text-label-sm tabular-nums text-light-surface/75">
                          {task.subtasks_done_count}/{task.subtasks_count}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3">
                    <InlineSelect<TaskJudul>
                      value={task.judul}
                      options={TASK_JUDUL_VALUES}
                      placeholder="Blank"
                      allowNull={true}
                      onChange={(next) => void updateTask(task.id, { judul: next })}
                    />
                  </td>
                  <td className="px-3 py-3">
                    <InlineSelect<Priority>
                      value={task.priority}
                      options={PRIORITIES}
                      placeholder="—"
                      allowNull={true}
                      onChange={(next) => void updateTask(task.id, { priority: next })}
                    />
                  </td>
                  <td className="px-3 py-3 tabular-nums">
                    <InlineDatePicker
                      value={task.due}
                      placeholder="Set due"
                      onChange={(next) => void updateTask(task.id, { due: next })}
                    />
                  </td>
                  <td className="px-3 py-3">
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
                  <td className="px-3 py-3">
                    <select
                      aria-label={`Project for ${task.title}`}
                      value={task.project_id ?? ''}
                      onChange={(e) =>
                        void updateTask(task.id, {
                          project_id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="max-w-[150px] rounded-md bg-transparent px-1.5 py-1 text-label-lg text-light-surface/90 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
                    >
                      <option value="" className="bg-dark-surface-container text-light-surface">
                        —
                      </option>
                      {projects.map((p) => (
                        <option
                          key={p.id}
                          value={p.id}
                          className="bg-dark-surface-container text-light-surface"
                        >
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      aria-label={`Sprint for ${task.title}`}
                      value={task.sprint_id ?? ''}
                      onChange={(e) =>
                        void updateTask(task.id, {
                          sprint_id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="max-w-[140px] rounded-md bg-transparent px-1.5 py-1 text-label-lg text-light-surface/90 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
                    >
                      <option value="" className="bg-dark-surface-container text-light-surface">
                        —
                      </option>
                      {sprints.map((s) => (
                        <option
                          key={s.id}
                          value={s.id}
                          className="bg-dark-surface-container text-light-surface"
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
      <div className="border-t border-light-surface/15 bg-dark-surface/25 px-4 py-2.5">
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
  const { tasks, todayTasks, projects, createTask, updateTask, navigate, openDrawer } =
    useVault();

  const [activeTab, setActiveTab] = useState<TasksTab>(initialView ?? 'calendar');
  const [noDateOpen, setNoDateOpen] = useState(true);
  const [clickedDate, setClickedDate] = useState<string | null>(null);
  const [dateTaskTitle, setDateTaskTitle] = useState('');

  useEffect(() => {
    if (initialView) {
      setActiveTab(initialView);
    }
  }, [initialView]);

  const calendarEvents = useMemo<EventInput[]>(() => {
    return tasks
      .filter((t) => Boolean(t.due))
      .map((t) => {
        const style = getEventStyle(t.judul);
        return {
          id: t.id,
          title: t.title,
          start: t.due!,
          end: t.due_end ?? undefined,
          allDay: !t.due!.includes('T'),
          ...style,
        };
      });
  }, [tasks]);

  const undatedTasks = useMemo(
    () => tasks.filter((t) => !t.due),
    [tasks],
  );

  const todayList = useMemo(() => {
    return todayTasks
      .filter(
        (t) => t.judul === 'To-do' || t.judul === 'In Progress' || t.judul === 'Done',
      )
      .sort((a, b) => {
        const oa = a.judul ? (TODAY_JUDUL_ORDER[a.judul] ?? 99) : 99;
        const ob = b.judul ? (TODAY_JUDUL_ORDER[b.judul] ?? 99) : 99;
        return oa - ob;
      });
  }, [todayTasks]);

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
      <TaskDetailView
        taskId={selectedTaskId}
        onClose={() => navigate({ page: 'tasks', view: activeTab })}
      />
    );
  }

  const handleDateClick = (arg: DateClickArg) => {
    setClickedDate(arg.dateStr);
    setDateTaskTitle('');
  };

  const handleCreateDatedTask = async () => {
    const title = dateTaskTitle.trim();
    if (!title || !clickedDate) return;
    const due = clickedDate;
    setClickedDate(null);
    setDateTaskTitle('');
    await createTask({
      title,
      due,
      judul: 'To-do',
    });
  };

  const handleEventDrop = async (arg: EventDropArg) => {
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
    const taskId = arg.event.id;
    const nextDueEnd = formatCalendarDate(arg.event.end, arg.event.allDay);
    try {
      await updateTask(taskId, { due_end: nextDueEnd });
    } catch {
      arg.revert();
    }
  };

  const handleEventClick = (arg: EventClickArg) => {
    openDrawer('task', arg.event.id);
  };

  const handleHeaderCreate = async () => {
    const created = await createTask({
      title: 'Untitled Task',
      judul: activeTab === 'completed' ? 'Done' : 'To-do',
      due: activeTab === 'today' ? getLocalTodayIso() : null,
    });
    openDrawer('task', created.id);
  };

  const tabs: Array<{ id: TasksTab; label: string }> = [
    { id: 'calendar', label: 'Calendar' },
    { id: 'by-project', label: 'By project' },
    { id: 'today', label: 'Today' },
    { id: 'completed', label: 'Completed Tasks' },
    { id: 'all', label: 'All tasks' },
  ];

  const openTaskCount = tasks.filter((t) => t.judul !== 'Done' && t.judul !== 'Archived').length;

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-headline text-headline-lg font-bold text-light-surface">
            Tasks
          </h1>
          <span className="font-body text-label-sm tabular-nums text-light-surface/75">
            {tasks.length} Tasks · {openTaskCount} Open
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleHeaderCreate()}
          className="inline-flex items-center gap-2 rounded-full bg-light-surface px-4 py-1.5 text-label-lg font-medium text-light-on-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
        >
          <Plus className="h-4 w-4" />
          New Task
        </button>
      </header>

      {/* Pill View Tabs */}
      <div
        role="tablist"
        aria-label="Task views"
        className="flex flex-wrap items-center gap-2 border-b border-light-surface/15 pb-3"
      >
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveTab(tab.id);
                navigate({ page: 'tasks', view: tab.id });
              }}
              className={`rounded-full px-3.5 py-1.5 text-label-lg font-medium transition-colors duration-state-change ease-state-change ${
                isActive
                  ? 'border border-light-surface/20 bg-dark-surface/50 text-light-surface shadow-sm'
                  : 'text-light-surface/85 hover:bg-light-surface/15 hover:text-light-surface'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Calendar Tab */}
      {activeTab === 'calendar' && (
        <div className="space-y-4">
          {clickedDate && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleCreateDatedTask();
              }}
              className="flex flex-wrap items-center gap-2.5 rounded-lg border border-light-surface/20 bg-dark-surface/45 px-4 py-2.5 text-body-md shadow-sm"
            >
              <CalendarIcon className="h-4 w-4 text-dark-tertiary" />
              <span className="font-medium tabular-nums text-light-surface">
                New task for {clickedDate}:
              </span>
              <input
                autoFocus
                type="text"
                value={dateTaskTitle}
                onChange={(e) => setDateTaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setClickedDate(null);
                    setDateTaskTitle('');
                  }
                }}
                placeholder="Task title..."
                className="min-w-[220px] flex-1 rounded-md border border-light-surface/20 bg-dark-surface/60 px-2.5 py-1 text-body-md text-light-surface placeholder:text-light-surface/50 focus:border-light-surface/40 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-full bg-light-surface px-3.5 py-1 text-label-lg font-medium text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setClickedDate(null);
                  setDateTaskTitle('');
                }}
                className="rounded-full px-2.5 py-1 text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
              >
                Cancel
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
            <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35 p-4 shadow-sm lg:col-span-3">
              <FullCalendar
                plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                initialView="dayGridMonth"
                headerToolbar={{
                  left: 'prev,next today',
                  center: 'title',
                  right: 'dayGridMonth,timeGridWeek',
                }}
                editable={true}
                selectable={false}
                dayMaxEvents={4}
                height="auto"
                events={calendarEvents}
                dateClick={handleDateClick}
                eventClick={handleEventClick}
                eventDrop={(arg) => void handleEventDrop(arg)}
                eventResize={(arg) => void handleEventResize(arg)}
              />
            </div>

            {/* Collapsible No Date Glass Sidebar */}
            <aside className="flex flex-col gap-3 self-start rounded-lg border border-light-surface/20 bg-dark-surface/35 p-4 shadow-sm">
              <button
                type="button"
                onClick={() => setNoDateOpen((v) => !v)}
                className="flex w-full items-center justify-between border-b border-light-surface/15 pb-2.5 text-left"
              >
                <span className="flex items-center gap-1.5">
                  {noDateOpen ? (
                    <ChevronDown className="h-4 w-4 text-light-surface/80" />
                  ) : (
                    <ChevronRight className="h-4 w-4 text-light-surface/80" />
                  )}
                  <span className="font-title text-title-md text-light-surface">
                    No Date
                  </span>
                </span>
                <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface">
                  {undatedTasks.length}
                </span>
              </button>

              {noDateOpen && (
                <div className="max-h-[540px] divide-y divide-light-surface/15 overflow-y-auto">
                  {undatedTasks.length === 0 ? (
                    <div className="py-6 text-body-md text-light-surface/65">
                      All tasks have dates.
                    </div>
                  ) : (
                    undatedTasks.map((t) => (
                      <div
                        key={t.id}
                        className="flex flex-col gap-2 py-2.5 transition-colors duration-state-change ease-state-change"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openDrawer('task', t.id)}
                            className="text-left text-body-md font-medium text-light-surface transition-colors hover:underline"
                          >
                            {t.title}
                          </button>
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-dark-surface/45 px-2 py-0.5 text-label-sm text-light-surface">
                            {t.judul ?? 'Blank'}
                          </span>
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
                            className="rounded-full bg-dark-tertiary px-2.5 py-0.5 text-label-sm font-medium text-dark-on-tertiary transition-opacity duration-state-change ease-state-change hover:opacity-90"
                          >
                            Today
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </aside>
          </div>
        </div>
      )}

      {/* By project */}
      {activeTab === 'by-project' && (
        <div className="space-y-8">
          {projects.map((project) => {
            const projTasks = allTasksSorted.filter(
              (t) => t.project_id === project.id,
            );
            return (
              <section key={project.id} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3 px-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <FolderKanban className="h-4 w-4 text-dark-secondary" />
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ page: 'projects', projectId: project.id })
                      }
                      className="font-title text-title-md text-light-surface hover:underline"
                    >
                      {project.title}
                    </button>
                    <span className="rounded-full bg-dark-surface/50 px-2.5 py-0.5 text-label-sm text-light-surface/85">
                      {project.status}
                    </span>
                    <span className="text-label-sm tabular-nums text-light-surface/70">
                      {projTasks.length} tasks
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

          <section className="space-y-3">
            <div className="flex items-center gap-2.5 px-1">
              <span className="font-title text-title-md text-light-surface/85">
                Unassigned Project
              </span>
              <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/75">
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

      {/* Today */}
      {activeTab === 'today' && (
        <TasksTable
          items={todayList}
          emptyText="No tasks due today."
          quickAddPlaceholder="Add task due today..."
          createDefaults={{ due: getLocalTodayIso(), judul: 'To-do' }}
        />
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

      {/* All tasks (sorted due asc) */}
      {activeTab === 'all' && (
        <TasksTable
          items={allTasksSorted}
          emptyText="No tasks yet."
          quickAddPlaceholder="New task..."
          createDefaults={{ judul: 'To-do' }}
        />
      )}
    </div>
  );
}

export default TasksPage;
