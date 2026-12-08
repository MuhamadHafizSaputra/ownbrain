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
  { id: 'To-do', title: 'To-do', accentColor: '#71717a' },
  { id: 'In Progress', title: 'In Progress', accentColor: '#3b82f6' },
  { id: 'Done', title: 'Done', accentColor: '#10b981' },
  { id: 'Archived', title: 'Archived', accentColor: '#52525b' },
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
      <div className="p-6 text-[13px] text-[#8f8f8f]">
        Sprint not found.{' '}
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="text-[#ececec] underline hover:text-white"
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

  const kanbanColumns = JUDUL_COLUMNS.map((col) => ({
    id: col.id,
    title: col.title,
    accentColor: col.accentColor,
    items: sprintTasks.filter((t) => (t.judul ?? 'To-do') === col.id),
    emptyLabel: `No ${col.title} tasks`,
  }));

  return (
    <div className={compact ? 'space-y-6 px-5 py-4' : 'mx-auto max-w-6xl space-y-6 px-6 py-8'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate({ page: 'sprints' }))}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-[#ececec]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Sprints
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-red-500/10 hover:text-red-300"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      )}

      {/* Flat Document Title */}
      <div className="flex items-center gap-2.5">
        <Zap className="h-5 w-5 shrink-0 text-[#8f8f8f]" />
        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
          }}
          placeholder="Sprint name"
          className="w-full bg-transparent text-[28px] font-semibold leading-tight tracking-tight text-[#ececec] placeholder-[#5a5a5a] focus:outline-none"
        />
      </div>

      {/* Borderless 2-Column Property Rows */}
      <div className="grid grid-cols-1 gap-x-8 gap-y-2 text-[13px] sm:grid-cols-2">
        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Status</span>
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

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Progress</span>
          <div className="min-w-0 flex-1">
            <CompletionBar
              completion={sprint.completion}
              completedCount={sprint.completed_tasks}
              totalCount={sprint.total_tasks}
              showLabel={true}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Start Date</span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={sprint.start_date}
              placeholder="Start"
              onChange={(next) => void updateSprint(sprint.id, { start_date: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">End Date</span>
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
        <div className="border-t border-white/[0.07] pt-5">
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
      <section className="space-y-4 border-t border-white/[0.07] pt-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <h2 className="text-[15px] font-semibold text-[#ececec]">Sprint tasks</h2>
            <span className="text-[13px] tabular-nums text-[#787878]">
              {sprintTasks.length}
            </span>
          </div>

          <div className="flex items-center gap-0.5 rounded-md border border-white/[0.08] bg-[#222222] p-0.5 text-[13px]">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors duration-150 ease-out ${
                viewMode === 'table'
                  ? 'bg-[#2f2f2f] text-[#ececec]'
                  : 'text-[#8f8f8f] hover:text-[#ececec]'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('board')}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1 transition-colors duration-150 ease-out ${
                viewMode === 'board'
                  ? 'bg-[#2f2f2f] text-[#ececec]'
                  : 'text-[#8f8f8f] hover:text-[#ececec]'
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
                className="cursor-pointer space-y-1.5 rounded-md border border-white/[0.06] bg-[#222222] p-2.5 text-[13px] transition-colors duration-150 ease-out hover:bg-[#272727]"
              >
                <div className="font-medium text-[#ececec]">{task.title}</div>
                {(task.project_title || task.due || task.priority) && (
                  <div className="flex flex-wrap items-center gap-2 text-[13px] text-[#8f8f8f]">
                    {task.project_title && (
                      <span className="truncate">{task.project_title}</span>
                    )}
                    {task.due && (
                      <span className="tabular-nums">{task.due.slice(0, 10)}</span>
                    )}
                    {task.priority && <span>{task.priority}</span>}
                  </div>
                )}
              </div>
            )}
          />
        ) : (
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
                    <th className="py-2.5 pl-3 font-medium">Project</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {sprintTasks.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-6 text-[13px] text-[#787878]">
                        No tasks assigned to this sprint yet.
                      </td>
                    </tr>
                  ) : (
                    sprintTasks.map((task) => (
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
                        <td className="py-2.5 pl-3">
                          <select
                            aria-label={`Project for ${task.title}`}
                            value={task.project_id ?? ''}
                            onChange={(e) =>
                              void updateTask(task.id, {
                                project_id: e.target.value ? e.target.value : null,
                              })
                            }
                            className="rounded bg-transparent px-1.5 py-1 text-[13px] text-[#cfcfcf] transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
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
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="border-t border-white/[0.06] pt-2.5">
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
