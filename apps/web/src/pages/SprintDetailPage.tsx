import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, LayoutGrid, Plus, Table2, Trash2, Zap } from 'lucide-react';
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
  TagSelector,
} from '../components/InlinePickers';
import { KanbanBoard } from '../components/KanbanBoard';
import { MarkdownBlockEditor } from '../components/MarkdownBlockEditor';
import { useVault } from '../context/VaultContext';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];
const SPRINT_STATUSES: readonly SprintStatus[] = ['Current', 'Next', 'Future', 'Past', 'Last'];

export interface SprintDetailPageProps {
  sprintId: string;
  compact?: boolean;
  onBack?: () => void;
}

const JUDUL_COLUMNS: Array<{ id: TaskJudul; title: string; accentColor: string }> = [
  { id: 'To-do', title: 'To-do', accentColor: 'rgba(255, 248, 245, 0.6)' },
  { id: 'In Progress', title: 'In Progress', accentColor: '#72D4EE' },
  { id: 'Done', title: 'Done', accentColor: '#A0D2AE' },
  { id: 'Archived', title: 'Archived', accentColor: '#A58B83' },
];

export function SprintDetailPage({
  sprintId,
  compact = false,
  onBack,
}: SprintDetailPageProps) {
  const {
    sprints,
    tasks,
    projects,
    updateSprint,
    updateTask,
    createTask,
    deleteItem,
    uploadAsset,
    navigate,
    openDrawer,
  } = useVault();

  const sprint = sprints.find((s) => s.id === sprintId);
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

  if (!sprint) {
    return (
      <div className="p-6 text-body-md text-light-surface/75">
        Sprint not found.{' '}
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-light-surface underline hover:text-dark-secondary"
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
    ? JUDUL_COLUMNS
    : JUDUL_COLUMNS.filter((col) => col.id !== 'Archived');

  const kanbanColumns = activeJudulColumns.map((col) => ({
    id: col.id,
    title: col.title,
    accentColor: col.accentColor,
    items: sprintTasks.filter((t) => (t.judul ?? 'To-do') === col.id),
    emptyLabel: `No ${col.title} tasks`,
  }));

  return (
    <div className={compact ? 'flex flex-col gap-5 p-6' : 'mx-auto max-w-6xl space-y-6 p-6 lg:p-10'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate({ page: 'sprints' }))}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-surface/20 bg-dark-surface/40 px-3 py-1 text-label-lg text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sprints
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-label-sm text-dark-error transition-colors duration-state-change ease-state-change hover:bg-dark-error-container/40"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      )}

      {/* Flat Document Title */}
      <div className="flex items-center gap-2.5">
        <Zap className="h-5 w-5 shrink-0 text-dark-secondary" />
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          placeholder="Sprint name"
          className="w-full bg-transparent font-headline text-headline-lg font-bold text-light-surface placeholder:text-light-surface/40 focus:outline-none"
        />
      </div>

      {/* Borderless 2-Column Property Rows */}
      <div className="grid grid-cols-1 gap-x-8 gap-y-2.5 text-label-sm sm:grid-cols-2">
        <div className="flex items-center gap-3 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Status</span>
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

        <div className="flex items-center gap-3 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Progress</span>
          <div className="min-w-0 flex-1">
            <CompletionBar
              completion={sprint.completion}
              completedCount={sprint.completed_tasks}
              totalCount={sprint.total_tasks}
              showLabel={true}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Start Date</span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={sprint.start_date}
              placeholder="Start"
              onChange={(next) => void updateSprint(sprint.id, { start_date: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">End Date</span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={sprint.end_date}
              placeholder="End"
              onChange={(next) => void updateSprint(sprint.id, { end_date: next })}
            />
          </div>
        </div>
      </div>

      {/* Thin Horizontal Hairline + Borderless Sprint Notes */}
      {!compact && (
        <div className="border-t border-light-surface/15 pt-5">
          <MarkdownBlockEditor
            key={sprint.id}
            markdown={sprint.body}
            onChange={(nextMarkdown) => {
              void updateSprint(sprint.id, { body: nextMarkdown });
            }}
            onUploadAsset={uploadAsset}
            placeholder="Sprint goals, retrospective notes..."
            minHeight={160}
          />
        </div>
      )}

      {/* Clean Hairline Sprint Tasks Section */}
      <section className="space-y-4 border-t border-light-surface/15 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h2 className="font-title text-title-md text-light-surface">Sprint tasks</h2>
            <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-label-sm tabular-nums text-light-surface/80">
              {sprintTasks.length}
            </span>
          </div>

          <div className="inline-flex rounded-full border border-light-surface/20 bg-dark-surface/45 p-1 text-label-lg">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors duration-state-change ease-state-change ${
                viewMode === 'table'
                  ? 'bg-light-surface/15 text-light-surface shadow-sm'
                  : 'text-light-surface/80 hover:text-light-surface'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium transition-colors duration-state-change ease-state-change ${
                viewMode === 'board'
                  ? 'bg-light-surface/15 text-light-surface shadow-sm'
                  : 'text-light-surface/80 hover:text-light-surface'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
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
            quickCreatePlaceholder="New sprint task..."
            renderCard={(task) => (
              <div
                onClick={() => openDrawer('task', task.id)}
                className="cursor-pointer rounded-lg border border-light-surface/20 bg-dark-surface/45 p-3.5 shadow-sm transition-colors duration-state-change ease-state-change hover:bg-dark-surface/60"
              >
                <div
                  className={`text-body-md font-medium ${
                    task.judul === 'Done'
                      ? 'text-light-surface/75 line-through'
                      : 'text-light-surface'
                  }`}
                >
                  {task.title}
                </div>
                {(task.project_title || task.due || task.priority) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-label-sm text-light-surface/80">
                    {task.project_title && (
                      <span className="truncate">{task.project_title}</span>
                    )}
                    {task.due && (
                      <span className="tabular-nums">{task.due.slice(0, 10)}</span>
                    )}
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
            )}
          />
        ) : (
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
                    <th scope="col" className="px-4 py-3 text-label-sm font-medium">Project</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-surface/15">
                  {sprintTasks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-6 text-body-md text-light-surface/65">
                        No tasks assigned to this sprint yet.
                      </td>
                    </tr>
                  ) : (
                    sprintTasks.map((task) => (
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
                        <td className="px-4 py-3">
                          <select
                            aria-label={`Project for ${task.title}`}
                            value={task.project_id ?? ''}
                            onChange={(e) =>
                              void updateTask(task.id, {
                                project_id: e.target.value ? e.target.value : null,
                              })
                            }
                            className="rounded-md bg-transparent px-1.5 py-1 text-label-lg text-light-surface/90 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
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
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-light-surface/15 bg-dark-surface/25 px-4 py-2.5">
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
                      setAddingTask(false);
                      setNewTaskTitle('');
                    }}
                    className="rounded-full px-2.5 py-1.5 text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setAddingTask(true)}
                  className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-label-lg text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New task
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

export default SprintDetailPage;
