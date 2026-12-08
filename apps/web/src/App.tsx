import { useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import { VaultProvider, useVault } from './context/VaultContext';
import { GlassShell, GlassWindow } from './components/GlassWorkspaceFrame';
import { SidePeekDrawer } from './components/SidePeekDrawer';
import { CommandPalette } from './components/CommandPalette';
import { SettingsModal } from './components/SettingsModal';
import { DashboardPage } from './pages/DashboardPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { ProjectDetailPage } from './pages/ProjectDetailPage';
import { TasksPage } from './pages/TasksPage';
import { NotesPage } from './pages/NotesPage';
import { SprintsPage } from './pages/SprintsPage';
import { TrashPage } from './pages/TrashPage';

const ROUTE_LABELS: Record<string, string> = {
  dashboard: 'secondbrain.local/vault',
  projects: 'secondbrain.local/projects',
  tasks: 'secondbrain.local/tasks',
  notes: 'secondbrain.local/notes',
  sprints: 'secondbrain.local/sprints',
  trash: 'secondbrain.local/trash',
};

function AppShell() {
  const {
    route,
    navigate,
    drawerTarget,
    openDrawer,
    closeDrawer,
    openFullPage,
    loading,
    error,
    lastEvent,
    refreshAll,
  } = useVault();

  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dismissedEventTs, setDismissedEventTs] = useState<string | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const reminderBanner =
    lastEvent &&
    lastEvent.event === 'reminder' &&
    lastEvent.timestamp !== dismissedEventTs
      ? lastEvent
      : null;

  const renderMainContent = () => {
    if (loading) {
      return (
        <GlassWindow routeLabel={ROUTE_LABELS[route.page] ?? 'secondbrain.local/vault'}>
          <div className="flex h-64 items-center justify-center text-body-md text-light-surface/75">
            Loading Second Brain vault...
          </div>
        </GlassWindow>
      );
    }

    if (error) {
      return (
        <GlassWindow routeLabel={ROUTE_LABELS[route.page] ?? 'secondbrain.local/vault'}>
          <div className="mx-auto mt-10 max-w-lg rounded-xl border border-light-surface/20 bg-dark-surface/60 p-5 text-body-md text-light-surface shadow-lg backdrop-blur-md">
            <div className="font-title text-title-md font-semibold">
              Unable to reach Second Brain API
            </div>
            <p className="mt-1 text-body-md text-light-surface/75">{error}</p>
            <button
              type="button"
              onClick={() => void refreshAll()}
              className="mt-4 rounded-full bg-light-surface px-4 py-1.5 text-label-lg font-medium text-light-on-surface transition-colors duration-state-change ease-state-change hover:bg-light-surface/90"
            >
              Retry
            </button>
          </div>
        </GlassWindow>
      );
    }

    if (route.page === 'dashboard') {
      return (
        <DashboardPage
          onOpenEntity={(type, id) => {
            if (type === 'project') {
              navigate({ page: 'projects', projectId: id });
            } else {
              openDrawer(type, id);
            }
          }}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      );
    }

    const routeLabel = ROUTE_LABELS[route.page] ?? 'secondbrain.local/vault';

    return (
      <GlassWindow routeLabel={routeLabel}>
        {route.page === 'projects' &&
          (route.projectId ? (
            <ProjectDetailPage
              projectId={route.projectId}
              onBack={() => navigate({ page: 'projects' })}
            />
          ) : (
            <ProjectsPage
              onOpenProject={(projectId) => navigate({ page: 'projects', projectId })}
            />
          ))}
        {route.page === 'tasks' && (
          <TasksPage
            initialView={route.view}
            selectedTaskId={route.taskId}
          />
        )}
        {route.page === 'notes' && <NotesPage selectedNoteId={route.noteId} />}
        {route.page === 'sprints' && <SprintsPage selectedSprintId={route.sprintId} />}
        {route.page === 'trash' && <TrashPage />}
      </GlassWindow>
    );
  };

  return (
    <GlassShell
      onOpenSearch={() => setSearchOpen(true)}
      onOpenSettings={() => setSettingsOpen(true)}
    >
      {reminderBanner && (
        <div
          role="status"
          className="fixed right-5 bottom-5 z-40 flex max-w-sm items-center gap-3 rounded-xl border border-light-surface/25 bg-dark-surface/95 px-4 py-3 text-body-md text-light-surface shadow-2xl backdrop-blur-xl"
        >
          <Bell className="h-4 w-4 shrink-0 text-dark-tertiary" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-label-sm font-medium text-dark-tertiary">Reminder</div>
            <div className="truncate text-body-md text-light-surface">
              {reminderBanner.message ?? reminderBanner.file_path ?? 'Task reminder triggered'}
            </div>
          </div>
          {reminderBanner.id && reminderBanner.entity_type && (
            <button
              type="button"
              onClick={() => {
                if (reminderBanner.entity_type && reminderBanner.id) {
                  openDrawer(reminderBanner.entity_type, reminderBanner.id);
                }
                setDismissedEventTs(reminderBanner.timestamp);
              }}
              className="rounded-full bg-light-surface/15 px-2.5 py-1 text-label-sm text-light-surface transition-colors hover:bg-light-surface/25"
            >
              Open
            </button>
          )}
          <button
            type="button"
            onClick={() => setDismissedEventTs(reminderBanner.timestamp)}
            aria-label="Dismiss reminder"
            className="rounded-md p-1 text-light-surface/70 transition-colors hover:bg-light-surface/15 hover:text-light-surface"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {renderMainContent()}

      <SidePeekDrawer
        target={drawerTarget}
        onClose={closeDrawer}
        onOpenFullPage={openFullPage}
      />

      <CommandPalette
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
      />

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
      />
    </GlassShell>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <VaultProvider>
        <AppShell />
      </VaultProvider>
    </ThemeProvider>
  );
}

export default App;
