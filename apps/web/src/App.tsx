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
        <div className="flex h-64 items-center justify-center text-[13px] text-[#8f8f8f]">
          Loading Second Brain vault...
        </div>
      );
    }

    if (error) {
      return (
        <div className="mx-auto mt-10 max-w-lg rounded-lg border border-white/[0.08] bg-[#202020] p-5 text-[13px] text-[#ececec]">
          <div className="font-semibold">Unable to reach Second Brain API</div>
          <p className="mt-1 text-[13px] text-[#8f8f8f]">{error}</p>
          <button
            type="button"
            onClick={() => void refreshAll()}
            className="mt-3 rounded-md border border-white/[0.08] bg-[#2b2b2b] px-3 py-1.5 text-[13px] font-medium text-[#ececec] transition-colors duration-150 hover:bg-[#353535]"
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
    <div className="flex h-screen w-screen overflow-hidden bg-[#191919] text-[#ececec]">
      <Sidebar
        onOpenSearch={() => setSearchOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      <main className="flex-1 overflow-y-auto bg-[#191919] px-8 py-7 md:px-12">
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
