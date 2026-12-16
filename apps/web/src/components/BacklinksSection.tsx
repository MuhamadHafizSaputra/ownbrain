import { useEffect, useState, type MouseEvent } from 'react';
import {
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FileText,
  FolderKanban,
  Zap,
} from 'lucide-react';
import type { BacklinkItem, EntityType } from '@second-brain/core';
import { api } from '../lib/api';
import { useNavigationActions, useVaultData } from '../context/VaultContext';
import type { RouteState } from './contracts';

export interface BacklinksSectionProps {
  type: EntityType;
  id: string;
}

const ENTITY_META: Record<EntityType, { label: string; Icon: typeof FolderKanban }> = {
  project: { label: 'Project', Icon: FolderKanban },
  task: { label: 'Task', Icon: CheckSquare },
  note: { label: 'Note', Icon: FileText },
  sprint: { label: 'Sprint', Icon: Zap },
};

function getEntityRoute(type: EntityType, id: string): RouteState {
  switch (type) {
    case 'project':
      return { page: 'projects', projectId: id };
    case 'task':
      return { page: 'tasks', taskId: id };
    case 'note':
      return { page: 'notes', noteId: id };
    case 'sprint':
      return { page: 'sprints', sprintId: id };
  }
}

export function BacklinksSection({ type, id }: BacklinksSectionProps) {
  const { lastEvent } = useVaultData();
  const { navigate, openDrawer, openNewTab, closeDrawer } = useNavigationActions();
  const [state, setState] = useState<{ key: string; items: BacklinkItem[] }>({
    key: `${type}:${id}`,
    items: [],
  });
  const [expanded, setExpanded] = useState(true);

  const currentKey = `${type}:${id}`;
  const eventTimestamp = lastEvent?.timestamp;

  useEffect(() => {
    if (!id) {
      return;
    }
    let cancelled = false;
    const key = `${type}:${id}`;

    void api
      .getBacklinks(type, id)
      .then((items) => {
        if (!cancelled) {
          setState({ key, items });
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState({ key, items: [] });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [type, id, eventTimestamp]);

  const backlinks = state.key === currentKey ? state.items : [];

  if (!id || backlinks.length === 0) {
    return null;
  }

  const handleRowClick = (event: MouseEvent<HTMLButtonElement>, item: BacklinkItem) => {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      openNewTab(getEntityRoute(item.source_type, item.source_id));
      return;
    }
    if (item.source_type === 'project') {
      closeDrawer();
      navigate({ page: 'projects', projectId: item.source_id });
      return;
    }
    openDrawer(item.source_type, item.source_id);
  };

  return (
    <section
      data-testid="backlinks-section"
      className="flex flex-col gap-3 border-t border-light-surface/15 pt-4"
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        aria-expanded={expanded}
        className="flex w-fit items-center gap-2 rounded-md px-1 py-0.5 text-left transition-colors duration-state-change hover:bg-light-surface/10"
      >
        {expanded ? (
          <ChevronDown className="h-4 w-4 text-light-surface/70" aria-hidden="true" />
        ) : (
          <ChevronRight className="h-4 w-4 text-light-surface/70" aria-hidden="true" />
        )}
        <span className="font-title text-title-md text-light-surface">Backlinks</span>
        <span className="font-body text-label-sm tabular-nums text-light-surface/70">
          ({backlinks.length})
        </span>
      </button>

      {expanded && (
        <div className="divide-y divide-light-surface/15 overflow-hidden rounded-lg border border-light-surface/20 bg-dark-surface/35">
          {backlinks.map((item) => {
            const { label, Icon } = ENTITY_META[item.source_type];
            return (
              <button
                key={`${item.source_type}:${item.source_id}`}
                type="button"
                data-backlink-type={item.source_type}
                data-backlink-id={item.source_id}
                onClick={(e) => handleRowClick(e, item)}
                className="sb-row-vis flex w-full flex-col gap-1 px-3.5 py-2.5 text-left transition-colors duration-state-change hover:bg-light-surface/10"
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon className="h-3.5 w-3.5 shrink-0 text-light-surface/75" aria-hidden="true" />
                    <span className="truncate font-body text-body-md font-medium text-light-surface">
                      {item.source_title}
                    </span>
                  </div>
                  <span className="shrink-0 rounded-full border border-light-surface/15 bg-dark-surface/50 px-2 py-0.5 font-body text-label-sm text-light-surface/75">
                    {label}
                  </span>
                </div>
                {item.snippet && (
                  <p className="line-clamp-2 pl-5 font-body text-label-sm text-light-surface/70">
                    {item.snippet}
                  </p>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default BacklinksSection;
