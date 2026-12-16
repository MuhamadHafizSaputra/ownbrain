import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  CircleDot,
  Flag,
  FolderKanban,
  GitBranch,
  Layers,
  Link2,
  ListTodo,
  Maximize2,
  Plus,
  Sparkles,
  Tag,
  Target,
  Trash2,
  Unlink,
} from 'lucide-react';
import type {
  Priority,
  TaskJudul,
  TaskWithStats,
} from '@second-brain/core';
import {
  InlineDatePicker,
  InlineSelect,
  PriorityBadge,
  StatusBadge,
  TagSelector,
} from '../components/InlinePickers';
import { NotionTaskArrowIcon } from '../components/NotionTaskCard';
import { LazyMarkdownBlockEditor } from '../components/LazyMarkdownBlockEditor';
import { BacklinksSection } from '../components/BacklinksSection';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';
import { useEntityBody } from '../lib/useEntityBody';

const TASK_JUDUL_VALUES: readonly TaskJudul[] = ['To-do', 'In Progress', 'Done', 'Archived'];
const PRIORITIES: readonly Priority[] = ['Low', 'Medium', 'High'];

export interface TaskDetailViewProps {
  taskId: string;
  compact?: boolean;
  onClose?: () => void;
  onOpenFullPage?: (id: string) => void;
}

