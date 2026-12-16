import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  Archive,
  FolderKanban,
  Kanban,
  PanelRightOpen,
  Plus,
  Table2,
  Target,
  X,
} from 'lucide-react';
import {
  DEFAULT_PROJECT_TAGS,
  PRIORITIES,
  PROJECT_STATUSES,
  type Priority,
  type ProjectStatus,
  type ProjectWithStats,
} from '@second-brain/core';
import { useTheme } from '../context/ThemeContext';
import { useNavigationActions, useVaultActions, useVaultData } from '../context/VaultContext';
import {
  CompletionBar,
  InlineDatePicker,
  InlineSelect,
  PriorityBadge,
  StatusBadge,
  TagSelector,
  getTagStyle,
} from '../components/InlinePickers';
import { KanbanBoard, type KanbanColumnDef } from '../components/KanbanBoard';
import {
  NotionPageCover,
  NotionPageHeader,
  NotionSectionBar,
  NotionViewToolbar,
  type NotionViewTab,
} from '../components/NotionPrimitives';
import type { ProjectsPageProps } from '../components/contracts';

type PlanSectionTab = 'board' | 'archive';
type ActiveSectionTab = 'board' | 'active' | 'all';

const PRIORITY_WEIGHT: Record<Priority, number> = {
  High: 3,
  Medium: 2,
  Low: 1,
};

const UNTAGGED_COLUMN = '__untagged__';
const PLAN_TAG_PREFIX = 'plan-tag:';
const PLAN_ARCHIVE_PREFIX = 'plan-archive:';
const ACTIVE_STATUS_PREFIX = 'active-status:';

const PLAN_TAG_STYLE: Record<
  string,
  { columnBgClass: string; columnBorderClass: string; badgeClass: string }
> = {
  Work: {
    columnBgClass: 'bg-[#19232c]',
    columnBorderClass: 'border-[#253646]',
    badgeClass: 'bg-[#1d3a4f] text-[#7cc4fa]',
  },
  Study: {
    columnBgClass: 'bg-[#211c2b]',
    columnBorderClass: 'border-[#332a45]',
    badgeClass: 'bg-[#2e2444] text-[#c3a6ff]',
  },
  Personal: {
    columnBgClass: 'bg-[#18241d]',
    columnBorderClass: 'border-[#273c2f]',
    badgeClass: 'bg-[#1d3b2c] text-[#6fcf97]',
  },
  Collegue: {
    columnBgClass: 'bg-[#241c17]',
    columnBorderClass: 'border-[#3a2c22]',
    badgeClass: 'bg-[#4a311f] text-[#f5a962]',
  },
  Project: {
    columnBgClass: 'bg-[#222222]',
    columnBorderClass: 'border-[#333333]',
    badgeClass: 'bg-[#373737] text-[#d4d4d4]',
  },
};

const ACTIVE_COLUMN_STYLE: Record<
  'In Progress' | 'Done',
  { columnBgClass: string; columnBorderClass: string; badgeClass: string; accentColor: string }
> = {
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
};

const PLAN_TABS: ReadonlyArray<NotionViewTab<PlanSectionTab>> = [
  { id: 'board', label: 'Board', icon: <Kanban className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'archive', label: 'Archive', icon: <Archive className="h-3.5 w-3.5" aria-hidden="true" /> },
];

const ACTIVE_TABS: ReadonlyArray<NotionViewTab<ActiveSectionTab>> = [
  { id: 'board', label: 'Board', icon: <FolderKanban className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'active', label: 'Active', icon: <Table2 className="h-3.5 w-3.5" aria-hidden="true" /> },
  { id: 'all', label: 'All', icon: <Table2 className="h-3.5 w-3.5" aria-hidden="true" /> },
];

function sortByPriorityDesc(a: ProjectWithStats, b: ProjectWithStats): number {
  const wa = a.priority ? PRIORITY_WEIGHT[a.priority] : 0;
  const wb = b.priority ? PRIORITY_WEIGHT[b.priority] : 0;
  if (wb !== wa) {
    return wb - wa;
  }
  return a.title.localeCompare(b.title);
}

