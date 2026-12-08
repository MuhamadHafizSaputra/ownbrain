import { useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckSquare,
  FileText,
  FolderKanban,
  Plus,
  Sparkles,
  Zap,
} from 'lucide-react';
import type {
  SprintStatus,
  SprintWithStats,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const SPRINT_STATUSES: readonly SprintStatus[] = ['Current', 'Next', 'Future', 'Past', 'Last'];
import type { DashboardPageProps } from '../components/contracts';
import { CompletionBar, InlineSelect, PageHeader } from '../components/InlinePickers';
import { useVault } from '../context/VaultContext';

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

  const navCards = [
    {
      label: 'Projects',
      count: projects.length,
      sub: `${projects.filter((p) => p.status === 'In Progress').length} in progress`,
      icon: FolderKanban,
      accent: 'text-sky-400 bg-sky-500/10 border-sky-500/20',
      onClick: () => navigate({ page: 'projects' }),
    },
    {
      label: 'Tasks',
      count: tasks.length,
      sub: `${tasks.filter((t) => t.judul !== 'Done' && t.judul !== 'Archived').length} open`,
      icon: CheckSquare,
      accent: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20',
      onClick: () => navigate({ page: 'tasks' }),
    },
    {
      label: 'Notes',
      count: notes.length,
      sub: 'Markdown vault',
      icon: FileText,
      accent: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
      onClick: () => navigate({ page: 'notes' }),
    },
    {
      label: 'Sprints',
      count: sprints.length,
      sub:
        sprints.find((s) => s.sprint_status === 'Current')?.title ??
        'No current sprint',
      icon: Zap,
      accent: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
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
    <div className="mx-auto max-w-6xl space-y-8 px-6 py-6">
      <PageHeader
        title="Second Brain"
        subtitle={todayDisplay}
        actions={
          <button
            type="button"
            onClick={() => navigate({ page: 'tasks', view: 'calendar' })}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#2f2f2f] bg-[#252525] px-3 py-1.5 text-xs font-medium text-[#e6e6e6] transition hover:border-[#404040] hover:bg-[#2f2f2f]"
          >
            <CalendarCheck className="h-3.5 w-3.5 text-sky-400" />
            Open Calendar
          </button>
        }
      />

      {/* Navigation Cards */}
      <section aria-label="Navigation" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {navCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={card.onClick}
              className="group flex items-start justify-between rounded-lg border border-[#2e2e2e] bg-[#252525] p-4 text-left transition hover:border-[#424242] hover:bg-[#2a2a2a]"
            >
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-[#9b9b9b]">
                  {card.label}
                </div>
                <div className="mt-1 text-2xl font-semibold text-[#f3f3f3]">
                  {card.count}
                </div>
                <div className="mt-1 truncate text-xs text-[#8a8a8a]">{card.sub}</div>
              </div>
              <div className={`rounded-md border p-2 ${card.accent}`}>
                <Icon className="h-4 w-4" />
              </div>
            </button>
          );
        })}
      </section>

      {/* daily tasks + daily routine */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* daily tasks (today) */}
        <section className="lg:col-span-2 rounded-lg border border-[#2e2e2e] bg-[#202020]">
          <div className="flex items-center justify-between border-b border-[#2e2e2e] px-4 py-3">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-[#f3f3f3]">daily tasks</h2>
              <span className="rounded bg-[#2a2a2a] px-1.5 py-0.5 text-[11px] text-[#9b9b9b]">
                today · {visibleTodayTasks.length}
              </span>
            </div>
            <button
              type="button"
              onClick={() => navigate({ page: 'tasks', view: 'today' })}
              className="text-xs text-[#8a8a8a] hover:text-[#e6e6e6]"
            >
              View all →
            </button>
          </div>

          <div className="divide-y divide-[#2a2a2a]">
            {visibleTodayTasks.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-[#7f7f7f]">
                No tasks due today. Add one below to plan your day.
              </div>
            ) : (
              visibleTodayTasks.map((task) => (
                <div
                  key={task.id}
                  className="flex items-center justify-between gap-3 px-4 py-2.5 transition hover:bg-[#252525]"
                >
                  <button
                    type="button"
                    onClick={() => openTask(task.id)}
                    className={`min-w-0 flex-1 truncate text-left text-sm transition hover:text-white ${
                      task.judul === 'Done'
                        ? 'text-[#7f7f7f] line-through'
                        : 'text-[#e6e6e6]'
                    }`}
                  >
                    {task.title}
                  </button>
                  <div className="flex shrink-0 items-center gap-2">
                    {task.project_title && (
                      <span className="hidden max-w-[140px] truncate rounded bg-[#2a2a2a] px-2 py-0.5 text-[11px] text-[#9b9b9b] sm:inline-block">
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

          <div className="border-t border-[#2e2e2e] px-4 py-2">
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
                  className="flex-1 rounded border border-[#3a3a3a] bg-[#191919] px-2.5 py-1 text-xs text-[#e6e6e6] placeholder-[#6e6e6e] focus:border-sky-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAddingTask(false);
                    setNewTaskTitle('');
                  }}
                  className="rounded px-2 py-1 text-xs text-[#8a8a8a] hover:text-[#e6e6e6]"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setAddingTask(true)}
                className="inline-flex items-center gap-1.5 text-xs text-[#8a8a8a] transition hover:text-[#e6e6e6]"
              >
                <Plus className="h-3.5 w-3.5" />
                New
              </button>
            )}
          </div>
        </section>

        {/* daily routine (clean empty reusable section) */}
        <section className="flex flex-col rounded-lg border border-[#2e2e2e] bg-[#202020]">
          <div className="flex items-center gap-2 border-b border-[#2e2e2e] px-4 py-3">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-[#f3f3f3]">daily routine</h2>
          </div>
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <div className="rounded-full border border-[#2f2f2f] bg-[#252525] p-3 text-[#7f7f7f]">
              <Sparkles className="h-5 w-5" />
            </div>
            <p className="mt-3 text-xs font-medium text-[#9b9b9b]">
              Clean routine slot
            </p>
            <p className="mt-1 text-[11px] text-[#6e6e6e]">
              Ready for your reusable daily habits and checklists.
            </p>
          </div>
        </section>
      </div>

      {/* active items (sprints) */}
      <section className="rounded-lg border border-[#2e2e2e] bg-[#202020]">
        <div className="flex items-center justify-between border-b border-[#2e2e2e] px-4 py-3">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-purple-400" />
            <h2 className="text-sm font-semibold text-[#f3f3f3]">active items</h2>
            <span className="rounded bg-[#2a2a2a] px-1.5 py-0.5 text-[11px] text-[#9b9b9b]">
              sprints · {sortedSprints.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate({ page: 'sprints' })}
            className="text-xs text-[#8a8a8a] hover:text-[#e6e6e6]"
          >
            View sprints →
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[#2e2e2e] text-[#8a8a8a]">
                <th className="px-4 py-2.5 font-medium">Sprint name</th>
                <th className="px-4 py-2.5 font-medium">Sprint status</th>
                <th className="px-4 py-2.5 font-medium">Dates</th>
                <th className="px-4 py-2.5 font-medium text-right">Total tasks</th>
                <th className="px-4 py-2.5 font-medium w-48">Completed tasks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#2a2a2a]">
              {sortedSprints.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-6 text-center text-[#7f7f7f]">
                    No sprints yet. Create your first sprint below.
                  </td>
                </tr>
              ) : (
                sortedSprints.map((sprint) => (
                  <tr key={sprint.id} className="transition hover:bg-[#252525]">
                    <td className="px-4 py-2.5">
                      <button
                        type="button"
                        onClick={() => openSprint(sprint.id)}
                        className="font-medium text-[#e6e6e6] hover:text-white hover:underline"
                      >
                        {sprint.title}
                      </button>
                    </td>
                    <td className="px-4 py-2.5">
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
                    <td className="px-4 py-2.5 text-[#9b9b9b]">
                      {formatDateRange(sprint.start_date, sprint.end_date)}
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums text-[#cfcfcf]">
                      {sprint.total_tasks}
                    </td>
                    <td className="px-4 py-2.5">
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

        <div className="border-t border-[#2e2e2e] px-4 py-2">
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
                className="flex-1 rounded border border-[#3a3a3a] bg-[#191919] px-2.5 py-1 text-xs text-[#e6e6e6] placeholder-[#6e6e6e] focus:border-purple-500 focus:outline-none"
              />
              <button
                type="submit"
                className="rounded bg-purple-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-purple-500"
              >
                Add sprint
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingSprint(false);
                  setNewSprintTitle('');
                }}
                className="rounded px-2 py-1 text-xs text-[#8a8a8a] hover:text-[#e6e6e6]"
              >
                Cancel
              </button>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setAddingSprint(true)}
              className="inline-flex items-center gap-1.5 text-xs text-[#8a8a8a] transition hover:text-[#e6e6e6]"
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
