import { useMemo, useState } from 'react';
import { FolderKanban, LayoutGrid, Plus, Table2, Zap } from 'lucide-react';
import type {
  Priority,
  SprintStatus,
  SprintWithStats,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import type { SprintsPageProps } from '../components/contracts';
import {
  CompletionBar,
  InlineDatePicker,
  InlineSelect,
  TagSelector,
} from '../components/InlinePickers';
import { KanbanBoard } from '../components/KanbanBoard';
import { useVault } from '../context/VaultContext';
import { SprintDetailPage } from './SprintDetailPage';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];
const SPRINT_STATUSES: readonly SprintStatus[] = ['Current', 'Next', 'Future', 'Past', 'Last'];

type SprintsTab = 'current' | 'all' | 'backlog';

const SPRINT_STATUS_ORDER: Record<SprintStatus, number> = {
  Current: 0,
  Next: 1,
  Future: 2,
  Past: 3,
  Last: 4,
};

const JUDUL_COLUMNS: Array<{ id: TaskJudul; title: string; accentColor: string }> = [
  { id: 'To-do', title: 'To-do', accentColor: 'rgba(255, 248, 245, 0.6)' },
  { id: 'In Progress', title: 'In Progress', accentColor: '#72D4EE' },
  { id: 'Done', title: 'Done', accentColor: '#A0D2AE' },
  { id: 'Archived', title: 'Archived', accentColor: '#A58B83' },
];