function parseTargetColumn(columnId: string): {
  status: ProjectStatus;
  tags: string | null;
  hasTag: boolean;
} | null {
  if (columnId.startsWith(PLAN_TAG_PREFIX)) {
    const rawTag = columnId.slice(PLAN_TAG_PREFIX.length);
    return {
      status: 'Planning',
      tags: rawTag === UNTAGGED_COLUMN ? null : rawTag,
      hasTag: true,
    };
  }
  if (columnId.startsWith(PLAN_ARCHIVE_PREFIX)) {
    const rawTag = columnId.slice(PLAN_ARCHIVE_PREFIX.length);
    return {
      status: 'Archived',
      tags: rawTag === UNTAGGED_COLUMN ? null : rawTag,
      hasTag: true,
    };
  }
  if (columnId.startsWith(ACTIVE_STATUS_PREFIX)) {
    const status = columnId.slice(ACTIVE_STATUS_PREFIX.length) as ProjectStatus;
    return {
      status,
      tags: null,
      hasTag: false,
    };
  }
  return null;
}

interface ProjectInlineComposerProps {
  columnId: string;
  onClose: () => void;
  onCreate: (input: {
    title: string;
    status: ProjectStatus;
    priority: Priority | null;
    tags: string | null;
  }) => Promise<void>;
}

function ProjectInlineComposer({ columnId, onClose, onCreate }: ProjectInlineComposerProps) {
  const defaults = useMemo(() => {
    const parsed = parseTargetColumn(columnId);
    return {
      status: parsed?.status ?? ('Planning' as ProjectStatus),
      tags: parsed?.hasTag ? parsed.tags : null,
    };
  }, [columnId]);

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority | null>(null);
  const [tag, setTag] = useState<string | null>(defaults.tags);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const trimmed = title.trim();
    if (!trimmed || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      await onCreate({
        title: trimmed,
        status: defaults.status,
        priority,
        tags: tag,
      });
      setTitle('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="rounded-[6px] border border-[#3a3a3a] bg-[#252525] p-2.5"
    >
      <input
        type="text"
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void handleSubmit();
          } else if (e.key === 'Escape') {
            onClose();
          }
        }}
        placeholder="Project name..."
        className="w-full bg-transparent text-[13px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
      />

      <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-[#2f2f2f] pt-2">
        <InlineSelect<Priority>
          value={priority}
          options={PRIORITIES}
          allowNull
          placeholder="Priority"
          renderOption={(opt) => <PriorityBadge value={opt} />}
          onChange={setPriority}
          className="px-1 py-0.5 text-[11px]"
        />
        <TagSelector
          scope="project"
          value={tag}
          multiple={false}
          onChange={(next) => setTag(typeof next === 'string' ? next : null)}
        />
      </div>

      <div className="mt-2 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={onClose}
          className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
          aria-label="Cancel quick add"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={!title.trim() || submitting}
          onClick={() => void handleSubmit()}
          className="rounded-[4px] bg-[#2383e2] px-2.5 py-1 text-[11px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce] disabled:opacity-40"
        >
          Add
        </button>
      </div>
    </div>
  );
}

