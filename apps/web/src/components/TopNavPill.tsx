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
  const { route, navigate, projects, tasks, notes, sprints, trash } = useVault();

  const counts: Record<Exclude<NavSection, 'dashboard'>, number> = {
    projects: projects.length,
    tasks: tasks.length,
    notes: notes.length,
    sprints: sprints.length,
    trash: trash.length,
  };

  return (
    <header className="relative z-20 flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 rounded-full border border-light-surface/30 bg-dark-surface/40 px-5 py-2 shadow-lg backdrop-blur-md">
      <button
        type="button"
        onClick={() => navigate({ page: 'dashboard' })}
        aria-current={route.page === 'dashboard' ? 'page' : undefined}
        className="inline-flex items-center gap-2 rounded-full px-1.5 py-0.5 text-light-surface transition-colors duration-state-change ease-state-change hover:text-dark-secondary"
      >
        <BookOpen className="h-[18px] w-[18px] text-light-surface" aria-hidden="true" />
        <span className="font-title text-title-md text-light-surface">Second Brain</span>
      </button>

      <nav aria-label="Primary" className="flex flex-wrap items-center gap-1">
        {NAV_ITEMS.map((item) => {
          const active = route.page === item.key;
          const count = counts[item.key];
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => navigate({ page: item.key })}
              aria-current={active ? 'page' : undefined}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-body text-label-lg transition-colors duration-state-change ease-state-change ${
                active
                  ? 'bg-light-surface/15 text-light-surface'
                  : 'text-light-surface hover:bg-light-surface/15 hover:text-dark-secondary'
              }`}
            >
              <span>{item.label}</span>
              {count > 0 && (
                <span className="text-[11px] tabular-nums text-light-surface/65">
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
          className="inline-flex h-8 w-8 items-center justify-center rounded-full text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
        >
          <Settings className="h-4 w-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onOpenSearch}
          aria-label="Search vault"
          className="inline-flex items-center gap-1.5 rounded-full bg-light-surface px-4 py-1.5 font-body text-label-lg text-light-on-surface shadow-sm transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
        >
          <Search className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Ctrl+K</span>
        </button>
      </div>
    </header>
  );
}

export default TopNavPill;
