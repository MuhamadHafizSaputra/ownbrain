import { useEffect } from 'react';
import { Maximize2, Trash2, X } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { ProjectDetailPage } from '../pages/ProjectDetailPage';
import { TaskDetailView } from '../pages/TaskDetailView';
import { NoteDetailView } from '../pages/NoteDetailView';
import { SprintDetailPage } from '../pages/SprintDetailPage';
import type { SidePeekDrawerProps } from './contracts';

const TYPE_LABELS = {
  project: 'Project',
  task: 'Task',
  note: 'Note',
  sprint: 'Sprint',
} as const;

export function SidePeekDrawer({
  target,
  onClose,
  onOpenFullPage,
}: SidePeekDrawerProps) {
  const { deleteItem } = useVault();

  useEffect(() => {
    if (!target) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) {
    return null;
  }

  const handleDelete = async () => {
    await deleteItem(target.type, target.id);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <aside
        className="flex h-full w-full max-w-2xl flex-col border-l border-[#2e2e2e] bg-[#191919] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        aria-label="Side peek drawer"
      >
        <div className="flex items-center justify-between border-b border-[#2b2b2b] bg-[#202020] px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="rounded bg-[#2c2c2c] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-[#b4b4b4]">
              {TYPE_LABELS[target.type]}
            </span>
            <button
              type="button"
              onClick={() => onOpenFullPage(target.type, target.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#343434] bg-[#252525] px-2.5 py-1 text-xs font-medium text-[#e0e0e0] transition hover:bg-[#2f2f2f]"
            >
              <Maximize2 className="h-3 w-3" />
              Open Full Page
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-rose-300 transition hover:bg-rose-500/10"
              title="Move to Trash"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-[#929292] transition hover:bg-[#2f2f2f] hover:text-white"
              aria-label="Close drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {target.type === 'project' && (
            <ProjectDetailPage
              projectId={target.id}
              compact
              onBack={onClose}
            />
          )}
          {target.type === 'task' && (
            <TaskDetailView
              taskId={target.id}
              compact
              onClose={onClose}
              onOpenFullPage={(id) => onOpenFullPage('task', id)}
            />
          )}
          {target.type === 'note' && (
            <NoteDetailView
              noteId={target.id}
              compact
              onClose={onClose}
              onOpenFullPage={(id) => onOpenFullPage('note', id)}
            />
          )}
          {target.type === 'sprint' && (
            <SprintDetailPage
              sprintId={target.id}
              compact
              onBack={onClose}
            />
          )}
        </div>
      </aside>
    </div>
  );
}

export default SidePeekDrawer;
