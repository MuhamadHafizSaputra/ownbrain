import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  CircleDot,
  FolderKanban,
  LayoutGrid,
  Plus,
  Table2,
  Trash2,
  Zap,
} from 'lucide-react';
import type {
  Priority,
  SprintStatus,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import {
  CompletionBar,
  InlineDatePicker,
  InlineSelect,
  PriorityBadge,
  StatusBadge,
} from '../components/InlinePickers';
import { KanbanBoard, type KanbanColumnDef } from '../components/KanbanBoard';
import { LazyMarkdownBlockEditor } from '../components/LazyMarkdownBlockEditor';
import { BacklinksSection } from '../components/BacklinksSection';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';
import { useEntityBody } from '../lib/useEntityBody';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];
const SPRINT_STATUSES: readonly SprintStatus[] = ['Current', 'Next', 'Future', 'Last', 'Past'];

export interface SprintDetailPageProps {
  sprintId: string;
  compact?: boolean;
  onBack?: () => void;
}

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

export function SprintDetailPage({
  sprintId,
  compact = false,
  onBack,
}: SprintDetailPageProps) {
  const { sprints, tasks, projects, lastEvent } = useVaultData();
  const { updateSprint, updateTask, createTask, deleteItem, uploadAsset } = useVaultActions();
  const { navigate, openDrawer } = useNavigationActions();

  const sprint = sprints.find((s) => s.id === sprintId);
  const {
    body,
    loading: bodyLoading,
    markLocalBody,
  } = useEntityBody('sprint', sprint?.id, sprint?.updated_at, lastEvent);
  const [titleDraft, setTitleDraft] = useState(sprint?.title ?? '');
  const [viewMode, setViewMode] = useState<'table' | 'board'>('table');
  const [addingTask, setAddingTask] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');

  useEffect(() => {
    setTitleDraft(sprint?.title ?? '');
  }, [sprint?.id, sprint?.title]);

  const sprintTasks = useMemo<TaskWithStats[]>(
    () => tasks.filter((t) => t.sprint_id === sprintId),
    [tasks, sprintId],
  );

  const projectStatusById = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of projects) {
      map.set(p.id, p.status);
    }
    return map;
  }, [projects]);

  if (!sprint) {
    return (
      <div className="p-6 text-[13px] text-[#9b9b9b]">
        Sprint not found.{' '}
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-[#e8e8e8] underline hover:text-[#7cc4fa]"
          >
            Go back
          </button>
        )}
      </div>
    );
  }

  const commitTitle = () => {
    const trimmed = titleDraft.trim();
    if (!trimmed) {
      setTitleDraft(sprint.title);
      return;
    }
    if (trimmed !== sprint.title) {
      void updateSprint(sprint.id, { title: trimmed });
    }
  };

  const handleDelete = async () => {
    await deleteItem('sprint', sprint.id);
    if (onBack) {
      onBack();
    } else {
      navigate({ page: 'sprints' });
    }
  };

  const handleCreateSprintTask = async () => {
    const trimmed = newTaskTitle.trim();
    if (!trimmed) return;
    setNewTaskTitle('');
    setAddingTask(false);
    await createTask({
      title: trimmed,
      judul: 'To-do',
      sprint_id: sprint.id,
    });
  };

  const hasArchivedTasks = sprintTasks.some((t) => t.judul === 'Archived');
  const activeJudulColumns = hasArchivedTasks
    ? JUDUL_COLUMN_STYLES
    : JUDUL_COLUMN_STYLES.filter((col) => col.id !== 'Archived');

  const kanbanColumns: KanbanColumnDef<TaskWithStats>[] = activeJudulColumns.map((col) => ({
    id: col.id,
    title: col.title,
    accentColor: col.accentColor,
    columnBgClass: col.columnBgClass,
    columnBorderClass: col.columnBorderClass,
    badgeClass: col.badgeClass,
    items: sprintTasks.filter((t) => (t.judul ?? 'To-do') === col.id),
    emptyLabel: `No ${col.title} tasks`,
  }));

  return (
    <div
      className={
        compact
          ? 'flex flex-col gap-4'
          : 'mx-auto max-w-[1100px] space-y-5 px-6 pt-6 pb-16 lg:px-14'
      }
    >
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate({ page: 'sprints' }))}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[#9b9b9b]" />
            Back to Sprints
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[12px] text-[#ff8a8a] transition-colors duration-120 hover:bg-[#4d2424]"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      )}

      {/* Flat Notion Sprint Title */}
      <div className="flex items-center gap-3">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[6px] border border-[#2f2f2f] bg-[#252525]">
          <Zap className="h-4 w-4 text-[#e07c45]" aria-hidden="true" />
        </div>
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          placeholder="Sprint name"
          className="min-w-0 flex-1 bg-transparent font-mono text-[26px] leading-[34px] font-bold tracking-[-0.02em] text-[#e8e8e8] placeholder:text-[#6b6b6b] focus:outline-none"
        />
      </div>

      {/* Single-Column Property Rows */}
      <div className="flex flex-col gap-0.5 text-[12px]" data-testid="sprint-properties">
        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="sprint-prop-status"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
            Status
          </span>
          <div className="min-w-0 flex-1">
            <InlineSelect<SprintStatus>
              value={sprint.sprint_status}
              options={SPRINT_STATUSES}
              allowNull={false}
              onChange={(next) => {
                if (next) void updateSprint(sprint.id, { sprint_status: next });
              }}
            />
          </div>
        </div>

        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="sprint-prop-progress"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <BarChart3 className="h-3.5 w-3.5" aria-hidden="true" />
            Progress
          </span>
          <div className="min-w-0 max-w-xs flex-1">
            <CompletionBar
              completion={sprint.completion}
              completedCount={sprint.completed_tasks}
              totalCount={sprint.total_tasks}
              showLabel={true}
            />
          </div>
        </div>

        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="sprint-prop-start"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Start Date
          </span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={sprint.start_date}
              placeholder="Start"
              onChange={(next) => void updateSprint(sprint.id, { start_date: next })}
            />
          </div>
        </div>

        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="sprint-prop-end"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            End Date
          </span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={sprint.end_date}
              placeholder="End"
              onChange={(next) => void updateSprint(sprint.id, { end_date: next })}
            />
          </div>
        </div>
      </div>

      {/* Borderless Sprint Notes */}
      {!compact && (
        <div className="border-t border-[#2f2f2f] pt-4">
          {bodyLoading ? (
            <div
              aria-busy="true"
              aria-label="Loading sprint notes"
              className="animate-pulse rounded-[6px] border border-[#2f2f2f] bg-[#202020] p-4"
              style={{ minHeight: 160 }}
            />
          ) : (
            <LazyMarkdownBlockEditor
              key={sprint.id}
              markdown={body}
              onChange={(nextMarkdown) => {
                markLocalBody(nextMarkdown);
                void updateSprint(sprint.id, { body: nextMarkdown });
              }}
              onUploadAsset={uploadAsset}
              placeholder="Sprint goals, retrospective notes..."
              minHeight={160}
              className="sb-editor-shell-flat"
            />
          )}
        </div>
      )}

      {/* Sprint Tasks Section */}
      <section className="space-y-4 border-t border-[#2f2f2f] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-semibold text-[#e8e8e8]">Sprint tasks</h2>
            <span className="rounded-[4px] bg-[#252525] px-2 py-0.5 text-[11px] tabular-nums text-[#9b9b9b]">
              {sprintTasks.length}
            </span>
          </div>

          <div className="inline-flex rounded-[4px] border border-[#2f2f2f] bg-[#202020] p-0.5 text-[12px]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 font-medium transition-colors duration-120 ${
                viewMode === 'table'
                  ? 'bg-[#2a2a2a] text-[#e8e8e8]'
                  : 'text-[#9b9b9b] hover:text-[#e8e8e8]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1 font-medium transition-colors duration-120 ${
                viewMode === 'board'
                  ? 'bg-[#2a2a2a] text-[#e8e8e8]'
                  : 'text-[#9b9b9b] hover:text-[#e8e8e8]'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              Board
            </button>
          </div>
        </div>

        {viewMode === 'board' ? (
          <KanbanBoard<TaskWithStats>
            columns={kanbanColumns}
            onMoveItem={(taskId, targetColumnId) =>
              void updateTask(taskId, { judul: targetColumnId as TaskJudul })
            }
            onQuickCreate={(columnId, title) =>
              void createTask({
                title,
                judul: columnId as TaskJudul,
                sprint_id: sprint.id,
              })
            }
            quickCreateLabel="New task"
            quickCreatePlaceholder="New sprint task..."
            renderCard={(task) => (
              <div
                onClick={() => openDrawer('task', task.id)}
                className="cursor-pointer rounded-[4px] border border-[#323232] bg-[#252525] p-2.5 transition-colors duration-120 hover:bg-[#2c2c2c]"
              >
                <div
                  className={`text-[13px] font-medium ${
                    task.judul === 'Done'
                      ? 'text-[#9b9b9b] line-through'
                      : 'text-[#e8e8e8]'
                  }`}
                >
                  {task.title}
                </div>
                {(task.project_title || task.due || task.priority) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-[#9b9b9b]">
                    {task.priority && <PriorityBadge value={task.priority} />}
                    {task.project_title && (
                      <span className="inline-flex max-w-[160px] items-center gap-1 truncate rounded-[4px] border border-[#2f2f2f] bg-[#202020] px-1.5 py-0.5 text-[11px] text-[#d4d4d4]">
                        <FolderKanban className="h-3 w-3 shrink-0 text-[#e07c45]" aria-hidden="true" />
                        <span className="truncate">{task.project_title}</span>
                      </span>
                    )}
                    {task.due && (
                      <span className="tabular-nums">{task.due.slice(0, 10)}</span>
                    )}
                  </div>
                )}
              </div>
            )}
          />
        ) : (
          <div className="space-y-2">
            <div className="overflow-x-auto border-b border-[#2f2f2f]">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#2f2f2f] text-[11px] font-medium text-[#9b9b9b]">
                    <th scope="col" className="min-w-[200px] px-2 py-2 font-medium">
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
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2f2f2f]/50">
                  {sprintTasks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-2 py-4 text-[12px] text-[#6b6b6b]">
                        No tasks assigned to this sprint yet.
                      </td>
                    </tr>
                  ) : (
                    sprintTasks.map((task) => {
                      const rollupStatus =
                        task.project_status ??
                        (task.project_id ? projectStatusById.get(task.project_id) ?? null : null);
                      return (
                        <tr
                          key={task.id}
                          className="group transition-colors duration-120 hover:bg-white/[0.03]"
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
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="pt-1">
              {addingTask ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleCreateSprintTask();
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
                    placeholder="New task in this sprint..."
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
                      setAddingTask(false);
                      setNewTaskTitle('');
                    }}
                    className="rounded-[4px] px-2.5 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingTask(true)}
                  className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.04] hover:text-[#e8e8e8]"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>New task</span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>

      <BacklinksSection type="sprint" id={sprint.id} />
    </div>
  );
}

export default SprintDetailPage;
