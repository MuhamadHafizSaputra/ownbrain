import type { ReactNode } from 'react';
import {
  BookOpen,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderKanban,
  Plus,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useVault } from '../context/VaultContext';
import type { RouteState } from './contracts';
import { TopNavPill } from './TopNavPill';

export interface GlassShellProps {
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  children: ReactNode;
}

export function GlassShell({ onOpenSearch, onOpenSettings, children }: GlassShellProps) {
  const { effectiveBackdropMode, customBackdropUrl } = useTheme();

  return (
    <div className="relative flex min-h-screen w-full flex-col items-center gap-6 overflow-x-hidden bg-dark-surface px-4 py-5 font-body text-light-surface lg:px-10 lg:py-7">
      {effectiveBackdropMode === 'video' && (
        <video
          autoPlay
          muted
          loop
          playsInline
          poster="/botanical-backdrop.jpg"
          className="pointer-events-none fixed inset-0 h-full w-full object-cover"
          data-testid="backdrop-video"
        >
          <source src="/botanical-backdrop.mp4" type="video/mp4" />
        </video>
      )}

      {effectiveBackdropMode === 'botanical' && (
        <img
          src="/botanical-backdrop.jpg"
          alt=""
          className="pointer-events-none fixed inset-0 h-full w-full object-cover"
          data-testid="backdrop-image"
        />
      )}

      {effectiveBackdropMode === 'custom' && customBackdropUrl && (
        <>
          <img
            src={customBackdropUrl}
            alt=""
            className="pointer-events-none fixed inset-0 h-full w-full object-cover"
            data-testid="backdrop-custom"
          />
          <div className="pointer-events-none fixed inset-0 bg-black/10" />
        </>
      )}

      {(effectiveBackdropMode === 'solid' ||
        (effectiveBackdropMode === 'custom' && !customBackdropUrl)) && (
        <div
          className="pointer-events-none fixed inset-0 bg-dark-surface"
          data-testid="backdrop-solid"
        />
      )}

      <TopNavPill onOpenSearch={onOpenSearch} onOpenSettings={onOpenSettings} />

      {children}
    </div>
  );
}

export interface GlassWindowProps {
  routeLabel: string;
  className?: string;
  contentClassName?: string;
  children: ReactNode;
}

function getTabIcon(route: RouteState) {
  switch (route.page) {
    case 'projects':
      return FolderKanban;
    case 'tasks':
      return CheckSquare;
    case 'notes':
      return FileText;
    case 'sprints':
      return Zap;
    case 'trash':
      return Trash2;
    case 'dashboard':
    default:
      return BookOpen;
  }
}

