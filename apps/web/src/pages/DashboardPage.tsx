import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Flame,
  Plus,
  Target,
  Zap,
} from 'lucide-react';
import {
  PRIORITIES,
  PROJECT_STATUSES,
  SPRINT_STATUSES,
  TASK_JUDUL_VALUES,
  type EntityType,
  type Priority,
  type ProjectStatus,
  type ProjectWithStats,
  type SprintStatus,
  type SprintWithStats,
  type TaskJudul,
  type TaskWithStats,
} from '@second-brain/core';
import { api } from '../lib/api';
import type { DashboardPageProps } from '../components/contracts';
import {
  CompletionBar,
  InlineDatePicker,
  InlineSelect,
  PriorityBadge,
} from '../components/InlinePickers';
import { LazyMarkdownBlockEditor } from '../components/LazyMarkdownBlockEditor';
import { OwnBrainMark } from '../components/OwnBrainLogo';
import { VaultOnboardingBanner } from '../components/VaultOnboardingBanner';
import {
  CircularProgressRing,
  NotionPageCover,
  NotionPageHeader,
  NotionSectionBar,
  NotionViewToolbar,
  type NotionViewTab,
} from '../components/NotionPrimitives';
import { useTheme } from '../context/ThemeContext';
import {
  useNavigationActions,
  useVaultActions,
  useVaultData,
} from '../context/VaultContext';

type DailyTasksTab = 'today' | 'all-today' | 'table';
type ActiveItemsTab = 'sprints' | 'projects' | 'tasks';

const JUDUL_ORDER: Record<string, number> = {
  'To-do': 0,
  'In Progress': 1,
  Done: 2,
  Archived: 3,
};

const SPRINT_STATUS_ORDER: Record<SprintStatus, number> = {
  Current: 0,
  Next: 1,
  Future: 2,
  Past: 3,
  Last: 4,
};

const PROJECT_STATUS_ORDER: Record<ProjectStatus, number> = {
  'In Progress': 0,
  Planning: 1,
  Done: 2,
  Archived: 3,
};

function getLocalTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;

function formatCompactDate(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return iso.slice(0, 10);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const month = SHORT_MONTHS[monthIdx];
  return month ? `${month} ${day}` : iso.slice(0, 10);
}

function formatDateRange(start: string | null, end: string | null): string {
  if (!start && !end) return '—';
  if (start && end) return `${formatCompactDate(start)} → ${formatCompactDate(end)}`;
  return formatCompactDate(start ?? end ?? '');
}

function compareTasksForHome(a: TaskWithStats, b: TaskWithStats): number {
  const orderA = a.judul ? (JUDUL_ORDER[a.judul] ?? 99) : 2;
  const orderB = b.judul ? (JUDUL_ORDER[b.judul] ?? 99) : 2;
  if (orderA !== orderB) return orderA - orderB;
  const dueA = a.due ? a.due.slice(0, 10) : '9999-12-31';
  const dueB = b.due ? b.due.slice(0, 10) : '9999-12-31';
  if (dueA !== dueB) return dueA.localeCompare(dueB);
  return a.created_at.localeCompare(b.created_at);
}

