import { useEffect, useMemo, useState } from 'react';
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
import { useVault } from '../context/VaultContext';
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
  const {
    navigate,
    openDrawer,
    createProject,
    createTask,
    createNote,
    createSprint,
  } = useVault();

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
          label: 'Go to Second Brain',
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
          sublabel: 'Calendar, By project, Today, All',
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
          sublabel: 'Current sprint, All, Backlog',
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

  useEffect(() => {
    if (!open) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => (actions.length > 0 ? (prev + 1) % actions.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) =>
          actions.length > 0 ? (prev - 1 + actions.length) % actions.length : 0,
        );
      } else if (e.key === 'Enter') {
        const chosen = actions[activeIndex];
        if (chosen) {
          e.preventDefault();
          void chosen.onSelect();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, actions, activeIndex, onClose]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center bg-black/40 px-4 pt-[12vh]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-white/[0.08] bg-[#202020] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-white/[0.07] px-3.5 py-2.5">
          <Search className="h-4 w-4 text-[#8f8f8f]" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, tasks, notes, sprints, or create new..."
            className="w-full bg-transparent text-sm text-[#ececec] placeholder-[#6f6f6f] focus:outline-none"
          />
          {searching && <span className="text-[12px] text-[#8f8f8f]">Searching...</span>}
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1 text-[#8f8f8f] transition-colors duration-150 hover:bg-[#2b2b2b] hover:text-[#ececec]"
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
                className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors duration-150 ${
                  active ? 'bg-white/[0.08] text-[#ececec]' : 'text-[#c8c8c8] hover:bg-white/[0.04]'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 text-[#8f8f8f]" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium">{item.label}</div>
                  {item.sublabel && (
                    <div className="truncate text-[12px] text-[#8f8f8f]">{item.sublabel}</div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.07] bg-[#191919] px-3.5 py-2 text-[12px] text-[#7a7a7a]">
          <span>Up/Down to navigate, Enter to open, Esc to close</span>
          <span>Live SQLite search</span>
        </div>
      </div>
    </div>
  );
}

export default CommandPalette;
