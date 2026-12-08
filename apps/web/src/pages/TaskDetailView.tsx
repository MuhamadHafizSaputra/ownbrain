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
      <div className="p-6 text-body-md text-light-surface/75">
        Task not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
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
    <div className={compact ? 'flex flex-col gap-5 p-6' : 'mx-auto max-w-4xl space-y-6 p-6 lg:p-10'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'tasks' }))}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-surface/20 bg-dark-surface/40 px-3 py-1 text-label-lg text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Tasks
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(task.id)}
                className="inline-flex items-center gap-1.5 rounded-md border border-light-surface/20 bg-dark-surface/45 px-2.5 py-1 text-label-sm text-light-surface transition-colors duration-state-change ease-state-change hover:bg-dark-surface/65"
              >
                <Maximize2 className="h-3.5 w-3.5" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-label-sm text-dark-error transition-colors duration-state-change ease-state-change hover:bg-dark-error-container/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Flat Document Title & Quiet Context */}
      <div className="flex flex-col gap-2">
        {(task.over_5_minutes || task.project_status || task.parent_task_id) && (
          <div className="flex flex-wrap items-center gap-3 text-label-sm text-light-surface/75">
            {task.parent_task_id && (
              <button
                type="button"
                onClick={() => handleOpenRelatedTask(task.parent_task_id!)}
                className="inline-flex items-center gap-1 rounded-full bg-dark-surface/45 px-2.5 py-0.5 text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
              >
                Parent: {task.parent_task_title ?? task.parent_task_id}
              </button>
            )}
            {task.project_status && (
              <span
                title="Live Project Rollup status"
                className="inline-flex items-center gap-1.5 text-light-surface/75"
              >
                <FolderKanban className="h-3.5 w-3.5" />
                Project Rollup: {task.project_status}
              </span>
            )}
            {task.over_5_minutes && (
              <span
                title="Created more than 5 minutes ago"
                className="inline-flex items-center gap-1 tabular-nums text-light-surface/75"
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
          className="w-full bg-transparent font-headline text-headline-lg font-bold text-light-surface placeholder:text-light-surface/40 focus:outline-none"
        />
      </div>

      {/* Borderless 2-Column Property Rows */}
      <div className="grid grid-cols-1 gap-x-6 gap-y-2.5 text-label-sm sm:grid-cols-2">
        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Judul</span>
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

        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Priority</span>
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

        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Due</span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={task.due}
              placeholder="Set due date"
              includeTime={true}
              onChange={(next) => void updateTask(task.id, { due: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Due End</span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={task.due_end}
              placeholder="Set end date"
              includeTime={true}
              onChange={(next) => void updateTask(task.id, { due_end: next })}
            />
          </div>
        </div>

        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Project</span>
          <select
            aria-label="Project"
            value={task.project_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                project_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-label-sm text-light-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
          >
            <option value="" className="bg-dark-surface-container text-light-surface">
              None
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
        </div>

        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 truncate text-light-surface/70">Project Rollup</span>
          <span className="px-1.5 text-label-sm text-light-surface/85">
            {task.project_status ?? '—'}
          </span>
        </div>

        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Sprint</span>
          <select
            aria-label="Sprint"
            value={task.sprint_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                sprint_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-label-sm text-light-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
          >
            <option value="" className="bg-dark-surface-container text-light-surface">
              None
            </option>
            {sprints.map((s) => (
              <option
                key={s.id}
                value={s.id}
                className="bg-dark-surface-container text-light-surface"
              >
                {s.title} ({s.sprint_status})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 py-0.5">
          <span className="w-24 shrink-0 text-light-surface/70">Parent-task</span>
          <select
            aria-label="Parent-task"
            value={task.parent_task_id ?? ''}
            onChange={(e) =>
              void updateTask(task.id, {
                parent_task_id: e.target.value ? e.target.value : null,
              })
            }
            className="min-w-0 flex-1 rounded-md bg-transparent px-1.5 py-1 text-label-sm text-light-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
          >
            <option value="" className="bg-dark-surface-container text-light-surface">
              None
            </option>
            {eligibleParentTasks.map((pt) => (
              <option
                key={pt.id}
                value={pt.id}
                className="bg-dark-surface-container text-light-surface"
              >
                {pt.title}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 py-0.5 sm:col-span-2">
          <span className="inline-flex w-24 shrink-0 items-center gap-1.5 text-light-surface/70">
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
              className="rounded-md bg-transparent px-1.5 py-1 text-label-sm tabular-nums text-light-surface/90 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 focus:bg-dark-surface-container focus:outline-none"
            />
            {task.reminder_at && (
              <button
                type="button"
                onClick={() =>
                  void updateTask(task.id, { reminder_at: null, reminder_sent: false })
                }
                className="rounded-md p-1 text-light-surface/70 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
                title="Clear reminder"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            {task.reminder_sent && (
              <span className="rounded-full bg-dark-secondary px-2 py-0.5 text-label-sm font-medium text-dark-on-secondary">
                Sent
              </span>
            )}
          </div>
        </div>

        <div className="flex items-start gap-2 py-0.5 sm:col-span-2">
          <span className="w-24 shrink-0 pt-1 text-light-surface/70">Tags</span>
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

      {/* Thin Horizontal Hairline + Botanical Glass BlockNote Canvas */}
      <div className="border-t border-light-surface/15 pt-4">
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
      <section className="border-t border-light-surface/15 pt-4">
        <div className="flex items-center justify-between gap-3 pb-3">
          <div className="flex items-center gap-2">
            <h3 className="font-title text-title-md text-light-surface">
              Sub-tasks
            </h3>
            <span className="text-label-sm tabular-nums text-light-surface/70">
              {task.subtasks_done_count}/{task.subtasks_count}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLinkingExisting((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-label-sm text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
            >
              <Link2 className="h-3.5 w-3.5" />
              Link existing
            </button>
            <button
              type="button"
              onClick={() => setAddingSubtask(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-light-surface/20 bg-dark-surface/50 px-2.5 py-1 text-label-sm text-light-surface transition-colors duration-state-change ease-state-change hover:bg-dark-surface/70"
            >
              <Plus className="h-3.5 w-3.5" />
              Add sub-task
            </button>
          </div>
        </div>

        {linkingExisting && (
          <div className="mb-2 flex items-center gap-2 border-b border-light-surface/15 pb-3 text-label-sm">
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
              className="flex-1 rounded-md border border-light-surface/20 bg-dark-surface/60 px-2.5 py-1.5 text-label-sm text-light-surface focus:border-light-surface/40 focus:outline-none"
            >
              <option value="" className="bg-dark-surface-container text-light-surface">
                Choose an existing task to link...
              </option>
              {linkableSubtasks.map((cand) => (
                <option
                  key={cand.id}
                  value={cand.id}
                  className="bg-dark-surface-container text-light-surface"
                >
                  {cand.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setLinkingExisting(false)}
              className="rounded-full px-2.5 py-1 text-label-sm text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
            >
              Cancel
            </button>
          </div>
        )}

        <div className="divide-y divide-light-surface/15">
          {subtasks.length === 0 ? (
            <p className="py-2 text-label-sm text-light-surface/70">
              No sub-tasks linked yet.
            </p>
          ) : (
            subtasks.map((sub) => {
              const isDone = sub.judul === 'Done' || sub.judul === 'Archived';
              return (
                <div
                  key={sub.id}
                  className="group flex items-center justify-between gap-3 rounded-md px-1.5 py-2 text-body-md transition-colors duration-state-change ease-state-change hover:bg-light-surface/5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(sub.id, {
                          judul: isDone ? 'To-do' : 'Done',
                        })
                      }
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors duration-state-change ease-state-change ${
                        isDone
                          ? 'border-dark-secondary bg-dark-secondary text-dark-on-secondary'
                          : 'border-light-surface/30 bg-transparent text-transparent hover:border-light-surface/60'
                      }`}
                      aria-label={`Toggle ${sub.title}`}
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenRelatedTask(sub.id)}
                      className={`truncate text-left text-body-md hover:underline ${
                        isDone ? 'text-light-surface/60 line-through' : 'text-light-surface'
                      }`}
                    >
                      {sub.title}
                    </button>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-dark-surface/50 px-2 py-0.5 text-label-sm text-light-surface/80">
                      {sub.judul ?? 'Blank'}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(sub.id, { parent_task_id: null })
                      }
                      title="Unlink sub-task"
                      className="rounded p-1 text-light-surface/60 opacity-0 transition-opacity duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface group-hover:opacity-100"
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
            className="flex items-center gap-2 border-t border-light-surface/15 pt-3"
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
                setAddingSubtask(false);
                setNewSubtaskTitle('');
              }}
              className="rounded-full px-2.5 py-1.5 text-label-lg text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 hover:text-light-surface"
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
