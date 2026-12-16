import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  CircleDot,
  FileText,
  Flag,
  Hash,
  Kanban,
  Plus,
  Table2,
  Tag as TagIcon,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  PRIORITIES,
  PROJECT_STATUSES,
  TASK_JUDUL_VALUES,
  type Priority,
  type ProjectStatus,
  type TaskJudul,
  type TaskWithStats,
} from '@second-brain/core';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';
import {
  CompletionBar,
  InlineDatePicker,
  InlineSelect,
  PriorityBadge,
  StatusBadge,
  TagPill,
  TagSelector,
} from '../components/InlinePickers';
import { KanbanBoard, type KanbanColumnDef } from '../components/KanbanBoard';
import { NotionViewToolbar, type NotionViewTab } from '../components/NotionPrimitives';
import { LazyMarkdownBlockEditor } from '../components/LazyMarkdownBlockEditor';
import { BacklinksSection } from '../components/BacklinksSection';
import { useEntityBody } from '../lib/useEntityBody';
import type { ProjectDetailPageProps } from '../components/contracts';

type ProjectTaskTab = 'board' | 'tasks';

const TASK_COLUMN_STYLE: Record<
  TaskJudul,
  { columnBgClass: string; columnBorderClass: string; badgeClass: string; accentColor: string }
> = {
  'To-do': {
    columnBgClass: 'bg-[#241c17]',
    columnBorderClass: 'border-[#3a2c22]',
    badgeClass: 'bg-[#373737] text-[#d4d4d4]',
    accentColor: '#9b9b9b',
  },
  'In Progress': {
    columnBgClass: 'bg-[#19232c]',
    columnBorderClass: 'border-[#253646]',
    badgeClass: 'bg-[#1d3a4f] text-[#7cc4fa]',
    accentColor: '#7cc4fa',
  },
  Done: {
    columnBgClass: 'bg-[#18241d]',
    columnBorderClass: 'border-[#273c2f]',
    badgeClass: 'bg-[#1d3b2c] text-[#6fcf97]',
    accentColor: '#6fcf97',
  },
  Archived: {
    columnBgClass: 'bg-[#1e1e1e]',
    columnBorderClass: 'border-[#2e2e2e]',
    badgeClass: 'bg-[#2a2a2a] text-[#7f7f7f]',
    accentColor: '#7f7f7f',
  },
};

const TASK_TABS: ReadonlyArray<NotionViewTab<ProjectTaskTab>> = [
  { id: 'board', label: 'Board', icon: <Kanban className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'tasks', label: 'Tasks', icon: <Table2 className="h-3.5 w-3.5" aria-hidden="true" /> },
];