export function GlassWindow({
  routeLabel,
  className = '',
  contentClassName = 'p-6 lg:p-10',
  children,
}: GlassWindowProps) {
  const {
    route,
    navigate,
    tabs,
    activeTabId,
    canGoBack,
    canGoForward,
    goBack,
    goForward,
    openNewTab,
    selectTab,
    closeTab,
    projects,
    tasks,
    notes,
    sprints,
  } = useVault();

  const resolveTabTitle = (r: RouteState): string => {
    switch (r.page) {
      case 'dashboard':
        return 'Second Brain';
      case 'projects':
        if (r.projectId) {
          return projects.find((p) => p.id === r.projectId)?.title ?? 'Project';
        }
        return 'Projects';
      case 'tasks':
        if (r.taskId) {
          return tasks.find((t) => t.id === r.taskId)?.title ?? 'Task';
        }
        return 'Tasks';
      case 'notes':
        if (r.noteId) {
          return notes.find((n) => n.id === r.noteId)?.title ?? 'Note';
        }
        return 'Notes';
      case 'sprints':
        if (r.sprintId) {
          return sprints.find((s) => s.id === r.sprintId)?.title ?? 'Sprint';
        }
        return 'Sprints';
      case 'trash':
        return 'Trash';
    }
  };

  const breadcrumbs: Array<{ label: string; route?: RouteState }> = (() => {
    if (route.page === 'dashboard') return [];
    const items: Array<{ label: string; route?: RouteState }> = [
      { label: 'Second Brain', route: { page: 'dashboard' } },
    ];
    if (route.page === 'projects') {
      if (route.projectId) {
        items.push({ label: 'Projects', route: { page: 'projects' } });
        items.push({ label: resolveTabTitle(route) });
      } else {
        items.push({ label: 'Projects' });
      }
    } else if (route.page === 'tasks') {
      if (route.taskId) {
        items.push({ label: 'Tasks', route: { page: 'tasks' } });
        items.push({ label: resolveTabTitle(route) });
      } else {
        items.push({ label: 'Tasks' });
      }
    } else if (route.page === 'notes') {
      if (route.noteId) {
        items.push({ label: 'Notes', route: { page: 'notes' } });
        items.push({ label: resolveTabTitle(route) });
      } else {
        items.push({ label: 'Notes' });
      }
    } else if (route.page === 'sprints') {
      if (route.sprintId) {
        items.push({ label: 'Sprints', route: { page: 'sprints' } });
        items.push({ label: resolveTabTitle(route) });
      } else {
        items.push({ label: 'Sprints' });
      }
    } else if (route.page === 'trash') {
      items.push({ label: 'Trash' });
    }
    return items;
  })();

  return (
    <div
      data-route-label={routeLabel}
      className={`relative z-10 flex w-full max-w-7xl flex-1 flex-col overflow-hidden rounded-xl border border-white/25 bg-[#121c12]/30 shadow-[0_24px_64px_rgba(0,0,0,0.22)] backdrop-blur-2xl ${className}`}
    >
      {/* Notion / AppFlowy Style Workspace Tab Bar */}
      <div
        role="tablist"
        aria-label="Workspace tabs"
        className="flex items-center gap-1 border-b border-white/15 bg-white/[0.08] px-2.5 py-1.5"
      >
        <div className="flex shrink-0 items-center gap-0.5 pr-1">
          <button
            type="button"
            onClick={goBack}
            disabled={!canGoBack}
            aria-label="Back"
            title="Back"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-white/80 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={goForward}
            disabled={!canGoForward}
            aria-label="Forward"
            title="Forward"
            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-white/80 transition-colors hover:bg-white/15 hover:text-white disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const Icon = getTabIcon(tab.route);
            const title = resolveTabTitle(tab.route);
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => selectTab(tab.id)}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault();
                    closeTab(tab.id);
                  }
                }}
                className={`group flex max-w-[210px] min-w-[110px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-lg border px-2.5 py-1 transition-colors duration-state-change ${
                  isActive
                    ? 'border-white/25 bg-white/20 text-white shadow-sm'
                    : 'border-transparent bg-transparent text-white/75 hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon className="h-3.5 w-3.5 shrink-0 opacity-85" aria-hidden="true" />
                  <span className="truncate font-body text-label-sm">{title}</span>
                </span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Close ${title} tab`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded transition-opacity hover:bg-white/20 ${
                      isActive ? 'opacity-75 hover:opacity-100' : 'opacity-0 group-hover:opacity-80'
                    }`}
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                )}
              </div>
            );
          })}

          <button
            type="button"
            data-testid="new-tab-btn"
            onClick={() => openNewTab()}
            aria-label="New tab"
            title="New tab"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-white/75 transition-colors hover:bg-white/15 hover:text-white"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Notion-style Breadcrumb Bar on sub-pages */}
      {breadcrumbs.length > 0 && (
        <nav
          aria-label="Breadcrumb"
          className="flex items-center gap-1.5 border-b border-white/10 bg-white/[0.03] px-4 py-1.5 font-body text-label-sm text-white/75"
        >
          {breadcrumbs.map((crumb, idx) => (
            <span key={`${crumb.label}-${idx}`} className="inline-flex items-center gap-1.5">
              {idx > 0 && <span className="text-white/40">/</span>}
              {crumb.route ? (
                <button
                  type="button"
                  onClick={() => navigate(crumb.route!)}
                  className="rounded px-1 py-0.5 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {crumb.label}
                </button>
              ) : (
                <span className="px-1 font-medium text-white">{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>
      )}

      <main className={`min-w-0 flex-1 overflow-y-auto ${contentClassName}`}>
        {children}
      </main>
    </div>
  );
}

export default GlassWindow;
