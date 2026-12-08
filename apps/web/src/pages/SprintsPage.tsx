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
  { id: 'To-do', title: 'To-do', accentColor: '#71717a' },
  { id: 'In Progress', title: 'In Progress', accentColor: '#3b82f6' },
  { id: 'Done', title: 'Done', accentColor: '#10b981' },
  { id: 'Archived', title: 'Archived', accentColor: '#52525b' },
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
        className="inline-flex items-center gap-1.5 rounded-md px-1 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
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

  const renderTaskCard = (task: TaskWithStats) => (
    <div
      onClick={() => openDrawer('task', task.id)}
      className="cursor-pointer space-y-1.5 rounded-md border border-white/[0.06] bg-[#222222] p-2.5 text-[13px] transition-colors duration-150 ease-out hover:bg-[#272727]"
    >
      <div className="font-medium text-[#ececec]">{task.title}</div>
      {(task.judul || task.project_title || task.due || task.priority) && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#8f8f8f]">
          {task.judul && <span>{task.judul}</span>}
          {task.project_title && (
            <span className="truncate text-[#9b9b9b]">{task.project_title}</span>
          )}
          {task.due && <span className="tabular-nums">{task.due.slice(0, 10)}</span>}
          {task.priority && <span>{task.priority}</span>}
        </div>
      )}
    </div>
  );

  const renderSprintTaskTable = (
    items: TaskWithStats[],
    emptyText: string,
    defaultPatch: Partial<TaskWithStats>,
    placeholder: string,
    showSprintCol = false,
  ) => (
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
              {showSprintCol && <th className="py-2.5 pl-3 font-medium">Sprint</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-white/[0.06]">
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={showSprintCol ? 7 : 6}
                  className="py-6 text-[13px] text-[#787878]"
                >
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
                  </td>
                  <td className="px-3 py-2.5">
                    <InlineSelect<TaskJudul>
                      value={task.judul}
                      options={TASK_JUDUL_VALUES}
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
                      className="max-w-[140px] rounded bg-transparent px-1.5 py-1 text-[13px] text-[#cfcfcf] transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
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
                  {showSprintCol && (
                    <td className="py-2.5 pl-3">
                      <select
                        aria-label={`Assign sprint for ${task.title}`}
                        value={task.sprint_id ?? ''}
                        onChange={(e) =>
                          void updateTask(task.id, {
                            sprint_id: e.target.value ? e.target.value : null,
                          })
                        }
                        className="max-w-[160px] rounded bg-transparent px-1.5 py-1 text-[13px] text-[#e6e6e6] transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
                      >
                        <option value="" className="bg-[#202020]">
                          Backlog (No Sprint)
                        </option>
                        {sortedSprints.map((s) => (
                          <option key={s.id} value={s.id} className="bg-[#202020]">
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
      <div className="border-t border-white/[0.06] pt-2.5">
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

  const currentBoardColumns =
    currentGroupBy === 'judul'
      ? JUDUL_COLUMNS.map((col) => ({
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
            accentColor: '#71717a',
            items: currentSprintTasks.filter((t) => t.project_id === p.id),
            emptyLabel: 'No tasks',
          })),
          {
            id: '__unassigned__',
            title: 'Unassigned',
            accentColor: '#52525b',
            items: currentSprintTasks.filter((t) => !t.project_id),
            emptyLabel: 'No unassigned tasks',
          },
        ];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-6 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[28px] font-semibold leading-tight tracking-tight text-[#ececec]">
            Sprints
          </h1>
          <p className="mt-1 text-[13px] tabular-nums text-[#8f8f8f]">
            {sprints.length} sprints · {backlogTasks.length} backlog tasks
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleHeaderCreateSprint()}
          className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#252525] px-3 py-1.5 text-[13px] font-medium text-[#ececec] transition-colors duration-150 ease-out hover:bg-[#2f2f2f]"
        >
          <Plus className="h-3.5 w-3.5" />
          New Sprint
        </button>
      </header>

      {/* Understated View Tabs */}
      <div className="flex flex-wrap items-center gap-1 border-b border-white/[0.07]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`border-b-2 px-3 py-2 text-[13px] font-medium tabular-nums transition-colors duration-150 ease-out ${
              activeTab === tab.id
                ? 'border-[#ececec] text-[#ececec]'
                : 'border-transparent text-[#8f8f8f] hover:text-[#d4d4d4]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Current Sprint Tab */}
      {activeTab === 'current' && (
        <div className="space-y-5">
          {!currentSprint ? (
            <div className="flex flex-col items-start py-10">
              <div className="flex items-center gap-2 text-[#8f8f8f]">
                <Zap className="h-4 w-4" />
                <p className="text-[14px] font-medium text-[#ececec]">
                  No current sprint active
                </p>
              </div>
              <p className="mt-1 text-[13px] text-[#787878]">
                Create a new sprint or mark an existing sprint as Current in the All tab.
              </p>
              <button
                type="button"
                onClick={() =>
                  void createSprint({ title: 'Sprint 1', sprint_status: 'Current' })
                }
                className="mt-4 inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#252525] px-3 py-1.5 text-[13px] font-medium text-[#ececec] transition-colors duration-150 ease-out hover:bg-[#2f2f2f]"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Current Sprint
              </button>
            </div>
          ) : (
            <>
              {/* Current Sprint summary strip */}
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5">
                    <Zap className="h-4 w-4 text-[#8f8f8f]" />
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ page: 'sprints', sprintId: currentSprint.id })
                      }
                      className="text-[16px] font-semibold text-[#ececec] hover:underline"
                    >
                      {currentSprint.title}
                    </button>
                    <span className="rounded bg-white/[0.06] px-2 py-0.5 text-[13px] text-[#cfcfcf]">
                      {currentSprint.sprint_status}
                    </span>
                  </div>
                  <div className="text-[13px] tabular-nums text-[#8f8f8f]">
                    {currentSprint.start_date || currentSprint.end_date
                      ? `${currentSprint.start_date ?? '…'} → ${currentSprint.end_date ?? '…'}`
                      : 'No sprint dates set'}{' '}
                    · {currentSprint.total_tasks} tasks
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="w-44">
                    <CompletionBar
                      completion={currentSprint.completion}
                      completedCount={currentSprint.completed_tasks}
                      totalCount={currentSprint.total_tasks}
                      showLabel={true}
                    />
                  </div>

                  {/* Group by toggle */}
                  <div className="flex items-center rounded-md border border-white/[0.08] bg-[#222222] p-0.5 text-[13px]">
                    <button
                      type="button"
                      onClick={() => setCurrentGroupBy('judul')}
                      className={`rounded px-2.5 py-1 transition-colors duration-150 ease-out ${
                        currentGroupBy === 'judul'
                          ? 'bg-[#2f2f2f] text-[#ececec]'
                          : 'text-[#8f8f8f] hover:text-[#ececec]'
                      }`}
                    >
                      By Judul
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentGroupBy('project')}
                      className={`rounded px-2.5 py-1 transition-colors duration-150 ease-out ${
                        currentGroupBy === 'project'
                          ? 'bg-[#2f2f2f] text-[#ececec]'
                          : 'text-[#8f8f8f] hover:text-[#ececec]'
                      }`}
                    >
                      By Project
                    </button>
                  </div>

                  {/* Kanban / Table toggle */}
                  <div className="flex items-center rounded-md border border-white/[0.08] bg-[#222222] p-0.5 text-[13px]">
                    <button
                      type="button"
                      onClick={() => setCurrentViewMode('board')}
                      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors duration-150 ease-out ${
                        currentViewMode === 'board'
                          ? 'bg-[#2f2f2f] text-[#ececec]'
                          : 'text-[#8f8f8f] hover:text-[#ececec]'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" />
                      Kanban
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentViewMode('table')}
                      className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors duration-150 ease-out ${
                        currentViewMode === 'table'
                          ? 'bg-[#2f2f2f] text-[#ececec]'
                          : 'text-[#8f8f8f] hover:text-[#ececec]'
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
                      <section key={col.id} className="space-y-2">
                        <div className="flex items-center gap-2 border-b border-white/[0.07] pb-2 text-[15px] font-semibold text-[#ececec]">
                          <span>{col.title}</span>
                          <span className="text-[13px] font-normal tabular-nums text-[#787878]">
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
                      <section key={p.id} className="space-y-2">
                        <div className="flex items-center gap-2 border-b border-white/[0.07] pb-2 text-[15px] font-semibold text-[#ececec]">
                          <FolderKanban className="h-4 w-4 text-[#8f8f8f]" />
                          <span>{p.title}</span>
                          <span className="text-[13px] font-normal tabular-nums text-[#787878]">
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
                  <section className="space-y-2">
                    <div className="flex items-center gap-2 border-b border-white/[0.07] pb-2 text-[15px] font-semibold text-[#9b9b9b]">
                      <span>Unassigned Project</span>
                      <span className="text-[13px] font-normal tabular-nums text-[#787878]">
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

      {/* All Sprints Tab */}
      {activeTab === 'all' && (
        <div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-white/[0.07] text-[#8f8f8f]">
                  <th className="py-2.5 pr-4 font-medium">Sprint name</th>
                  <th className="px-3 py-2.5 font-medium">Sprint status</th>
                  <th className="px-3 py-2.5 font-medium">Start Date</th>
                  <th className="px-3 py-2.5 font-medium">End Date</th>
                  <th className="px-3 py-2.5 text-right font-medium">Total tasks</th>
                  <th className="w-48 py-2.5 pl-3 font-medium">Completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {sortedSprints.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-[13px] text-[#787878]">
                      No sprints yet.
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
                          onClick={() =>
                            navigate({ page: 'sprints', sprintId: sprint.id })
                          }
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
                      <td className="px-3 py-2.5 tabular-nums">
                        <InlineDatePicker
                          value={sprint.start_date}
                          placeholder="Start"
                          onChange={(next) =>
                            void updateSprint(sprint.id, { start_date: next })
                          }
                        />
                      </td>
                      <td className="px-3 py-2.5 tabular-nums">
                        <InlineDatePicker
                          value={sprint.end_date}
                          placeholder="End"
                          onChange={(next) =>
                            void updateSprint(sprint.id, { end_date: next })
                          }
                        />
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
