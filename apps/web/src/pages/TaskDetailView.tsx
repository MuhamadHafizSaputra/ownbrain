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
import {
  InlineDatePicker,
  InlineSelect,
  TagSelector,
} from '../components/InlinePickers';
import { MarkdownBlockEditor } from '../components/MarkdownBlockEditor';
import { useVault } from '../context/VaultContext';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];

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
      <div className="p-6 text-[13px] text-[#8f8f8f]">
        Task not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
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
    <div className={compact ? 'space-y-6 px-5 py-4' : 'mx-auto max-w-4xl space-y-6 px-6 py-8'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'tasks' }))}
            className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-[#ececec]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Tasks
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(task.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#252525] px-2.5 py-1 text-[13px] text-[#dcdcdc] transition-colors duration-150 ease-out hover:bg-[#2f2f2f]"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-red-500/10 hover:text-red-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Flat Document Title & Quiet Context */}
      <div className="space-y-2">
        {(task.over_5_minutes || task.project_status || task.parent_task_id) && (
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#8f8f8f]">
            {task.parent_task_id && (
              <button
                type="button"
                onClick={() => handleOpenRelatedTask(task.parent_task_id!)}
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[#9b9b9b] transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-[#ececec]"
              >
                Parent: {task.parent_task_title ?? task.parent_task_id}
              </button>
            )}
            {task.project_status && (
              <span
                title="Live Project Rollup status"
                className="inline-flex items-center gap-1.5 text-[#8f8f8f]"
              >
                <FolderKanban className="h-3.5 w-3.5" />
                Project Rollup: {task.project_status}
              </span>
            )}
            {task.over_5_minutes && (
              <span
                title="Created more than 5 minutes ago"
                className="inline-flex items-center gap-1 tabular-nums text-[#8f8f8f]"
              >
                <Clock className="h-3.5 w-3.5" />
                5 minutes
              </span>
            )}
          </div>
        )}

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
          className="w-full bg-transparent text-[28px] font-semibold leading-tight tracking-tight text-[#ececec] placeholder-[#5a5a5a] focus:outline-none"
        />
      </div>

      {/* Borderless 2-Column Property Rows */}
      <div className="grid grid-cols-1 gap-x-8 gap-y-2 text-[13px] sm:grid-cols-2">
        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Judul</span>
          <div className="min-w-0 flex-1">
            <InlineSelect<TaskJudul>
              value={task.judul}
              options={TASK_JUDUL_VALUES}
              placeholder="Blank"
              allowNull={true}
              onChange={(next) => void updateTask(task.id, { judul: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Priority</span>
          <div className="min-w-0 flex-1">
            <InlineSelect<Priority>
              value={task.priority}
              options={PRIORITIES}
              placeholder="None"
              allowNull={true}
              onChange={(next) => void updateTask(task.id, { priority: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Due</span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={task.due}
              placeholder="Set due date"
              includeTime={true}
              onChange={(next) => void updateTask(task.id, { due: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Due End</span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={task.due_end}
              placeholder="Set end date"
              includeTime={true}
              onChange={(next) => void updateTask(task.id, { due_end: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Project</span>
          <select
            aria-label="Project"
            value={task.project_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                project_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded px-1.5 py-1 text-[13px] text-[#e6e6e6] bg-transparent transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
          >
            <option value="" className="bg-[#202020]">
              None
            </option>
            {projects.map((p) => (
              <option key={p.id} value={p.id} className="bg-[#202020]">
                {p.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Project Rollup</span>
          <span className="px-1.5 text-[13px] text-[#cfcfcf]">
            {task.project_status ?? '—'}
          </span>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Sprint</span>
          <select
            aria-label="Sprint"
            value={task.sprint_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                sprint_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded px-1.5 py-1 text-[13px] text-[#e6e6e6] bg-transparent transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
          >
            <option value="" className="bg-[#202020]">
              None
            </option>
            {sprints.map((s) => (
              <option key={s.id} value={s.id} className="bg-[#202020]">
                {s.title} ({s.sprint_status})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 py-1">
          <span className="w-28 shrink-0 text-[#8f8f8f]">Parent-task</span>
          <select
            aria-label="Parent-task"
            value={task.parent_task_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                parent_task_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded px-1.5 py-1 text-[13px] text-[#e6e6e6] bg-transparent transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
          >
            <option value="" className="bg-[#202020]">
              None
            </option>
            {eligibleParentTasks.map((pt) => (
              <option key={pt.id} value={pt.id} className="bg-[#202020]">
                {pt.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-3 py-1 sm:col-span-2">
          <span className="inline-flex w-28 shrink-0 items-center gap-1.5 text-[#8f8f8f]">
            <Bell className="h-3.5 w-3.5" />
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
              className="rounded bg-transparent px-1.5 py-1 text-[13px] tabular-nums text-[#e6e6e6] transition-colors duration-150 ease-out hover:bg-white/[0.05] focus:bg-[#232323] focus:outline-none"
            />
            {task.reminder_at && (
              <button
                type="button"
                onClick={() =>
                  void updateTask(task.id, { reminder_at: null, reminder_sent: false })
                }
                className="rounded p-1 text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.06] hover:text-[#ececec]"
                title="Clear reminder"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {task.reminder_sent && (
              <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[13px] text-emerald-300">
                Sent
              </span>
            )}
          </div>
        </div>

        <div className="flex items-start gap-3 py-1 sm:col-span-2">
          <span className="w-28 shrink-0 pt-1 text-[#8f8f8f]">Tags</span>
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

      {/* Thin Horizontal Hairline + Borderless BlockNote Canvas */}
      <div className="border-t border-white/[0.07] pt-5">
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

      {/* Clean Hairline Sub-tasks Section */}
      <section className="border-t border-white/[0.07] pt-5">
        <div className="flex items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2">
            <h3 className="text-[15px] font-semibold text-[#ececec]">
              Sub-tasks
            </h3>
            <span className="text-[13px] tabular-nums text-[#787878]">
              {task.subtasks_done_count}/{task.subtasks_count}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLinkingExisting((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.05] hover:text-[#ececec]"
            >
              <Link2 className="h-3.5 w-3.5" />
              Link existing
            </button>
            <button
              type="button"
              onClick={() => setAddingSubtask(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#252525] px-2.5 py-1 text-[13px] font-medium text-[#e6e6e6] transition-colors duration-150 ease-out hover:bg-[#2f2f2f]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add sub-task
            </button>
          </div>
        </div>

        {linkingExisting && (
          <div className="mb-2 flex items-center gap-2 border-b border-white/[0.06] pb-3 text-[13px]">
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
              className="flex-1 rounded-md border border-white/[0.1] bg-[#232323] px-2.5 py-1.5 text-[13px] text-[#ececec] focus:outline-none"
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
              className="px-2 py-1 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
            >
              Cancel
            </button>
          </div>
        )}

        <div className="divide-y divide-white/[0.06]">
          {subtasks.length === 0 ? (
            <div className="py-4 text-[13px] text-[#787878]">
              No sub-tasks linked yet.
            </div>
          ) : (
            subtasks.map((sub) => {
              const isDone = sub.judul === 'Done' || sub.judul === 'Archived';
              return (
                <div
                  key={sub.id}
                  className="group flex items-center justify-between gap-3 px-1 py-2 text-[13px] transition-colors duration-150 ease-out hover:bg-white/[0.03]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(sub.id, {
                          judul: isDone ? 'To-do' : 'Done',
                        })
                      }
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors duration-150 ease-out ${
                        isDone
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-300'
                          : 'border-white/20 bg-transparent text-transparent hover:border-white/40'
                      }`}
                      aria-label={`Toggle ${sub.title}`}
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenRelatedTask(sub.id)}
                      className={`truncate text-left text-[14px] hover:underline ${
                        isDone ? 'text-[#787878] line-through' : 'text-[#e6e6e6]'
                      }`}
                    >
                      {sub.title}
                    </button>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="text-[13px] text-[#8f8f8f]">
                      {sub.judul ?? 'Blank'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(sub.id, { parent_task_id: null })
                      }
                      title="Unlink sub-task"
                      className="rounded p-1 text-[#787878] opacity-0 transition-opacity duration-150 ease-out hover:bg-white/[0.06] hover:text-[#ececec] group-hover:opacity-100"
                    >
                      <Unlink className="h-3.5 w-3.5" />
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
            className="flex items-center gap-2 border-t border-white/[0.06] pt-3"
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
                setAddingSubtask(false);
                setNewSubtaskTitle('');
              }}
              className="rounded-md px-2.5 py-1.5 text-[13px] text-[#8f8f8f] transition-colors duration-150 ease-out hover:text-[#ececec]"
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
