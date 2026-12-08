import { useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckSquare,
  FileText,
  Flame,
  FolderKanban,
  Plus,
  Send,
  Settings,
  Zap,
} from 'lucide-react';
import type {
  EntityType,
  SprintStatus,
  SprintWithStats,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import type { DashboardPageProps } from '../components/contracts';
import { GlassWindow } from '../components/GlassWorkspaceFrame';
import { CompletionBar, InlineSelect } from '../components/InlinePickers';
import { useVault } from '../context/VaultContext';

type QuickCaptureMode = 'task' | 'note' | 'project';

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

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function formatDateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '—';
  if (start && end) return `${start.slice(0, 10)} → ${end.slice(0, 10)}`;
  return (start ?? end ?? '').slice(0, 10);
}

export function DashboardPage({
  onOpenEntity,
  onOpenSettings,
}: DashboardPageProps & {
  onOpenEntity?: (type: EntityType, id: string) => void;
  onOpenSettings?: () => void;
}) {
  const {
    projects,
    tasks,
    notes,
    sprints,
    todayTasks,
    navigate,
    openDrawer,
    createProject,
    createTask,
    updateTask,
    createNote,
    createSprint,
    updateSprint,
  } = useVault();

  const [captureMode, setCaptureMode] = useState<QuickCaptureMode>('task');
  const [captureText, setCaptureText] = useState('');
  const [capturing, setCapturing] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<string | null>(null);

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

  const currentSprint = useMemo(
    () => sprints.find((s) => s.sprint_status === 'Current') ?? null,
    [sprints],
  );

  const todayDisplay = useMemo(() => {
    return new Date().toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, []);

  const greeting = useMemo(() => getTimeGreeting(), []);

  const handleQuickCaptureSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = captureText.trim();
    if (!title || capturing) return;

    setCapturing(true);
    setCaptureNotice(null);
    try {
      if (captureMode === 'task') {
        await createTask({
          title,
          due: getLocalTodayIso(),
          judul: 'To-do',
        });
        setCaptureNotice('Task added to today');
      } else if (captureMode === 'note') {
        await createNote({
          title,
          tags: ['note'],
        });
        setCaptureNotice('Note saved to vault');
      } else {
        await createProject({
          title,
          status: 'Planning',
        });
        setCaptureNotice('Project created');
      }
      setCaptureText('');
    } finally {
      setCapturing(false);
    }
  };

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

  const openTasksCount = tasks.filter(
    (t) => t.judul !== 'Done' && t.judul !== 'Archived',
  ).length;
  const doneTasksCount = tasks.filter((t) => t.judul === 'Done').length;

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
      sub: `${openTasksCount} open · ${doneTasksCount} done`,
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
      sub: currentSprint?.title ?? 'No active sprint',
      icon: Zap,
      onClick: () => navigate({ page: 'sprints' }),
    },
  ];

  return (
    <div className="flex w-full flex-col items-center gap-8">
      {/* Centered Hero Floating Directly Over the Botanical Sky */}
      <section className="relative z-10 flex max-w-2xl flex-col items-center gap-4 text-center">
        <div className="inline-flex items-center gap-2 rounded-full border border-light-surface/30 bg-dark-surface/25 px-3.5 py-1 backdrop-blur-md">
          <span className="font-body text-label-sm tabular-nums text-light-surface">
            {todayDisplay} · Second Brain
          </span>
        </div>

        <h1 className="font-headline font-bold text-display-lg-mobile text-light-surface text-balance drop-shadow-sm sm:text-display-lg">
          {greeting}, Second Brain
        </h1>

        <p className="max-w-lg font-body text-body-md text-light-surface drop-shadow-sm text-pretty">
          {visibleTodayTasks.length}{' '}
          {visibleTodayTasks.length === 1 ? 'task' : 'tasks'} queued for today ·{' '}
          {currentSprint ? currentSprint.title : 'No active sprint'}
        </p>

        <div className="mt-1 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => {
              document
                .getElementById('daily-tasks')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="inline-flex items-center gap-2 rounded-full bg-light-surface px-5 py-2 font-body text-label-lg text-light-on-surface shadow-md transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
          >
            Today&apos;s Focus
          </button>
          <button
            type="button"
            onClick={() => navigate({ page: 'sprints' })}
            className="inline-flex items-center gap-2 rounded-full border border-light-surface/35 bg-dark-surface/40 px-5 py-2 font-body text-label-lg text-light-surface backdrop-blur-md transition-colors duration-state-change ease-state-change hover:bg-dark-surface/55"
          >
            View Sprints
          </button>
        </div>
      </section>

      {/* Overlapping Frosted Quick-Capture Form */}
      <form
        onSubmit={(e) => void handleQuickCaptureSubmit(e)}
        className="relative z-20 -mb-14 flex w-full max-w-xl flex-col gap-4 rounded-xl border border-light-surface/25 bg-dark-surface/60 p-4 shadow-2xl backdrop-blur-xl"
      >
        <div className="flex items-start gap-3">
          <input
            type="text"
            data-testid="quick-capture-input"
            value={captureText}
            onChange={(e) => {
              setCaptureText(e.target.value);
              if (captureNotice) setCaptureNotice(null);
            }}
            placeholder="Capture a thought, task, or paper note into your vault..."
            className="w-full border-0 bg-transparent p-0 font-body text-body-md text-light-surface placeholder-light-surface/75 focus:outline-none focus:ring-0"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: 'task', label: 'Task', testId: 'quick-capture-mode-task' },
                { id: 'note', label: 'Note', testId: 'quick-capture-mode-note' },
                { id: 'project', label: 'Project', testId: 'quick-capture-mode-project' },
              ] as const
            ).map((mode) => {
              const active = captureMode === mode.id;
              return (
                <button
                  key={mode.id}
                  type="button"
                  data-testid={mode.testId}
                  aria-pressed={active}
                  onClick={() => setCaptureMode(mode.id)}
                  className={`inline-flex items-center rounded-full border px-3 py-1 font-body text-label-sm transition-colors duration-state-change ease-state-change ${
                    active
                      ? 'border-light-surface/40 bg-light-surface/20 text-light-surface'
                      : 'border-light-surface/15 bg-dark-surface/35 text-light-surface/75 hover:bg-light-surface/15 hover:text-light-surface'
                  }`}
                >
                  {mode.label}
                </button>
              );
            })}

            {onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Settings and Backup"
                title="Settings and Backup"
                className="ml-1 inline-flex h-8 w-8 items-center justify-center rounded-md border border-light-surface/20 bg-light-surface/10 text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/20 hover:text-light-surface"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            {captureNotice && (
              <span className="font-body text-label-sm text-dark-secondary">
                {captureNotice}
              </span>
            )}
            <button
              type="submit"
              data-testid="quick-capture-submit"
              disabled={!captureText.trim() || capturing}
              aria-label="Capture"
              className="inline-flex items-center gap-1.5 rounded-md bg-light-surface px-3.5 py-1.5 font-body text-label-lg text-light-on-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Capture
            </button>
          </div>
        </div>
      </form>

      {/* Translucent Botanical Glass Workspace Window */}
      <GlassWindow
        routeLabel="secondbrain.local/vault"
        className="max-w-6xl"
        contentClassName="p-6 pt-16 lg:p-8 lg:pt-16"
      >
        <div className="flex flex-col gap-6">
          {/* Quick-Nav Glass Cards */}
          <nav
            aria-label="Workspace overview"
            className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 lg:grid-cols-4"
          >
            {quickNavLinks.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={item.onClick}
                  className="flex h-full flex-col justify-between gap-3 rounded-lg border border-light-surface/20 bg-dark-surface/35 p-4 text-left transition-colors duration-state-change ease-state-change hover:bg-dark-surface/50"
                >
                  <div className="flex w-full items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-md bg-light-surface/15 text-light-surface">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="font-headline text-headline-md tabular-nums text-light-surface">
                      {item.count}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="font-title text-title-md text-light-surface">
                      {item.label}
                    </div>
                    <div className="truncate font-body text-body-md text-light-surface/80">
                      {item.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </nav>

          {/* Daily Tasks + Daily Routine */}
          <div id="daily-tasks" className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Daily Tasks */}
            <section className="flex flex-col gap-3 lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <CheckSquare className="h-4 w-4 text-light-surface" aria-hidden="true" />
                  <h2 className="font-headline text-headline-md text-light-surface">
                    daily tasks
                  </h2>
                  <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 font-body text-label-sm tabular-nums text-light-surface">
                    today · {visibleTodayTasks.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => navigate({ page: 'tasks', view: 'today' })}
                  className="inline-flex items-center gap-1 rounded-full bg-dark-surface/45 px-3 py-1 font-body text-label-lg text-light-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/20"
                >
                  View all
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35">
                <div className="divide-y divide-light-surface/15">
                  {visibleTodayTasks.length === 0 ? (
                    <div className="px-4 py-6 font-body text-body-md text-light-surface/70">
                      No tasks due today. Add one below or capture one above to plan your day.
                    </div>
                  ) : (
                    visibleTodayTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between gap-3 px-4 py-3 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10"
                      >
                        <button
                          type="button"
                          onClick={() => openTask(task.id)}
                          className={`min-w-0 flex-1 truncate text-left font-body text-body-md transition-colors duration-state-change ease-state-change hover:text-light-surface ${
                            task.judul === 'Done'
                              ? 'text-light-surface/65 line-through'
                              : 'text-light-surface'
                          }`}
                        >
                          {task.title}
                        </button>
                        <div className="flex shrink-0 items-center gap-3">
                          {task.project_title && (
                            <span className="hidden max-w-[160px] truncate font-body text-label-sm text-light-surface/75 sm:inline-block">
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

                <div className="border-t border-light-surface/15 px-4 py-2.5">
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
                        className="flex-1 rounded-md border border-light-surface/20 bg-dark-surface/50 px-2.5 py-1.5 font-body text-label-lg text-light-surface placeholder-light-surface/55 focus:border-light-surface/40 focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="rounded-md bg-light-surface px-3 py-1.5 font-body text-label-lg text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAddingTask(false);
                          setNewTaskTitle('');
                        }}
                        className="rounded-md px-2.5 py-1.5 font-body text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:text-light-surface"
                      >
                        Cancel
                      </button>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingTask(true)}
                      className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-body text-label-lg text-light-surface/80 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      New
                    </button>
                  )}
                </div>
              </div>
            </section>

            {/* Daily Routine */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Flame className="h-4 w-4 text-light-surface" aria-hidden="true" />
                  <h2 className="font-headline text-headline-md text-light-surface">
                    daily routine
                  </h2>
                </div>
              </div>

              <article className="flex flex-1 flex-col justify-between gap-3 rounded-lg border border-light-surface/20 bg-dark-surface/35 p-4">
                <div className="space-y-1.5">
                  <p className="font-title text-title-md text-light-surface">
                    Daily habits
                  </p>
                  <p className="font-body text-body-md text-light-surface/80">
                    Quiet space ready for your gentle recurring daily checklists.
                  </p>
                </div>
                <div className="rounded-md border border-light-surface/15 bg-dark-surface/30 px-3 py-2 font-body text-label-sm text-light-surface/70">
                  Tip: Capture recurring tasks above with today&apos;s date to keep your daily rhythm steady.
                </div>
              </article>
            </section>
          </div>

          {/* Active Items (Sprints) */}
          <section id="active-items" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Zap className="h-4 w-4 text-light-surface" aria-hidden="true" />
                <h2 className="font-headline text-headline-md text-light-surface">
                  active items
                </h2>
                <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 font-body text-label-sm tabular-nums text-light-surface">
                  sprints · {sortedSprints.length}
                </span>
              </div>
              <button
                type="button"
                onClick={() => navigate({ page: 'sprints' })}
                className="inline-flex items-center gap-1 rounded-full bg-dark-surface/45 px-3 py-1 font-body text-label-lg text-light-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/20"
              >
                View sprints
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-light-surface/15 bg-dark-surface/25">
                      <th scope="col" className="px-4 py-3 font-body text-label-sm text-light-surface/80">
                        Sprint name
                      </th>
                      <th scope="col" className="px-4 py-3 font-body text-label-sm text-light-surface/80">
                        Sprint status
                      </th>
                      <th scope="col" className="px-4 py-3 font-body text-label-sm text-light-surface/80">
                        Dates
                      </th>
                      <th
                        scope="col"
                        className="px-4 py-3 text-right font-body text-label-sm text-light-surface/80"
                      >
                        Total tasks
                      </th>
                      <th scope="col" className="w-52 px-4 py-3 font-body text-label-sm text-light-surface/80">
                        Completed tasks
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-surface/15">
                    {sortedSprints.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-4 py-6 font-body text-body-md text-light-surface/70"
                        >
                          No sprints yet. Create your first sprint below.
                        </td>
                      </tr>
                    ) : (
                      sortedSprints.map((sprint) => (
                        <tr
                          key={sprint.id}
                          className="transition-colors duration-state-change ease-state-change hover:bg-light-surface/10"
                        >
                          <td className="px-4 py-3">
                            <button
                              type="button"
                              onClick={() => openSprint(sprint.id)}
                              className="font-body text-body-md font-medium text-light-surface transition-colors duration-state-change hover:underline"
                            >
                              {sprint.title}
                            </button>
                          </td>
                          <td className="px-4 py-3">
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
                          <td className="px-4 py-3 font-body text-label-sm tabular-nums text-light-surface/85">
                            {formatDateRange(sprint.start_date, sprint.end_date)}
                          </td>
                          <td className="px-4 py-3 text-right font-body text-label-sm tabular-nums text-light-surface">
                            {sprint.total_tasks}
                          </td>
                          <td className="px-4 py-3">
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

              <div className="border-t border-light-surface/15 px-4 py-2.5">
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
                      className="flex-1 rounded-md border border-light-surface/20 bg-dark-surface/50 px-2.5 py-1.5 font-body text-label-lg text-light-surface placeholder-light-surface/55 focus:border-light-surface/40 focus:outline-none"
                    />
                    <button
                      type="submit"
                      className="rounded-md bg-light-surface px-3 py-1.5 font-body text-label-lg text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
                    >
                      Add sprint
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAddingSprint(false);
                        setNewSprintTitle('');
                      }}
                      className="rounded-md px-2.5 py-1.5 font-body text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:text-light-surface"
                    >
                      Cancel
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingSprint(true)}
                    className="inline-flex items-center gap-1.5 rounded-md px-1.5 py-1 font-body text-label-lg text-light-surface/80 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    New sprint
                  </button>
                )}
              </div>
            </div>
          </section>
        </div>
      </GlassWindow>
    </div>
  );
}

export default DashboardPage;
