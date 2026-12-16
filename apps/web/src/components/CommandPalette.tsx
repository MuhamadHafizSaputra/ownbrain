import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Plus,
  Search,
  Timer,
  Trash2,
  X,
} from 'lucide-react';
import type { EntityType, SearchResult } from '@second-brain/core';
import { api } from '../lib/api';
import { useNavigationActions, useVaultActions } from '../context/VaultContext';
import type { CommandPaletteProps } from './contracts';

interface PaletteAction {
  id: string;
  label: string;
  sublabel?: string;
  icon: typeof Search;
  onSelect: () => void | Promise<void>;
}

function entityIcon(type: EntityType) {
  switch (type) {
    case 'project':
      return FolderKanban;
    case 'task':
      return CheckSquare;
    case 'note':
      return FileText;
    case 'sprint':
      return Timer;
  }
}

export function CommandPalette({ open, onClose }: CommandPaletteProps) {
  const { navigate, openDrawer } = useNavigationActions();
  const { createProject, createTask, createNote, createSprint } = useVaultActions();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) {
      setQuery('');
      setResults([]);
      setActiveIndex(0);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const hits = await api.searchVault(trimmed, 20);
        if (!cancelled) {
          setResults(hits);
          setActiveIndex(0);
        }
      } catch {
        if (!cancelled) {
          setResults([]);
        }
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, query]);

  const actions = useMemo<PaletteAction[]>(() => {
    const trimmed = query.trim();
    const list: PaletteAction[] = [];

    for (const hit of results) {
      list.push({
        id: `hit_${hit.type}_${hit.id}`,
        label: hit.title,
        sublabel: `${hit.type.toUpperCase()}${hit.status_label ? ` • ${hit.status_label}` : ''}${hit.snippet ? ` — ${hit.snippet}` : ''}`,
        icon: entityIcon(hit.type),
        onSelect: () => {
          onClose();
          if (hit.type === 'project') {
            navigate({ page: 'projects', projectId: hit.id });
          } else {
            openDrawer(hit.type, hit.id);
          }
        },
      });
    }

    const createTitle = trimmed || 'Untitled';
    list.push(
      {
        id: 'create_task',
        label: trimmed ? `New Task: "${trimmed}"` : 'New Task',
        sublabel: 'Create task and open editor',
        icon: Plus,
        onSelect: async () => {
          onClose();
          const created = await createTask({ title: createTitle });
          openDrawer('task', created.id);
        },
      },
      {
        id: 'create_project',
        label: trimmed ? `New Project: "${trimmed}"` : 'New Project',
        sublabel: 'Create project and open full page',
        icon: Plus,
        onSelect: async () => {
          onClose();
          const created = await createProject({ title: createTitle });
          navigate({ page: 'projects', projectId: created.id });
        },
      },
      {
        id: 'create_note',
        label: trimmed ? `New Note: "${trimmed}"` : 'New Note',
        sublabel: 'Create note and open editor',
        icon: Plus,
        onSelect: async () => {
          onClose();
          const created = await createNote({ title: createTitle });
          openDrawer('note', created.id);
        },
      },
      {
        id: 'create_sprint',
        label: trimmed ? `New Sprint: "${trimmed}"` : 'New Sprint',
        sublabel: 'Create sprint and open detail',
        icon: Plus,
        onSelect: async () => {
          onClose();
          const created = await createSprint({ title: createTitle });
          openDrawer('sprint', created.id);
        },
      },
    );

    if (!trimmed) {
      list.push(
        {
          id: 'nav_dashboard',
          label: 'Go to OwnBrain',
          sublabel: 'Root dashboard',
          icon: LayoutDashboard,
          onSelect: () => {
            onClose();
            navigate({ page: 'dashboard' });
          },
        },
        {
          id: 'nav_projects',
          label: 'Go to Projects',
          sublabel: 'Plan and Active boards',
          icon: FolderKanban,
          onSelect: () => {
            onClose();
            navigate({ page: 'projects' });
          },
        },
        {
          id: 'nav_tasks',
          label: 'Go to Tasks & Calendar',
          sublabel: 'Calendar, By project, Completed, All',
          icon: CheckSquare,
          onSelect: () => {
            onClose();
            navigate({ page: 'tasks' });
          },
        },
        {
          id: 'nav_notes',
          label: 'Go to Notes',
          sublabel: 'Recently edited and knowledge base',
          icon: FileText,
          onSelect: () => {
            onClose();
            navigate({ page: 'notes' });
          },
        },
        {
          id: 'nav_sprints',
          label: 'Go to Sprints',
          sublabel: 'Sprint Planning, All, Current Sprint, Backlog',
          icon: Timer,
          onSelect: () => {
            onClose();
            navigate({ page: 'sprints' });
          },
        },
        {
          id: 'nav_trash',
          label: 'Go to Trash',
          sublabel: 'Soft-deleted items',
          icon: Trash2,
          onSelect: () => {
            onClose();
            navigate({ page: 'trash' });
          },
        },
      );
    }

    return list;
  }, [
    query,
    results,
    onClose,
    navigate,
    openDrawer,
    createTask,
    createProject,
    createNote,
    createSprint,
  ]);

  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const actionsRef = useRef(actions);
  actionsRef.current = actions;
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  const handleKeyCommand = useCallback(
    (e: { key: string; preventDefault: () => void; stopPropagation?: () => void }) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation?.();
        onCloseRef.current();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation?.();
        const len = actionsRef.current.length;
        setActiveIndex((prev) => (len > 0 ? (prev + 1) % len : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation?.();
        const len = actionsRef.current.length;
        setActiveIndex((prev) => (len > 0 ? (prev - 1 + len) % len : 0));
      } else if (e.key === 'Enter') {
        const chosen = actionsRef.current[activeIndexRef.current];
        if (chosen) {
          e.preventDefault();
          e.stopPropagation?.();
          void chosen.onSelect();
        }
      }
    },
    [],
  );

  useLayoutEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented) {
        return;
      }
      handleKeyCommand(e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleKeyCommand]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/60 px-4 pt-[12vh]"
      onClick={onClose}
      onKeyDown={handleKeyCommand}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search vault"
        className="w-full max-w-xl overflow-hidden rounded-[8px] border border-[#333333] bg-[#202020] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyCommand}
      >
        <div className="flex items-center gap-2.5 border-b border-[#2f2f2f] px-4 py-3">
          <Search className="h-4 w-4 text-[#9b9b9b]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyCommand}
            placeholder="Search projects, tasks, notes, sprints, or create new..."
            className="w-full bg-transparent font-mono text-[13.5px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
          />
          {searching && <span className="text-[11px] text-[#9b9b9b]">Searching...</span>}
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
            aria-label="Close search"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[56vh] overflow-y-auto p-1.5">
          {actions.map((item, idx) => {
            const Icon = item.icon;
            const active = idx === activeIndex;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => void item.onSelect()}
                className={`flex w-full items-center gap-3 rounded-[4px] px-3 py-2 text-left transition-colors duration-120 ${
                  active
                    ? 'bg-[#2c2c2c] text-[#e8e8e8]'
                    : 'text-[#e8e8e8]/85 hover:bg-[#262626]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 text-[#9b9b9b]" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium">{item.label}</div>
                  {item.sublabel && (
                    <div className="truncate text-[11.5px] text-[#9b9b9b]">
                      {item.sublabel}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-[#2f2f2f] bg-[#191919] px-4 py-2 text-[11px] text-[#6b6b6b]">
          <span>Up/Down to navigate, Enter to open, Esc to close</span>
          <span>Live SQLite search</span>
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
