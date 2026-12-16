import { Suspense, lazy, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Maximize2, PanelRight, Trash2, X } from 'lucide-react';
import { useVaultActions } from '../context/VaultContext';

const TaskDetailView = lazy(() =>
  import('../pages/TaskDetailView').then((m) => ({ default: m.TaskDetailView })),
);

export interface CenterTaskModalProps {
  taskId: string | null;
  onClose: () => void;
  onOpenFullPage: (taskId: string) => void;
  onOpenSidePeek?: (taskId: string) => void;
}

export function CenterTaskModal({
  taskId,
  onClose,
  onOpenFullPage,
  onOpenSidePeek,
}: CenterTaskModalProps) {
  const { deleteItem } = useVaultActions();

  useEffect(() => {
    if (!taskId) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [taskId, onClose]);

  if (!taskId) {
    return null;
  }

  const handleDelete = async () => {
    await deleteItem('task', taskId);
    onClose();
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Task details"
        data-testid="center-task-modal"
        className="relative flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-[8px] border border-[#333333] bg-[#202020] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2f2f2f] bg-[#202020] px-5 py-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenFullPage(taskId)}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 ease-out hover:bg-[#2c2c2c]"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#9b9b9b]" />
              Open Full Page
            </button>
            {onOpenSidePeek && (
              <button
                type="button"
                onClick={() => onOpenSidePeek(taskId)}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 ease-out hover:bg-[#2c2c2c]"
              >
                <PanelRight className="h-3.5 w-3.5 text-[#9b9b9b]" />
                Side Peek
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[12px] text-[#ff8a8a] transition-colors duration-120 ease-out hover:bg-[#4d2424]"
              title="Move to Trash"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[4px] p-1.5 text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5 sm:px-8">
          <Suspense
            fallback={
              <div className="flex h-48 items-center justify-center text-[13px] text-[#9b9b9b]">
                Loading task...
              </div>
            }
          >
            <TaskDetailView
              taskId={taskId}
              compact
              onClose={onClose}
              onOpenFullPage={onOpenFullPage}
            />
          </Suspense>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
}

export default CenterTaskModal;