function QuickAddRow({
  placeholder,
  buttonLabel = 'New',
  onAdd,
}: {
  placeholder: string;
  buttonLabel?: string;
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
        {buttonLabel}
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

export function SprintsPage({ selectedSprintId }: SprintsPageProps) {
  const {
    sprints,
    tasks,
    projects,
    createSprint,
    updateSprint,
    createTask,
    updateTask,
    navigate,
    openDrawer,
  } = useVault();

  const [activeTab, setActiveTab] = useState<SprintsTab>('current');
  const [currentViewMode, setCurrentViewMode] = useState<'board' | 'table'>('board');
  const [currentGroupBy, setCurrentGroupBy] = useState<'judul' | 'project'>('judul');

  const sortedSprints = useMemo<SprintWithStats[]>(() => {
    return [...sprints].sort((a, b) => {
      const oa = SPRINT_STATUS_ORDER[a.sprint_status] ?? 99;
      const ob = SPRINT_STATUS_ORDER[b.sprint_status] ?? 99;
      if (oa !== ob) return oa - ob;
      return (a.start_date ?? '9999-12-31').localeCompare(b.start_date ?? '9999-12-31');
    });
  }, [sprints]);

  const currentSprint = useMemo(
    () => sortedSprints.find((s) => s.sprint_status === 'Current') ?? null,
    [sortedSprints],
  );

  const currentSprintTasks = useMemo<TaskWithStats[]>(() => {
    if (!currentSprint) return [];
    return tasks.filter((t) => t.sprint_id === currentSprint.id);
  }, [tasks, currentSprint]);

  const backlogTasks = useMemo<TaskWithStats[]>(
    () => tasks.filter((t) => t.sprint_id === null),
    [tasks],
  );

  if (selectedSprintId) {
    return (
      <SprintDetailPage
        sprintId={selectedSprintId}
        onBack={() => navigate({ page: 'sprints' })}
      />
    );
  }

  const handleHeaderCreateSprint = async () => {
    const created = await createSprint({
      title: 'New Sprint',
      sprint_status: currentSprint ? 'Next' : 'Current',
    });
    navigate({ page: 'sprints', sprintId: created.id });
  };

  const renderTaskCard = (task: TaskWithStats) => {
    const isDone = task.judul === 'Done';
    return (
      <div
        onClick={() => openDrawer('task', task.id)}
        className="cursor-pointer rounded-lg border border-light-surface/20 bg-dark-surface/45 p-3.5 shadow-sm transition-colors duration-state-change ease-state-change hover:bg-dark-surface/60"
      >
        <div
          className={`text-body-md font-medium ${
            isDone ? 'text-light-surface/75 line-through' : 'text-light-surface'
          }`}
        >
          {task.title}
        </div>
        {(task.project_title || task.due || task.priority) && (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-label-sm text-light-surface/80">
            {task.project_title && (
              <span className="truncate">{task.project_title}</span>
            )}
            {task.due && <span className="tabular-nums">{task.due.slice(0, 10)}</span>}
            {task.priority === 'High' ? (
              <span className="rounded-full bg-dark-error-container px-2 py-0.5 text-label-sm text-dark-on-error-container">
                {task.priority}
              </span>
            ) : task.priority ? (
              <span className="rounded-full bg-dark-surface/60 px-2 py-0.5 text-label-sm text-light-surface/85">
                {task.priority}
              </span>
            ) : null}
          </div>
        )}
      </div>
    );
  };

  const renderSprintTaskTable = (
    items: TaskWithStats[],
    emptyText: string,
    defaultPatch: Partial<TaskWithStats>,
    placeholder: string,
    showSprintCol = false,
  ) => (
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
              {showSprintCol && (
                <th scope="col" className="px-4 py-3 text-label-sm font-medium">Sprint</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-light-surface/15">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={showSprintCol ? 7 : 6}
                  className="px-4 py-6 text-body-md text-light-surface/65"
                >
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
                  </td>
                  <td className="px-3 py-3">
                    <InlineSelect<TaskJudul>
                      value={task.judul}
                      options={TASK_JUDUL_VALUES}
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
                      className="max-w-[140px] rounded-md bg-transparent px-1.5 py-1 text-label-lg text-light-surface/90 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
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
                  {showSprintCol && (
                    <td className="px-4 py-3">
                      <select
                        aria-label={`Assign sprint for ${task.title}`}
                        value={task.sprint_id ?? ''}
                        onChange={(e) =>
                          void updateTask(task.id, {
                            sprint_id: e.target.value ? e.target.value : null,
                          })
                        }
                        className="max-w-[160px] rounded-md bg-transparent px-1.5 py-1 text-label-lg text-light-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
                      >
                        <option value="" className="bg-dark-surface-container text-light-surface">
                          Backlog (No Sprint)
                        </option>
                        {sortedSprints.map((s) => (
                          <option
                            key={s.id}
                            value={s.id}
                            className="bg-dark-surface-container text-light-surface"
                          >
                            {s.title} ({s.sprint_status})
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="border-t border-light-surface/15 bg-dark-surface/25 px-4 py-2.5">
        <QuickAddRow
          placeholder={placeholder}
          onAdd={async (title) => {
            await createTask({
              title,
              judul: defaultPatch.judul ?? 'To-do',
              sprint_id:
                defaultPatch.sprint_id !== undefined ? defaultPatch.sprint_id : null,
              project_id:
                defaultPatch.project_id !== undefined ? defaultPatch.project_id : null,
            });
          }}
        />
      </div>
    </div>
  );

  const tabs: Array<{ id: SprintsTab; label: string }> = [
    { id: 'current', label: 'Current Sprint' },
    { id: 'all', label: 'All' },
    { id: 'backlog', label: `Backlog (${backlogTasks.length})` },
  ];

  const hasArchivedInCurrent = currentSprintTasks.some((t) => t.judul === 'Archived');
  const activeJudulColumns = hasArchivedInCurrent
    ? JUDUL_COLUMNS
    : JUDUL_COLUMNS.filter((col) => col.id !== 'Archived');

  const currentBoardColumns =
    currentGroupBy === 'judul'
      ? activeJudulColumns.map((col) => ({
          id: col.id,
          title: col.title,
          accentColor: col.accentColor,
          items: currentSprintTasks.filter((t) => (t.judul ?? 'To-do') === col.id),
          emptyLabel: `No ${col.title} tasks`,
        }))
      : [
          ...projects.map((p) => ({
            id: p.id,
            title: p.title,
            accentColor: '#A0D2AE',
            items: currentSprintTasks.filter((t) => t.project_id === p.id),
            emptyLabel: 'No tasks',
          })),
          {
            id: '__unassigned__',
            title: 'Unassigned',
            accentColor: '#A58B83',
            items: currentSprintTasks.filter((t) => !t.project_id),
            emptyLabel: 'No unassigned tasks',
          },
        ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-6 lg:p-10">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="font-headline text-headline-lg font-bold text-light-surface">
            Sprints
          </h1>
          <span className="font-body text-label-sm tabular-nums text-light-surface/75">
            {sprints.length} sprints · {backlogTasks.length} backlog tasks
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleHeaderCreateSprint()}
          className="inline-flex items-center gap-2 rounded-full bg-light-surface px-4 py-1.5 text-label-lg font-medium text-light-on-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
        >
          <Plus className="h-4 w-4" />
          New Sprint
        </button>
      </header>

      {/* Pill View Tabs */}
      <div
        role="tablist"
        aria-label="Sprint views"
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
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center rounded-full px-3.5 py-1.5 text-label-lg font-medium tabular-nums transition-colors duration-state-change ease-state-change ${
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

      {/* Current Sprint Tab */}
      {activeTab === 'current' && (
        <div className="space-y-5">
          {!currentSprint ? (
            <div className="flex flex-col items-start rounded-lg border border-light-surface/20 bg-dark-surface/35 p-6 shadow-sm">
              <div className="flex items-center gap-2 text-dark-secondary">
                <Zap className="h-4 w-4" />
                <p className="font-title text-title-md text-light-surface">
                  No current sprint active
                </p>
              </div>
              <p className="mt-1 text-body-md text-light-surface/75">
                Create a new sprint or mark an existing sprint as Current in the All tab.
              </p>
              <button
                type="button"
                onClick={() =>
                  void createSprint({ title: 'Sprint 1', sprint_status: 'Current' })
                }
                className="mt-4 inline-flex items-center gap-2 rounded-full bg-light-surface px-4 py-1.5 text-label-lg font-medium text-light-on-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
              >
                <Plus className="h-4 w-4" />
                Create Current Sprint
              </button>
            </div>
          ) : (
            <>
              {/* Current Sprint Glass Summary Strip */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-light-surface/20 bg-dark-surface/35 p-5 shadow-sm">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Zap className="h-5 w-5 text-dark-secondary" />
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ page: 'sprints', sprintId: currentSprint.id })
                      }
                      className="font-headline text-headline-md font-bold text-light-surface hover:underline"
                    >
                      {currentSprint.title}
                    </button>
                    <span className="rounded-full bg-dark-secondary px-2.5 py-0.5 text-label-sm font-medium text-dark-on-secondary">
                      {currentSprint.sprint_status}
                    </span>
                  </div>
                  <div className="text-label-sm tabular-nums text-light-surface/75">
                    {currentSprint.start_date || currentSprint.end_date
                      ? `${currentSprint.start_date ?? '…'} → ${currentSprint.end_date ?? '…'}`
                      : 'No sprint dates set'}{' '}
                    · {currentSprint.total_tasks} tasks
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <div className="w-44">
                    <CompletionBar
                      completion={currentSprint.completion}
                      completedCount={currentSprint.completed_tasks}
                      totalCount={currentSprint.total_tasks}
                      showLabel={true}
                    />
                  </div>

                  {/* Group by pill toggle */}
                  <div className="inline-flex rounded-full border border-light-surface/20 bg-dark-surface/45 p-1 text-label-lg">
                    <button
                      type="button"
                      onClick={() => setCurrentGroupBy('judul')}
                      className={`rounded-full px-3 py-1 font-medium transition-colors duration-state-change ease-state-change ${
                        currentGroupBy === 'judul'
                          ? 'bg-light-surface/15 text-light-surface shadow-sm'
                          : 'text-light-surface/80 hover:text-light-surface'
                      }`}
                    >
                      By Judul
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentGroupBy('project')}
                      className={`rounded-full px-3 py-1 font-medium transition-colors duration-state-change ease-state-change ${
                        currentGroupBy === 'project'
                          ? 'bg-light-surface/15 text-light-surface shadow-sm'
                          : 'text-light-surface/80 hover:text-light-surface'
                      }`}
                    >
                      By Project
                    </button>
                  </div>

                  {/* Kanban / Table pill toggle */}
                  <div className="inline-flex rounded-full border border-light-surface/20 bg-dark-surface/45 p-1 text-label-lg">
                    <button
                      type="button"
                      onClick={() => setCurrentViewMode('board')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors duration-state-change ease-state-change ${
                        currentViewMode === 'board'
                          ? 'bg-light-surface/15 text-light-surface shadow-sm'
                          : 'text-light-surface/80 hover:text-light-surface'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      Kanban
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentViewMode('table')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors duration-state-change ease-state-change ${
                        currentViewMode === 'table'
                          ? 'bg-light-surface/15 text-light-surface shadow-sm'
                          : 'text-light-surface/80 hover:text-light-surface'
                      }`}
                    >
                      <Table2 className="h-3.5 w-3.5" />
                      Table
                    </button>
                  </div>
                </div>
              </div>

              {currentViewMode === 'board' ? (
                <KanbanBoard<TaskWithStats>
                  columns={currentBoardColumns}
                  onMoveItem={(taskId, targetCol) => {
                    if (currentGroupBy === 'judul') {
                      void updateTask(taskId, { judul: targetCol as TaskJudul });
                    } else {
                      void updateTask(taskId, {
                        project_id: targetCol === '__unassigned__' ? null : targetCol,
                      });
                    }
                  }}
                  onQuickCreate={(colId, title) => {
                    if (currentGroupBy === 'judul') {
                      void createTask({
                        title,
                        judul: colId as TaskJudul,
                        sprint_id: currentSprint.id,
                      });
                    } else {
                      void createTask({
                        title,
                        judul: 'To-do',
                        sprint_id: currentSprint.id,
                        project_id: colId === '__unassigned__' ? null : colId,
                      });
                    }
                  }}
                  quickCreatePlaceholder="New task in sprint..."
                  renderCard={renderTaskCard}
                />
              ) : currentGroupBy === 'judul' ? (
                <div className="space-y-8">
                  {JUDUL_COLUMNS.map((col) => {
                    const groupItems = currentSprintTasks.filter(
                      (t) => (t.judul ?? 'To-do') === col.id,
                    );
                    return (
                      <section key={col.id} className="space-y-3">
                        <div className="flex items-center gap-2.5 px-1">
                          <span
                            className="h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: col.accentColor }}
                          />
                          <span className="font-title text-title-md text-light-surface">
                            {col.title}
                          </span>
                          <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/80">
                            {groupItems.length}
                          </span>
                        </div>
                        {renderSprintTaskTable(
                          groupItems,
                          `No ${col.title} tasks in current sprint.`,
                          { sprint_id: currentSprint.id, judul: col.id },
                          `Add ${col.title} task...`,
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-8">
                  {projects.map((p) => {
                    const groupItems = currentSprintTasks.filter(
                      (t) => t.project_id === p.id,
                    );
                    return (
                      <section key={p.id} className="space-y-3">
                        <div className="flex items-center gap-2.5 px-1">
                          <FolderKanban className="h-4 w-4 text-dark-secondary" />
                          <span className="font-title text-title-md text-light-surface">
                            {p.title}
                          </span>
                          <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/80">
                            {groupItems.length}
                          </span>
                        </div>
                        {renderSprintTaskTable(
                          groupItems,
                          `No tasks for ${p.title} in current sprint.`,
                          { sprint_id: currentSprint.id, project_id: p.id },
                          `Add task for ${p.title}...`,
                        )}
                      </section>
                    );
                  })}
                  <section className="space-y-3">
                    <div className="flex items-center gap-2.5 px-1">
                      <span className="font-title text-title-md text-light-surface/85">
                        Unassigned Project
                      </span>
                      <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/75">
                        {currentSprintTasks.filter((t) => !t.project_id).length}
                      </span>
                    </div>
                    {renderSprintTaskTable(
                      currentSprintTasks.filter((t) => !t.project_id),
                      'No unassigned tasks in current sprint.',
                      { sprint_id: currentSprint.id, project_id: null },
                      'Add unassigned sprint task...',
                    )}
                  </section>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* All Sprints Glass Table */}
      {activeTab === 'all' && (
        <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35 shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-body-md">
              <thead>
                <tr className="border-b border-light-surface/15 bg-dark-surface/40 text-light-surface/80">
                  <th scope="col" className="px-4 py-3 text-label-sm font-medium">Sprint name</th>
                  <th scope="col" className="px-3 py-3 text-label-sm font-medium">Sprint status</th>
                  <th scope="col" className="px-3 py-3 text-label-sm font-medium">Start Date</th>
                  <th scope="col" className="px-3 py-3 text-label-sm font-medium">End Date</th>
                  <th scope="col" className="px-3 py-3 text-right text-label-sm font-medium">Total tasks</th>
                  <th scope="col" className="w-48 px-4 py-3 text-label-sm font-medium">Completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-surface/15">
                {sortedSprints.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-body-md text-light-surface/65">
                      No sprints yet.
                    </td>
                  </tr>
                ) : (
                  sortedSprints.map((sprint) => (
                    <tr
                      key={sprint.id}
                      className="transition-colors duration-state-change ease-state-change hover:bg-dark-surface/45"
                    >
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() =>
                            navigate({ page: 'sprints', sprintId: sprint.id })
                          }
                          className="text-left text-body-md font-medium text-light-surface transition-colors duration-state-change ease-state-change hover:underline"
                        >
                          {sprint.title}
                        </button>
                      </td>
                      <td className="px-3 py-3">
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
                      <td className="px-3 py-3 tabular-nums">
                        <InlineDatePicker
                          value={sprint.start_date}
                          placeholder="Start"
                          onChange={(next) =>
                            void updateSprint(sprint.id, { start_date: next })
                          }
                        />
                      </td>
                      <td className="px-3 py-3 tabular-nums">
                        <InlineDatePicker
                          value={sprint.end_date}
                          placeholder="End"
                          onChange={(next) =>
                            void updateSprint(sprint.id, { end_date: next })
                          }
                        />
                      </td>
                      <td className="px-3 py-3 text-right text-label-lg tabular-nums text-light-surface/85">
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
          <div className="border-t border-light-surface/15 bg-dark-surface/25 px-4 py-2.5">
            <QuickAddRow
              placeholder="New sprint name..."
              buttonLabel="New sprint"
              onAdd={async (title) => {
                await createSprint({ title, sprint_status: 'Future' });
              }}
            />
          </div>
        </div>
      )}

      {/* Backlog Tab (tasks where sprint_id === null) */}
      {activeTab === 'backlog' &&
        renderSprintTaskTable(
          backlogTasks,
          'Backlog is empty. All tasks are assigned to sprints.',
          { sprint_id: null },
          'Add task to backlog...',
          true,
        )}
    </div>
  );
}

export default SprintsPage;