export function ProjectsPage({ onOpenProject }: ProjectsPageProps) {
  const { covers } = useTheme();
  const { projects, tags } = useVaultData();
  const { createProject, updateProject } = useVaultActions();
  const { openDrawer, navigate } = useNavigationActions();

  const [planTab, setPlanTab] = useState<PlanSectionTab>('board');
  const [activeTab, setActiveTab] = useState<ActiveSectionTab>('board');
  const [groupNewTitles, setGroupNewTitles] = useState<Record<string, string>>({});
  const [activeDrag, setActiveDrag] = useState<{
    project: ProjectWithStats;
    variant: 'plan' | 'active';
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const openProjectPage = (projectId: string) => {
    if (onOpenProject) {
      onOpenProject(projectId);
    } else {
      navigate({ page: 'projects', projectId });
    }
  };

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

  const buildPlanColumns = (
    statusFilter: 'Planning' | 'Archived',
    prefix: string,
  ): KanbanColumnDef<ProjectWithStats>[] => {
    const filtered = projects.filter((p) => p.status === statusFilter);
    const cols: KanbanColumnDef<ProjectWithStats>[] = orderedProjectTags.map((tagName) => {
      const colItems = filtered.filter((p) => p.tags === tagName).sort(sortByPriorityDesc);
      const preset = PLAN_TAG_STYLE[tagName];
      return {
        id: `${prefix}${tagName}`,
        title: tagName,
        columnBgClass: preset?.columnBgClass ?? 'bg-[#202020]',
        columnBorderClass: preset?.columnBorderClass ?? 'border-[#2f2f2f]',
        badgeClass: preset?.badgeClass ?? getTagStyle(tagName, tagColorMap.get(tagName)),
        countLabel: `0/${colItems.length}`,
        items: colItems,
        emptyLabel: `No ${tagName} projects`,
      };
    });

    const untagged = filtered.filter((p) => !p.tags).sort(sortByPriorityDesc);
    cols.push({
      id: `${prefix}${UNTAGGED_COLUMN}`,
      title: 'No Tags',
      columnBgClass: 'bg-[#1e1e1e]',
      columnBorderClass: 'border-[#2e2e2e]',
      badgeClass: 'bg-[#2a2a2a] text-[#9b9b9b]',
      countLabel: `0/${untagged.length}`,
      items: untagged,
      emptyLabel: 'No untagged projects',
    });

    return cols;
  };

  const planBoardColumns = useMemo(
    () => buildPlanColumns('Planning', PLAN_TAG_PREFIX),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, orderedProjectTags, tagColorMap],
  );

  const planArchiveColumns = useMemo(
    () => buildPlanColumns('Archived', PLAN_ARCHIVE_PREFIX),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projects, orderedProjectTags, tagColorMap],
  );

  const activeBoardColumns = useMemo<KanbanColumnDef<ProjectWithStats>[]>(() => {
    const activeStatuses: ReadonlyArray<'In Progress' | 'Done'> = ['In Progress', 'Done'];
    return activeStatuses.map((status) => {
      const style = ACTIVE_COLUMN_STYLE[status];
      return {
        id: `${ACTIVE_STATUS_PREFIX}${status}`,
        title: status,
        accentColor: style.accentColor,
        columnBgClass: style.columnBgClass,
        columnBorderClass: style.columnBorderClass,
        badgeClass: style.badgeClass,
        items: projects.filter((p) => p.status === status).sort(sortByPriorityDesc),
        emptyLabel: `No ${status} projects`,
      };
    });
  }, [projects]);

  const currentPlanColumns = planTab === 'board' ? planBoardColumns : planArchiveColumns;

  const visibleColumns = useMemo(() => {
    const cols = [...currentPlanColumns];
    if (activeTab === 'board') {
      cols.push(...activeBoardColumns);
    }
    return cols;
  }, [currentPlanColumns, activeBoardColumns, activeTab]);

  const visibleItemToColumnMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const col of visibleColumns) {
      for (const item of col.items) {
        map.set(item.id, col.id);
      }
    }
    return map;
  }, [visibleColumns]);

  const handleDragStart = (event: DragStartEvent) => {
    const draggedId = String(event.active.id);
    const project = projects.find((p) => p.id === draggedId);
    if (!project) {
      return;
    }
    const sourceColumnId =
      (event.active.data.current?.columnId as string | undefined) ??
      visibleItemToColumnMap.get(draggedId) ??
      '';
    const variant: 'plan' | 'active' = sourceColumnId.startsWith(ACTIVE_STATUS_PREFIX)
      ? 'active'
      : 'plan';
    setActiveDrag({ project, variant });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveDrag(null);
    if (!over) {
      return;
    }

    const draggedId = String(active.id);
    const project = projects.find((p) => p.id === draggedId);
    if (!project) {
      return;
    }

    const sourceColumnId =
      (active.data.current?.columnId as string | undefined) ??
      visibleItemToColumnMap.get(draggedId);

    const overId = String(over.id);
    const isDirectColumn = visibleColumns.some((col) => col.id === overId);
    const targetColumnId = isDirectColumn
      ? overId
      : ((over.data.current?.columnId as string | undefined) ?? visibleItemToColumnMap.get(overId));

    if (!targetColumnId || targetColumnId === sourceColumnId) {
      return;
    }

    if (targetColumnId.startsWith(PLAN_TAG_PREFIX)) {
      const rawTag = targetColumnId.slice(PLAN_TAG_PREFIX.length);
      const nextTag = rawTag === UNTAGGED_COLUMN ? null : rawTag;
      if (project.status !== 'Planning') {
        void updateProject(project.id, { status: 'Planning', tags: nextTag });
      } else {
        void updateProject(project.id, { tags: nextTag });
      }
      return;
    }

    if (targetColumnId.startsWith(PLAN_ARCHIVE_PREFIX)) {
      const rawTag = targetColumnId.slice(PLAN_ARCHIVE_PREFIX.length);
      const nextTag = rawTag === UNTAGGED_COLUMN ? null : rawTag;
      if (project.status !== 'Archived') {
        void updateProject(project.id, { status: 'Archived', tags: nextTag });
      } else {
        void updateProject(project.id, { tags: nextTag });
      }
      return;
    }

    if (targetColumnId.startsWith(ACTIVE_STATUS_PREFIX)) {
      const nextStatus = targetColumnId.slice(ACTIVE_STATUS_PREFIX.length) as ProjectStatus;
      void updateProject(project.id, { status: nextStatus });
    }
  };

  const handlePlanNewClick = async () => {
    const defaultStatus: ProjectStatus = planTab === 'archive' ? 'Archived' : 'Planning';
    const created = await createProject({
      title: 'Untitled Project',
      status: defaultStatus,
    });
    openProjectPage(created.id);
  };

  const handleActiveNewClick = async () => {
    const created = await createProject({
      title: 'Untitled Project',
      status: 'In Progress',
    });
    openProjectPage(created.id);
  };

  const renderPlanCard = (project: ProjectWithStats) => (
    <div
      onClick={() => openProjectPage(project.id)}
      className="group cursor-pointer rounded-[6px] border border-[#323232] bg-[#252525] p-3 transition-colors duration-120 hover:bg-[#2c2c2c]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e07c45]" aria-hidden="true" />
          <span className="text-[13px] leading-[18px] font-medium text-[#e8e8e8]">
            {project.title}
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openDrawer('project', project.id);
          }}
          title="Open in Side Peek"
          className="shrink-0 rounded-[4px] p-1 text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-white/[0.08] hover:text-[#e8e8e8] group-hover:opacity-100"
          aria-label={`Side peek ${project.title}`}
        >
          <PanelRightOpen className="h-3.5 w-3.5" />
        </button>
      </div>

      {project.total_tasks > 0 && (
        <div className="mt-2.5">
          <CompletionBar
            completion={project.completion}
            completedCount={project.completed_tasks}
            totalCount={project.total_tasks}
          />
        </div>
      )}
    </div>
  );

  const renderActiveCard = (project: ProjectWithStats) => (
    <div
      onClick={() => openProjectPage(project.id)}
      className="group cursor-pointer rounded-[6px] border border-[#323232] bg-[#252525] p-3 transition-colors duration-120 hover:bg-[#2c2c2c]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-2">
          <Target className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e07c45]" aria-hidden="true" />
          <span className="text-[13px] leading-[18px] font-medium text-[#e8e8e8]">
            {project.title}
          </span>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            openDrawer('project', project.id);
          }}
          title="Open in Side Peek"
          className="shrink-0 rounded-[4px] p-1 text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-white/[0.08] hover:text-[#e8e8e8] group-hover:opacity-100"
          aria-label={`Side peek ${project.title}`}
        >
          <PanelRightOpen className="h-3.5 w-3.5" />
        </button>
      </div>

      {project.priority && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <PriorityBadge value={project.priority} />
        </div>
      )}

      <div className="mt-2.5">
        <CompletionBar
          completion={project.completion}
          completedCount={project.completed_tasks}
          totalCount={project.total_tasks}
        />
      </div>
    </div>
  );

  const renderQuickComposer = ({
    columnId,
    onClose,
  }: {
    columnId: string;
    onClose: () => void;
  }) => (
    <ProjectInlineComposer
      columnId={columnId}
      onClose={onClose}
      onCreate={async (input) => {
        await createProject(input);
      }}
    />
  );

  const renderGroupedTable = (statusesToShow: readonly ProjectStatus[]) => (
    <div className="space-y-6 pt-2">
      {statusesToShow.map((status) => {
        const groupProjects = projects
          .filter((p) => p.status === status)
          .sort(sortByPriorityDesc);
        const draft = groupNewTitles[status] ?? '';

        return (
          <div key={status} className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <StatusBadge value={status} />
              <span className="text-[11px] font-medium tabular-nums text-[#9b9b9b]">
                {groupProjects.length}
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-y border-[#2f2f2f] text-[#9b9b9b]">
                  <tr>
                    <th className="px-2 py-2 text-[11px] font-medium">Project Name</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Status</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Priority</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Tags</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Start</th>
                    <th className="px-2 py-2 text-[11px] font-medium">End</th>
                    <th className="px-2 py-2 text-[11px] font-medium">Completion</th>
                    <th className="w-9 px-2 py-2" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#2f2f2f]/70">
                  {groupProjects.map((project) => (
                    <tr
                      key={project.id}
                      onClick={() => openProjectPage(project.id)}
                      className="sb-row-vis group cursor-pointer transition-colors duration-120 hover:bg-white/[0.04]"
                    >
                      <td className="px-2 py-2 text-[13px] font-medium text-[#e8e8e8]">
                        <div className="flex items-center gap-2">
                          <Target className="h-3.5 w-3.5 shrink-0 text-[#e07c45]" aria-hidden="true" />
                          <span className="truncate">{project.title}</span>
                        </div>
                      </td>
                      <td className="px-2 py-1.5">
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
                      <td className="px-2 py-1.5">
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
                      <td className="px-2 py-1.5">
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
                      <td className="px-2 py-1.5">
                        <InlineDatePicker
                          value={project.start_date}
                          onChange={(next) =>
                            void updateProject(project.id, { start_date: next })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <InlineDatePicker
                          value={project.end_date}
                          onChange={(next) =>
                            void updateProject(project.id, { end_date: next })
                          }
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <CompletionBar
                          completion={project.completion}
                          completedCount={project.completed_tasks}
                          totalCount={project.total_tasks}
                        />
                      </td>
                      <td className="px-2 py-1.5 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openDrawer('project', project.id);
                          }}
                          title="Open in Side Peek"
                          className="rounded-[4px] p-1 text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-white/[0.08] hover:text-[#e8e8e8] group-hover:opacity-100"
                          aria-label={`Side peek ${project.title}`}
                        >
                          <PanelRightOpen className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {groupProjects.length === 0 && (
                    <tr>
                      <td colSpan={8} className="px-2 py-4 text-[12px] text-[#6b6b6b]">
                        No {status} projects.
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
                placeholder={`New ${status} project...`}
                className="flex-1 bg-transparent text-[12px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
              />
              {draft.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    const title = draft.trim();
                    setGroupNewTitles((prev) => ({ ...prev, [status]: '' }));
                    void createProject({ title, status });
                  }}
                  className="rounded-[4px] bg-[#2383e2] px-2 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-[#1b74ce]"
                >
                  Add
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );

  return (
    <div className="min-h-full bg-[#191919]">
      <NotionPageCover pageKey="projects" />

      <div className="mx-auto max-w-[1360px] px-6 pb-16 lg:px-14">
        <NotionPageHeader
          hasCover={Boolean(covers.projects)}
          icon={<Target className="h-5 w-5 text-[#e07c45]" aria-hidden="true" />}
          title="Projects"
          className="mb-6"
        />

        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={() => setActiveDrag(null)}
        >
          {/* Section 1: Plan */}
          <section aria-label="Plan">
            <NotionSectionBar title="Plan" />
            <NotionViewToolbar
              tabs={PLAN_TABS}
              activeTab={planTab}
              onTabChange={setPlanTab}
              onNewClick={() => void handlePlanNewClick()}
              className="mb-3"
            />

            {planTab === 'board' ? (
              <KanbanBoard
                externalDndContext
                columns={planBoardColumns}
                renderQuickComposer={renderQuickComposer}
                quickCreateLabel="New project"
                renderCard={renderPlanCard}
              />
            ) : (
              <KanbanBoard
                externalDndContext
                columns={planArchiveColumns}
                renderQuickComposer={renderQuickComposer}
                quickCreateLabel="New project"
                renderCard={renderPlanCard}
              />
            )}
          </section>

          {/* Section 2: Active */}
          <section aria-label="Active" className="mt-10">
            <NotionSectionBar title="Active" />
            <NotionViewToolbar
              tabs={ACTIVE_TABS}
              activeTab={activeTab}
              onTabChange={setActiveTab}
              onNewClick={() => void handleActiveNewClick()}
              className="mb-3"
            />

            {activeTab === 'board' && (
              <KanbanBoard
                externalDndContext
                columns={activeBoardColumns}
                renderQuickComposer={renderQuickComposer}
                quickCreateLabel="New project"
                renderCard={renderActiveCard}
              />
            )}

            {activeTab === 'active' && renderGroupedTable(['Planning', 'In Progress'])}

            {activeTab === 'all' && renderGroupedTable(PROJECT_STATUSES)}
          </section>

          <DragOverlay>
            {activeDrag ? (
              <div className="w-[260px] rounded-[6px] opacity-95 shadow-xl">
                {activeDrag.variant === 'plan'
                  ? renderPlanCard(activeDrag.project)
                  : renderActiveCard(activeDrag.project)}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  );
}

export default ProjectsPage;