export function TaskDetailView({
  taskId,
  compact = false,
  onClose,
  onOpenFullPage,
}: TaskDetailViewProps) {
  const { tasks, projects, sprints, lastEvent } = useVaultData();
  const { updateTask, createTask, linkSubtask, deleteItem, uploadAsset } = useVaultActions();
  const { navigate, openDrawer } = useNavigationActions();

  const task = tasks.find((t) => t.id === taskId);
  const {
    body,
    loading: bodyLoading,
    markLocalBody,
  } = useEntityBody('task', task?.id, task?.updated_at, lastEvent);
  const [titleDraft, setTitleDraft] = useState(task?.title ?? '');
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [addingSubtask, setAddingSubtask] = useState(false);
  const [linkingExisting, setLinkingExisting] = useState(false);
  const [showMoreProps, setShowMoreProps] = useState(false);

  const editorWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setTitleDraft(task?.title ?? '');
    setShowMoreProps(false);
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
    return eligibleParentTasks.filter(
      (t) => t.parent_task_id !== taskId && t.id !== task?.parent_task_id,
    );
  }, [eligibleParentTasks, taskId, task?.parent_task_id]);

  if (!task) {
    return (
      <div className="p-6 font-mono text-[13px] text-[#9b9b9b]">
        Task not found.{' '}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="text-[#e8e8e8] underline hover:text-[#2383e2]"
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

  const focusEditorSurface = () => {
    const editable = editorWrapRef.current?.querySelector<HTMLElement>('[contenteditable="true"]');
    editable?.focus();
  };

  const bodyStartsWithCallout = body.trimStart().startsWith('>');

  return (
    <div
      className={
        compact
          ? 'flex flex-col gap-4'
          : 'mx-auto max-w-[900px] space-y-6 px-6 py-8 lg:px-14'
      }
    >
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onClose ? onClose() : navigate({ page: 'tasks' }))}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#202020] px-2.5 py-1 font-mono text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Tasks
          </button>
          <div className="flex items-center gap-2">
            {onOpenFullPage && (
              <button
                type="button"
                onClick={() => onOpenFullPage(task.id)}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 font-mono text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
                Full Page
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 font-mono text-[12px] text-[#ff8a8a] transition-colors duration-120 hover:bg-[#4d2424]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Notion Stacked Orange Arrow Icon + Bold Editable Task Title */}
      <div className="flex flex-col gap-2.5">
        {task.parent_task_id && (
          <div className="flex items-center gap-2 font-mono text-[11.5px] text-[#9b9b9b]">
            <button
              type="button"
              onClick={() => handleOpenRelatedTask(task.parent_task_id!)}
              className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#252525] px-2 py-0.5 text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
            >
              <NotionTaskArrowIcon className="h-3 w-3" />
              <span>Parent: {task.parent_task_title ?? task.parent_task_id}</span>
            </button>
          </div>
        )}

        <NotionTaskArrowIcon className="h-7 w-7" />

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
          className="w-full bg-transparent font-mono text-[28px] leading-[36px] font-bold tracking-[-0.02em] text-[#e8e8e8] placeholder:text-[#6b6b6b] focus:outline-none"
        />
      </div>

      {/* Single-Column Collapsible Property Rows */}
      <div className="flex flex-col gap-0.5 font-mono text-[12.5px]" data-testid="task-properties">
        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="prop-row-judul"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <CircleDot className="h-3.5 w-3.5" aria-hidden="true" />
            Status
          </span>
          <div className="min-w-0 flex-1">
            <InlineSelect<TaskJudul>
              value={task.judul}
              options={TASK_JUDUL_VALUES}
              placeholder="Empty"
              allowNull={true}
              onChange={(next) => void updateTask(task.id, { judul: next })}
            />
          </div>
        </div>

        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="prop-row-due"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
            Due
          </span>
          <div className="min-w-0 flex-1">
            <InlineDatePicker
              value={task.due}
              placeholder="Empty"
              includeTime={true}
              onChange={(next) => void updateTask(task.id, { due: next })}
            />
          </div>
        </div>

        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="prop-row-project"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <Target className="h-3.5 w-3.5" aria-hidden="true" />
            Project
          </span>
          <div className="flex min-w-0 flex-1 items-center gap-1 px-1">
            {task.project_id && (
              <Target className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
            )}
            <select
              aria-label="Project"
              value={task.project_id ?? ''}
              onChange={(e) =>
                void updateTask(task.id, {
                  project_id: e.target.value ? e.target.value : null,
                })
              }
              className={`min-w-0 flex-1 cursor-pointer appearance-none rounded-[4px] bg-transparent px-1 py-0.5 text-[12.5px] transition-colors duration-120 hover:bg-white/[0.06] focus:bg-[#252525] focus:outline-none ${
                task.project_id ? 'font-medium text-[#e8e8e8]' : 'text-[#6b6b6b]'
              }`}
            >
              <option value="" className="bg-[#252525] text-[#9b9b9b]">
                Empty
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
          </div>
        </div>

        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="prop-row-reminder"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <Bell className="h-3.5 w-3.5" aria-hidden="true" />
            Reminder
          </span>
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <InlineDatePicker
              value={task.reminder_at}
              placeholder="Empty"
              includeTime={true}
              onChange={(next) =>
                void updateTask(task.id, {
                  reminder_at: next,
                  reminder_sent: false,
                })
              }
            />
            {task.reminder_sent && (
              <span className="rounded-full bg-[#1d3b2c] px-2 py-0.5 text-[11px] font-medium text-[#6fcf97]">
                Sent
              </span>
            )}
          </div>
        </div>

        <div
          className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1"
          data-testid="prop-row-priority"
        >
          <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
            <Flag className="h-3.5 w-3.5" aria-hidden="true" />
            Priority
          </span>
          <div className="min-w-0 flex-1">
            <InlineSelect<Priority>
              value={task.priority}
              options={PRIORITIES}
              placeholder="Empty"
              allowNull={true}
              renderOption={(opt) => <PriorityBadge value={opt} />}
              onChange={(next) => void updateTask(task.id, { priority: next })}
            />
          </div>
        </div>

        <button
          type="button"
          data-testid="toggle-more-properties"
          aria-expanded={showMoreProps}
          onClick={() => setShowMoreProps((v) => !v)}
          className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-[4px] px-1.5 py-1 text-[12px] text-[#7b7b7b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
        >
          {showMoreProps ? (
            <>
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
              Hide 5 properties
            </>
          ) : (
            <>
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              5 more properties
            </>
          )}
        </button>

        {showMoreProps && (
          <div className="flex flex-col gap-0.5 pt-0.5" data-testid="task-more-properties">
            <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1">
              <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                Due End
              </span>
              <div className="min-w-0 flex-1">
                <InlineDatePicker
                  value={task.due_end}
                  placeholder="Empty"
                  includeTime={true}
                  onChange={(next) => void updateTask(task.id, { due_end: next })}
                />
              </div>
            </div>

            <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1">
              <span className="inline-flex w-32 shrink-0 items-center gap-2 truncate text-[#9b9b9b]">
                <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
                Project Rollup
              </span>
              <span className="min-w-0 flex-1 px-1.5 text-[12px] text-[#e8e8e8]">
                {task.project_status ? <StatusBadge value={task.project_status} /> : <span className="text-[#6b6b6b]">Empty</span>}
              </span>
            </div>

            <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1">
              <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                Sprint
              </span>
              <select
                aria-label="Sprint"
                value={task.sprint_id ?? ''}
                onChange={(e) =>
                  void updateTask(task.id, {
                    sprint_id: e.target.value ? e.target.value : null,
                  })
                }
                className={`min-w-0 flex-1 cursor-pointer appearance-none rounded-[4px] bg-transparent px-1.5 py-0.5 text-[12.5px] transition-colors duration-120 hover:bg-white/[0.06] focus:bg-[#252525] focus:outline-none ${
                  task.sprint_id ? 'text-[#e8e8e8]' : 'text-[#6b6b6b]'
                }`}
              >
                <option value="" className="bg-[#252525] text-[#9b9b9b]">
                  Empty
                </option>
                {sprints.map((s) => (
                  <option
                    key={s.id}
                    value={s.id}
                    className="bg-[#252525] text-[#e8e8e8]"
                  >
                    {s.title} ({s.sprint_status})
                  </option>
                ))}
              </select>
            </div>

            <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-1.5 py-1">
              <span className="inline-flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
                <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                Parent-task
              </span>
              <select
                aria-label="Parent-task"
                value={task.parent_task_id ?? ''}
                onChange={(e) =>
                  void updateTask(task.id, {
                    parent_task_id: e.target.value ? e.target.value : null,
                  })
                }
                className={`min-w-0 flex-1 cursor-pointer appearance-none rounded-[4px] bg-transparent px-1.5 py-0.5 text-[12.5px] transition-colors duration-120 hover:bg-white/[0.06] focus:bg-[#252525] focus:outline-none ${
                  task.parent_task_id ? 'text-[#e8e8e8]' : 'text-[#6b6b6b]'
                }`}
              >
                <option value="" className="bg-[#252525] text-[#9b9b9b]">
                  Empty
                </option>
                {eligibleParentTasks.map((pt) => (
                  <option
                    key={pt.id}
                    value={pt.id}
                    className="bg-[#252525] text-[#e8e8e8]"
                  >
                    {pt.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="sb-flat-prop flex items-start gap-3 rounded-[4px] px-1.5 py-1">
              <span className="inline-flex w-32 shrink-0 items-center gap-2 pt-1 text-[#9b9b9b]">
                <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                Tags
              </span>
              <div className="min-w-0 flex-1">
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
        )}
      </div>

      {/* Notion Relations Section (Add Sub-tasks) right above the Body Divider */}
      <section className="flex flex-col gap-1.5 pt-1">
        <div className="flex items-center justify-between px-1.5">
          <span className="font-mono text-[11.5px] font-medium text-[#7b7b7b]">
            Relations
            {task.subtasks_count > 0 && (
              <span className="ml-1.5 tabular-nums text-[#6b6b6b]">
                ({task.subtasks_done_count}/{task.subtasks_count})
              </span>
            )}
          </span>
          {linkableSubtasks.length > 0 && (
            <button
              type="button"
              onClick={() => setLinkingExisting((v) => !v)}
              className="inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] text-[#7b7b7b] transition-colors duration-120 hover:bg-white/[0.05] hover:text-[#e8e8e8]"
            >
              <Link2 className="h-3 w-3" aria-hidden="true" />
              Link existing
            </button>
          )}
        </div>

        {subtasks.length > 0 && (
          <div className="flex flex-col gap-0.5">
            {subtasks.map((sub) => {
              const isDone = sub.judul === 'Done' || sub.judul === 'Archived';
              return (
                <div
                  key={sub.id}
                  className="group flex items-center justify-between gap-2 rounded-[4px] px-1.5 py-1 font-mono text-[12.5px] transition-colors duration-120 hover:bg-white/[0.04]"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void updateTask(sub.id, {
                          judul: isDone ? 'To-do' : 'Done',
                        })
                      }
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors duration-120 ${
                        isDone
                          ? 'border-[#4dab9a] bg-[#4dab9a] text-[#191919]'
                          : 'border-[#4a4a4a] bg-transparent text-transparent hover:border-[#9b9b9b]'
                      }`}
                      aria-label={`Toggle ${sub.title}`}
                    >
                      <Check className="h-3 w-3" />
                    </button>
                    <NotionTaskArrowIcon className="h-3.5 w-3.5" />
                    <button
                      type="button"
                      onClick={() => handleOpenRelatedTask(sub.id)}
                      className={`truncate text-left text-[12.5px] hover:underline ${
                        isDone ? 'text-[#6b6b6b] line-through' : 'text-[#e8e8e8]'
                      }`}
                    >
                      {sub.title}
                    </button>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    <StatusBadge value={sub.judul} />
                    <button
                      type="button"
                      onClick={() => void updateTask(sub.id, { parent_task_id: null })}
                      title="Unlink sub-task"
                      className="rounded-[4px] p-1 text-[#6b6b6b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover:opacity-100"
                    >
                      <Unlink className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {linkingExisting && (
          <div className="flex items-center gap-2 px-1.5 py-1 font-mono text-[12px]">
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
              className="flex-1 rounded-[4px] border border-[#373737] bg-[#252525] px-2 py-1 text-[12px] text-[#e8e8e8] focus:border-[#2383e2] focus:outline-none"
            >
              <option value="" className="bg-[#252525] text-[#e8e8e8]">
                Choose an existing task to link...
              </option>
              {linkableSubtasks.map((cand) => (
                <option key={cand.id} value={cand.id} className="bg-[#252525] text-[#e8e8e8]">
                  {cand.title}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setLinkingExisting(false)}
              className="rounded-[4px] px-2 py-1 text-[11.5px] text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
            >
              Cancel
            </button>
          </div>
        )}

        {addingSubtask ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleAddSubtask();
            }}
            className="flex items-center gap-2 rounded-[5px] border border-[#373737] bg-[#222222] px-2.5 py-1.5"
          >
            <NotionTaskArrowIcon className="h-3.5 w-3.5" />
            <input
              autoFocus
              type="text"
              value={newSubtaskTitle}
              onBlur={() => {
                if (newSubtaskTitle.trim()) {
                  void handleAddSubtask();
                } else {
                  setAddingSubtask(false);
                }
              }}
              onChange={(e) => setNewSubtaskTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setAddingSubtask(false);
                  setNewSubtaskTitle('');
                }
              }}
              placeholder="Type sub-task name..."
              className="flex-1 bg-transparent font-mono text-[12.5px] text-[#e8e8e8] placeholder:text-[#6b6b6b] focus:outline-none"
            />
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setAddingSubtask(true)}
            className="inline-flex w-fit items-center gap-2 rounded-[4px] px-1.5 py-1 font-mono text-[12.5px] text-[#7b7b7b] transition-colors duration-120 hover:bg-white/[0.05] hover:text-[#e8e8e8]"
          >
            <ListTodo className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add Sub-tasks</span>
            <Plus className="h-3 w-3 opacity-60" aria-hidden="true" />
          </button>
        )}
      </section>

      {/* Divider + Notion "What's up?" Callout Box + BlockNote Canvas */}
      <div ref={editorWrapRef} className="flex flex-col gap-3 border-t border-[#2f2f2f] pt-4">
        {!bodyStartsWithCallout && (
          <div
            role="button"
            tabIndex={0}
            onClick={focusEditorSurface}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                focusEditorSurface();
              }
            }}
            className="flex cursor-text items-center gap-2.5 rounded-[6px] border border-[#2f2f2f] bg-[#202020]/60 px-3.5 py-3 font-mono text-[13px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:border-[#383838]"
          >
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#2a3644] text-[#7cc4fa]">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
            </span>
            <span>What&apos;s up?</span>
          </div>
        )}

        {bodyLoading ? (
          <div
            aria-busy="true"
            aria-label="Loading task notes"
            className="animate-pulse rounded-[4px] border border-[#2f2f2f] bg-[#202020] p-4"
            style={{ minHeight: compact ? 220 : 320 }}
          />
        ) : (
          <LazyMarkdownBlockEditor
            key={task.id}
            markdown={body}
            onChange={(nextMarkdown) => {
              markLocalBody(nextMarkdown);
              void updateTask(task.id, { body: nextMarkdown });
            }}
            onUploadAsset={uploadAsset}
            placeholder="Type '/' to insert blocks..."
            minHeight={compact ? 220 : 320}
            className="sb-editor-shell-flat"
          />
        )}
      </div>

      <BacklinksSection type="task" id={task.id} />
    </div>
  );
}

export default TaskDetailView;
