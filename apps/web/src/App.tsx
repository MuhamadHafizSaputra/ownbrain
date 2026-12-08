import { useEffect, useState } from 'react';
import { VaultProvider, useVault } from './context/VaultContext';
import { Sidebar } from './components/Sidebar';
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
    refreshAll,
  } = useVault();

  const [searchOpen, setSearchOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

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

  const renderMainContent = () => {
    if (loading) {
      return (
        <div className="flex h-64 items-center justify-center text-sm text-[#8a8a8a]">
          Loading Second Brain vault...
        </div>
      );
    }

    if (error) {
      return (
        <div className="mx-auto mt-10 max-w-lg rounded-xl border border-rose-500/30 bg-rose-500/10 p-5 text-sm text-rose-200">
          <div className="font-semibold">Unable to reach Second Brain API</div>
          <p className="mt-1 text-xs text-rose-300/90">{error}</p>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="mt-3 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500"
          >
            Retry
          </button>
        </div>
      );
    }

    switch (route.page) {
      case 'dashboard':
        return (
          <DashboardPage
            onOpenEntity={(type, id) => {
              if (type === 'project') {
                navigate({ page: 'projects', projectId: id });
              } else {
                openDrawer(type, id);
              }
            }}
          />
        );
      case 'projects':
        return route.projectId ? (
          <ProjectDetailPage
            projectId={route.projectId}
            onBack={() => navigate({ page: 'projects' })}
          />
        ) : (
          <ProjectsPage
            onOpenProject={(projectId) => navigate({ page: 'projects', projectId })}
          />
        );
      case 'tasks':
        return (
          <TasksPage
            initialView={route.view}
            selectedTaskId={route.taskId}
          />
        );
      case 'notes':
        return <NotesPage selectedNoteId={route.noteId} />;
      case 'sprints':
        return <SprintsPage selectedSprintId={route.sprintId} />;
      case 'trash':
        return <TrashPage />;
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[#191919] text-[#e6e6e6]">
      <Sidebar
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex-1 overflow-y-auto bg-[#191919] px-6 py-6 md:px-8">
        {renderMainContent()}
      </main>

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
    </div>
  );
}

export function App() {
  return (
    <VaultProvider>
      <AppShell />
    </VaultProvider>
  );
}

export default App;
