import { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  FolderKanban,
  LayoutGrid,
  Maximize2,
  Plus,
  Table2,
  Zap,
} from 'lucide-react';
import type {
  Priority,
  SprintStatus,
  SprintWithStats,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import type { SprintsPageProps } from '../components/contracts';
import {
  InlineDatePicker,
  InlineSelect,
  PriorityBadge,
  StatusBadge,
} from '../components/InlinePickers';
import { KanbanBoard, type KanbanColumnDef } from '../components/KanbanBoard';
import {
  NOTION_TASK_COLUMN_STYLES,
  NotionInlineTaskComposer,
  NotionTaskBoardCard,
} from '../components/NotionTaskCard';
import {
  CircularProgressRing,
  NotionPageHeader,
  NotionSectionBar,
  NotionViewToolbar,
  type NotionViewTab,
} from '../components/NotionPrimitives';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';
import { SprintDetailPage } from './SprintDetailPage';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];
const SPRINT_STATUSES: readonly SprintStatus[] = ['Current', 'Next', 'Future', 'Last', 'Past'];

type SprintsTab = 'planning' | 'all' | 'current' | 'backlog';

const SPRINT_STATUS_ORDER: Record<SprintStatus, number> = {
  Current: 0,
  Next: 1,
  Future: 2,
  Last: 3,
  Past: 4,
};

const JUDUL_COLUMN_STYLES: Array<{
  id: TaskJudul;
  title: string;
  accentColor: string;
  columnBgClass: string;
  columnBorderClass: string;
  badgeClass: string;
}> = [
  {
    id: 'To-do',
    title: 'To-do',
    accentColor: '#9b9b9b',
    columnBgClass: 'bg-[#202020]',
    columnBorderClass: 'border-[#2f2f2f]',
    badgeClass: 'bg-[#373737] text-[#d4d4d4]',
  },
  {
    id: 'In Progress',
    title: 'In Progress',
    accentColor: '#7cc4fa',
    columnBgClass: 'bg-[#19232c]',
    columnBorderClass: 'border-[#253646]',
    badgeClass: 'bg-[#1d3a4f] text-[#7cc4fa]',
  },
  {
    id: 'Done',
    title: 'Done',
    accentColor: '#6fcf97',
    columnBgClass: 'bg-[#18241d]',
    columnBorderClass: 'border-[#273c2f]',
    badgeClass: 'bg-[#1d3b2c] text-[#6fcf97]',
  },
  {
    id: 'Archived',
    title: 'Archived',
    accentColor: '#7f7f7f',
    columnBgClass: 'bg-[#1b1b1b]',
    columnBorderClass: 'border-[#2a2a2a]',
    badgeClass: 'bg-[#2a2a2a] text-[#7f7f7f]',
  },
];

function QuickAddRow({
  placeholder,
  buttonLabel = 'New task',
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
        className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.04] hover:text-[#e8e8e8]"
      >
        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{buttonLabel}</span>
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
        className="flex-1 rounded-[4px] border border-[#373737] bg-[#202020] px-2.5 py-1 text-[12px] text-[#e8e8e8] placeholder:text-[#6b6b6b] focus:border-[#2383e2] focus:outline-none"
      />
      <button
        type="submit"
        className="rounded-[4px] bg-[#2383e2] px-3 py-1 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce]"
      >
        Add
      </button>
      <button
        type="button"
        onClick={() => {
          setOpen(false);
          setTitle('');
        }}
        className="rounded-[4px] px-2.5 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
      >
        Cancel
      </button>
    </form>
  );
}

function CollapsibleSprintGroup({
  id,
  header,
  defaultExpanded = true,
  children,
}: {
  id: string;
  header: React.ReactNode;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  return (
    <section data-testid={`sprint-group-${id}`} className="space-y-1.5">
      <div className="flex items-center gap-2 rounded-[4px] px-1.5 py-1 hover:bg-white/[0.03]">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((prev) => !prev)}
          className="inline-flex min-w-0 flex-1 items-center gap-2 text-left"
        >
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
          )}
          {header}
        </button>
      </div>
      {expanded && <div className="pl-2">{children}</div>}
    </section>
  );
}