function InlineNewRow({
  buttonLabel,
  placeholder,
  onSubmitTitle,
}: {
  buttonLabel: string;
  placeholder: string;
  onSubmitTitle: (title: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const commit = async () => {
    const trimmed = value.trim();
    if (!trimmed) {
      return;
    }
    setValue('');
    await onSubmitTitle(trimmed);
    inputRef.current?.focus();
  };

  if (!editing) {
    return (
      <div className="border-t border-[#2f2f2f] py-1">
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="inline-flex w-full items-center gap-1.5 rounded-[4px] px-1.5 py-1.5 text-left text-[12.5px] text-[#6b6b6b] transition-colors duration-120 hover:bg-white/[0.04] hover:text-[#e8e8e8]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{buttonLabel}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="border-t border-[#2f2f2f] py-1">
      <input
        ref={inputRef}
        autoFocus
        type="text"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onBlur={() => {
          if (!value.trim()) {
            setEditing(false);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void commit();
          } else if (e.key === 'Escape') {
            setValue('');
            setEditing(false);
          }
        }}
        placeholder={placeholder}
        className="w-full rounded-[4px] border border-[#2383e2] bg-[#202020] px-2 py-1 text-[13px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
      />
    </div>
  );
}

export function DashboardPage({
  onOpenEntity,
}: DashboardPageProps & {
  onOpenEntity?: (type: EntityType, id: string) => void;
  onOpenSettings?: () => void;
}) {
  const { projects, tasks, sprints, systemInfo, lastEvent } = useVaultData();
  const {
    createProject,
    updateProject,
    createTask,
    updateTask,
    createSprint,
    updateSprint,
    uploadAsset,
  } = useVaultActions();
  const { navigate, openDrawer } = useNavigationActions();
  const { covers } = useTheme();

  const [dailyTasksTab, setDailyTasksTab] = useState<DailyTasksTab>('today');
  const [activeItemsTab, setActiveItemsTab] = useState<ActiveItemsTab>('sprints');

  const [routineText, setRoutineText] = useState('');
  const [routineSaveState, setRoutineSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    'idle',
  );
  const routineTimerRef = useRef<number | null>(null);
  const lastSavedRoutineRef = useRef<string>('');
  const routineTextRef = useRef<string>('');
  routineTextRef.current = routineText;

  const saveRoutineNow = useCallback(async (nextText: string) => {
    if (nextText === lastSavedRoutineRef.current) {
      return;
    }
    setRoutineSaveState('saving');
    try {
      const saved = await api.saveDailyRoutine(nextText);
      lastSavedRoutineRef.current = saved.content;
      setRoutineSaveState('saved');
    } catch {
      setRoutineSaveState('error');
    }
  }, []);

  const routineRefreshToken =
    lastEvent && (lastEvent.event === 'switched' || lastEvent.event === 'rebuild')
      ? lastEvent.timestamp
      : '';

  useEffect(() => {
    let active = true;
    void api
      .getDailyRoutine()
      .then((res) => {
        if (!active) return;
        setRoutineText(res.content);
        routineTextRef.current = res.content;
        lastSavedRoutineRef.current = res.content;
        setRoutineSaveState('idle');
      })
      .catch(() => {
        // Ignore initial load failure; user can still edit and save later
      });

    return () => {
      active = false;
      if (routineTimerRef.current !== null) {
        window.clearTimeout(routineTimerRef.current);
        routineTimerRef.current = null;
      }
    };
  }, [systemInfo?.vault_path, routineRefreshToken]);

  useEffect(() => {
    return () => {
      if (routineTimerRef.current !== null) {
        window.clearTimeout(routineTimerRef.current);
        routineTimerRef.current = null;
      }
      if (routineTextRef.current !== lastSavedRoutineRef.current) {
        void api.saveDailyRoutine(routineTextRef.current).catch(() => {});
      }
    };
  }, []);

  const handleRoutineChange = useCallback(
    (nextValue: string) => {
      setRoutineText(nextValue);
      routineTextRef.current = nextValue;
      if (routineSaveState !== 'idle') {
        setRoutineSaveState('idle');
      }
      if (routineTimerRef.current !== null) {
        window.clearTimeout(routineTimerRef.current);
      }
      routineTimerRef.current = window.setTimeout(() => {
        routineTimerRef.current = null;
        void saveRoutineNow(routineTextRef.current);
      }, 500);
    },
    [routineSaveState, saveRoutineNow],
  );

  const handleRoutineBlur = useCallback(() => {
    if (routineTimerRef.current !== null) {
      window.clearTimeout(routineTimerRef.current);
      routineTimerRef.current = null;
    }
    void saveRoutineNow(routineTextRef.current);
  }, [saveRoutineNow]);

  const openEntity = useCallback(
    (type: EntityType, id: string) => {
      if (onOpenEntity) {
        onOpenEntity(type, id);
      } else {
        openDrawer(type, id);
      }
    },
    [onOpenEntity, openDrawer],
  );

  const todayIso = getLocalTodayIso();

  const incompleteTodayTasks = useMemo<TaskWithStats[]>(() => {
    return tasks
      .filter(
        (t) =>
          Boolean(t.due) &&
          t.due!.slice(0, 10) === todayIso &&
          (t.judul === 'To-do' || t.judul === 'In Progress'),
      )
      .sort(compareTasksForHome);
  }, [tasks, todayIso]);

  const allTodayTasks = useMemo<TaskWithStats[]>(() => {
    return tasks
      .filter(
        (t) =>
          Boolean(t.due) &&
          t.due!.slice(0, 10) === todayIso &&
          (t.judul === 'To-do' || t.judul === 'In Progress' || t.judul === 'Done'),
      )
      .sort(compareTasksForHome);
  }, [tasks, todayIso]);

  const openTasks = useMemo<TaskWithStats[]>(() => {
    return tasks
      .filter((t) => t.judul !== 'Done' && t.judul !== 'Archived')
      .sort(compareTasksForHome);
  }, [tasks]);

  const displayedDailyTasks = useMemo<TaskWithStats[]>(() => {
    switch (dailyTasksTab) {
      case 'today':
        return incompleteTodayTasks;
      case 'all-today':
        return allTodayTasks;
      case 'table':
        return openTasks;
    }
  }, [dailyTasksTab, incompleteTodayTasks, allTodayTasks, openTasks]);

  const sortedSprints = useMemo<SprintWithStats[]>(() => {
    return [...sprints].sort((a, b) => {
      const orderA = SPRINT_STATUS_ORDER[a.sprint_status] ?? 99;
      const orderB = SPRINT_STATUS_ORDER[b.sprint_status] ?? 99;
      if (orderA !== orderB) return orderA - orderB;
      return (a.start_date ?? '9999-12-31').localeCompare(b.start_date ?? '9999-12-31');
    });
  }, [sprints]);

  const activeProjects = useMemo<ProjectWithStats[]>(() => {
    return projects
      .filter((p) => p.status === 'Planning' || p.status === 'In Progress')
      .sort((a, b) => {
        const orderA = PROJECT_STATUS_ORDER[a.status] ?? 99;
        const orderB = PROJECT_STATUS_ORDER[b.status] ?? 99;
        if (orderA !== orderB) return orderA - orderB;
        return a.title.localeCompare(b.title);
      });
  }, [projects]);

  const handleCreateDailyTaskAndOpen = async () => {
    const created = await createTask({
      title: 'Untitled',
      due: getLocalTodayIso(),
      judul: 'To-do',
    });
    openDrawer('task', created.id);
  };

  const handleCreateActiveItemAndOpen = async () => {
    if (activeItemsTab === 'sprints') {
      const created = await createSprint({
        title: 'Untitled Sprint',
        sprint_status: 'Future',
      });
      openDrawer('sprint', created.id);
      return;
    }
    if (activeItemsTab === 'projects') {
      const created = await createProject({
        title: 'Untitled Project',
        status: 'Planning',
      });
      openDrawer('project', created.id);
      return;
    }
    const created = await createTask({
      title: 'Untitled',
      judul: 'To-do',
    });
    openDrawer('task', created.id);
  };

  const dailyTasksTabs: ReadonlyArray<NotionViewTab<DailyTasksTab>> = [
    { id: 'today', label: 'Today', count: incompleteTodayTasks.length },
    { id: 'all-today', label: 'All Today', count: allTodayTasks.length },
    { id: 'table', label: 'Table', count: openTasks.length },
  ];

  const activeItemsTabs: ReadonlyArray<NotionViewTab<ActiveItemsTab>> = [
    {
      id: 'sprints',
      label: 'Sprints',
      icon: <Zap className="h-3.5 w-3.5 text-[#e2a03f]" aria-hidden="true" />,
      count: sortedSprints.length,
    },
    {
      id: 'projects',
      label: 'Projects',
      icon: <Target className="h-3.5 w-3.5 text-[#e07c45]" aria-hidden="true" />,
      count: activeProjects.length,
    },
    {
      id: 'tasks',
      label: 'Tasks',
      icon: <CheckCircle2 className="h-3.5 w-3.5 text-[#e2a03f]" aria-hidden="true" />,
      count: openTasks.length,
    },
  ];

  const workspaceShortcuts = [
    {
      label: 'Projects',
      icon: Target,
      iconClass: 'text-[#e07c45]',
      onClick: () => navigate({ page: 'projects' }),
    },
    {
      label: 'Tasks',
      icon: CheckCircle2,
      iconClass: 'text-[#e2a03f]',
      onClick: () => navigate({ page: 'tasks' }),
    },
    {
      label: 'Notes',
      icon: FileText,
      iconClass: 'text-[#e07c45]',
      onClick: () => navigate({ page: 'notes' }),
    },
    {
      label: 'Sprints',
      icon: Zap,
      iconClass: 'text-[#e2a03f]',
      onClick: () => navigate({ page: 'sprints' }),
    },
  ];

  const hasCover = Boolean(covers.dashboard);

  return (
    <div className="w-full bg-[#191919]">
      <NotionPageCover
        pageKey="dashboard"
        className={!hasCover ? 'mx-auto max-w-[1360px] px-6 lg:px-14' : ''}
      />

      <div className="mx-auto max-w-[1360px] px-6 pb-16 lg:px-14">
        <NotionPageHeader
          hasCover={hasCover}
          icon={<OwnBrainMark className="h-6 w-6" />}
          title="OwnBrain"
        />

        <VaultOnboardingBanner />

        {/* 4-Column Navigation Link Row */}
        <nav
          aria-label="Workspace shortcuts"
          className="my-6 grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          {workspaceShortcuts.map((shortcut) => {
            const Icon = shortcut.icon;
            return (
              <button
                key={shortcut.label}
                type="button"
                onClick={shortcut.onClick}
                className="flex items-center gap-2.5 rounded-[6px] border border-[#2f2f2f] bg-[#202020] px-3 py-2 text-left text-[13px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2a2a2a]"
              >
                <Icon className={`h-4 w-4 shrink-0 ${shortcut.iconClass}`} aria-hidden="true" />
                <span className="truncate">{shortcut.label}</span>
              </button>
            );
          })}
        </nav>

        {/* 2-Column Main Grid */}
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-2">
          {/* Left Column: Daily Tasks + Daily Routine */}
          <div className="min-w-0">
            <section id="daily-tasks" aria-label="Daily Tasks">
              <NotionSectionBar
                title="Daily Tasks"
                icon={<CheckCircle2 className="h-3.5 w-3.5 text-[#e2a03f]" aria-hidden="true" />}
              />

              <NotionViewToolbar
                tabs={dailyTasksTabs}
                activeTab={dailyTasksTab}
                onTabChange={setDailyTasksTab}
                onNewClick={() => void handleCreateDailyTaskAndOpen()}
                className="mt-1.5"
              />

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#2f2f2f] text-[11px] font-medium text-[#9b9b9b]">
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Task Name
                      </th>
                      <th scope="col" className="w-[140px] py-2 pl-3 font-medium">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2f2f2f]">
                    {displayedDailyTasks.length === 0 ? (
                      <tr>
                        <td
                          colSpan={2}
                          className="py-4 text-[12.5px] text-[#6b6b6b]"
                        >
                          No tasks in this view.
                        </td>
                      </tr>
                    ) : (
                      displayedDailyTasks.map((task) => (
                        <tr
                          key={task.id}
                          className="sb-row-vis group transition-colors duration-120 hover:bg-white/[0.03]"
                        >
                          <td className="py-2 pr-3">
                            <div className="flex min-w-0 items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => openDrawer('task', task.id)}
                                className={`min-w-0 flex-1 truncate text-left text-[13px] transition-colors duration-120 hover:underline ${
                                  task.judul === 'Done'
                                    ? 'text-[#6b6b6b] line-through'
                                    : 'text-[#e8e8e8]'
                                }`}
                              >
                                {task.title}
                              </button>
                              <button
                                type="button"
                                onClick={() => openDrawer('task', task.id)}
                                aria-label={`Open ${task.title}`}
                                className="shrink-0 rounded-[4px] border border-[#373737] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium tracking-wider text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100 focus:opacity-100"
                              >
                                OPEN
                              </button>
                            </div>
                          </td>
                          <td className="py-2 pl-3">
                            <InlineSelect<TaskJudul>
                              value={task.judul}
                              options={TASK_JUDUL_VALUES}
                              allowNull={false}
                              onChange={(next) => {
                                if (next) void updateTask(task.id, { judul: next });
                              }}
                            />
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              <InlineNewRow
                buttonLabel="New task"
                placeholder="New task due today..."
                onSubmitTitle={async (title) => {
                  await createTask({
                    title,
                    due: getLocalTodayIso(),
                    judul: 'To-do',
                  });
                }}
              />
            </section>

            <section aria-label="Daily Routine" className="mt-8">
              <NotionSectionBar
                title="Daily Routine"
                icon={<Flame className="h-3.5 w-3.5 text-[#e07c45]" aria-hidden="true" />}
                right={
                  <>
                    {routineSaveState === 'saving' && (
                      <span className="text-[11px] font-normal text-[#9b9b9b]">Saving...</span>
                    )}
                    {routineSaveState === 'saved' && (
                      <span className="text-[11px] font-normal text-[#4dab9a]">Saved</span>
                    )}
                    {routineSaveState === 'error' && (
                      <span className="text-[11px] font-normal text-[#eb5757]">Save failed</span>
                    )}
                  </>
                }
              />

              <div
                data-testid="daily-routine-editor"
                aria-label="Daily Routine"
                onBlur={handleRoutineBlur}
                className="mt-2"
              >
                <LazyMarkdownBlockEditor
                  markdown={routineText}
                  onChange={handleRoutineChange}
                  onUploadAsset={uploadAsset}
                  placeholder="Write your daily routine, or press '/' for blocks..."
                  minHeight={180}
                  className="sb-editor-shell-flat"
                />
              </div>
            </section>
          </div>

          {/* Right Column: Active Items */}
          <div className="min-w-0">
            <section id="active-items" aria-label="Active Items">
              <NotionSectionBar
                title="Active Items"
                icon={<Zap className="h-3.5 w-3.5 text-[#e2a03f]" aria-hidden="true" />}
              />

              <NotionViewToolbar
                tabs={activeItemsTabs}
                activeTab={activeItemsTab}
                onTabChange={setActiveItemsTab}
                onNewClick={() => void handleCreateActiveItemAndOpen()}
                className="mt-1.5"
              />

              {activeItemsTab === 'sprints' && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#2f2f2f] text-[11px] font-medium text-[#9b9b9b]">
                          <th scope="col" className="py-2 pr-2 font-medium">
                            Sprint
                          </th>
                          <th scope="col" className="py-2 px-1.5 font-medium whitespace-nowrap">
                            Status
                          </th>
                          <th scope="col" className="py-2 px-1.5 font-medium whitespace-nowrap">
                            Dates
                          </th>
                          <th scope="col" className="py-2 px-1.5 text-right font-medium whitespace-nowrap">
                            Tasks
                          </th>
                          <th scope="col" className="py-2 pl-1.5 font-medium whitespace-nowrap">
                            Progress
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2f2f2f]">
                        {sortedSprints.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-4 text-[12.5px] text-[#6b6b6b]">
                              No sprints yet. Create your first sprint below.
                            </td>
                          </tr>
                        ) : (
                          sortedSprints.map((sprint) => (
                            <tr
                              key={sprint.id}
                              className="sb-row-vis group transition-colors duration-120 hover:bg-white/[0.03]"
                            >
                              <td className="max-w-[210px] py-2 pr-2">
                                <div className="flex min-w-0 items-center justify-between gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openEntity('sprint', sprint.id)}
                                    className="min-w-0 flex-1 truncate text-left text-[13px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:underline"
                                  >
                                    {sprint.title}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDrawer('sprint', sprint.id)}
                                    aria-label={`Open ${sprint.title}`}
                                    className="shrink-0 rounded-[4px] border border-[#373737] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium tracking-wider text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100 focus:opacity-100"
                                  >
                                    OPEN
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 px-1.5 whitespace-nowrap">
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
                              <td className="py-2 px-1.5 text-[11.5px] whitespace-nowrap tabular-nums text-[#9b9b9b]">
                                {formatDateRange(sprint.start_date, sprint.end_date)}
                              </td>
                              <td className="py-2 px-1.5 text-right text-[12px] whitespace-nowrap tabular-nums text-[#e8e8e8]">
                                {sprint.total_tasks}
                              </td>
                              <td className="py-2 pl-1.5 whitespace-nowrap">
                                <CircularProgressRing percentage={sprint.completion} />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <InlineNewRow
                    buttonLabel="New sprint"
                    placeholder="New sprint name..."
                    onSubmitTitle={async (title) => {
                      await createSprint({
                        title,
                        sprint_status: 'Future',
                      });
                    }}
                  />
                </>
              )}

              {activeItemsTab === 'projects' && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#2f2f2f] text-[11px] font-medium text-[#9b9b9b]">
                          <th scope="col" className="py-2 pr-3 font-medium">
                            Project Name
                          </th>
                          <th scope="col" className="py-2 px-2 font-medium">
                            Status
                          </th>
                          <th scope="col" className="py-2 px-2 font-medium">
                            Priority
                          </th>
                          <th scope="col" className="py-2 pl-2 font-medium">
                            Completion
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2f2f2f]">
                        {activeProjects.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-4 text-[12.5px] text-[#6b6b6b]">
                              No active projects in Planning or In Progress.
                            </td>
                          </tr>
                        ) : (
                          activeProjects.map((project) => (
                            <tr
                              key={project.id}
                              className="sb-row-vis group transition-colors duration-120 hover:bg-white/[0.03]"
                            >
                              <td className="py-2 pr-3">
                                <div className="flex min-w-0 items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openEntity('project', project.id)}
                                    className="min-w-0 flex-1 truncate text-left text-[13px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:underline"
                                  >
                                    {project.title}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDrawer('project', project.id)}
                                    aria-label={`Open ${project.title}`}
                                    className="shrink-0 rounded-[4px] border border-[#373737] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium tracking-wider text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100 focus:opacity-100"
                                  >
                                    OPEN
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 px-2">
                                <InlineSelect<ProjectStatus>
                                  value={project.status}
                                  options={PROJECT_STATUSES}
                                  allowNull={false}
                                  onChange={(next) => {
                                    if (next) {
                                      void updateProject(project.id, { status: next });
                                    }
                                  }}
                                />
                              </td>
                              <td className="py-2 px-2">
                                <InlineSelect<Priority>
                                  value={project.priority}
                                  options={PRIORITIES}
                                  allowNull={true}
                                  placeholder="—"
                                  renderOption={(opt) => <PriorityBadge value={opt} />}
                                  onChange={(next) => {
                                    void updateProject(project.id, { priority: next });
                                  }}
                                />
                              </td>
                              <td className="py-2 pl-2">
                                <CompletionBar
                                  completion={project.completion}
                                  completedCount={project.completed_tasks}
                                  totalCount={project.total_tasks}
                                  showLabel={true}
                                />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <InlineNewRow
                    buttonLabel="New project"
                    placeholder="New project name..."
                    onSubmitTitle={async (title) => {
                      await createProject({
                        title,
                        status: 'Planning',
                      });
                    }}
                  />
                </>
              )}

              {activeItemsTab === 'tasks' && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left">
                      <thead>
                        <tr className="border-b border-[#2f2f2f] text-[11px] font-medium text-[#9b9b9b]">
                          <th scope="col" className="py-2 pr-3 font-medium">
                            Task Name
                          </th>
                          <th scope="col" className="py-2 px-2 font-medium">
                            Status
                          </th>
                          <th scope="col" className="py-2 px-2 font-medium">
                            Project
                          </th>
                          <th scope="col" className="py-2 pl-2 font-medium">
                            Due
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2f2f2f]">
                        {openTasks.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-4 text-[12.5px] text-[#6b6b6b]">
                              No open tasks.
                            </td>
                          </tr>
                        ) : (
                          openTasks.map((task) => (
                            <tr
                              key={task.id}
                              className="sb-row-vis group transition-colors duration-120 hover:bg-white/[0.03]"
                            >
                              <td className="py-2 pr-3">
                                <div className="flex min-w-0 items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openDrawer('task', task.id)}
                                    className="min-w-0 flex-1 truncate text-left text-[13px] text-[#e8e8e8] transition-colors duration-120 hover:underline"
                                  >
                                    {task.title}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => openDrawer('task', task.id)}
                                    aria-label={`Open ${task.title}`}
                                    className="shrink-0 rounded-[4px] border border-[#373737] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium tracking-wider text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100 focus:opacity-100"
                                  >
                                    OPEN
                                  </button>
                                </div>
                              </td>
                              <td className="py-2 px-2">
                                <InlineSelect<TaskJudul>
                                  value={task.judul}
                                  options={TASK_JUDUL_VALUES}
                                  allowNull={false}
                                  onChange={(next) => {
                                    if (next) void updateTask(task.id, { judul: next });
                                  }}
                                />
                              </td>
                              <td className="py-2 px-2">
                                {task.project_id && task.project_title ? (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate({ page: 'projects', projectId: task.project_id! })
                                    }
                                    className="max-w-[140px] truncate text-left text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:text-[#e8e8e8] hover:underline"
                                  >
                                    {task.project_title}
                                  </button>
                                ) : (
                                  <span className="text-[12px] text-[#6b6b6b]">—</span>
                                )}
                              </td>
                              <td className="py-2 pl-2">
                                <InlineDatePicker
                                  value={task.due}
                                  placeholder="—"
                                  onChange={(next) => void updateTask(task.id, { due: next })}
                                />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <InlineNewRow
                    buttonLabel="New task"
                    placeholder="New task name..."
                    onSubmitTitle={async (title) => {
                      await createTask({
                        title,
                        judul: 'To-do',
                      });
                    }}
                  />
                </>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}

export default DashboardPage;
