import { useState } from 'react';
import {
  CheckSquare,
  FileText,
  FolderKanban,
  LayoutDashboard,
  Plus,
  Search,
  Settings,
  Timer,
  Trash2,
} from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { NavSection } from './contracts';

interface SidebarProps {
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({ onOpenSearch, onOpenSettings }: SidebarProps) {
  const {
    route,
    navigate,
    openDrawer,
    projects,
    tasks,
    notes,
    sprints,
    trash,
    createProject,
    createTask,
    createNote,
    createSprint,
  } = useVault();

  const [creating, setCreating] = useState<string | null>(null);

  const activeSection: NavSection = route.page;

  const handleQuickCreate = async (kind: 'project' | 'task' | 'note' | 'sprint') => {
    if (creating) {
      return;
    }
    setCreating(kind);
    try {
      if (kind === 'project') {
        const created = await createProject({ title: 'Untitled Project', status: 'Planning' });
        navigate({ page: 'projects', projectId: created.id });
      } else if (kind === 'task') {
        const created = await createTask({ title: 'Untitled Task', judul: 'To-do' });
        openDrawer('task', created.id);
      } else if (kind === 'note') {
        const created = await createNote({ title: 'Untitled Note', tags: ['note'] });
        openDrawer('note', created.id);
      } else if (kind === 'sprint') {
        const created = await createSprint({ title: 'New Sprint', sprint_status: 'Future' });
        openDrawer('sprint', created.id);
      }
    } finally {
      setCreating(null);
    }
  };

  const navItems: Array<{
    id: NavSection;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
    quickKind?: 'project' | 'task' | 'note' | 'sprint';
  }> = [
    { id: 'dashboard', label: 'Second Brain', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderKanban, count: projects.length, quickKind: 'project' },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: tasks.length, quickKind: 'task' },
    { id: 'notes', label: 'Notes', icon: FileText, count: notes.length, quickKind: 'note' },
    { id: 'sprints', label: 'Sprints', icon: Timer, count: sprints.length, quickKind: 'sprint' },
    { id: 'trash', label: 'Trash', icon: Trash2, count: trash.length },
  ];

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-[#2b2b2b] bg-[#202020] select-none">
      <div className="flex items-center justify-between px-3.5 py-3 border-b border-[#2a2a2a]">
        <button
          type="button"
          onClick={() => navigate({ page: 'dashboard' })}
          className="flex items-center gap-2 text-left"
        >
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-blue-500/80 to-emerald-500/80 text-xs font-bold text-white">
            SB
          </span>
          <span className="text-sm font-semibold tracking-tight text-[#efefef]">
            Second Brain
          </span>
        </button>
      </div>

      <div className="p-2.5">
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex w-full items-center justify-between rounded-lg border border-[#303030] bg-[#191919] px-2.5 py-1.5 text-xs text-[#9b9b9b] transition hover:border-[#3e3e3e] hover:text-[#e6e6e6]"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5" />
            Search
          </span>
          <kbd className="rounded bg-[#262626] px-1.5 py-0.5 font-mono text-[10px] text-[#888888]">
            Ctrl+K
          </kbd>
        </button>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <div
              key={item.id}
              className={`group flex items-center justify-between rounded-lg px-2 py-1.5 text-sm transition ${
                active
                  ? 'bg-[#2f2f2f] text-white font-medium'
                  : 'text-[#b5b5b5] hover:bg-[#282828] hover:text-[#ececec]'
              }`}
            >
              <button
                type="button"
                onClick={() => navigate({ page: item.id })}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-blue-400' : 'text-[#8c8c8c]'}`} />
                <span className="truncate">{item.label}</span>
              </button>

              <div className="flex items-center gap-1">
                {item.count !== undefined && (
                  <span className="rounded px-1.5 py-0.5 text-[11px] tabular-nums text-[#7e7e7e]">
                    {item.count}
                  </span>
                )}
                {item.quickKind && (
                  <button
                    type="button"
                    disabled={creating === item.quickKind}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleQuickCreate(item.quickKind!);
                    }}
                    title={`Quick create ${item.quickKind}`}
                    className="rounded p-0.5 text-[#7f7f7f] opacity-0 transition hover:bg-[#3a3a3a] hover:text-white group-hover:opacity-100"
                    aria-label={`Quick create ${item.quickKind}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        <div className="mt-4 border-t border-[#2a2a2a] pt-3 px-1">
          <div className="mb-1.5 px-1 text-[11px] font-medium uppercase tracking-wider text-[#727272]">
            Quick Create
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => void handleQuickCreate('task')}
              className="flex items-center gap-1 rounded-md border border-[#2f2f2f] bg-[#252525] px-2 py-1.5 text-xs text-[#cfcfcf] hover:bg-[#2f2f2f]"
            >
              <Plus className="h-3 w-3 text-blue-400" />
              Task
            </button>
            <button
              type="button"
              onClick={() => void handleQuickCreate('project')}
              className="flex items-center gap-1 rounded-md border border-[#2f2f2f] bg-[#252525] px-2 py-1.5 text-xs text-[#cfcfcf] hover:bg-[#2f2f2f]"
            >
              <Plus className="h-3 w-3 text-emerald-400" />
              Project
            </button>
            <button
              type="button"
              onClick={() => void handleQuickCreate('note')}
              className="flex items-center gap-1 rounded-md border border-[#2f2f2f] bg-[#252525] px-2 py-1.5 text-xs text-[#cfcfcf] hover:bg-[#2f2f2f]"
            >
              <Plus className="h-3 w-3 text-amber-400" />
              Note
            </button>
            <button
              type="button"
              onClick={() => void handleQuickCreate('sprint')}
              className="flex items-center gap-1 rounded-md border border-[#2f2f2f] bg-[#252525] px-2 py-1.5 text-xs text-[#cfcfcf] hover:bg-[#2f2f2f]"
            >
              <Plus className="h-3 w-3 text-violet-400" />
              Sprint
            </button>
          </div>
        </div>
      </nav>

      <div className="border-t border-[#2a2a2a] p-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#a8a8a8] transition hover:bg-[#2a2a2a] hover:text-white"
        >
          <Settings className="h-4 w-4 text-[#8a8a8a]" />
          Settings & Backup
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;
