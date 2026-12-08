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
  'To-do': '#94a3b8',
  'In Progress': '#3b82f6',
  Done: '#10b981',
  Archived: '#71717a',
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
      <div className="p-6 text-sm text-[#9c9c9c]">
        <p>Project not found.</p>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-[#323232] bg-[#252525] px-3 py-1.5 text-xs text-[#e6e6e6] hover:bg-[#2f2f2f]"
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
    <div className={compact ? 'space-y-5' : 'mx-auto max-w-6xl space-y-6'}>
      {!compact && (
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate({ page: 'projects' }))}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-[#9a9a9a] transition hover:bg-[#252525] hover:text-[#e6e6e6]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Projects
          </button>

          <button
            type="button"
            onClick={() => void handleDeleteProject()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#343434] bg-[#252525] px-2.5 py-1 text-xs text-rose-300 transition hover:border-rose-500/40 hover:bg-rose-500/10"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete to Trash
          </button>
        </div>
      )}

      {/* Title + Inline Properties Bar */}
      <div className="rounded-xl border border-[#2d2d2d] bg-[#202020] p-5">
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
          className="w-full bg-transparent text-2xl font-bold tracking-tight text-[#f4f4f4] focus:outline-none"
          placeholder="Project name..."
        />

        <div className="mt-4 grid grid-cols-1 gap-3 border-t border-[#2c2c2c] pt-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#252525] px-3 py-2">
            <span className="text-xs font-medium text-[#8e8e8e]">Status</span>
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

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#252525] px-3 py-2">
            <span className="text-xs font-medium text-[#8e8e8e]">Priority</span>
            <InlineSelect<Priority>
              value={project.priority}
              options={PRIORITIES}
              allowNull
              placeholder="None"
              renderOption={(opt) => <PriorityBadge value={opt} />}
              onChange={(next) => void updateProject(project.id, { priority: next })}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#252525] px-3 py-2">
            <span className="text-xs font-medium text-[#8e8e8e]">Tag</span>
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

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#252525] px-3 py-2">
            <span className="text-xs font-medium text-[#8e8e8e]">Start Date</span>
            <InlineDatePicker
              value={project.start_date}
              onChange={(next) => void updateProject(project.id, { start_date: next })}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#252525] px-3 py-2">
            <span className="text-xs font-medium text-[#8e8e8e]">End Date</span>
            <InlineDatePicker
              value={project.end_date}
              onChange={(next) => void updateProject(project.id, { end_date: next })}
            />
          </div>

          <div className="flex items-center justify-between gap-2 rounded-lg bg-[#252525] px-3 py-2">
            <span className="text-xs font-medium text-[#8e8e8e]">Completion</span>
            <CompletionBar
              completion={project.completion}
              completedCount={project.completed_tasks}
              totalCount={project.total_tasks}
            />
          </div>
        </div>
      </div>

      {/* BlockNote Body */}
      <section className="space-y-2">
        <div className="text-xs font-semibold uppercase tracking-wider text-[#8a8a8a]">
          Project Description & Notes
        </div>
        <MarkdownBlockEditor
          key={project.id}
          markdown={project.body}
          onUploadAsset={uploadAsset}
          onChange={(nextMd) => void updateProject(project.id, { body: nextMd })}
          minHeight={220}
        />
      </section>

      {/* Isolated Project Tasks (D3a + D3b) */}
      <section className="space-y-3 rounded-xl border border-[#2d2d2d] bg-[#202020] p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckSquare className="h-4 w-4 text-blue-400" />
            <h2 className="text-sm font-semibold text-[#efefef]">Project tasks</h2>
            <span className="rounded-full bg-[#2c2c2c] px-2 py-0.5 text-[11px] tabular-nums text-[#9c9c9c]">
              {projectTasks.length}
            </span>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#2f2f2f] bg-[#191919] p-0.5">
            <button
              type="button"
              onClick={() => setTaskTab('board')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                taskTab === 'board'
                  ? 'bg-[#2f2f2f] text-white'
                  : 'text-[#969696] hover:text-white'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Board
            </button>
            <button
              type="button"
              onClick={() => setTaskTab('tasks')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                taskTab === 'tasks'
                  ? 'bg-[#2f2f2f] text-white'
                  : 'text-[#969696] hover:text-white'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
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
                className="cursor-pointer rounded-lg border border-[#303030] bg-[#252525] p-3 transition hover:border-[#424242] hover:bg-[#2a2a2a]"
              >
                <div className="text-sm font-medium text-[#ececec]">{task.title}</div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {task.priority && <PriorityBadge value={task.priority} />}
                  {task.due && (
                    <span className="rounded bg-[#1d1d1d] px-1.5 py-0.5 text-[11px] text-[#a0a0a0]">
                      {task.due.slice(0, 10)}
                    </span>
                  )}
                  {task.subtasks_count > 0 && (
                    <span className="rounded bg-[#1d1d1d] px-1.5 py-0.5 text-[11px] text-[#9b9b9b]">
                      {task.subtasks_done_count}/{task.subtasks_count} sub
                    </span>
                  )}
                </div>
              </div>
            )}
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border border-[#2d2d2d]">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-[#2d2d2d] bg-[#1a1a1a] text-[#8d8d8d]">
                <tr>
                  <th className="px-3 py-2 font-medium">Task name</th>
                  <th className="px-3 py-2 font-medium">Judul</th>
                  <th className="px-3 py-2 font-medium">Due</th>
                  <th className="px-3 py-2 font-medium">Priority</th>
                  <th className="px-3 py-2 font-medium">Tags</th>
                  <th className="px-3 py-2 font-medium">Sprint</th>
                  <th className="px-3 py-2 font-medium">Sub-tasks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#292929] bg-[#1d1d1d]">
                {projectTasks.map((task) => {
                  const currentSprint = task.sprint_id ? sprintById.get(task.sprint_id) : null;
                  return (
                    <tr
                      key={task.id}
                      onClick={() => openDrawer('task', task.id)}
                      className="cursor-pointer transition hover:bg-[#242424]"
                    >
                      <td className="px-3 py-2 font-medium text-[#ececec]">{task.title}</td>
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
                            <span className="text-xs text-[#d4d4d4]">{opt}</span>
                          )}
                          onChange={(nextTitle) =>
                            void updateTask(task.id, {
                              sprint_id: nextTitle ? sprintByTitle.get(nextTitle) ?? null : null,
                            })
                          }
                        />
                      </td>
                      <td className="px-3 py-2 tabular-nums text-[#9c9c9c]">
                        {task.subtasks_count > 0
                          ? `${task.subtasks_done_count}/${task.subtasks_count}`
                          : '—'}
                      </td>
                    </tr>
                  );
                })}
                {projectTasks.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-5 text-center text-[#707070]">
                      No tasks linked to this project yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="flex items-center gap-2 border-t border-[#2a2a2a] bg-[#1a1a1a] px-3 py-2">
              <Plus className="h-3.5 w-3.5 text-[#888888]" />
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
                className="flex-1 bg-transparent text-xs text-[#ececec] placeholder-[#727272] focus:outline-none"
              />
              <button
                type="button"
                disabled={!newTaskTitle.trim()}
                onClick={() => void handleQuickCreateTask('To-do')}
                className="rounded bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
              >
                New task
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Linked Notes */}
      <section className="space-y-3 rounded-xl border border-[#2d2d2d] bg-[#202020] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-amber-400" />
            <h2 className="text-sm font-semibold text-[#efefef]">Linked notes</h2>
            <span className="rounded-full bg-[#2c2c2c] px-2 py-0.5 text-[11px] tabular-nums text-[#9c9c9c]">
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
              className="rounded-md border border-[#323232] bg-[#191919] px-2.5 py-1 text-xs text-[#e6e6e6] placeholder-[#6f6f6f] focus:border-blue-500 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void handleQuickCreateNote()}
              className="inline-flex items-center gap-1 rounded-md bg-[#2a2a2a] px-2.5 py-1 text-xs font-medium text-[#e6e6e6] hover:bg-[#343434]"
            >
              <Plus className="h-3.5 w-3.5" />
              New note
            </button>
          </div>
        </div>

        {linkedNotes.length === 0 ? (
          <div className="rounded-lg border border-dashed border-[#2f2f2f] px-4 py-5 text-center text-xs text-[#707070]">
            No linked notes yet. Create one above to auto-link it to this project.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {linkedNotes.map((note) => (
              <button
                key={note.id}
                type="button"
                onClick={() => openDrawer('note', note.id)}
                className="flex items-start justify-between gap-2 rounded-lg border border-[#2f2f2f] bg-[#252525] p-3 text-left transition hover:border-[#404040] hover:bg-[#2a2a2a]"
              >
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-[#ececec]">{note.title}</div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {note.tags.map((t) => (
                      <TagPill key={t} name={t} />
                    ))}
                  </div>
                </div>
                <span className="shrink-0 text-[11px] text-[#7f7f7f]">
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
