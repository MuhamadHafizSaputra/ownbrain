import {
  useCallback,
  useEffect,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  FileText,
  FolderKanban,
  PanelLeft,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { useDrawer, useNavigation, useVaultData } from '../context/VaultContext';
import type { RouteState } from './contracts';
import { OwnBrainMark } from './OwnBrainLogo';
import {
  DRAWER_LAYOUT_EVENT,
  readStoredDrawerSide,
  readStoredDrawerWidth,
  type DrawerLayoutDetail,
} from './SidePeekDrawer';
import { Sidebar } from './Sidebar';

type ChromeIconComponent = ComponentType<{
  className?: string;
  'aria-hidden'?: boolean | 'true' | 'false';
}>;

const SIDEBAR_STORAGE_KEY = 'sb_sidebar_open';

function readInitialSidebarOpen(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function getRouteIcon(route: RouteState): { Icon: ChromeIconComponent; colorClass: string } {
  switch (route.page) {
    case 'projects':
      return { Icon: FolderKanban, colorClass: 'text-[#e07c45]' };
    case 'tasks':
      return { Icon: CheckSquare, colorClass: 'text-[#e2a03f]' };
    case 'notes':
      return { Icon: FileText, colorClass: 'text-[#e07c45]' };
    case 'sprints':
      return { Icon: Zap, colorClass: 'text-[#e2a03f]' };
    case 'trash':
      return { Icon: Trash2, colorClass: 'text-[#9b9b9b]' };
    case 'dashboard':
    default:
      return { Icon: OwnBrainMark, colorClass: '' };
  }
}

export interface NotionShellProps {
  onOpenSearch: () => void;
  onOpenSettings: () => void;
  children: ReactNode;
}

export function NotionShell({
  onOpenSearch,
  onOpenSettings,
  children,
}: NotionShellProps) {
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
  } = useNavigation();
  const { projects, tasks, notes, sprints } = useVaultData();
  const { drawerTarget } = useDrawer();

  const [sidebarOpen, setSidebarOpen] = useState<boolean>(readInitialSidebarOpen);
  const [viewportWidth, setViewportWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1440,
  );
  const [drawerLayout, setDrawerLayout] = useState<DrawerLayoutDetail>(() => ({
    open: Boolean(drawerTarget),
    side: readStoredDrawerSide(),
    width: readStoredDrawerWidth(),
  }));

  useEffect(() => {
    const onDrawerLayout = (event: Event) => {
      const detail = (event as CustomEvent<DrawerLayoutDetail>).detail;
      if (detail) {
        setDrawerLayout(detail);
      }
    };
    const onWindowResize = () => {
      setViewportWidth(window.innerWidth);
    };
    window.addEventListener(DRAWER_LAYOUT_EVENT, onDrawerLayout);
    window.addEventListener('resize', onWindowResize);
    return () => {
      window.removeEventListener(DRAWER_LAYOUT_EVENT, onDrawerLayout);
      window.removeEventListener('resize', onWindowResize);
    };
  }, []);

  const isDrawerOpen = Boolean(drawerTarget);
  const splitOffsetPx =
    isDrawerOpen && viewportWidth >= 900
      ? Math.min(drawerLayout.width, Math.max(0, viewportWidth - 360))
      : 0;

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next));
      } catch {
        // Ignore storage write errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === '\\') {
        event.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleSidebar]);

  const resolveTabTitle = (r: RouteState): string => {
    switch (r.page) {
      case 'dashboard':
        return 'OwnBrain';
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

  const breadcrumbs: Array<{
    label: string;
    route?: RouteState;
    icon: ChromeIconComponent;
    iconClass?: string;
  }> = (() => {
    const items: Array<{
      label: string;
      route?: RouteState;
      icon: ChromeIconComponent;
      iconClass?: string;
    }> = [
      {
        label: 'OwnBrain',
        route: route.page === 'dashboard' ? undefined : { page: 'dashboard' },
        icon: OwnBrainMark,
        iconClass: '',
      },
    ];

    if (route.page === 'projects') {
      const meta = getRouteIcon(route);
      if (route.projectId) {
        items.push({
          label: 'Projects',
          route: { page: 'projects' },
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
        items.push({
          label: resolveTabTitle(route),
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
      } else {
        items.push({ label: 'Projects', icon: meta.Icon, iconClass: meta.colorClass });
      }
    } else if (route.page === 'tasks') {
      const meta = getRouteIcon(route);
      if (route.taskId) {
        items.push({
          label: 'Tasks',
          route: { page: 'tasks' },
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
        items.push({
          label: resolveTabTitle(route),
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
      } else {
        items.push({ label: 'Tasks', icon: meta.Icon, iconClass: meta.colorClass });
      }
    } else if (route.page === 'notes') {
      const meta = getRouteIcon(route);
      if (route.noteId) {
        items.push({
          label: 'Notes',
          route: { page: 'notes' },
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
        items.push({
          label: resolveTabTitle(route),
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
      } else {
        items.push({ label: 'Notes', icon: meta.Icon, iconClass: meta.colorClass });
      }
    } else if (route.page === 'sprints') {
      const meta = getRouteIcon(route);
      if (route.sprintId) {
        items.push({
          label: 'Sprints',
          route: { page: 'sprints' },
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
        items.push({
          label: resolveTabTitle(route),
          icon: meta.Icon,
          iconClass: meta.colorClass,
        });
      } else {
        items.push({ label: 'Sprints', icon: meta.Icon, iconClass: meta.colorClass });
      }
    } else if (route.page === 'trash') {
      const meta = getRouteIcon(route);
      items.push({ label: 'Trash', icon: meta.Icon, iconClass: meta.colorClass });
    }

    return items;
  })();

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#191919] font-mono text-[#e8e8e8]">
      {/* Notion Desktop Top Tab Bar */}
      <header className="flex h-[38px] shrink-0 items-center gap-1 border-b border-[#2f2f2f] bg-[#202020] px-2 select-none">
        <div className="flex shrink-0 items-center gap-0.5 pr-1">
          <button
            type="button"
            data-testid="sidebar-toggle"
            onClick={toggleSidebar}
            aria-expanded={sidebarOpen}
            aria-label={sidebarOpen ? 'Close sidebar' : 'Open sidebar'}
            title="Toggle sidebar (Ctrl+\)"
            className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] transition-colors duration-120 ${
              sidebarOpen
                ? 'bg-[#2c2c2c] text-[#e8e8e8]'
                : 'text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#e8e8e8]'
            }`}
          >
            <PanelLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={goBack}
            disabled={!canGoBack}
            aria-label="Back"
            title="Back"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={goForward}
            disabled={!canGoForward}
            aria-label="Forward"
            title="Forward"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] disabled:opacity-30 disabled:hover:bg-transparent"
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Workspace tabs"
          className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto"
        >
          {tabs.map((tab) => {
            const isActive = tab.id === activeTabId;
            const { Icon, colorClass } = getRouteIcon(tab.route);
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
                className={`group flex h-7 max-w-[210px] min-w-[110px] shrink-0 cursor-pointer items-center justify-between gap-2 rounded-[4px] border px-2.5 transition-colors duration-120 ${
                  isActive
                    ? 'border-[#333333] bg-[#191919] text-[#e8e8e8]'
                    : 'border-transparent bg-transparent text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#e8e8e8]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-1.5">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${colorClass}`} aria-hidden="true" />
                  <span className="truncate text-[12px]">{title}</span>
                </span>
                {tabs.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Close ${title} tab`}
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(tab.id);
                    }}
                    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[3px] transition-opacity hover:bg-[#373737] ${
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
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Main Row: Optional Sidebar + Workspace Column */}
      <div
        style={{
          paddingRight:
            splitOffsetPx > 0 && drawerLayout.side === 'right' ? `${splitOffsetPx}px` : undefined,
          paddingLeft:
            splitOffsetPx > 0 && drawerLayout.side === 'left' ? `${splitOffsetPx}px` : undefined,
        }}
        className="flex min-h-0 flex-1 overflow-hidden"
      >
        {sidebarOpen && (
          <Sidebar onOpenSearch={onOpenSearch} onOpenSettings={onOpenSettings} />
        )}

        <div className="flex min-w-0 flex-1 flex-col bg-[#191919]">
          {/* Breadcrumb & Utility Bar */}
          <div className="flex h-[42px] shrink-0 items-center justify-between gap-4 border-b border-[#2f2f2f]/70 px-4">
            <nav
              aria-label="Breadcrumb"
              className="flex min-w-0 items-center gap-1 overflow-hidden text-[12.5px] text-[#9b9b9b]"
            >
              {breadcrumbs.map((crumb, idx) => {
                const CrumbIcon = crumb.icon;
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <span
                    key={`${crumb.label}-${idx}`}
                    className="inline-flex min-w-0 items-center gap-1"
                  >
                    {idx > 0 && <span className="px-0.5 text-[#6b6b6b]">/</span>}
                    {crumb.route ? (
                      <button
                        type="button"
                        onClick={() => navigate(crumb.route!)}
                        className="inline-flex min-w-0 items-center gap-1.5 rounded-[4px] px-1.5 py-0.5 transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
                      >
                        <CrumbIcon
                          className={`h-3.5 w-3.5 shrink-0 ${crumb.iconClass ?? 'text-[#9b9b9b]'}`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{crumb.label}</span>
                      </button>
                    ) : (
                      <span
                        className={`inline-flex min-w-0 items-center gap-1.5 px-1.5 py-0.5 ${
                          isLast ? 'font-medium text-[#e8e8e8]' : ''
                        }`}
                      >
                        <CrumbIcon
                          className={`h-3.5 w-3.5 shrink-0 ${crumb.iconClass ?? 'text-[#9b9b9b]'}`}
                          aria-hidden="true"
                        />
                        <span className="truncate">{crumb.label}</span>
                      </span>
                    )}
                  </span>
                );
              })}
            </nav>

            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                onClick={onOpenSearch}
                aria-label="Search vault"
                title="Search vault (Ctrl+K)"
                className="inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Ctrl+K</span>
              </button>

              <button
                type="button"
                onClick={() => navigate({ page: 'trash' })}
                aria-label="Trash"
                title="Trash"
                className={`inline-flex h-7 w-7 items-center justify-center rounded-[4px] transition-colors duration-120 ${
                  route.page === 'trash'
                    ? 'bg-[#2c2c2c] text-[#e8e8e8]'
                    : 'text-[#9b9b9b] hover:bg-[#2c2c2c] hover:text-[#e8e8e8]'
                }`}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Settings"
                title="Settings & Backup"
                className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Single Scroll Container */}
          <main className="min-w-0 flex-1 overflow-y-auto bg-[#191919]">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}

export default NotionShell;
