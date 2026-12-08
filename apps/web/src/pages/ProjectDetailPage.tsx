import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckSquare,
  FileText,
  Kanban,
  Plus,
  Table2,
  Trash2,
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
import { useVault } from '../context/VaultContext';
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
import { MarkdownBlockEditor } from '../components/MarkdownBlockEditor';
import type { ProjectDetailPageProps } from '../components/contracts';

const JUDUL_ACCENT: Record<TaskJudul, string> = {
  'To-do': '#DEC0B7',
  'In Progress': '#72D4EE',
  Done: '#A0D2AE',
  Archived: '#A58B83',
};

export function ProjectDetailPage({
  projectId,
  onBack,
  compact = false,
}: ProjectDetailPageProps & { compact?: boolean }) {
  const {
    projects,
    tasks,
    notes,
    sprints,
    updateProject,
    createTask,
    updateTask,
    createNote,
    deleteItem,
    openDrawer,
    uploadAsset,
    navigate,
  } = useVault();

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
  const [taskTab, setTaskTab] = useState<'board' | 'tasks'>('board');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newNoteTitle, setNewNoteTitle] = useState('');

  if (!project) {
    return (
      <div className="p-6 font-body text-body-md text-light-surface/75">
        <p>Project not found.</p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-light-surface/20 bg-dark-surface/45 px-3.5 py-1.5 font-body text-label-lg text-light-surface transition-colors duration-state-change hover:bg-dark-surface/65"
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

  const taskColumns: KanbanColumnDef<TaskWithStats>[] = TASK_JUDUL_VALUES.map((judul) => ({
    id: judul,
    title: judul,
    accentColor: JUDUL_ACCENT[judul],
    items: projectTasks.filter((t) => (t.judul ?? 'To-do') === judul),
    emptyLabel: `No ${judul} tasks`,
  }));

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
    const title = newNoteTitle.trim() || `${project.title} Note`;
    setNewNoteTitle('');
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
    <div className={compact ? 'flex flex-col gap-5' : 'mx-auto flex max-w-5xl flex-col gap-6'}>
      {!compact && (
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate({ page: 'projects' }))}
            className="inline-flex items-center gap-1.5 rounded-full border border-light-surface/20 bg-dark-surface/40 px-3 py-1 font-body text-label-lg text-light-surface/85 transition-colors duration-state-change hover:bg-light-surface/15 hover:text-light-surface"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Projects
          </button>

          <button
            type="button"
            onClick={() => void handleDeleteProject()}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-body text-label-lg text-dark-error transition-colors duration-state-change hover:bg-dark-error-container/40"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Delete to Trash
          </button>
        </div>
      )}

      {/* Botanical Glass Document Header & 2-Column Property Grid */}
      <div className="flex flex-col gap-4 border-b border-light-surface/15 pb-5">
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
          className="w-full bg-transparent font-headline font-bold text-headline-lg text-light-surface placeholder-light-surface/40 focus:outline-none"
          placeholder="Project name..."
        />

        <div className="grid grid-cols-1 gap-x-4 gap-y-2 sm:grid-cols-2">
          <div className="sb-flat-prop flex items-center justify-between gap-2 rounded-lg border border-light-surface/15 bg-dark-surface/40 px-3 py-1.5">
            <span className="w-20 shrink-0 font-body text-label-sm text-light-surface/70">
              Status
            </span>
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

          <div className="sb-flat-prop flex items-center justify-between gap-2 rounded-lg border border-light-surface/15 bg-dark-surface/40 px-3 py-1.5">
            <span className="w-20 shrink-0 font-body text-label-sm text-light-surface/70">
              Priority
            </span>
            <InlineSelect<Priority>
              value={project.priority}
              options={PRIORITIES}
              allowNull
              placeholder="None"
              renderOption={(opt) => <PriorityBadge value={opt} />}
              onChange={(next) => void updateProject(project.id, { priority: next })}
            />
          </div>

          <div className="sb-flat-prop flex items-center justify-between gap-2 rounded-lg border border-light-surface/15 bg-dark-surface/40 px-3 py-1.5">
            <span className="w-20 shrink-0 font-body text-label-sm text-light-surface/70">
              Tag
            </span>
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

          <div className="sb-flat-prop flex items-center justify-between gap-2 rounded-lg border border-light-surface/15 bg-dark-surface/40 px-3 py-1.5">
            <span className="w-20 shrink-0 font-body text-label-sm text-light-surface/70">
              Start Date
            </span>
            <InlineDatePicker
              value={project.start_date}
              onChange={(next) => void updateProject(project.id, { start_date: next })}
            />
          </div>

          <div className="sb-flat-prop flex items-center justify-between gap-2 rounded-lg border border-light-surface/15 bg-dark-surface/40 px-3 py-1.5">
            <span className="w-20 shrink-0 font-body text-label-sm text-light-surface/70">
              End Date
            </span>
            <InlineDatePicker
              value={project.end_date}
              onChange={(next) => void updateProject(project.id, { end_date: next })}
            />
          </div>

          <div className="sb-flat-prop flex items-center justify-between gap-2 rounded-lg border border-light-surface/15 bg-dark-surface/40 px-3 py-1.5">
            <span className="w-20 shrink-0 font-body text-label-sm text-light-surface/70">
              Completion
            </span>
            <CompletionBar
              completion={project.completion}
              completedCount={project.completed_tasks}
              totalCount={project.total_tasks}
            />
          </div>
        </div>
      </div>

      {/* BlockNote Document Canvas (supports Info Callouts & Local Images) */}
      <MarkdownBlockEditor
        key={project.id}
        markdown={project.body}
        onUploadAsset={uploadAsset}
        onChange={(nextMd) => void updateProject(project.id, { body: nextMd })}
        minHeight={220}
      />

      {/* Isolated Project Tasks */}
      <section className="flex flex-col gap-3 border-t border-light-surface/15 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-4 w-4 text-light-surface/80" aria-hidden="true" />
            <h2 className="font-title text-title-md text-light-surface">Project tasks</h2>
            <span className="font-body text-label-sm tabular-nums text-light-surface/70">
              {projectTasks.length}
            </span>
          </div>

          <div className="inline-flex rounded-lg border border-light-surface/20 bg-dark-surface/35 p-0.5">
            <button
              type="button"
              onClick={() => setTaskTab('board')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-body text-label-sm transition-colors duration-state-change ${
                taskTab === 'board'
                  ? 'bg-dark-surface/65 text-light-surface shadow-sm'
                  : 'text-light-surface/75 hover:text-light-surface'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" aria-hidden="true" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setTaskTab('tasks')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-body text-label-sm transition-colors duration-state-change ${
                taskTab === 'tasks'
                  ? 'bg-dark-surface/65 text-light-surface shadow-sm'
                  : 'text-light-surface/75 hover:text-light-surface'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
              Tasks
            </button>
          </div>
        </div>

        {taskTab === 'board' ? (
          <KanbanBoard
            columns={taskColumns}
            onMoveItem={(taskId, targetColumnId) =>
              void updateTask(taskId, { judul: targetColumnId as TaskJudul })
            }
            onQuickCreate={(columnId, title) =>
              handleQuickCreateTask(columnId as TaskJudul, title)
            }
            quickCreatePlaceholder="New project task..."
            renderCard={(task) => (
              <div
                onClick={() => openDrawer('task', task.id)}
                className="cursor-pointer rounded-md border border-light-surface/20 bg-dark-surface/50 p-3 shadow-sm transition-colors duration-state-change ease-state-change hover:bg-dark-surface/65"
              >
                <div className="font-body text-label-lg font-medium text-light-surface">
                  {task.title}
                </div>
                {(task.priority || task.due || task.subtasks_count > 0) && (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    {task.priority && <PriorityBadge value={task.priority} />}
                    {task.due && (
                      <span className="rounded bg-dark-surface/60 px-1.5 py-0.5 font-body text-label-sm tabular-nums text-light-surface/80">
                        {task.due.slice(0, 10)}
                      </span>
                    )}
                    {task.subtasks_count > 0 && (
                      <span className="rounded bg-dark-surface/60 px-1.5 py-0.5 font-body text-label-sm tabular-nums text-light-surface/80">
                        {task.subtasks_done_count}/{task.subtasks_count} sub
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          />
        ) : (
          <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-light-surface/15 bg-dark-surface/25 text-light-surface/80">
                  <tr>
                    <th className="px-4 py-2.5 font-body text-label-sm">Task name</th>
                    <th className="px-3 py-2.5 font-body text-label-sm">Judul</th>
                    <th className="px-3 py-2.5 font-body text-label-sm">Due</th>
                    <th className="px-3 py-2.5 font-body text-label-sm">Priority</th>
                    <th className="px-3 py-2.5 font-body text-label-sm">Tags</th>
                    <th className="px-3 py-2.5 font-body text-label-sm">Sprint</th>
                    <th className="px-3 py-2.5 font-body text-label-sm">Sub-tasks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-surface/15">
                  {projectTasks.map((task) => {
                    const currentSprint = task.sprint_id ? sprintById.get(task.sprint_id) : null;
                    return (
                      <tr
                        key={task.id}
                        onClick={() => openDrawer('task', task.id)}
                        className="cursor-pointer transition-colors duration-state-change hover:bg-light-surface/10"
                      >
                        <td className="px-4 py-2.5 font-body text-body-md font-medium text-light-surface">
                          {task.title}
                        </td>
                        <td className="px-3 py-2">
                          <InlineSelect<TaskJudul>
                            value={task.judul}
                            options={TASK_JUDUL_VALUES}
                            allowNull
                            placeholder="Blank"
                            renderOption={(opt) => <StatusBadge value={opt} />}
                            onChange={(next) => void updateTask(task.id, { judul: next })}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <InlineDatePicker
                            value={task.due}
                            onChange={(next) => void updateTask(task.id, { due: next })}
                          />
                        </td>
                        <td className="px-3 py-2">
                          <InlineSelect<Priority>
                            value={task.priority}
                            options={PRIORITIES}
                            allowNull
                            placeholder="—"
                            renderOption={(opt) => <PriorityBadge value={opt} />}
                            onChange={(next) => void updateTask(task.id, { priority: next })}
                          />
                        </td>
                        <td className="px-3 py-2">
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
                        <td className="px-3 py-2">
                          <InlineSelect<string>
                            value={currentSprint?.title ?? null}
                            options={sprintTitleOptions}
                            allowNull
                            placeholder="No sprint"
                            renderOption={(opt) => (
                              <span className="font-body text-label-lg text-light-surface">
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
                        <td className="px-3 py-2 font-body text-label-sm tabular-nums text-light-surface/80">
                          {task.subtasks_count > 0
                            ? `${task.subtasks_done_count}/${task.subtasks_count}`
                            : '—'}
                        </td>
                      </tr>
                    );
                  })}
                  {projectTasks.length === 0 && (
                    <tr>
                      <td
                        colSpan={7}
                        className="px-4 py-5 font-body text-body-md text-light-surface/65"
                      >
                        No tasks linked to this project yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center gap-2 border-t border-light-surface/15 px-4 py-2.5">
              <Plus className="h-3.5 w-3.5 text-light-surface/70" />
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
                className="flex-1 bg-transparent font-body text-label-lg text-light-surface placeholder-light-surface/55 focus:outline-none"
              />
              <button
                type="button"
                disabled={!newTaskTitle.trim()}
                onClick={() => void handleQuickCreateTask('To-do')}
                className="rounded-md border border-light-surface/20 bg-dark-surface/50 px-2.5 py-1 font-body text-label-sm text-light-surface transition-colors duration-state-change hover:bg-dark-surface/70 disabled:opacity-40"
              >
                New task
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Linked Notes */}
      <section className="flex flex-col gap-3 border-t border-light-surface/15 pt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-light-surface/80" aria-hidden="true" />
            <h2 className="font-title text-title-md text-light-surface">Linked notes</h2>
            <span className="font-body text-label-sm tabular-nums text-light-surface/70">
              {linkedNotes.length}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              value={newNoteTitle}
              onChange={(e) => setNewNoteTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void handleQuickCreateNote();
                }
              }}
              placeholder="Note title..."
              className="w-36 rounded-md border border-light-surface/20 bg-dark-surface/45 px-2.5 py-1 font-body text-label-sm text-light-surface placeholder-light-surface/60 focus:border-light-surface/40 focus:outline-none sm:w-44"
            />
            <button
              type="button"
              onClick={() => void handleQuickCreateNote()}
              className="inline-flex items-center gap-1 rounded-md border border-light-surface/20 bg-dark-surface/50 px-2.5 py-1 font-body text-label-sm text-light-surface transition-colors duration-state-change hover:bg-dark-surface/70"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              New note
            </button>
          </div>
        </div>

        {linkedNotes.length === 0 ? (
          <p className="font-body text-label-sm text-light-surface/70">
            No linked notes yet. Create one above to link it to this project.
          </p>
        ) : (
          <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35 divide-y divide-light-surface/15">
            {linkedNotes.map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => openDrawer('note', note.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors duration-state-change hover:bg-light-surface/10"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="truncate font-body text-body-md font-medium text-light-surface">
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
                <span className="shrink-0 font-body text-label-sm tabular-nums text-light-surface/70">
                  {note.updated_at.slice(0, 10)}
                </span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default ProjectDetailPage;