export function ProjectDetailPage({
  projectId,
  onBack,
  compact = false,
}: ProjectDetailPageProps & { compact?: boolean }) {
  const { projects, tasks, notes, sprints, lastEvent } = useVaultData();
  const { updateProject, createTask, updateTask, createNote, deleteItem, uploadAsset } =
    useVaultActions();
  const { openDrawer, navigate } = useNavigationActions();

  const project = useMemo(
    () => projects.find((item) => item.id === projectId) ?? null,
    [projects, projectId],
  );

  // Strict 100% per-project isolation
  const projectTasks = useMemo(
    () => tasks.filter((task) => task.project_id === projectId),
    [tasks, projectId],
  );

  const linkedNotes = useMemo(
    () => notes.filter((note) => note.project_ids.includes(projectId)),
    [notes, projectId],
  );

  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [showMoreProps, setShowMoreProps] = useState(false);
  const [taskTab, setTaskTab] = useState<ProjectTaskTab>('board');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState('');

  const {
    body,
    loading: bodyLoading,
    markLocalBody,
  } = useEntityBody('project', project?.id, project?.updated_at, lastEvent);

  if (!project) {
    return (
      <div className="p-6 text-[13px] text-[#9b9b9b]">
        <p>Project not found.</p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mt-3 inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-3 py-1.5 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Projects
          </button>
        )}
      </div>
    );
  }

  const effectiveTitle = titleDraft ?? project.title;

  const commitTitle = () => {
    const trimmed = effectiveTitle.trim();
    setTitleDraft(null);
    if (trimmed && trimmed !== project.title) {
      void updateProject(project.id, { title: trimmed });
    }
  };

  const taskColumns: KanbanColumnDef<TaskWithStats>[] = TASK_JUDUL_VALUES.map((judul) => {
    const style = TASK_COLUMN_STYLE[judul];
    return {
      id: judul,
      title: judul,
      accentColor: style.accentColor,
      columnBgClass: style.columnBgClass,
      columnBorderClass: style.columnBorderClass,
      badgeClass: style.badgeClass,
      items: projectTasks.filter((t) => (t.judul ?? 'To-do') === judul),
      emptyLabel: `No ${judul} tasks`,
    };
  });

  const sprintTitleOptions = sprints.map((s) => s.title);
  const sprintById = new Map(sprints.map((s) => [s.id, s]));
  const sprintByTitle = new Map(sprints.map((s) => [s.title, s.id]));

  const handleQuickCreateTask = async (judul: TaskJudul = 'To-do', customTitle?: string) => {
    const title = (customTitle ?? newTaskTitle).trim();
    if (!title) {
      return;
    }
    if (!customTitle) {
      setNewTaskTitle('');
    }
    await createTask({
      title,
      judul,
      project_id: project.id,
    });
  };

  const handleQuickCreateNote = async () => {
    const title = newNoteTitle.trim();
    if (!title) {
      return;
    }
    setNewNoteTitle('');
    setAddingNote(false);
    const created = await createNote({
      title,
      tags: ['note'],
      project_ids: [project.id],
    });
    openDrawer('note', created.id);
  };

  const handleDeleteProject = async () => {
    await deleteItem('project', project.id);
    if (onBack) {
      onBack();
    } else {
      navigate({ page: 'projects' });
    }
  };

  return (
    <div
      className={
        compact
          ? 'flex flex-col gap-5 bg-[#191919]'
          : 'mx-auto flex max-w-[1040px] flex-col gap-6 px-6 py-8 lg:px-14 bg-[#191919]'
      }
    >
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate({ page: 'projects' }))}
            className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Projects
          </button>

          <button
            type="button"
            onClick={() => void handleDeleteProject()}
            className="inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[12px] text-[#eb5757] transition-colors duration-120 hover:bg-[#4d2424]/60"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete to Trash
          </button>
        </div>
      )}

      {/* Notion Header: Orange Target Icon + Editable H1 Title */}
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] border border-[#2f2f2f] bg-[#252525]">
            <Target className="h-5 w-5 text-[#e07c45]" aria-hidden="true" />
          </div>
          <input
            type="text"
            value={effectiveTitle}
            onChange={(e) => setTitleDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur();
              }
            }}
            className="w-full bg-transparent font-mono text-[28px] leading-[36px] font-bold tracking-[-0.02em] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
            placeholder="Project name..."
          />
        </div>

        {/* Compact 1-Column Notion Property Rows */}
        <div className="flex max-w-2xl flex-col gap-0.5 text-[13px]">
          <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-2 py-1.5">
            <div className="flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
              <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Dates</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[#e8e8e8]">
              <InlineDatePicker
                value={project.start_date}
                placeholder="Start"
                onChange={(next) => void updateProject(project.id, { start_date: next })}
              />
              <span className="text-[#6b6b6b]">→</span>
              <InlineDatePicker
                value={project.end_date}
                placeholder="End"
                onChange={(next) => void updateProject(project.id, { end_date: next })}
              />
            </div>
          </div>

          <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-2 py-1.5">
            <div className="flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
              <Flag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Priority</span>
            </div>
            <div className="min-w-0 flex-1">
              <InlineSelect<Priority>
                value={project.priority}
                options={PRIORITIES}
                allowNull
                placeholder="Empty"
                renderOption={(opt) => <PriorityBadge value={opt} />}
                onChange={(next) => void updateProject(project.id, { priority: next })}
              />
            </div>
          </div>

          <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-2 py-1.5">
            <div className="flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
              <CircleDot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Status</span>
            </div>
            <div className="min-w-0 flex-1">
              <InlineSelect<ProjectStatus>
                value={project.status}
                options={PROJECT_STATUSES}
                onChange={(next) => {
                  if (next) {
                    void updateProject(project.id, { status: next });
                  }
                }}
              />
            </div>
          </div>

          <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-2 py-1.5">
            <div className="flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
              <TagIcon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Tags</span>
            </div>
            <div className="min-w-0 flex-1">
              <TagSelector
                scope="project"
                value={project.tags}
                multiple={false}
                onChange={(next) =>
                  void updateProject(project.id, {
                    tags: typeof next === 'string' ? next : null,
                  })
                }
              />
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowMoreProps((prev) => !prev)}
            className="mt-1 inline-flex w-fit items-center gap-1.5 rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.04] hover:text-[#e8e8e8]"
          >
            {showMoreProps ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>More properties</span>
          </button>

          {showMoreProps && (
            <div className="flex flex-col gap-0.5 pl-1">
              <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-2 py-1.5">
                <div className="flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
                  <CheckSquare className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Completion</span>
                </div>
                <CompletionBar
                  completion={project.completion}
                  completedCount={project.completed_tasks}
                  totalCount={project.total_tasks}
                />
              </div>

              <div className="sb-flat-prop flex items-center gap-3 rounded-[4px] px-2 py-1.5">
                <div className="flex w-32 shrink-0 items-center gap-2 text-[#9b9b9b]">
                  <Hash className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ID</span>
                </div>
                <span className="truncate font-mono text-[12px] text-[#9b9b9b]">
                  {project.id}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Linked Notes Section (+ Add new inline) */}
      <section className="flex flex-col gap-2 border-t border-[#2f2f2f] pt-4">
        <div className="flex items-center gap-2 px-1">
          <FileText className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
          <h2 className="text-[13px] font-semibold text-[#e8e8e8]">Notes</h2>
          <span className="text-[11px] tabular-nums text-[#6b6b6b]">
            {linkedNotes.length}
          </span>
        </div>

        <div className="flex flex-col">
          {linkedNotes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => openDrawer('note', note.id)}
              className="sb-row-vis flex w-full items-center justify-between gap-3 rounded-[4px] border-b border-[#2f2f2f]/40 px-2 py-1.5 text-left transition-colors duration-120 hover:bg-white/[0.04]"
            >
              <div className="flex min-w-0 items-center gap-2">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
                <span className="truncate text-[13px] font-medium text-[#e8e8e8]">
                  {note.title}
                </span>
                {note.tags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {note.tags.map((t) => (
                      <TagPill key={t} name={t} />
                    ))}
                  </div>
                )}
              </div>
              <span className="shrink-0 text-[11px] tabular-nums text-[#9b9b9b]">
                {note.updated_at.slice(0, 10)}
              </span>
            </button>
          ))}

          {addingNote ? (
            <div className="mt-1 flex items-center gap-2 rounded-[4px] border border-[#3a3a3a] bg-[#202020] px-2.5 py-1.5">
              <FileText className="h-3.5 w-3.5 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
              <input
                type="text"
                autoFocus
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleQuickCreateNote();
                  } else if (e.key === 'Escape') {
                    setAddingNote(false);
                    setNewNoteTitle('');
                  }
                }}
                placeholder="New note title..."
                className="flex-1 bg-transparent text-[13px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setAddingNote(false);
                  setNewNoteTitle('');
                }}
                className="rounded-[4px] p-1 text-[#9b9b9b] hover:bg-white/[0.06] hover:text-[#e8e8e8]"
                aria-label="Cancel add note"
              >
                <X className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!newNoteTitle.trim()}
                onClick={() => void handleQuickCreateNote()}
                className="rounded-[4px] bg-[#2383e2] px-2.5 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-[#1b74ce] disabled:opacity-40"
              >
                Add
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAddingNote(true)}
              className="mt-1 flex w-fit items-center gap-1.5 rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.04] hover:text-[#e8e8e8]"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add new
            </button>
          )}
        </div>
      </section>

      {/* Project Description BlockNote Canvas directly on #191919 */}
      <section className="border-t border-[#2f2f2f] pt-4">
        {bodyLoading ? (
          <div
            aria-busy="true"
            aria-label="Loading project notes"
            className="animate-pulse rounded-[6px] bg-[#202020] p-4"
            style={{ minHeight: 220 }}
          />
        ) : (
          <LazyMarkdownBlockEditor
            key={project.id}
            markdown={body}
            className="sb-editor-shell-flat"
            onUploadAsset={uploadAsset}
            onChange={(nextMd) => {
              markLocalBody(nextMd);
              void updateProject(project.id, { body: nextMd });
            }}
            minHeight={220}
          />
        )}
      </section>

      {/* Project Tasks (Board / Tasks Tabs) */}
      <section className="flex flex-col gap-3 border-t border-[#2f2f2f] pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[#9b9b9b]" aria-hidden="true" />
              <h2 className="text-[14px] font-semibold text-[#e8e8e8]">Project Tasks</h2>
              <span className="text-[12px] tabular-nums text-[#6b6b6b]">
                {projectTasks.length}
              </span>
            </div>
            <CompletionBar
              completion={project.completion}
              completedCount={project.completed_tasks}
              totalCount={project.total_tasks}
            />
          </div>
        </div>

        <NotionViewToolbar
          tabs={TASK_TABS}
          activeTab={taskTab}
          onTabChange={setTaskTab}
        />

        {taskTab === 'board' ? (
          <KanbanBoard
            columns={taskColumns}
            onMoveItem={(taskId, targetColumnId) =>
              void updateTask(taskId, { judul: targetColumnId as TaskJudul })
            }
            onQuickCreate={(columnId, title) =>
              handleQuickCreateTask(columnId as TaskJudul, title)
            }
            quickCreateLabel="New task"
            quickCreatePlaceholder="New project task..."
            renderCard={(task) => (
              <div
                onClick={() => openDrawer('task', task.id)}
                className="cursor-pointer rounded-[6px] border border-[#323232] bg-[#252525] p-3 transition-colors duration-120 hover:bg-[#2c2c2c]"
              >
                <div className="text-[13px] font-medium text-[#e8e8e8]">
                  {task.title}
                </div>
                {(task.priority || task.due || task.subtasks_count > 0) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {task.priority && <PriorityBadge value={task.priority} />}
                    {task.due && (
                      <span className="rounded-[4px] bg-[#191919] px-1.5 py-0.5 text-[11px] tabular-nums text-[#9b9b9b]">
                        {task.due.slice(0, 10)}
                      </span>
                    )}
                    {task.subtasks_count > 0 && (
                      <span className="rounded-[4px] bg-[#191919] px-1.5 py-0.5 text-[11px] tabular-nums text-[#9b9b9b]">
                        {task.subtasks_done_count}/{task.subtasks_count} sub
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          />
        ) : (
          <div className="flex flex-col">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-[#2f2f2f] text-[#9b9b9b]">
                  <tr>
                    <th className="px-2 py-2 text-[11px] font-medium">Task Name</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Status</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Due</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Priority</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Tags</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Sprint</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Sub-tasks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2f2f2f]/70">
                  {projectTasks.map((task) => {
                    const currentSprint = task.sprint_id ? sprintById.get(task.sprint_id) : null;
                    return (
                      <tr
                        key={task.id}
                        onClick={() => openDrawer('task', task.id)}
                        className="sb-row-vis cursor-pointer transition-colors duration-120 hover:bg-white/[0.04]"
                      >
                        <td className="px-2 py-2 text-[13px] font-medium text-[#e8e8e8]">
                          {task.title}
                        </td>
                        <td className="px-2 py-1.5">
                          <InlineSelect<TaskJudul>
                            value={task.judul}
                            options={TASK_JUDUL_VALUES}
                            allowNull
                            placeholder="Blank"
                            renderOption={(opt) => <StatusBadge value={opt} />}
                            onChange={(next) => void updateTask(task.id, { judul: next })}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <InlineDatePicker
                            value={task.due}
                            onChange={(next) => void updateTask(task.id, { due: next })}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <InlineSelect<Priority>
                            value={task.priority}
                            options={PRIORITIES}
                            allowNull
                            placeholder="—"
                            renderOption={(opt) => <PriorityBadge value={opt} />}
                            onChange={(next) => void updateTask(task.id, { priority: next })}
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <TagSelector
                            scope="task"
                            value={task.tags}
                            multiple
                            onChange={(next) =>
                              void updateTask(task.id, {
                                tags: Array.isArray(next) ? next : next ? [next] : [],
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-1.5">
                          <InlineSelect<string>
                            value={currentSprint?.title ?? null}
                            options={sprintTitleOptions}
                            allowNull
                            placeholder="No sprint"
                            renderOption={(opt) => (
                              <span className="text-[12px] text-[#e8e8e8]">
                                {opt}
                              </span>
                            )}
                            onChange={(nextTitle) =>
                              void updateTask(task.id, {
                                sprint_id: nextTitle ? sprintByTitle.get(nextTitle) ?? null : null,
                              })
                            }
                          />
                        </td>
                        <td className="px-2 py-1.5 text-[12px] tabular-nums text-[#9b9b9b]">
                          {task.subtasks_count > 0
                            ? `${task.subtasks_done_count}/${task.subtasks_count}`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {projectTasks.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-2 py-4 text-[12px] text-[#6b6b6b]">
                        No tasks linked to this project yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center gap-2 border-t border-[#2f2f2f]/70 px-2 py-1.5">
              <Plus className="h-3.5 w-3.5 text-[#6b6b6b]" />
              <input
                type="text"
                value={newTaskTitle}
                onChange={(e) => setNewTaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleQuickCreateTask('To-do');
                  }
                }}
                placeholder="+ New task in this project..."
                className="flex-1 bg-transparent text-[12px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newTaskTitle.trim()}
                onClick={() => void handleQuickCreateTask('To-do')}
                className="rounded-[4px] bg-[#2383e2] px-2.5 py-0.5 text-[11px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce] disabled:opacity-40"
              >
                New task
              </button>
            </div>
          </div>
        )}
      </section>

      <BacklinksSection type="project" id={project.id} />
    </div>
  );
}

export default ProjectDetailPage;
