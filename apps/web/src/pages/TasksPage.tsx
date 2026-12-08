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
        backgroundColor: 'rgba(34, 197, 94, 0.14)',
        borderColor: 'rgba(34, 197, 94, 0.35)',
        textColor: '#a7f3d0',
      };
    case 'In Progress':
      return {
        backgroundColor: 'rgba(35, 131, 226, 0.18)',
        borderColor: 'rgba(35, 131, 226, 0.45)',
        textColor: '#bfdbfe',
      };
    case 'Archived':
      return {
        backgroundColor: '#222222',
        borderColor: 'rgba(255, 255, 255, 0.08)',
        textColor: '#8f8f8f',
      };
    default:
      return {
        backgroundColor: '#252525',
        borderColor: 'rgba(255, 255, 255, 0.12)',
        textColor: '#ececec',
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
        className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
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
        className="flex-1 rounded-md border border-white/[0.1] bg-[#232323] px-2.5 py-1.5 text-[13px] text-[#ececec] placeholder-[#6e6e6e] focus:border-white/25 focus:outline-none"
      />
      <button
        type="submit"
        className="rounded-md bg-[#2383e2] px-3 py-1.5 text-[13px] font-medium text-white transition-colors duration-150 ease-out hover:bg-[#1d72c8]"
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setTitle('');
        }}
        className="rounded-md px-2.5 py-1.5 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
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
    <div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-white/[0.07] text-[#8f8f8f]">
              <th className="py-2.5 pr-4 font-medium">Task name</th>
              <th className="px-3 py-2.5 font-medium">Judul</th>
              <th className="px-3 py-2.5 font-medium">Priority</th>
              <th className="px-3 py-2.5 font-medium">Due</th>
              <th className="px-3 py-2.5 font-medium">Tags</th>
              <th className="px-3 py-2.5 font-medium">Project</th>
              <th className="py-2.5 pl-3 font-medium">Sprint</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {items.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-6 text-[13px] text-[#787878]">
                  {emptyText}
                </td>
              </tr>
            ) : (
              items.map((task) => (
                <tr
                  key={task.id}
                  className="transition-colors duration-150 ease-out hover:bg-white/[0.03]"
                >
                  <td className="py-2.5 pr-4">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openDrawer('task', task.id)}
                        className={`text-left font-medium transition-colors duration-150 ease-out hover:text-white hover:underline ${
                          task.judul === 'Done'
                            ? 'text-[#787878] line-through'
                            : 'text-[#ececec]'
                        }`}
                      >
                        {task.title}
                      </button>
                      {task.subtasks_count > 0 && (
                        <span className="text-[13px] tabular-nums text-[#787878]">
                          {task.subtasks_done_count}/{task.subtasks_count}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <InlineSelect<TaskJudul>
                      value={task.judul}
                      options={TASK_JUDUL_VALUES}
                      placeholder="Blank"
                      allowNull={true}
                      onChange={(next) => void updateTask(task.id, { judul: next })}
                    />
                  </td>
                  <td className="px-3 py-2.5">
                    <InlineSelect<Priority>
                      value={task.priority}
                      options={PRIORITIES}
                      placeholder="—"
                      allowNull={true}
                      onChange={(next) => void updateTask(task.id, { priority: next })}
                    />
                  </td>
                  <td className="px-3 py-2.5 tabular-nums">
                    <InlineDatePicker
                      value={task.due}
                      placeholder="Set due"
                      onChange={(next) => void updateTask(task.id, { due: next })}
                    />
                  </td>
                  <td className="px-3 py-2.5">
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
                  <td className="px-3 py-2.5">
                    <select
                      aria-label={`Project for ${task.title}`}
                      value={task.project_id ?? ''}
                      onChange={(e) =>
                        void updateTask(task.id, {
                          project_id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="max-w-[150px] rounded bg-transparent px-1.5 py-1 text-[13px] text-[#cfcfcf] transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
                    >
                      <option value="" className="bg-[#202020]">
                        —
                      </option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id} className="bg-[#202020]">
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pl-3">
                    <select
                      aria-label={`Sprint for ${task.title}`}
                      value={task.sprint_id ?? ''}
                      onChange={(e) =>
                        void updateTask(task.id, {
                          sprint_id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="max-w-[140px] rounded bg-transparent px-1.5 py-1 text-[13px] text-[#cfcfcf] transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
                    >
                      <option value="" className="bg-[#202020]">
                        —
                      </option>
                      {sprints.map((s) => (
                        <option key={s.id} value={s.id} className="bg-[#202020]">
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
      <div className="border-t border-white/[0.06] pt-2.5">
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
    <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#ececec]">
            Tasks
          </h1>
          <p className="mt-1 text-[13px] tabular-nums text-[#8f8f8f]">
            {tasks.length} tasks · {openTaskCount} open
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleHeaderCreate()}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#252525] px-3 py-1.5 text-[13px] font-medium text-[#ececec] transition-colors duration-150 ease-out hover:bg-[#2f2f2f]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Task
        </button>
      </header>

      {/* Understated View Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-white/[0.07]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setActiveTab(tab.id);
              navigate({ page: 'tasks', view: tab.id });
            }}
            className={`border-b-2 px-3 py-2 text-[13px] font-medium transition-colors duration-150 ease-out ${
              activeTab === tab.id
                ? 'border-[#ececec] text-[#ececec]'
                : 'border-transparent text-[#8f8f8f] hover:text-[#d4d4d4]'
            }`}
          >
            {tab.label}
          </button>
        ))}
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
              className="flex flex-wrap items-center gap-2.5 rounded-md border border-white/[0.1] bg-[#222222] px-4 py-2.5 text-[13px]"
            >
              <CalendarIcon className="h-4 w-4 text-[#8f8f8f]" />
              <span className="font-medium tabular-nums text-[#dcdcdc]">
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
                className="min-w-[220px] flex-1 rounded-md border border-white/[0.1] bg-[#191919] px-2.5 py-1 text-[13px] text-[#ececec] placeholder-[#6e6e6e] focus:border-white/25 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-md bg-[#2383e2] px-3 py-1 font-medium text-white transition-colors duration-150 ease-out hover:bg-[#1d72c8]"
              >
                Create
              </button>
              <button
                type="button"
                onClick={() => {
                  setClickedDate(null);
                  setDateTaskTitle('');
                }}
                className="rounded-md px-2 py-1 text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
              >
                Cancel
              </button>
            </form>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
            <div className="sb-calendar-dark lg:col-span-3">
              <style>{`
                .sb-calendar-dark .fc {
                  --fc-border-color: rgba(255, 255, 255, 0.07);
                  --fc-page-bg-color: #191919;
                  --fc-neutral-bg-color: #202020;
                  --fc-list-event-hover-bg-color: rgba(255, 255, 255, 0.04);
                  --fc-today-bg-color: rgba(255, 255, 255, 0.035);
                  --fc-button-bg-color: #232323;
                  --fc-button-border-color: rgba(255, 255, 255, 0.08);
                  --fc-button-text-color: #dcdcdc;
                  --fc-button-hover-bg-color: #2c2c2c;
                  --fc-button-hover-border-color: rgba(255, 255, 255, 0.14);
                  --fc-button-active-bg-color: #323232;
                  --fc-button-active-border-color: rgba(255, 255, 255, 0.18);
                  font-size: 13px;
                }
                .sb-calendar-dark .fc-toolbar-title {
                  font-size: 15px;
                  font-weight: 600;
                  color: #ececec;
                }
                .sb-calendar-dark .fc-col-header-cell-cushion,
                .sb-calendar-dark .fc-daygrid-day-number {
                  color: #8f8f8f;
                  text-decoration: none;
                  font-variant-numeric: tabular-nums;
                }
                .sb-calendar-dark .fc-daygrid-day:hover {
                  background-color: rgba(255, 255, 255, 0.02);
                  cursor: pointer;
                }
                .sb-calendar-dark .fc-event {
                  cursor: pointer;
                  padding: 1px 5px;
                  border-radius: 4px;
                  font-size: 13px;
                }
              `}</style>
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

            {/* Collapsible No Date Strip */}
            <aside className="self-start border-t border-white/[0.07] pt-4 lg:border-l lg:border-t-0 lg:pl-5 lg:pt-0">
              <button
                type="button"
                onClick={() => setNoDateOpen((v) => !v)}
                className="flex w-full items-center justify-between border-b border-white/[0.07] pb-2.5 text-left text-[13px] font-semibold text-[#ececec]"
              >
                <span className="flex items-center gap-1.5">
                  {noDateOpen ? (
                    <ChevronDown className="h-3.5 w-3.5 text-[#8f8f8f]" />
                  ) : (
                    <ChevronRight className="h-3.5 w-3.5 text-[#8f8f8f]" />
                  )}
                  No Date
                </span>
                <span className="font-normal tabular-nums text-[#787878]">
                  {undatedTasks.length}
                </span>
              </button>

              {noDateOpen && (
                <div className="max-h-[540px] divide-y divide-white/[0.06] overflow-y-auto">
                  {undatedTasks.length === 0 ? (
                    <div className="py-6 text-[13px] text-[#787878]">
                      All tasks have dates.
                    </div>
                  ) : (
                    undatedTasks.map((t) => (
                      <div
                        key={t.id}
                        className="space-y-1.5 py-2.5 transition-colors duration-150 ease-out hover:bg-white/[0.03]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openDrawer('task', t.id)}
                            className="text-left text-[13px] font-medium text-[#e6e6e6] hover:text-white hover:underline"
                          >
                            {t.title}
                          </button>
                          <span className="shrink-0 text-[13px] text-[#787878]">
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
                            className="rounded px-2 py-0.5 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.06] hover:text-[#ececec]"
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
              <section key={project.id} className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-2">
                  <div className="flex items-center gap-2.5">
                    <FolderKanban className="h-4 w-4 text-[#8f8f8f]" />
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ page: 'projects', projectId: project.id })
                      }
                      className="text-[15px] font-semibold text-[#ececec] hover:underline"
                    >
                      {project.title}
                    </button>
                    <span className="text-[13px] text-[#8f8f8f]">
                      {project.status}
                    </span>
                    <span className="text-[13px] tabular-nums text-[#787878]">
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

          <section className="space-y-2">
            <div className="flex items-center gap-2.5 border-b border-white/[0.07] pb-2 text-[15px] font-semibold text-[#9b9b9b]">
              <span>Unassigned Project</span>
              <span className="text-[13px] font-normal tabular-nums text-[#787878]">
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
