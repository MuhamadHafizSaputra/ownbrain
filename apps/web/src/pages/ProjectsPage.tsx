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

interface ProjectColumnPalette {
  columnBgClass: string;
  columnBorderClass: string;
  badgeClass: string;
  cardClass: string;
  newButtonClass: string;
  headerActionClass: string;
  accentColor?: string;
}

const BLUE_PALETTE: ProjectColumnPalette = {
  columnBgClass: 'bg-[#1a2027]',
  columnBorderClass: 'border-[#212c38]',
  badgeClass: 'bg-[#245585] text-[#d3e8ff]',
  cardClass: 'border-[#283a4f] bg-[#213041] hover:bg-[#27394d]',
  newButtonClass:
    'border border-[#26384b] text-[#4b91d6] hover:bg-[#213041]/80 hover:text-[#7cc4fa]',
  headerActionClass: 'text-[#4b91d6] hover:bg-[#213041] hover:text-[#7cc4fa]',
  accentColor: '#4ea1f3',
};

const GREEN_PALETTE: ProjectColumnPalette = {
  columnBgClass: 'bg-[#19221d]',
  columnBorderClass: 'border-[#223028]',
  badgeClass: 'bg-[#224733] text-[#c2f0d5]',
  cardClass: 'border-[#2c4034] bg-[#23332a] hover:bg-[#293c31]',
  newButtonClass:
    'border border-[#293d31] text-[#55a87a] hover:bg-[#23332a]/80 hover:text-[#7fd3a4]',
  headerActionClass: 'text-[#55a87a] hover:bg-[#23332a] hover:text-[#7fd3a4]',
  accentColor: '#52c488',
};

const BROWN_PALETTE: ProjectColumnPalette = {
  columnBgClass: 'bg-[#241f1c]',
  columnBorderClass: 'border-[#312924]',
  badgeClass: 'bg-[#493223] text-[#f0b78e]',
  cardClass: 'border-[#3d312a] bg-[#2f2621] hover:bg-[#372c26]',
  newButtonClass:
    'border border-[#382d26] text-[#c78d65] hover:bg-[#2f2621]/80 hover:text-[#e8a97e]',
  headerActionClass: 'text-[#c78d65] hover:bg-[#2f2621] hover:text-[#e8a97e]',
};

const PURPLE_PALETTE: ProjectColumnPalette = {
  columnBgClass: 'bg-[#201c27]',
  columnBorderClass: 'border-[#2d2638]',
  badgeClass: 'bg-[#382952] text-[#d9c6ff]',
  cardClass: 'border-[#382e4a] bg-[#2a2338] hover:bg-[#312942]',
  newButtonClass:
    'border border-[#352b46] text-[#a385e0] hover:bg-[#2a2338]/80 hover:text-[#c7b0f7]',
  headerActionClass: 'text-[#a385e0] hover:bg-[#2a2338] hover:text-[#c7b0f7]',
};

const CHARCOAL_PALETTE: ProjectColumnPalette = {
  columnBgClass: 'bg-[#202020]',
  columnBorderClass: 'border-[#2b2b2b]',
  badgeClass: 'bg-[#323232] text-[#d8d8d8]',
  cardClass: 'border-[#323232] bg-[#272727] hover:bg-[#2e2e2e]',
  newButtonClass:
    'border border-[#2e2e2e] text-[#8f8f8f] hover:bg-[#272727] hover:text-[#d4d4d4]',
  headerActionClass: 'text-[#8f8f8f] hover:bg-[#272727] hover:text-[#d4d4d4]',
};

const UNTAGGED_PALETTE: ProjectColumnPalette = {
  columnBgClass: 'bg-[#1e1e1e]',
  columnBorderClass: 'border-[#292929]',
  badgeClass: 'bg-[#2b2b2b] text-[#a8a8a8]',
  cardClass: 'border-[#303030] bg-[#252525] hover:bg-[#2c2c2c]',
  newButtonClass:
    'border border-[#2c2c2c] text-[#8a8a8a] hover:bg-[#252525] hover:text-[#d0d0d0]',
  headerActionClass: 'text-[#8a8a8a] hover:bg-[#252525] hover:text-[#d0d0d0]',
};