export function SprintsPage({ selectedSprintId }: SprintsPageProps) {
  const { sprints, tasks, projects } = useVaultData();
  const { createSprint, updateSprint, createTask, updateTask } = useVaultActions();
  const { navigate, openDrawer } = useNavigationActions();

  const [activeTab, setActiveTab] = useState<SprintsTab>('planning');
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

  const projectStatusById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      map.set(p.id, p.status);
    }
    return map;
  }, [projects]);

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

  const handleHeaderCreate = async () => {
    if (activeTab === 'backlog') {
      const created = await createTask({
        title: 'Untitled Task',
        judul: 'To-do',
        sprint_id: null,
      });
      openDrawer('task', created.id);
      return;
    }
    const created = await createSprint({
      title: 'New Sprint',
      sprint_status: currentSprint ? 'Next' : 'Current',
    });
    navigate({ page: 'sprints', sprintId: created.id });
  };

  const renderSprintTaskTable = (
    items: TaskWithStats[],
    emptyText: string,
    defaultPatch: Partial<TaskWithStats>,
    placeholder: string,
    showSprintCol = true,
  ) => (
    <div className="overflow-x-auto border-b border-[#2f2f2f]/60 pb-1">
      <table className="w-full border-collapse text-left text-[12px]">
        <thead>
          <tr className="border-b border-[#2f2f2f] text-[11px] font-medium text-[#9b9b9b]">
            <th scope="col" className="min-w-[220px] px-2 py-2 font-medium">
              Task Name
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              Priority
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              Status
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              Project
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              Due
            </th>
            <th scope="col" className="px-2 py-2 font-medium">
              Project Rollup
            </th>
            {showSprintCol && (
              <th scope="col" className="px-2 py-2 font-medium">
                Sprint
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-[#2f2f2f]/50">
          {items.length === 0 ? (
            <tr>
              <td
                colSpan={showSprintCol ? 7 : 6}
                className="px-2 py-3 text-[12px] text-[#6b6b6b]"
              >
                {emptyText}
              </td>
            </tr>
          ) : (
            items.map((task) => {
              const rollupStatus =
                task.project_status ??
                (task.project_id ? projectStatusById.get(task.project_id) ?? null : null);
              return (
                <tr
                  key={task.id}
                  className="group sb-row-vis transition-colors duration-120 hover:bg-white/[0.03]"
                >
                  <td className="px-2 py-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openDrawer('task', task.id)}
                        className={`min-w-0 truncate text-left text-[13px] font-medium transition-colors duration-120 hover:underline ${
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
                        className="shrink-0 rounded-[4px] border border-[#373737] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100 focus:opacity-100"
                      >
                        OPEN
                      </button>
                    </div>
                  </td>
                  <td className="px-2 py-2">
                    <InlineSelect<Priority>
                      value={task.priority}
                      options={PRIORITIES}
                      placeholder="—"
                      allowNull={true}
                      renderOption={(opt) => <PriorityBadge value={opt} />}
                      onChange={(next) => void updateTask(task.id, { priority: next })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <InlineSelect<TaskJudul>
                      value={task.judul}
                      options={TASK_JUDUL_VALUES}
                      allowNull={true}
                      onChange={(next) => void updateTask(task.id, { judul: next })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select
                      aria-label={`Project for ${task.title}`}
                      value={task.project_id ?? ''}
                      onChange={(e) =>
                        void updateTask(task.id, {
                          project_id: e.target.value ? e.target.value : null,
                        })
                      }
                      className="max-w-[160px] rounded-[4px] bg-transparent px-1.5 py-1 text-[12px] text-[#d4d4d4] transition-colors duration-120 hover:bg-white/[0.06] focus:bg-[#252525] focus:outline-none"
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
                  <td className="px-2 py-2 tabular-nums">
                    <InlineDatePicker
                      value={task.due}
                      placeholder="Set due"
                      onChange={(next) => void updateTask(task.id, { due: next })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <StatusBadge value={rollupStatus} />
                  </td>
                  {showSprintCol && (
                    <td className="px-2 py-2">
                      <select
                        aria-label={`Assign sprint for ${task.title}`}
                        value={task.sprint_id ?? ''}
                        onChange={(e) =>
                          void updateTask(task.id, {
                            sprint_id: e.target.value ? e.target.value : null,
                          })
                        }
                        className="max-w-[170px] rounded-[4px] bg-transparent px-1.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-white/[0.06] focus:bg-[#252525] focus:outline-none"
                      >
                        <option value="" className="bg-[#252525] text-[#e8e8e8]">
                          Backlog (No Sprint)
                        </option>
                        {sortedSprints.map((s) => (
                          <option
                            key={s.id}
                            value={s.id}
                            className="bg-[#252525] text-[#e8e8e8]"
                          >
                            {s.title} ({s.sprint_status})
                          </option>
                        ))}
                      </select>
                    </td>
                  )}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
      <div className="pt-1.5">
        <QuickAddRow
          placeholder={placeholder}
          buttonLabel="New task"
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

  const tabs: ReadonlyArray<NotionViewTab<SprintsTab>> = [
    { id: 'planning', label: 'Sprint Planning' },
    { id: 'all', label: 'All' },
    { id: 'current', label: 'Current Sprint' },
    { id: 'backlog', label: 'Backlog', count: backlogTasks.length },
  ];

  const hasArchivedInCurrent = currentSprintTasks.some((t) => t.judul === 'Archived');
  const activeJudulColumns = hasArchivedInCurrent
    ? JUDUL_COLUMN_STYLES
    : JUDUL_COLUMN_STYLES.filter((col) => col.id !== 'Archived');

  const currentBoardColumns: KanbanColumnDef<TaskWithStats>[] =
    currentGroupBy === 'judul'
      ? activeJudulColumns.map((col) => {
          const nStyle = NOTION_TASK_COLUMN_STYLES[col.id];
          return {
            id: col.id,
            title: col.title,
            accentColor: nStyle.accentColor,
            columnBgClass: nStyle.columnBgClass,
            columnBorderClass: nStyle.columnBorderClass,
            badgeClass: nStyle.badgeClass,
            cardClass: nStyle.cardClass,
            newButtonClass: nStyle.newButtonClass,
            headerActionClass: nStyle.headerActionClass,
            compactEmpty: true,
            items: currentSprintTasks.filter((t) => (t.judul ?? 'To-do') === col.id),
            emptyLabel: `No ${col.title} tasks`,
          };
        })
      : [
          ...projects.map((p) => ({
            id: p.id,
            title: p.title,
            accentColor: '#e07c45',
            columnBgClass: 'bg-[#202020]',
            columnBorderClass: 'border-[#2f2f2f]',
            cardClass: 'border-[#333333] bg-[#262626] hover:bg-[#2c2c2c]',
            newButtonClass:
              'border border-[#333333] bg-[#242424]/70 text-[#8a8a8a] hover:bg-[#2c2c2c] hover:text-[#e8e8e8]',
            compactEmpty: true,
            items: currentSprintTasks.filter((t) => t.project_id === p.id),
            emptyLabel: 'No tasks',
          })),
          {
            id: '__unassigned__',
            title: 'Unassigned',
            accentColor: '#6b6b6b',
            columnBgClass: 'bg-[#1b1b1b]',
            columnBorderClass: 'border-[#2a2a2a]',
            cardClass: 'border-[#2e2e2e] bg-[#232323] hover:bg-[#2a2a2a]',
            newButtonClass:
              'border border-[#2e2e2e] bg-[#212121]/70 text-[#7a7a7a] hover:bg-[#292929] hover:text-[#d4d4d4]',
            compactEmpty: true,
            items: currentSprintTasks.filter((t) => !t.project_id),
            emptyLabel: 'No unassigned tasks',
          },
        ];

  const sectionTitle =
    activeTab === 'planning'
      ? 'Sprint Planning'
      : activeTab === 'all'
        ? 'All Sprints'
        : activeTab === 'current'
          ? 'Current Sprint'
          : 'Backlog';

  return (
    <div className="mx-auto max-w-[1360px] space-y-5 px-6 pt-6 pb-16 lg:px-14">
      <NotionPageHeader
        icon={<Zap className="h-5 w-5 text-[#e07c45]" aria-hidden="true" />}
        title="Sprints"
      />

      <div className="space-y-2">
        <NotionSectionBar
          title={sectionTitle}
          right={
            <span className="text-[11px] font-normal tabular-nums text-[#9b9b9b]">
              {sprints.length} sprints · {backlogTasks.length} backlog
            </span>
          }
        />

        <NotionViewToolbar<SprintsTab>
          tabs={tabs}
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onNewClick={() => void handleHeaderCreate()}
        />
      </div>

      {/* Sprint Planning Tab (Default) */}
      {activeTab === 'planning' && (
        <div className="space-y-6">
          {sortedSprints.map((sprint) => {
            const sprintTasks = tasks.filter((t) => t.sprint_id === sprint.id);
            return (
              <CollapsibleSprintGroup
                key={sprint.id}
                id={sprint.id}
                header={
                  <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Zap className="h-3.5 w-3.5 shrink-0 text-[#e07c45]" aria-hidden="true" />
                      <span className="truncate text-[13px] font-semibold text-[#e8e8e8]">
                        {sprint.title}
                      </span>
                      <StatusBadge value={sprint.sprint_status} />
                      {(sprint.start_date || sprint.end_date) && (
                        <span className="hidden text-[11px] tabular-nums text-[#9b9b9b] sm:inline">
                          {sprint.start_date ?? '…'} → {sprint.end_date ?? '…'}
                        </span>
                      )}
                      <span className="text-[11px] tabular-nums text-[#6b6b6b]">
                        {sprintTasks.length}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <CircularProgressRing percentage={sprint.completion} />
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate({ page: 'sprints', sprintId: sprint.id });
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            e.stopPropagation();
                            navigate({ page: 'sprints', sprintId: sprint.id });
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
                      >
                        <Maximize2 className="h-2.5 w-2.5" aria-hidden="true" />
                        Open
                      </span>
                    </div>
                  </div>
                }
              >
                {renderSprintTaskTable(
                  sprintTasks,
                  `No tasks assigned to ${sprint.title}.`,
                  { sprint_id: sprint.id },
                  `Add task to ${sprint.title}...`,
                  true,
                )}
              </CollapsibleSprintGroup>
            );
          })}

          <CollapsibleSprintGroup
            id="backlog"
            header={
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <span className="text-[13px] font-semibold text-[#e8e8e8]">
                  Backlog (No Sprint)
                </span>
                <span className="text-[11px] tabular-nums text-[#6b6b6b]">
                  {backlogTasks.length}
                </span>
              </div>
            }
          >
            {renderSprintTaskTable(
              backlogTasks,
              'Backlog is empty. All tasks are assigned to sprints.',
              { sprint_id: null },
              'Add task to backlog...',
              true,
            )}
          </CollapsibleSprintGroup>
        </div>
      )}

      {/* All Sprints Tab */}
      {activeTab === 'all' && (
        <div className="space-y-2">
          <div className="overflow-x-auto border-b border-[#2f2f2f]">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-[#2f2f2f] text-[11px] font-medium text-[#9b9b9b]">
                  <th scope="col" className="min-w-[220px] px-2 py-2 font-medium">
                    Sprint Name
                  </th>
                  <th scope="col" className="px-2 py-2 font-medium">
                    Sprint Status
                  </th>
                  <th scope="col" className="px-2 py-2 font-medium">
                    Dates
                  </th>
                  <th scope="col" className="px-2 py-2 text-right font-medium">
                    Total Tasks
                  </th>
                  <th scope="col" className="px-2 py-2 font-medium">
                    Completed Tasks
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#2f2f2f]/50">
                {sortedSprints.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-2 py-4 text-[12px] text-[#6b6b6b]">
                      No sprints yet.
                    </td>
                  </tr>
                ) : (
                  sortedSprints.map((sprint) => (
                    <tr
                      key={sprint.id}
                      className="group sb-row-vis transition-colors duration-120 hover:bg-white/[0.03]"
                    >
                      <td className="px-2 py-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              navigate({ page: 'sprints', sprintId: sprint.id })
                            }
                            className="flex min-w-0 items-center gap-2 text-left text-[13px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:underline"
                          >
                            <Zap className="h-3.5 w-3.5 shrink-0 text-[#e07c45]" aria-hidden="true" />
                            <span className="truncate">{sprint.title}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openDrawer('sprint', sprint.id)}
                            className="shrink-0 rounded-[4px] border border-[#373737] bg-[#252525] px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100 focus:opacity-100"
                          >
                            OPEN
                          </button>
                        </div>
                      </td>
                      <td className="px-2 py-2">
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
                      <td className="px-2 py-2 tabular-nums">
                        <div className="inline-flex items-center gap-1">
                          <InlineDatePicker
                            value={sprint.start_date}
                            placeholder="Start"
                            onChange={(next) =>
                              void updateSprint(sprint.id, { start_date: next })
                            }
                          />
                          <span className="text-[#6b6b6b]">→</span>
                          <InlineDatePicker
                            value={sprint.end_date}
                            placeholder="End"
                            onChange={(next) =>
                              void updateSprint(sprint.id, { end_date: next })
                            }
                          />
                        </div>
                      </td>
                      <td className="px-2 py-2 text-right text-[12px] tabular-nums text-[#d4d4d4]">
                        {sprint.total_tasks}
                      </td>
                      <td className="px-2 py-2">
                        <div className="inline-flex items-center gap-2.5">
                          <span className="text-[12px] tabular-nums text-[#d4d4d4]">
                            {sprint.completed_tasks}
                          </span>
                          <CircularProgressRing percentage={sprint.completion} />
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <div className="pt-1">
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

      {/* Current Sprint Tab */}
      {activeTab === 'current' && (
        <div className="space-y-4">
          {!currentSprint ? (
            <div className="flex flex-col items-start rounded-[6px] border border-[#2f2f2f] bg-[#202020] p-6">
              <div className="flex items-center gap-2 text-[#e07c45]">
                <Zap className="h-4 w-4" aria-hidden="true" />
                <p className="text-[14px] font-semibold text-[#e8e8e8]">
                  No current sprint active
                </p>
              </div>
              <p className="mt-1 text-[12px] text-[#9b9b9b]">
                Create a new sprint or mark an existing sprint as Current in the All tab.
              </p>
              <button
                type="button"
                onClick={() =>
                  void createSprint({ title: 'Sprint 1', sprint_status: 'Current' })
                }
                className="mt-4 inline-flex items-center gap-1.5 rounded-[4px] bg-[#2383e2] px-3 py-1.5 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce]"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Create Current Sprint
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-[6px] border border-[#2f2f2f] bg-[#202020] p-4">
                <div className="flex flex-col gap-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <Zap className="h-4 w-4 text-[#e07c45]" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() =>
                        navigate({ page: 'sprints', sprintId: currentSprint.id })
                      }
                      className="text-[16px] font-bold text-[#e8e8e8] hover:underline"
                    >
                      {currentSprint.title}
                    </button>
                    <StatusBadge value={currentSprint.sprint_status} />
                  </div>
                  <div className="text-[12px] tabular-nums text-[#9b9b9b]">
                    {currentSprint.start_date || currentSprint.end_date
                      ? `${currentSprint.start_date ?? '…'} → ${currentSprint.end_date ?? '…'}`
                      : 'No sprint dates set'}{' '}
                    · {currentSprint.completed_tasks}/{currentSprint.total_tasks} tasks
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <CircularProgressRing percentage={currentSprint.completion} />

                  {/* Group by toggle */}
                  <div className="inline-flex rounded-[4px] border border-[#2f2f2f] bg-[#191919] p-0.5 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setCurrentGroupBy('judul')}
                      className={`rounded-[3px] px-2.5 py-1 font-medium transition-colors duration-120 ${
                        currentGroupBy === 'judul'
                          ? 'bg-[#2a2a2a] text-[#e8e8e8]'
                          : 'text-[#9b9b9b] hover:text-[#e8e8e8]'
                      }`}
                    >
                      By Status
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentGroupBy('project')}
                      className={`rounded-[3px] px-2.5 py-1 font-medium transition-colors duration-120 ${
                        currentGroupBy === 'project'
                          ? 'bg-[#2a2a2a] text-[#e8e8e8]'
                          : 'text-[#9b9b9b] hover:text-[#e8e8e8]'
                      }`}
                    >
                      By Project
                    </button>
                  </div>

                  {/* Board / Table toggle */}
                  <div className="inline-flex rounded-[4px] border border-[#2f2f2f] bg-[#191919] p-0.5 text-[12px]">
                    <button
                      type="button"
                      onClick={() => setCurrentViewMode('board')}
                      className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 font-medium transition-colors duration-120 ${
                        currentViewMode === 'board'
                          ? 'bg-[#2a2a2a] text-[#e8e8e8]'
                          : 'text-[#9b9b9b] hover:text-[#e8e8e8]'
                      }`}
                    >
                      <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
                      Board
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurrentViewMode('table')}
                      className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 font-medium transition-colors duration-120 ${
                        currentViewMode === 'table'
                          ? 'bg-[#2a2a2a] text-[#e8e8e8]'
                          : 'text-[#9b9b9b] hover:text-[#e8e8e8]'
                      }`}
                    >
                      <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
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
                  renderQuickComposer={({ columnId, onClose, registerCommitHandler }) => {
                    const colStyle =
                      currentGroupBy === 'judul'
                        ? NOTION_TASK_COLUMN_STYLES[columnId as TaskJudul]
                        : undefined;
                    return (
                      <NotionInlineTaskComposer
                        defaults={
                          currentGroupBy === 'judul'
                            ? {
                                judul: columnId as TaskJudul,
                                sprint_id: currentSprint.id,
                              }
                            : {
                                judul: 'To-do',
                                sprint_id: currentSprint.id,
                                project_id: columnId === '__unassigned__' ? null : columnId,
                              }
                        }
                        cardClass={colStyle?.cardClass}
                        onClose={onClose}
                        registerCommitHandler={registerCommitHandler}
                      />
                    );
                  }}
                  quickCreateLabel="New task"
                  quickCreatePlaceholder="Type a name..."
                  renderCard={(task, col) => (
                    <NotionTaskBoardCard
                      task={task}
                      cardClass={col.cardClass}
                      showProjectName={task.project_title}
                    />
                  )}
                />
              ) : currentGroupBy === 'judul' ? (
                <div className="space-y-6">
                  {JUDUL_COLUMN_STYLES.map((col) => {
                    const groupItems = currentSprintTasks.filter(
                      (t) => (t.judul ?? 'To-do') === col.id,
                    );
                    return (
                      <section key={col.id} className="space-y-2">
                        <div className="flex items-center gap-2 px-1">
                          <StatusBadge value={col.id} />
                          <span className="text-[11px] tabular-nums text-[#6b6b6b]">
                            {groupItems.length}
                          </span>
                        </div>
                        {renderSprintTaskTable(
                          groupItems,
                          `No ${col.title} tasks in current sprint.`,
                          { sprint_id: currentSprint.id, judul: col.id },
                          `Add ${col.title} task...`,
                          false,
                        )}
                      </section>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-6">
                  {projects.map((p) => {
                    const groupItems = currentSprintTasks.filter(
                      (t) => t.project_id === p.id,
                    );
                    return (
                      <section key={p.id} className="space-y-2">
                        <div className="flex items-center gap-2 px-1">
                          <FolderKanban className="h-3.5 w-3.5 text-[#e07c45]" aria-hidden="true" />
                          <span className="text-[13px] font-semibold text-[#e8e8e8]">
                            {p.title}
                          </span>
                          <span className="text-[11px] tabular-nums text-[#6b6b6b]">
                            {groupItems.length}
                          </span>
                        </div>
                        {renderSprintTaskTable(
                          groupItems,
                          `No tasks for ${p.title} in current sprint.`,
                          { sprint_id: currentSprint.id, project_id: p.id },
                          `Add task for ${p.title}...`,
                          false,
                        )}
                      </section>
                    );
                  })}
                  <section className="space-y-2">
                    <div className="flex items-center gap-2 px-1">
                      <span className="text-[13px] font-semibold text-[#9b9b9b]">
                        Unassigned Project
                      </span>
                      <span className="text-[11px] tabular-nums text-[#6b6b6b]">
                        {currentSprintTasks.filter((t) => !t.project_id).length}
                      </span>
                    </div>
                    {renderSprintTaskTable(
                      currentSprintTasks.filter((t) => !t.project_id),
                      'No unassigned tasks in current sprint.',
                      { sprint_id: currentSprint.id, project_id: null },
                      'Add unassigned sprint task...',
                      false,
                    )}
                  </section>
                </div>
              )}
            </>
          )}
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
