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
  PageHeader,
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
  Planning: '#8f8f8f',
  'In Progress': '#2383e2',
  Done: '#10b981',
  Archived: '#6b6b6b',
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
      className="group cursor-pointer rounded-md border border-white/[0.06] bg-[#222222] p-3 transition-colors duration-150 ease-out hover:bg-[#272727]"
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-sm font-medium text-[#ececec]">{project.title}</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openDrawer('project', project.id);
          }}
          title="Open in Side Peek"
          className="rounded p-1 text-[#8f8f8f] opacity-0 transition-opacity duration-150 hover:bg-white/[0.08] hover:text-[#ececec] group-hover:opacity-100"
          aria-label={`Side peek ${project.title}`}
        >
          <PanelRightOpen className="h-3.5 w-3.5" />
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
        <div className="mt-2 flex items-center gap-1.5 text-[12px] tabular-nums text-[#8f8f8f]">
          <Calendar className="h-3 w-3 shrink-0" />
          <span>
            {project.start_date ?? '—'} to {project.end_date ?? '—'}
          </span>
        </div>
      )}

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <CompletionBar
          completion={project.completion}
          completedCount={project.completed_tasks}
          totalCount={project.total_tasks}
        />
        <span className="text-[12px] tabular-nums text-[#787878]">
          {project.total_tasks} {project.total_tasks === 1 ? 'task' : 'tasks'}
        </span>
      </div>
    </div>
  );

  const renderGroupedTable = (statusesToShow: readonly ProjectStatus[]) => (
    <div className="space-y-8">
      {statusesToShow.map((status) => {
        const groupProjects = projects
          .filter((p) => p.status === status)
          .sort(sortByPriorityDesc);
        const draft = groupNewTitles[status] ?? '';

        return (
          <div key={status} className="space-y-1">
            <div className="flex items-center gap-2 py-2">
              <StatusBadge value={status} />
              <span className="text-[13px] tabular-nums text-[#787878]">
                {groupProjects.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead className="border-b border-white/[0.07] text-[#8f8f8f]">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Project name</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 font-medium">Priority</th>
                    <th className="px-3 py-2 font-medium">Tags</th>
                    <th className="px-3 py-2 font-medium">Start</th>
                    <th className="px-3 py-2 font-medium">End</th>
                    <th className="px-3 py-2 font-medium">Completion</th>
                    <th className="w-10 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {groupProjects.map((project) => (
                    <tr
                      key={project.id}
                      onClick={() => openProjectPage(project.id)}
                      className="cursor-pointer transition-colors duration-150 hover:bg-white/[0.03]"
                    >
                      <td className="py-2.5 pr-4 font-medium text-[#ececec]">
                        {project.title}
                      </td>
                      <td className="px-3 py-2">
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
                      <td className="px-3 py-2">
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
                      <td className="px-3 py-2">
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
                      <td className="px-3 py-2">
                        <InlineDatePicker
                          value={project.start_date}
                          onChange={(next) =>
                            void updateProject(project.id, { start_date: next })
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <InlineDatePicker
                          value={project.end_date}
                          onChange={(next) =>
                            void updateProject(project.id, { end_date: next })
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <CompletionBar
                          completion={project.completion}
                          completedCount={project.completed_tasks}
                          totalCount={project.total_tasks}
                        />
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDrawer('project', project.id);
                          }}
                          title="Side peek"
                          className="rounded p-1 text-[#8f8f8f] transition-colors duration-150 hover:bg-white/[0.08] hover:text-[#ececec]"
                          aria-label={`Side peek ${project.title}`}
                        >
                          <PanelRightOpen className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {groupProjects.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-4 text-[13px] text-[#6f6f6f]">
                        No {status} projects.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex items-center gap-2 border-t border-white/[0.06] py-2">
              <Plus className="h-3.5 w-3.5 text-[#787878]" />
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
                className="flex-1 bg-transparent text-[13px] text-[#ececec] placeholder-[#6f6f6f] focus:outline-none"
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
                className="rounded-md border border-white/[0.08] bg-[#2b2b2b] px-2.5 py-1 text-[12px] font-medium text-[#ececec] transition-colors duration-150 hover:bg-[#353535] disabled:opacity-40"
              >
                New
              </button>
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
    <div className="space-y-6">
      <PageHeader
        title="Projects"
        subtitle="Plan and track active initiatives with isolated project task boards and rollups."
        actions={
          <button
            type="button"
            onClick={() => void handleCreateFromHeader()}
            className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.08] bg-[#2b2b2b] px-3 py-1.5 text-[13px] font-medium text-[#ececec] transition-colors duration-150 ease-out hover:bg-[#353535]"
          >
            <Plus className="h-3.5 w-3.5" />
            New Project
          </button>
        }
      />

      {/* Plan + Active View Switcher */}
      <div className="flex flex-wrap items-center gap-4 border-b border-white/[0.07] pb-2.5">
        <div className="flex items-center gap-1">
          <span className="mr-1 text-[13px] font-medium text-[#787878]">
            Plan
          </span>
          <button
            type="button"
            onClick={() => setTab('plan-board')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors duration-150 ease-out ${
              tab === 'plan-board'
                ? 'bg-white/[0.08] text-[#ececec]'
                : 'text-[#8f8f8f] hover:bg-white/[0.04] hover:text-[#ececec]'
            }`}
          >
            <Kanban className="h-3.5 w-3.5" />
            Board
          </button>
          <button
            type="button"
            onClick={() => setTab('plan-archive')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors duration-150 ease-out ${
              tab === 'plan-archive'
                ? 'bg-white/[0.08] text-[#ececec]'
                : 'text-[#8f8f8f] hover:bg-white/[0.04] hover:text-[#ececec]'
            }`}
          >
            <Archive className="h-3.5 w-3.5" />
            Archive
          </button>
        </div>

        <div className="h-4 w-px bg-white/[0.08]" />

        <div className="flex items-center gap-1">
          <span className="mr-1 text-[13px] font-medium text-[#787878]">
            Active
          </span>
          <button
            type="button"
            onClick={() => setTab('active-board')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors duration-150 ease-out ${
              tab === 'active-board'
                ? 'bg-white/[0.08] text-[#ececec]'
                : 'text-[#8f8f8f] hover:bg-white/[0.04] hover:text-[#ececec]'
            }`}
          >
            <FolderKanban className="h-3.5 w-3.5" />
            Board
          </button>
          <button
            type="button"
            onClick={() => setTab('active-table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors duration-150 ease-out ${
              tab === 'active-table'
                ? 'bg-white/[0.08] text-[#ececec]'
                : 'text-[#8f8f8f] hover:bg-white/[0.04] hover:text-[#ececec]'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
            Active
          </button>
          <button
            type="button"
            onClick={() => setTab('all-table')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[13px] font-medium transition-colors duration-150 ease-out ${
              tab === 'all-table'
                ? 'bg-white/[0.08] text-[#ececec]'
                : 'text-[#8f8f8f] hover:bg-white/[0.04] hover:text-[#ececec]'
            }`}
          >
            <Table2 className="h-3.5 w-3.5" />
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
