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
import { useNavigation, useVaultActions, useVaultData } from '../context/VaultContext';
import { OwnBrainIcon } from './OwnBrainLogo';
import type { NavSection } from './contracts';

interface SidebarProps {
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({ onOpenSearch, onOpenSettings }: SidebarProps) {
  const { route, navigate, openDrawer } = useNavigation();
  const { projects, tasks, notes, sprints, trash } = useVaultData();
  const { createProject, createTask, createNote, createSprint } = useVaultActions();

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
    { id: 'dashboard', label: 'OwnBrain', icon: LayoutDashboard },
    { id: 'projects', label: 'Projects', icon: FolderKanban, count: projects.length, quickKind: 'project' },
    { id: 'tasks', label: 'Tasks', icon: CheckSquare, count: tasks.length, quickKind: 'task' },
    { id: 'notes', label: 'Notes', icon: FileText, count: notes.length, quickKind: 'note' },
    { id: 'sprints', label: 'Sprints', icon: Timer, count: sprints.length, quickKind: 'sprint' },
    { id: 'trash', label: 'Trash', icon: Trash2, count: trash.length },
  ];

  return (
    <aside
      aria-label="Workspace sidebar"
      className="flex h-full w-[232px] shrink-0 flex-col border-r border-[#2f2f2f] bg-[#202020] select-none"
    >
      <div className="flex items-center px-3 py-2.5">
        <button
          type="button"
          onClick={() => navigate({ page: 'dashboard' })}
          className="flex w-full items-center gap-2 rounded-[4px] px-2 py-1 text-left transition-colors duration-120 ease-out hover:bg-white/[0.04]"
        >
          <OwnBrainIcon className="h-5 w-5" />
          <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-[#e8e8e8]">
            OwnBrain
          </span>
        </button>
      </div>

      <div className="px-2.5 pb-2">
        <button
          type="button"
          onClick={onOpenSearch}
          className="flex w-full items-center justify-between rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1.5 text-[12px] text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
        >
          <span className="inline-flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-[#9b9b9b]" />
            Search
          </span>
          <span className="text-[11px] tabular-nums text-[#6b6b6b]">
            Ctrl+K
          </span>
        </button>
      </div>

      <nav aria-label="Primary" className="flex-1 space-y-0.5 overflow-y-auto px-2 py-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <div
              key={item.id}
              className={`group flex items-center justify-between rounded-[4px] px-2 py-1.5 text-[13px] transition-colors duration-120 ease-out ${
                active
                  ? 'bg-white/[0.08] font-medium text-[#e8e8e8]'
                  : 'text-[#9b9b9b] hover:bg-white/[0.04] hover:text-[#e8e8e8]'
              }`}
            >
              <button
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigate({ page: item.id })}
                className="flex min-w-0 flex-1 items-center gap-2 text-left"
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    active ? 'text-[#e8e8e8]' : 'text-[#9b9b9b]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>

              <div className="flex items-center gap-1">
                {item.count !== undefined && (
                  <span className="px-1 text-[11px] tabular-nums text-[#6b6b6b]">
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
                    className="rounded-[4px] p-0.5 text-[#9b9b9b] opacity-0 transition-opacity duration-120 ease-out hover:bg-white/[0.08] hover:text-[#e8e8e8] group-hover:opacity-100"
                    aria-label={`Quick create ${item.quickKind}`}
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-[#2f2f2f] p-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-[13px] font-medium text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-white/[0.04] hover:text-[#e8e8e8]"
        >
          <Settings className="h-4 w-4 text-[#9b9b9b]" />
          Settings &amp; Backup
        </button>
      </div>
    </aside>
  );
}

export default Sidebar;
