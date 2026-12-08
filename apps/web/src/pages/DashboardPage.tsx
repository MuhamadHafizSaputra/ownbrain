import { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckSquare,
  FileText,
  FolderKanban,
  Plus,
  Zap,
} from 'lucide-react';
import type {
  SprintStatus,
  SprintWithStats,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import type { DashboardPageProps } from '../components/contracts';
import { CompletionBar, InlineSelect } from '../components/InlinePickers';
import { useVault } from '../context/VaultContext';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const SPRINT_STATUSES: readonly SprintStatus[] = ['Current', 'Next', 'Future', 'Past', 'Last'];

const TODAY_JUDUL_ORDER: Record<string, number> = {
  'To-do': 0,
  'In Progress': 1,
  Done: 2,
};

const SPRINT_STATUS_ORDER: Record<SprintStatus, number> = {
  Current: 0,
  Next: 1,
  Future: 2,
  Past: 3,
  Last: 4,
};

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '—';
  if (start && end) return `${start.slice(0, 10)} → ${end.slice(0, 10)}`;
  return (start ?? end ?? '').slice(0, 10);
}

export function DashboardPage({ onOpenEntity }: DashboardPageProps) {
  const {
    projects,
    tasks,
    notes,
    sprints,
    todayTasks,
    navigate,
    openDrawer,
    createTask,
    updateTask,
    createSprint,
    updateSprint,
  } = useVault();

  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingTask, setAddingTask] = useState(false);
  const [newSprintTitle, setNewSprintTitle] = useState('');
  const [addingSprint, setAddingSprint] = useState(false);

  const openTask = (taskId: string) => {
    if (onOpenEntity) {
      onOpenEntity('task', taskId);
    } else {
      openDrawer('task', taskId);
    }
  };

  const openSprint = (sprintId: string) => {
    if (onOpenEntity) {
      onOpenEntity('sprint', sprintId);
    } else {
      navigate({ page: 'sprints', sprintId });
    }
  };

  const visibleTodayTasks = useMemo<TaskWithStats[]>(() => {
    return todayTasks
      .filter(
        (t) => t.judul === 'To-do' || t.judul === 'In Progress' || t.judul === 'Done',
      )
      .sort((a, b) => {
        const orderA = a.judul ? (TODAY_JUDUL_ORDER[a.judul] ?? 99) : 99;
        const orderB = b.judul ? (TODAY_JUDUL_ORDER[b.judul] ?? 99) : 99;
        if (orderA !== orderB) return orderA - orderB;
        return a.created_at.localeCompare(b.created_at);
      });
  }, [todayTasks]);

  const sortedSprints = useMemo<SprintWithStats[]>(() => {
    return [...sprints].sort((a, b) => {
      const orderA = SPRINT_STATUS_ORDER[a.sprint_status] ?? 99;
      const orderB = SPRINT_STATUS_ORDER[b.sprint_status] ?? 99;
      if (orderA !== orderB) return orderA - orderB;
      return (a.start_date ?? '9999-12-31').localeCompare(b.start_date ?? '9999-12-31');
    });
  }, [sprints]);

  const handleQuickCreateTodayTask = async () => {
    const title = newTaskTitle.trim();
    if (!title) return;
    setNewTaskTitle('');
    setAddingTask(false);
    await createTask({
      title,
      due: getLocalTodayIso(),
      judul: 'To-do',
    });
  };

  const handleQuickCreateSprint = async () => {
    const title = newSprintTitle.trim();
    if (!title) return;
    setNewSprintTitle('');
    setAddingSprint(false);
    await createSprint({
      title,
      sprint_status: 'Future',
    });
  };

  const quickNavLinks = [
    {
      label: 'Projects',
      count: projects.length,
      sub: `${projects.filter((p) => p.status === 'In Progress').length} in progress`,
      icon: FolderKanban,
      onClick: () => navigate({ page: 'projects' }),
    },
    {
      label: 'Tasks',
      count: tasks.length,
      sub: `${tasks.filter((t) => t.judul !== 'Done' && t.judul !== 'Archived').length} open`,
      icon: CheckSquare,
      onClick: () => navigate({ page: 'tasks' }),
    },
    {
      label: 'Notes',
      count: notes.length,
      sub: 'Markdown vault',
      icon: FileText,
      onClick: () => navigate({ page: 'notes' }),
    },
    {
      label: 'Sprints',
      count: sprints.length,
      sub:
        sprints.find((s) => s.sprint_status === 'Current')?.title ??
        'No current sprint',
      icon: Zap,
      onClick: () => navigate({ page: 'sprints' }),
    },
  ];

  const todayDisplay = useMemo(() => {
    return new Date().toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, []);

  return (
    <div className="mx-auto max-w-6xl space-y-10 px-6 py-8">
      {/* Calm Workspace Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-5">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#ececec]">
            Second Brain
          </h1>
          <p className="mt-1 text-[13px] tabular-nums text-[#8f8f8f]">
            {todayDisplay}
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate({ page: 'tasks', view: 'calendar' })}
          className="inline-flex items-center gap-2 rounded-md border border-white/[0.08] bg-[#252525] px-3 py-1.5 text-[13px] font-medium text-[#e2e2e2] transition-colors duration-150 ease-out hover:bg-[#2e2e2e]"
        >
          <CalendarCheck className="h-4 w-4 text-[#8f8f8f]" />
          Open Calendar
        </button>
      </header>

      {/* Minimal Monochrome Quick-Nav Row */}
      <nav
        aria-label="Navigation"
        className="grid grid-cols-1 gap-1 border-b border-white/[0.07] pb-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-4"
      >
        {quickNavLinks.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="group flex items-center justify-between gap-3 rounded-md px-3 py-2.5 text-left transition-colors duration-150 ease-out hover:bg-white/[0.04]"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0 text-[#8f8f8f] transition-colors duration-150 ease-out group-hover:text-[#ececec]" />
                <div className="min-w-0">
                  <div className="text-[14px] font-medium text-[#ececec]">
                    {item.label}
                  </div>
                  <div className="truncate text-[13px] text-[#787878]">
                    {item.sub}
                  </div>
                </div>
              </div>
              <span className="shrink-0 text-[13px] font-medium tabular-nums text-[#8f8f8f] transition-colors duration-150 ease-out group-hover:text-[#cfcfcf]">
                {item.count}
              </span>
            </button>
          );
        })}
      </nav>

      {/* daily tasks + daily routine */}
      <div className="grid grid-cols-1 gap-10 lg:grid-cols-3">
        {/* daily tasks (today) */}
        <section className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
            <div className="flex items-center gap-2.5">
              <CheckSquare className="h-4 w-4 text-[#8f8f8f]" />
              <h2 className="text-[15px] font-semibold text-[#ececec]">daily tasks</h2>
              <span className="text-[13px] tabular-nums text-[#787878]">
                today · {visibleTodayTasks.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'tasks', view: 'today' })}
              className="text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
            >
              View all →
            </button>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {visibleTodayTasks.length === 0 ? (
              <div className="py-6 text-[13px] text-[#787878]">
                No tasks due today. Add one below to plan your day.
              </div>
            ) : (
              visibleTodayTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-3 px-1 py-2.5 transition-colors duration-150 ease-out hover:bg-white/[0.03]"
                >
                  <button
                    type="button"
                    onClick={() => openTask(task.id)}
                    className={`min-w-0 flex-1 truncate text-left text-[14px] transition-colors duration-150 ease-out hover:text-white ${
                      task.judul === 'Done'
                        ? 'text-[#787878] line-through'
                        : 'text-[#e6e6e6]'
                    }`}
                  >
                    {task.title}
                  </button>
                  <div className="flex shrink-0 items-center gap-3">
                    {task.project_title && (
                      <span className="hidden max-w-[160px] truncate text-[13px] text-[#787878] sm:inline-block">
                        {task.project_title}
                      </span>
                    )}
                    <InlineSelect<TaskJudul>
                      value={task.judul}
                      options={TASK_JUDUL_VALUES}
                      allowNull={false}
                      onChange={(next) => {
                        if (next) void updateTask(task.id, { judul: next });
                      }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="border-t border-white/[0.06] pt-2.5">
            {addingTask ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleQuickCreateTodayTask();
                }}
                className="flex items-center gap-2"
              >
                <input
                  autoFocus
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setAddingTask(false);
                      setNewTaskTitle('');
                    }
                  }}
                  placeholder="Task name (sets due = today)..."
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
                    setAddingTask(false);
                    setNewTaskTitle('');
                  }}
                  className="rounded-md px-2.5 py-1.5 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAddingTask(true)}
                className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>
            )}
          </div>
        </section>

        {/* daily routine (calm minimal empty section) */}
        <section className="flex flex-col">
          <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
            <h2 className="text-[15px] font-semibold text-[#ececec]">daily routine</h2>
          </div>
          <div className="py-6">
            <p className="text-[13px] font-medium text-[#9b9b9b]">
              Daily habits
            </p>
            <p className="mt-1 text-[13px] text-[#787878]">
              Quiet space ready for your recurring daily checklists.
            </p>
          </div>
        </section>
      </div>

      {/* active items (sprints) */}
      <section>
        <div className="flex items-center justify-between border-b border-white/[0.07] pb-2.5">
          <div className="flex items-center gap-2.5">
            <Zap className="h-4 w-4 text-[#8f8f8f]" />
            <h2 className="text-[15px] font-semibold text-[#ececec]">active items</h2>
            <span className="text-[13px] tabular-nums text-[#787878]">
              sprints · {sortedSprints.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'sprints' })}
            className="text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
          >
            View sprints →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-white/[0.07] text-[#8f8f8f]">
                <th className="py-2.5 pr-4 font-medium">Sprint name</th>
                <th className="px-3 py-2.5 font-medium">Sprint status</th>
                <th className="px-3 py-2.5 font-medium">Dates</th>
                <th className="px-3 py-2.5 text-right font-medium">Total tasks</th>
                <th className="w-48 py-2.5 pl-3 font-medium">Completed tasks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {sortedSprints.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-[13px] text-[#787878]">
                    No sprints yet. Create your first sprint below.
                  </td>
                </tr>
              ) : (
                sortedSprints.map((sprint) => (
                  <tr
                    key={sprint.id}
                    className="transition-colors duration-150 ease-out hover:bg-white/[0.03]"
                  >
                    <td className="py-2.5 pr-4">
                      <button
                        type="button"
                        onClick={() => openSprint(sprint.id)}
                        className="font-medium text-[#ececec] transition-colors duration-150 ease-out hover:text-white hover:underline"
                      >
                        {sprint.title}
                      </button>
                    </td>
                    <td className="px-3 py-2.5">
                      <InlineSelect<SprintStatus>
                        value={sprint.sprint_status}
                        options={SPRINT_STATUSES}
                        allowNull={false}
                        onChange={(next) => {
                          if (next) {
                            void updateSprint(sprint.id, { sprint_status: next });
                          }
                        }}
                      />
                    </td>
                    <td className="px-3 py-2.5 tabular-nums text-[#8f8f8f]">
                      {formatDateRange(sprint.start_date, sprint.end_date)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-[#cfcfcf]">
                      {sprint.total_tasks}
                    </td>
                    <td className="py-2.5 pl-3">
                      <CompletionBar
                        completion={sprint.completion}
                        completedCount={sprint.completed_tasks}
                        totalCount={sprint.total_tasks}
                        showLabel={true}
                      />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="border-t border-white/[0.06] pt-2.5">
          {addingSprint ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleQuickCreateSprint();
              }}
              className="flex items-center gap-2"
            >
              <input
                autoFocus
                type="text"
                value={newSprintTitle}
                onChange={(e) => setNewSprintTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setAddingSprint(false);
                    setNewSprintTitle('');
                  }
                }}
                placeholder="Sprint name..."
                className="flex-1 rounded-md border border-white/[0.1] bg-[#232323] px-2.5 py-1.5 text-[13px] text-[#ececec] placeholder-[#6e6e6e] focus:border-white/25 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded-md bg-[#2383e2] px-3 py-1.5 text-[13px] font-medium text-white transition-colors duration-150 ease-out hover:bg-[#1d72c8]"
              >
                Add sprint
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingSprint(false);
                  setNewSprintTitle('');
                }}
                className="rounded-md px-2.5 py-1.5 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingSprint(true)}
              className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
            >
              <Plus className="h-3.5 w-3.5" />
              New sprint
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export default DashboardPage;
