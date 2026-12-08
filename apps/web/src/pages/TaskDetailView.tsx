import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Check,
  Clock,
  FolderKanban,
  Link2,
  Maximize2,
  Plus,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import type {
  Priority,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];
import {
  InlineDatePicker,
  InlineSelect,
  TagSelector,
} from '../components/InlinePickers';
import { MarkdownBlockEditor } from '../components/MarkdownBlockEditor';
import { useVault } from '../context/VaultContext';

export interface TaskDetailViewProps {
  taskId: string;
  compact?: boolean;
  onClose?: () => void;
  onOpenFullPage?: (id: string) => void;
}

function isoToLocalDatetimeInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d}T${hh}:${mm}`;
}

function localDatetimeInputToIso(val: string): string | null {
  if (!val) return null;
  const date = new Date(val);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function TaskDetailView({
  taskId,
  compact = false,
  onClose,
  onOpenFullPage,
}: TaskDetailViewProps) {
  const {
    tasks,
    projects,
    sprints,
    updateTask,
    createTask,
    linkSubtask,
    deleteItem,
    uploadAsset,
    navigate,
    openDrawer,
  } = useVault();

  const task = tasks.find((t) => t.id === taskId);
  const [titleDraft, setTitleDraft] = useState(task?.title ?? '');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [linkingExisting, setLinkingExisting] = useState(false);

  useEffect(() => {
    setTitleDraft(task?.title ?? '');
  }, [task?.id, task?.title]);

  const subtasks = useMemo<TaskWithStats[]>(
    () => tasks.filter((t) => t.parent_task_id === taskId),
    [tasks, taskId],
  );

  // Exclude self and direct/indirect descendants from parent-task options to avoid cycles.
  const eligibleParentTasks = useMemo<TaskWithStats[]>(() => {
    const descendants = new Set<string>([taskId]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const t of tasks) {
        if (t.parent_task_id && descendants.has(t.parent_task_id) && !descendants.has(t.id)) {
          descendants.add(t.id);
          changed = true;
        }
      }
    }
    return tasks.filter((t) => !descendants.has(t.id));
  }, [tasks, taskId]);

  const linkableSubtasks = useMemo<TaskWithStats[]>(() => {
    return eligibleParentTasks.filter((t) => t.parent_task_id !== taskId && t.id !== task?.parent_task_id);
  }, [eligibleParentTasks, taskId, task?.parent_task_id]);

  if (!task) {
    return (
      <div className="p-6 text-sm text-[#8a8a8a]">
        Task not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-sky-400 hover:underline"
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
      setTitleDraft(task.title);
      return;
    }
    if (trimmed !== task.title) {
      void updateTask(task.id, { title: trimmed });
    }
  };

  const handleDelete = async () => {
    await deleteItem('task', task.id);
    if (onClose) {
      onClose();
    } else {
      navigate({ page: 'tasks' });
    }
  };

  const handleAddSubtask = async () => {
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    setNewSubtaskTitle('');
    setAddingSubtask(false);
    await createTask({
      title: trimmed,
      judul: 'To-do',
      parent_task_id: task.id,
      project_id: task.project_id,
      sprint_id: task.sprint_id,
    });
  };

  const handleOpenRelatedTask = (relatedId: string) => {
    if (onOpenFullPage && !compact) {
      onOpenFullPage(relatedId);
    } else if (compact) {
      openDrawer('task', relatedId);
    } else {
      navigate({ page: 'tasks', taskId: relatedId });
    }
  };

  return (
    <div className={compact ? 'space-y-5 p-4' : 'mx-auto max-w-4xl space-y-6 px-6 py-6'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'tasks' }))}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs text-[#9b9b9b] transition hover:bg-[#252525] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Tasks
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(task.id)}
                className="inline-flex items-center gap-1 rounded border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-xs text-[#cfcfcf] hover:bg-[#2f2f2f]"
              >
                <Maximize2 className="h-3 w-3" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1 rounded border border-red-500/20 bg-red-500/10 px-2.5 py-1 text-xs text-red-300 hover:bg-red-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Title & Live Badges */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          {task.over_5_minutes && (
            <span
              title="Created more than 5 minutes ago"
              className="inline-flex items-center gap-1 rounded border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-300"
            >
              <Clock className="h-3 w-3" />
              5 minutes
            </span>
          )}
          {task.project_status && (
            <span
              title="Live Project Rollup status"
              className="inline-flex items-center gap-1 rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-300"
            >
              <FolderKanban className="h-3 w-3" />
              Project Rollup: {task.project_status}
            </span>
          )}
          {task.parent_task_id && (
            <button
              type="button"
              onClick={() => handleOpenRelatedTask(task.parent_task_id!)}
              className="inline-flex items-center gap-1 rounded border border-[#353535] bg-[#252525] px-2 py-0.5 text-[11px] text-[#b5b5b5] hover:text-white"
            >
              Parent: {task.parent_task_title ?? task.parent_task_id}
            </button>
          )}
        </div>

        <input
          type="text"
          value={titleDraft}
          onChange={(e) => setTitleDraft(e.target.value)}
          onBlur={commitTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.currentTarget.blur();
            }
          }}
          placeholder="Task name"
          className="w-full bg-transparent text-2xl font-bold text-[#f5f5f5] placeholder-[#5a5a5a] focus:outline-none"
        />
      </div>

      {/* Properties Panel */}
      <div className="grid grid-cols-1 gap-3 rounded-lg border border-[#2e2e2e] bg-[#202020] p-4 text-xs sm:grid-cols-2">
        {/* Judul */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Judul</span>
          <InlineSelect<TaskJudul>
            value={task.judul}
            options={TASK_JUDUL_VALUES}
            placeholder="Blank"
            allowNull={true}
            onChange={(next) => void updateTask(task.id, { judul: next })}
          />
        </div>

        {/* Priority */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Priority</span>
          <InlineSelect<Priority>
            value={task.priority}
            options={PRIORITIES}
            placeholder="None"
            allowNull={true}
            onChange={(next) => void updateTask(task.id, { priority: next })}
          />
        </div>

        {/* Due */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Due</span>
          <InlineDatePicker
            value={task.due}
            placeholder="Set due date"
            includeTime={true}
            onChange={(next) => void updateTask(task.id, { due: next })}
          />
        </div>

        {/* Due End */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Due End</span>
          <InlineDatePicker
            value={task.due_end}
            placeholder="Set end date"
            includeTime={true}
            onChange={(next) => void updateTask(task.id, { due_end: next })}
          />
        </div>

        {/* Reminder */}
        <div className="flex items-center gap-3 sm:col-span-2">
          <span className="inline-flex w-24 shrink-0 items-center gap-1 text-[#8a8a8a]">
            <Bell className="h-3 w-3" />
            Reminder
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="datetime-local"
              value={isoToLocalDatetimeInput(task.reminder_at)}
              onChange={(e) => {
                const iso = localDatetimeInputToIso(e.target.value);
                void updateTask(task.id, {
                  reminder_at: iso,
                  reminder_sent: false,
                });
              }}
              className="rounded border border-[#343434] bg-[#252525] px-2 py-1 text-xs text-[#e6e6e6] focus:border-sky-500 focus:outline-none"
            />
            {task.reminder_at && (
              <button
                type="button"
                onClick={() =>
                  void updateTask(task.id, { reminder_at: null, reminder_sent: false })
                }
                className="rounded p-1 text-[#8a8a8a] hover:bg-[#2a2a2a] hover:text-white"
                title="Clear reminder"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {task.reminder_sent && (
              <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-300">
                Sent
              </span>
            )}
          </div>
        </div>

        {/* Project */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Project</span>
          <select
            aria-label="Project"
            value={task.project_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                project_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded border border-[#343434] bg-[#252525] px-2 py-1 text-xs text-[#e6e6e6] focus:border-sky-500 focus:outline-none"
          >
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </div>

        {/* Project Rollup (live read-only) */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Project Rollup</span>
          <span className="rounded border border-[#2f2f2f] bg-[#252525] px-2 py-0.5 text-xs text-[#cfcfcf]">
            {task.project_status ?? '—'}
          </span>
        </div>

        {/* Sprint (single) */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Sprint</span>
          <select
            aria-label="Sprint"
            value={task.sprint_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                sprint_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded border border-[#343434] bg-[#252525] px-2 py-1 text-xs text-[#e6e6e6] focus:border-sky-500 focus:outline-none"
          >
            <option value="">None</option>
            {sprints.map((s) => (
              <option key={s.id} value={s.id}>
                {s.title} ({s.sprint_status})
              </option>
            ))}
          </select>
        </div>

        {/* Parent-task (single) */}
        <div className="flex items-center gap-3">
          <span className="w-24 shrink-0 text-[#8a8a8a]">Parent-task</span>
          <select
            aria-label="Parent-task"
            value={task.parent_task_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                parent_task_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded border border-[#343434] bg-[#252525] px-2 py-1 text-xs text-[#e6e6e6] focus:border-sky-500 focus:outline-none"
          >
            <option value="">None</option>
            {eligibleParentTasks.map((pt) => (
              <option key={pt.id} value={pt.id}>
                {pt.title}
              </option>
            ))}
          </select>
        </div>

        {/* Tags */}
        <div className="flex items-start gap-3 sm:col-span-2">
          <span className="w-24 shrink-0 pt-1 text-[#8a8a8a]">Tags</span>
          <div className="flex-1">
            <TagSelector
              scope="task"
              value={task.tags}
              multiple={true}
              onChange={(next) => {
                const arr = Array.isArray(next) ? next : next ? [next] : [];
                void updateTask(task.id, { tags: arr });
              }}
            />
          </div>
        </div>
      </div>

      {/* BlockNote Body ("What's up?") */}
      <div className="rounded-lg border border-[#2e2e2e] bg-[#202020] p-3">
        <MarkdownBlockEditor
          key={task.id}
          markdown={task.body}
          onChange={(nextMarkdown) => {
            void updateTask(task.id, { body: nextMarkdown });
          }}
          onUploadAsset={uploadAsset}
          placeholder="What's up? Write task details or press '/' for blocks..."
          minHeight={compact ? 220 : 320}
        />
      </div>

      {/* Reciprocal Sub-tasks */}
      <section className="rounded-lg border border-[#2e2e2e] bg-[#202020]">
        <div className="flex items-center justify-between border-b border-[#2e2e2e] px-4 py-3">
          <div className="flex items-center gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#cfcfcf]">
              Sub-tasks
            </h3>
            <span className="rounded bg-[#2a2a2a] px-1.5 py-0.5 text-[11px] text-[#9b9b9b]">
              {task.subtasks_done_count}/{task.subtasks_count}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLinkingExisting((v) => !v)}
              className="inline-flex items-center gap-1 rounded border border-[#343434] bg-[#252525] px-2 py-1 text-[11px] text-[#b5b5b5] hover:text-white"
            >
              <Link2 className="h-3 w-3" />
              Link existing
            </button>
            <button
              type="button"
              onClick={() => setAddingSubtask(true)}
              className="inline-flex items-center gap-1 rounded bg-sky-600 px-2 py-1 text-[11px] font-medium text-white hover:bg-sky-500"
            >
              <Plus className="h-3 w-3" />
              Add sub-task
            </button>
          </div>
        </div>

        {linkingExisting && (
          <div className="flex items-center gap-2 border-b border-[#2a2a2a] bg-[#252525] px-4 py-2 text-xs">
            <select
              aria-label="Select existing task to link as sub-task"
              defaultValue=""
              onChange={(e) => {
                const childId = e.target.value;
                if (childId) {
                  setLinkingExisting(false);
                  void linkSubtask(task.id, childId);
                }
              }}
              className="flex-1 rounded border border-[#3a3a3a] bg-[#191919] px-2 py-1 text-xs text-[#e6e6e6] focus:outline-none"
            >
              <option value="">Choose an existing task to link...</option>
              {linkableSubtasks.map((cand) => (
                <option key={cand.id} value={cand.id}>
                  {cand.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setLinkingExisting(false)}
              className="text-xs text-[#8a8a8a] hover:text-white"
            >
              Cancel
            </button>
          </div>
        )}

        <div className="divide-y divide-[#2a2a2a]">
          {subtasks.length === 0 ? (
            <div className="px-4 py-4 text-xs text-[#7f7f7f]">
              No sub-tasks linked yet.
            </div>
          ) : (
            subtasks.map((sub) => {
              const isDone = sub.judul === 'Done' || sub.judul === 'Archived';
              return (
                <div
                  key={sub.id}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-xs hover:bg-[#252525]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(sub.id, {
                          judul: isDone ? 'To-do' : 'Done',
                        })
                      }
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition ${
                        isDone
                          ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                          : 'border-[#444] bg-[#191919] text-transparent hover:border-[#666]'
                      }`}
                      aria-label={`Toggle ${sub.title}`}
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenRelatedTask(sub.id)}
                      className={`truncate text-left hover:underline ${
                        isDone ? 'text-[#7f7f7f] line-through' : 'text-[#e6e6e6]'
                      }`}
                    >
                      {sub.title}
                    </button>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded bg-[#2a2a2a] px-1.5 py-0.5 text-[10px] text-[#9b9b9b]">
                      {sub.judul ?? 'Blank'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(sub.id, { parent_task_id: null })
                      }
                      title="Unlink sub-task"
                      className="rounded p-1 text-[#7f7f7f] hover:bg-[#2f2f2f] hover:text-white"
                    >
                      <Unlink className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {addingSubtask && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddSubtask();
            }}
            className="flex items-center gap-2 border-t border-[#2e2e2e] px-4 py-2"
          >
            <input
              autoFocus
              type="text"
              value={newSubtaskTitle}
              onChange={(e) => setNewSubtaskTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setAddingSubtask(false);
                  setNewSubtaskTitle('');
                }
              }}
              placeholder="Sub-task title..."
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
                setAddingSubtask(false);
                setNewSubtaskTitle('');
              }}
              className="rounded px-2 py-1 text-xs text-[#8a8a8a] hover:text-white"
            >
              Cancel
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export default TaskDetailView;
