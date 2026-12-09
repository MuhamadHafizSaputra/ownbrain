import { BookOpen, Search, Settings } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import type { NavSection } from './contracts';

export interface TopNavPillProps {
  onOpenSearch: () => void;
  onOpenSettings: () => void;
}

const NAV_ITEMS: ReadonlyArray<{
  key: Exclude<NavSection, 'dashboard'>;
  label: string;
}> = [
  { key: 'projects', label: 'Projects' },
  { key: 'tasks', label: 'Tasks' },
  { key: 'notes', label: 'Notes' },
  { key: 'sprints', label: 'Sprints' },
  { key: 'trash', label: 'Trash' },
];

export function TopNavPill({ onOpenSearch, onOpenSettings }: TopNavPillProps) {
  const { route, navigate, openNewTab, projects, tasks, notes, sprints, trash } = useVault();

  const counts: Record<Exclude<NavSection, 'dashboard'>, number> = {
    projects: projects.length,
    tasks: tasks.length,
    notes: notes.length,
    sprints: sprints.length,
    trash: trash.length,
  };

  return (
    <header className="relative z-20 flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 rounded-full border border-white/25 bg-white/15 px-5 py-2 shadow-[0_8px_32px_rgba(0,0,0,0.08)] backdrop-blur-xl">
      <button
        type="button"
        onClick={(e) => {
          if (e.ctrlKey || e.metaKey) {
            openNewTab({ page: 'dashboard' });
          } else {
            navigate({ page: 'dashboard' });
          }
        }}
        onAuxClick={(e) => {
          if (e.button === 1) openNewTab({ page: 'dashboard' });
        }}
        aria-current={route.page === 'dashboard' ? 'page' : undefined}
        className="inline-flex items-center gap-2 rounded-full px-1.5 py-0.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.16)] transition-colors duration-state-change ease-state-change hover:text-white/85"
      >
        <BookOpen className="h-[18px] w-[18px] text-white" aria-hidden="true" />
        <span className="font-title text-title-md text-white">Second Brain</span>
      </button>

      <nav aria-label="Primary" className="flex flex-wrap items-center gap-1">
        {NAV_ITEMS.map((item) => {
          const active = route.page === item.key;
          const count = counts[item.key];
          return (
            <button
              key={item.key}
              type="button"
              onClick={(e) => {
                if (e.ctrlKey || e.metaKey) {
                  openNewTab({ page: item.key });
                } else {
                  navigate({ page: item.key });
                }
              }}
              onAuxClick={(e) => {
                if (e.button === 1) openNewTab({ page: item.key });
              }}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-body text-label-lg drop-shadow-[0_1px_2px_rgba(0,0,0,0.14)] transition-colors duration-state-change ease-state-change ${
                active
                  ? 'bg-white/25 text-white shadow-sm'
                  : 'text-white/90 hover:bg-white/15 hover:text-white'
              }`}
            >
              <span>{item.label}</span>
              {count > 0 && (
                <span className="text-[11px] tabular-nums text-white/75">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenSettings}
          aria-label="Settings and Backup"
          title="Settings & Backup"
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/90 drop-shadow-[0_1px_2px_rgba(0,0,0,0.14)] transition-colors duration-state-change ease-state-change hover:bg-white/15 hover:text-white"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search vault"
          className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 font-body text-label-lg text-neutral-900 shadow-sm transition-colors duration-state-change ease-state-change hover:bg-white/90"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Ctrl+K</span>
        </button>
      </div>
    </header>
  );
}

export default TopNavPill;