const PLAN_TAG_STYLE: Record<string, ProjectColumnPalette> = {
  Work: BLUE_PALETTE,
  Study: PURPLE_PALETTE,
  Personal: GREEN_PALETTE,
  Collegue: BROWN_PALETTE,
  Project: CHARCOAL_PALETTE,
};

const ACTIVE_COLUMN_STYLE: Record<'In Progress' | 'Done', ProjectColumnPalette> = {
  'In Progress': BLUE_PALETTE,
  Done: GREEN_PALETTE,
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
    cardClass?: string;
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
      const preset = PLAN_TAG_STYLE[tagName] ?? CHARCOAL_PALETTE;
      return {
        id: `${prefix}${tagName}`,
        title: tagName,
        columnBgClass: preset.columnBgClass,
        columnBorderClass: preset.columnBorderClass,
        badgeClass: PLAN_TAG_STYLE[tagName]
          ? preset.badgeClass
          : getTagStyle(tagName, tagColorMap.get(tagName)),
        cardClass: preset.cardClass,
        newButtonClass: preset.newButtonClass,
        headerActionClass: preset.headerActionClass,
        compactEmpty: true,
        countLabel: `0/${colItems.length}`,
        items: colItems,
        emptyLabel: `No ${tagName} projects`,
      };
    });

    const untagged = filtered.filter((p) => !p.tags).sort(sortByPriorityDesc);
    cols.push({
      id: `${prefix}${UNTAGGED_COLUMN}`,
      title: 'No Tags',
      columnBgClass: UNTAGGED_PALETTE.columnBgClass,
      columnBorderClass: UNTAGGED_PALETTE.columnBorderClass,
      badgeClass: UNTAGGED_PALETTE.badgeClass,
      cardClass: UNTAGGED_PALETTE.cardClass,
      newButtonClass: UNTAGGED_PALETTE.newButtonClass,
      headerActionClass: UNTAGGED_PALETTE.headerActionClass,
      compactEmpty: true,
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
        cardClass: style.cardClass,
        newButtonClass: style.newButtonClass,
        headerActionClass: style.headerActionClass,
        compactEmpty: true,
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
    const cardClass = visibleColumns.find((col) => col.id === sourceColumnId)?.cardClass;
    setActiveDrag({ project, variant, cardClass });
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

  const renderPlanCard = (
    project: ProjectWithStats,
    column?: KanbanColumnDef<ProjectWithStats>,
    overrideCardClass?: string,
  ) => (
    <div
      onClick={() => openProjectPage(project.id)}
      className={`group cursor-pointer rounded-[8px] border p-3 transition-colors duration-120 ${
        overrideCardClass ??
        column?.cardClass ??
        CHARCOAL_PALETTE.cardClass
      }`}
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

  const renderActiveCard = (
    project: ProjectWithStats,
    column?: KanbanColumnDef<ProjectWithStats>,
    overrideCardClass?: string,
  ) => (
    <div
      onClick={() => openProjectPage(project.id)}
      className={`group cursor-pointer rounded-[8px] border p-3 transition-colors duration-120 ${
        overrideCardClass ??
        column?.cardClass ??
        CHARCOAL_PALETTE.cardClass
      }`}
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

      {(project.priority || project.tags) && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {project.priority && <PriorityBadge value={project.priority} />}
          {project.tags && (
            <span
              className={`inline-flex items-center rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium ${
                PLAN_TAG_STYLE[project.tags]?.badgeClass ??
                getTagStyle(project.tags, tagColorMap.get(project.tags))
              }`}
            >
              {project.tags}
            </span>
          )}
        </div>
      )}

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
              <div className="w-[260px] rounded-[8px] opacity-95 shadow-xl">
                {activeDrag.variant === 'plan'
                  ? renderPlanCard(activeDrag.project, undefined, activeDrag.cardClass)
                  : renderActiveCard(activeDrag.project, undefined, activeDrag.cardClass)}
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      </div>
    </div>
  );
}

export default ProjectsPage;
