import { Suspense, lazy, useCallback, useEffect, useState } from 'react';
import { Bell, X } from 'lucide-react';
import { ThemeProvider } from './context/ThemeContext';
import {
  VaultProvider,
  useDrawer,
  useNavigation,
  useVaultActions,
  useVaultData,
} from './context/VaultContext';
import { NotionShell } from './components/NotionShell';
import { SidePeekDrawer } from './components/SidePeekDrawer';
import { DashboardPage } from './pages/DashboardPage';

const CommandPalette = lazy(() =>
  import('./components/CommandPalette').then((m) => ({ default: m.CommandPalette })),
);
const SettingsModal = lazy(() =>
  import('./components/SettingsModal').then((m) => ({ default: m.SettingsModal })),
);
const ProjectsPage = lazy(() =>
  import('./pages/ProjectsPage').then((m) => ({ default: m.ProjectsPage })),
);
const ProjectDetailPage = lazy(() =>
  import('./pages/ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage })),
);
const TasksPage = lazy(() =>
  import('./pages/TasksPage').then((m) => ({ default: m.TasksPage })),
);
const NotesPage = lazy(() =>
  import('./pages/NotesPage').then((m) => ({ default: m.NotesPage })),
);
const SprintsPage = lazy(() =>
  import('./pages/SprintsPage').then((m) => ({ default: m.SprintsPage })),
);
const TrashPage = lazy(() =>
  import('./pages/TrashPage').then((m) => ({ default: m.TrashPage })),
);

function DrawerHost() {
  const { drawerTarget, closeDrawer, openFullPage } = useDrawer();

  return (
    <SidePeekDrawer
      target={drawerTarget}
      onClose={closeDrawer}
      onOpenFullPage={openFullPage}
    />
  );
}

function AppShell() {
  const { route, navigate, openDrawer } = useNavigation();
  const { loading, error, lastEvent } = useVaultData();
  const { refreshAll } = useVaultActions();

  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [dismissedEventTs, setDismissedEventTs] = useState<string | null>(null);

  const handleCloseSearch = useCallback(() => setSearchOpen(false), []);
  const handleCloseSettings = useCallback(() => setSettingsOpen(false), []);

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

  useEffect(() => {
    const onOpenSettings = () => setSettingsOpen(true);
    window.addEventListener('ownbrain:open-settings', onOpenSettings);
    return () => window.removeEventListener('ownbrain:open-settings', onOpenSettings);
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
        <div className="flex h-64 items-center justify-center text-[13.5px] text-[#9b9b9b]">
          Loading OwnBrain vault...
        </div>
      );
    }

    if (error) {
      return (
        <div className="mx-auto mt-10 max-w-lg rounded-[6px] border border-[#373737] bg-[#252525] p-5 text-[13.5px] text-[#e8e8e8] shadow-lg">
          <div className="text-[15px] font-semibold text-[#e8e8e8]">
            Unable to reach OwnBrain API
          </div>
          <p className="mt-1 text-[13px] text-[#9b9b9b]">{error}</p>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="mt-4 rounded-[4px] bg-[#2383e2] px-3.5 py-1.5 text-[12.5px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce]"
          >
            Retry
          </button>
        </div>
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

    return (
      <div className="mx-auto w-full max-w-[1360px] px-6 py-6 lg:px-12">
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center text-[13.5px] text-[#9b9b9b]">
              Loading...
            </div>
          }
        >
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
        </Suspense>
      </div>
    );
  };

  return (
    <NotionShell
      onOpenSearch={() => setSearchOpen(true)}
      onOpenSettings={() => setSettingsOpen(true)}
    >
      {reminderBanner && (
        <div
          role="status"
          className="fixed right-5 bottom-5 z-40 flex max-w-sm items-center gap-3 rounded-[6px] border border-[#373737] bg-[#252525] px-4 py-3 text-[13px] text-[#e8e8e8] shadow-lg"
        >
          <Bell className="h-4 w-4 shrink-0 text-[#7cc4fa]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-medium text-[#7cc4fa]">Reminder</div>
            <div className="truncate text-[13px] text-[#e8e8e8]">
              {reminderBanner.message ?? reminderBanner.file_path ?? 'Task reminder triggered'}
            </div>
          </div>
          {reminderBanner.id &&
            reminderBanner.entity_type &&
            reminderBanner.entity_type !== 'vault' && (
              <button
                type="button"
                onClick={() => {
                  if (
                    reminderBanner.entity_type &&
                    reminderBanner.entity_type !== 'vault' &&
                    reminderBanner.id
                  ) {
                    openDrawer(reminderBanner.entity_type, reminderBanner.id);
                  }
                  setDismissedEventTs(reminderBanner.timestamp);
                }}
                className="rounded-[4px] bg-[#2383e2] px-2.5 py-1 text-[11.5px] font-medium text-white transition-colors hover:bg-[#1b74ce]"
              >
                Open
              </button>
            )}
          <button
            type="button"
            onClick={() => setDismissedEventTs(reminderBanner.timestamp)}
            aria-label="Dismiss reminder"
            className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {renderMainContent()}

      <DrawerHost />

      {searchOpen && (
        <Suspense fallback={null}>
          <CommandPalette
            open={searchOpen}
            onClose={handleCloseSearch}
          />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={null}>
          <SettingsModal
            open={settingsOpen}
            onClose={handleCloseSettings}
          />
        </Suspense>
      )}
    </NotionShell>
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
