import { useMemo, useState } from 'react';
import {
  Archive,
  Calendar,
  FolderKanban,
  Kanban,
  PanelRightOpen,
  Plus,
  Table2,
} from 'lucide-react';
import {
  DEFAULT_PROJECT_TAGS,
  PRIORITIES,
  PROJECT_STATUSES,
  type Priority,
  type ProjectStatus,
  type ProjectWithStats,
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
import type { ProjectsPageProps } from '../components/contracts';

type ProjectsViewTab =
  | 'plan-board'
  | 'plan-archive'
  | 'active-board'
  | 'active-table'
  | 'all-table';

const PRIORITY_WEIGHT: Record<Priority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

const STATUS_ACCENT: Record<ProjectStatus, string> = {
  Planning: '#DEC0B7',
  'In Progress': '#72D4EE',
  Done: '#A0D2AE',
  Archived: '#A58B83',
};

const UNTAGGED_COLUMN = '__untagged__';

function sortByPriorityDesc(a: ProjectWithStats, b: ProjectWithStats): number {
  const wa = a.priority ? PRIORITY_WEIGHT[a.priority] : 0;
  const wb = b.priority ? PRIORITY_WEIGHT[b.priority] : 0;
  if (wb !== wa) {
    return wb - wa;
  }
  return a.title.localeCompare(b.title);
}

export function ProjectsPage({ onOpenProject }: ProjectsPageProps) {
  const {
    projects,
    tags,
    createProject,
    updateProject,
    openDrawer,
    navigate,
  } = useVault();

  const [tab, setTab] = useState<ProjectsViewTab>('active-board');
  const [groupNewTitles, setGroupNewTitles] = useState<Record<string, string>>({});

  const openProjectPage = (projectId: string) => {
    if (onOpenProject) {
      onOpenProject(projectId);
    } else {
      navigate({ page: 'projects', projectId });
    }
  };

  // Build ordered project tag columns (`Collegue`, `Project`, `Personal` + custom tags)
  const orderedProjectTags = useMemo(() => {
    const ordered: string[] = [...DEFAULT_PROJECT_TAGS];
    for (const opt of tags.project) {
      if (!ordered.includes(opt.name)) {
        ordered.push(opt.name);
      }
    }
    for (const project of projects) {
      if (project.tags && !ordered.includes(project.tags)) {
        ordered.push(project.tags);
      }
    }
    return ordered;
  }, [tags.project, projects]);

  const tagColorMap = useMemo(
    () => new Map(tags.project.map((opt) => [opt.name, opt.color])),
    [tags.project],
  );

  const buildTagColumns = (statusFilter: ProjectStatus): KanbanColumnDef<ProjectWithStats>[] => {
    const filtered = projects.filter((p) => p.status === statusFilter);
    const cols: KanbanColumnDef<ProjectWithStats>[] = orderedProjectTags.map((tagName) => ({
      id: tagName,
      title: tagName,
      items: filtered.filter((p) => p.tags === tagName).sort(sortByPriorityDesc),
      emptyLabel: `No ${tagName} projects`,
    }));

    const untagged = filtered.filter((p) => !p.tags).sort(sortByPriorityDesc);
    if (untagged.length > 0 || cols.length === 0) {
      cols.push({
        id: UNTAGGED_COLUMN,
        title: 'Untagged',
        items: untagged,
        emptyLabel: 'No untagged projects',
      });
    }
    return cols;
  };

  const planBoardColumns = useMemo(
    () => buildTagColumns('Planning'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, orderedProjectTags],
  );

  const planArchiveColumns = useMemo(
    () => buildTagColumns('Archived'),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, orderedProjectTags],
  );

  const activeBoardColumns = useMemo<KanbanColumnDef<ProjectWithStats>[]>(() => {
    const activeStatuses: ProjectStatus[] = ['Planning', 'In Progress'];
    return activeStatuses.map((status) => ({
      id: status,
      title: status,
      accentColor: STATUS_ACCENT[status],
      items: projects.filter((p) => p.status === status).sort(sortByPriorityDesc),
      emptyLabel: `No ${status} projects`,
    }));
  }, [projects]);

  const renderProjectCard = (project: ProjectWithStats) => (
    <div
      onClick={() => openProjectPage(project.id)}
      className="group cursor-pointer rounded-lg border border-light-surface/20 bg-dark-surface/45 p-4 shadow-sm transition-colors duration-state-change ease-state-change hover:bg-dark-surface/60"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="font-title text-title-md text-light-surface">{project.title}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openDrawer('project', project.id);
          }}
          title="Open in Side Peek"
          className="rounded-md p-1 text-light-surface/75 opacity-0 transition-opacity duration-state-change hover:bg-light-surface/15 hover:text-light-surface group-hover:opacity-100"
          aria-label={`Side peek ${project.title}`}
        >
          <PanelRightOpen className="h-4 w-4" />
        </button>
      </div>

      {(project.priority || project.tags) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {project.priority && <PriorityBadge value={project.priority} />}
          {project.tags && (
            <TagPill name={project.tags} color={tagColorMap.get(project.tags)} />
          )}
        </div>
      )}

      {(project.start_date || project.end_date) && (
        <div className="mt-3 flex items-center gap-1.5 font-body text-label-sm tabular-nums text-light-surface/80">
          <Calendar className="h-3.5 w-3.5 shrink-0" />
          <span>
            {project.start_date ?? '—'} → {project.end_date ?? '—'}
          </span>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-3">
        <CompletionBar
          completion={project.completion}
          completedCount={project.completed_tasks}
          totalCount={project.total_tasks}
        />
        <span className="font-body text-label-sm tabular-nums text-light-surface/85">
          {project.total_tasks} {project.total_tasks === 1 ? 'task' : 'tasks'}
        </span>
      </div>
    </div>
  );

  const renderGroupedTable = (statusesToShow: readonly ProjectStatus[]) => (
    <div className="space-y-6">
      {statusesToShow.map((status) => {
        const groupProjects = projects
          .filter((p) => p.status === status)
          .sort(sortByPriorityDesc);
        const draft = groupNewTitles[status] ?? '';

        return (
          <div key={status} className="flex flex-col gap-2.5">
            <div className="flex items-center gap-2.5">
              <StatusBadge value={status} />
              <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 font-body text-label-sm tabular-nums text-light-surface/85">
                {groupProjects.length}
              </span>
            </div>

            <div className="overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead className="border-b border-light-surface/15 bg-dark-surface/25 text-light-surface/80">
                    <tr>
                      <th className="px-4 py-3 font-body text-label-sm">Project name</th>
                      <th className="px-3 py-3 font-body text-label-sm">Status</th>
                      <th className="px-3 py-3 font-body text-label-sm">Priority</th>
                      <th className="px-3 py-3 font-body text-label-sm">Tags</th>
                      <th className="px-3 py-3 font-body text-label-sm">Start</th>
                      <th className="px-3 py-3 font-body text-label-sm">End</th>
                      <th className="px-3 py-3 font-body text-label-sm">Completion</th>
                      <th className="w-10 px-2 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-surface/15">
                    {groupProjects.map((project) => (
                      <tr
                        key={project.id}
                        onClick={() => openProjectPage(project.id)}
                        className="cursor-pointer transition-colors duration-state-change ease-state-change hover:bg-light-surface/10"
                      >
                        <td className="px-4 py-3 font-body text-body-md font-medium text-light-surface">
                          {project.title}
                        </td>
                        <td className="px-3 py-2.5">
                          <InlineSelect<ProjectStatus>
                            value={project.status}
                            options={PROJECT_STATUSES}
                            onChange={(next) => {
                              if (next) {
                                void updateProject(project.id, { status: next });
                              }
                            }}
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <InlineSelect<Priority>
                            value={project.priority}
                            options={PRIORITIES}
                            allowNull
                            placeholder="—"
                            renderOption={(opt) => <PriorityBadge value={opt} />}
                            onChange={(next) =>
                              void updateProject(project.id, { priority: next })
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5">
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
                        </td>
                        <td className="px-3 py-2.5">
                          <InlineDatePicker
                            value={project.start_date}
                            onChange={(next) =>
                              void updateProject(project.id, { start_date: next })
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <InlineDatePicker
                            value={project.end_date}
                            onChange={(next) =>
                              void updateProject(project.id, { end_date: next })
                            }
                          />
                        </td>
                        <td className="px-3 py-2.5">
                          <CompletionBar
                            completion={project.completion}
                            completedCount={project.completed_tasks}
                            totalCount={project.total_tasks}
                          />
                        </td>
                        <td className="px-2 py-2.5 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openDrawer('project', project.id);
                            }}
                            title="Side peek"
                            className="rounded-md p-1 text-light-surface/75 transition-colors duration-state-change hover:bg-light-surface/15 hover:text-light-surface"
                            aria-label={`Side peek ${project.title}`}
                          >
                            <PanelRightOpen className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                    {groupProjects.length === 0 && (
                      <tr>
                        <td
                          colSpan={8}
                          className="px-4 py-5 font-body text-body-md text-light-surface/65"
                        >
                          No {status} projects.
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
                  value={draft}
                  onChange={(e) =>
                    setGroupNewTitles((prev) => ({ ...prev, [status]: e.target.value }))
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && draft.trim()) {
                      e.preventDefault();
                      const title = draft.trim();
                      setGroupNewTitles((prev) => ({ ...prev, [status]: '' }));
                      void createProject({ title, status });
                    }
                  }}
                  placeholder={`+ New ${status} project...`}
                  className="flex-1 bg-transparent font-body text-label-lg text-light-surface placeholder-light-surface/55 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!draft.trim()}
                  onClick={() => {
                    if (!draft.trim()) {
                      return;
                    }
                    const title = draft.trim();
                    setGroupNewTitles((prev) => ({ ...prev, [status]: '' }));
                    void createProject({ title, status });
                  }}
                  className="rounded-full border border-light-surface/20 bg-dark-surface/50 px-3 py-1 font-body text-label-sm text-light-surface transition-colors duration-state-change hover:bg-light-surface/15 disabled:opacity-40"
                >
                  New
                </button>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );

  const handleCreateFromHeader = async () => {
    const defaultStatus: ProjectStatus =
      tab === 'plan-archive' ? 'Archived' : 'Planning';
    const created = await createProject({
      title: 'Untitled Project',
      status: defaultStatus,
    });
    openProjectPage(created.id);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Compact Workspace Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="font-headline font-bold text-headline-lg text-light-surface">
            Projects
          </h1>
          <span className="font-body text-label-sm tabular-nums text-light-surface/75">
            {projects.length} {projects.length === 1 ? 'Project' : 'Projects'} · Second Brain
          </span>
        </div>
        <button
          type="button"
          onClick={() => void handleCreateFromHeader()}
          className="inline-flex items-center gap-2 rounded-full bg-light-surface px-4 py-1.5 font-body text-label-lg text-light-on-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          New Project
        </button>
      </div>

      {/* Plan + Active View Switcher */}
      <div className="flex flex-wrap items-center gap-4 border-b border-light-surface/15 pb-3">
        <div className="flex items-center gap-1.5">
          <span className="mr-1 font-body text-label-sm text-light-surface/80">
            Plan
          </span>
          <button
            type="button"
            onClick={() => setTab('plan-board')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-body text-label-lg transition-colors duration-state-change ease-state-change ${
              tab === 'plan-board'
                ? 'bg-dark-surface/50 text-light-surface shadow-sm ring-1 ring-light-surface/20'
                : 'text-light-surface/85 hover:bg-light-surface/15 hover:text-light-surface'
            }`}
          >
            <Kanban className="h-3.5 w-3.5" aria-hidden="true" />
            Board
          </button>
          <button
            type="button"
            onClick={() => setTab('plan-archive')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-body text-label-lg transition-colors duration-state-change ease-state-change ${
              tab === 'plan-archive'
                ? 'bg-dark-surface/50 text-light-surface shadow-sm ring-1 ring-light-surface/20'
                : 'text-light-surface/85 hover:bg-light-surface/15 hover:text-light-surface'
            }`}
          >
            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
            Archive
          </button>
        </div>

        <div className="h-5 w-px bg-light-surface/20" />

        <div className="flex items-center gap-1.5">
          <span className="mr-1 font-body text-label-sm text-light-surface/80">
            Active
          </span>
          <button
            type="button"
            onClick={() => setTab('active-board')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-body text-label-lg transition-colors duration-state-change ease-state-change ${
              tab === 'active-board'
                ? 'bg-dark-surface/50 text-light-surface shadow-sm ring-1 ring-light-surface/20'
                : 'text-light-surface/85 hover:bg-light-surface/15 hover:text-light-surface'
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" />
            Board
          </button>
          <button
            type="button"
            onClick={() => setTab('active-table')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-body text-label-lg transition-colors duration-state-change ease-state-change ${
              tab === 'active-table'
                ? 'bg-dark-surface/50 text-light-surface shadow-sm ring-1 ring-light-surface/20'
                : 'text-light-surface/85 hover:bg-light-surface/15 hover:text-light-surface'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            Active
          </button>
          <button
            type="button"
            onClick={() => setTab('all-table')}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-body text-label-lg transition-colors duration-state-change ease-state-change ${
              tab === 'all-table'
                ? 'bg-dark-surface/50 text-light-surface shadow-sm ring-1 ring-light-surface/20'
                : 'text-light-surface/85 hover:bg-light-surface/15 hover:text-light-surface'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            All
          </button>
        </div>
      </div>

      {/* V2: Plan -> Board (grouped by Tags, filtered status = 'Planning') */}
      {tab === 'plan-board' && (
        <KanbanBoard
          columns={planBoardColumns}
          onMoveItem={(projectId, targetColumnId) =>
            void updateProject(projectId, {
              tags: targetColumnId === UNTAGGED_COLUMN ? null : targetColumnId,
            })
          }
          onQuickCreate={(columnId, title) =>
            void createProject({
              title,
              status: 'Planning',
              tags: columnId === UNTAGGED_COLUMN ? null : columnId,
            })
          }
          quickCreatePlaceholder="New planning project..."
          renderCard={renderProjectCard}
        />
      )}

      {/* V3: Plan -> Archive (grouped by Tags, filtered status = 'Archived') */}
      {tab === 'plan-archive' && (
        <KanbanBoard
          columns={planArchiveColumns}
          onMoveItem={(projectId, targetColumnId) =>
            void updateProject(projectId, {
              tags: targetColumnId === UNTAGGED_COLUMN ? null : targetColumnId,
            })
          }
          onQuickCreate={(columnId, title) =>
            void createProject({
              title,
              status: 'Archived',
              tags: columnId === UNTAGGED_COLUMN ? null : columnId,
            })
          }
          quickCreatePlaceholder="New archived project..."
          renderCard={renderProjectCard}
        />
      )}

      {/* V4: Active -> Board (grouped by Status: Planning, In Progress) */}
      {tab === 'active-board' && (
        <KanbanBoard
          columns={activeBoardColumns}
          onMoveItem={(projectId, targetColumnId) =>
            void updateProject(projectId, {
              status: targetColumnId as ProjectStatus,
            })
          }
          onQuickCreate={(columnId, title) =>
            void createProject({
              title,
              status: columnId as ProjectStatus,
            })
          }
          quickCreatePlaceholder="New project..."
          renderCard={renderProjectCard}
        />
      )}

      {/* V5: Active -> Active (table grouped by Planning + In Progress) */}
      {tab === 'active-table' && renderGroupedTable(['Planning', 'In Progress'])}

      {/* V6: Active -> All (full table grouped/sorted by Status) */}
      {tab === 'all-table' && renderGroupedTable(PROJECT_STATUSES)}
    </div>
  );
}

export default ProjectsPage;
