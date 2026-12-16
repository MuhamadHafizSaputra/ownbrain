import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronsRight, Maximize2, PanelLeft, PanelRight, Trash2 } from 'lucide-react';
import { useVaultActions } from '../context/VaultContext';
import type { SidePeekDrawerProps } from './contracts';

const ProjectDetailPage = lazy(() =>
  import('../pages/ProjectDetailPage').then((m) => ({ default: m.ProjectDetailPage })),
);
const TaskDetailView = lazy(() =>
  import('../pages/TaskDetailView').then((m) => ({ default: m.TaskDetailView })),
);
const NoteDetailView = lazy(() =>
  import('../pages/NoteDetailView').then((m) => ({ default: m.NoteDetailView })),
);
const SprintDetailPage = lazy(() =>
  import('../pages/SprintDetailPage').then((m) => ({ default: m.SprintDetailPage })),
);

const STORAGE_WIDTH_KEY = 'sb_drawer_width';
const STORAGE_SIDE_KEY = 'sb_drawer_side';
const DEFAULT_DRAWER_WIDTH = 680;
const MIN_DRAWER_WIDTH = 380;

type DrawerSide = 'left' | 'right';

const TYPE_LABELS = {
  project: 'Project',
  task: 'Task',
  note: 'Note',
  sprint: 'Sprint',
} as const;

function getMaxDrawerWidth(): number {
  if (typeof window === 'undefined') {
    return 1024;
  }
  return Math.max(MIN_DRAWER_WIDTH, Math.floor(window.innerWidth * 0.85));
}

function clampDrawerWidth(raw: number): number {
  const max = getMaxDrawerWidth();
  if (!Number.isFinite(raw)) {
    return Math.min(DEFAULT_DRAWER_WIDTH, max);
  }
  return Math.min(max, Math.max(MIN_DRAWER_WIDTH, Math.round(raw)));
}

function readStoredWidth(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_WIDTH_KEY);
    if (raw !== null) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed)) {
        return clampDrawerWidth(parsed);
      }
    }
  } catch {
    // Ignore storage read failures
  }
  return clampDrawerWidth(DEFAULT_DRAWER_WIDTH);
}

function readStoredSide(): DrawerSide {
  try {
    const raw = window.localStorage.getItem(STORAGE_SIDE_KEY);
    if (raw === 'left' || raw === 'right') {
      return raw;
    }
  } catch {
    // Ignore storage read failures
  }
  return 'right';
}

function persistDrawerPref(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage write failures
  }
}

export function SidePeekDrawer({
  target,
  onClose,
  onOpenFullPage,
}: SidePeekDrawerProps) {
  const { deleteItem } = useVaultActions();
  const [width, setWidth] = useState<number>(readStoredWidth);
  const [side, setSide] = useState<DrawerSide>(readStoredSide);
  const [isDragging, setIsDragging] = useState(false);

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const onResize = () => {
      setWidth((prev) => clampDrawerWidth(prev));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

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

  const handleToggleSide = useCallback(() => {
    setSide((prev) => {
      const next: DrawerSide = prev === 'right' ? 'left' : 'right';
      persistDrawerPref(STORAGE_SIDE_KEY, next);
      return next;
    });
  }, []);

  const handleResetWidth = useCallback(() => {
    const next = clampDrawerWidth(DEFAULT_DRAWER_WIDTH);
    setWidth(next);
    persistDrawerPref(STORAGE_WIDTH_KEY, String(next));
  }, []);

  const handleResizePointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();

      dragCleanupRef.current?.();

      const startX = event.clientX;
      const startWidth = width;
      const activeSide = side;
      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;

      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'col-resize';
      setIsDragging(true);

      const onPointerMove = (moveEvent: PointerEvent) => {
        const delta =
          activeSide === 'right'
            ? startX - moveEvent.clientX
            : moveEvent.clientX - startX;
        const nextWidth = clampDrawerWidth(startWidth + delta);
        setWidth(nextWidth);
        persistDrawerPref(STORAGE_WIDTH_KEY, String(nextWidth));
      };

      const finishDrag = () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', finishDrag);
        window.removeEventListener('pointercancel', finishDrag);
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        setIsDragging(false);
        dragCleanupRef.current = null;
      };

      dragCleanupRef.current = finishDrag;
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', finishDrag);
      window.addEventListener('pointercancel', finishDrag);
    },
    [side, width],
  );

  if (!target) {
    return null;
  }

  const handleDelete = async () => {
    await deleteItem(target.type, target.id);
    onClose();
  };

  const drawerEl = (
    <aside
      style={{ width: `${width}px`, maxWidth: '85vw' }}
      className={`fixed top-0 bottom-0 z-50 flex h-full flex-col bg-[#202020] shadow-2xl ${
        side === 'right'
          ? 'right-0 border-l border-[#2f2f2f]'
          : 'left-0 border-r border-[#2f2f2f]'
      }`}
      aria-label="Side peek drawer"
    >
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize drawer"
        data-testid="drawer-resize-handle"
        onPointerDown={handleResizePointerDown}
        onDoubleClick={handleResetWidth}
        title="Drag to resize, double-click to reset"
        className={`group absolute top-0 bottom-0 z-10 w-[6px] cursor-col-resize touch-none ${
          side === 'right' ? 'left-0' : 'right-0'
        }`}
      >
        <div
          className={`mx-auto h-full w-px transition-colors duration-120 ${
            isDragging
              ? 'bg-[#2383e2]'
              : 'bg-transparent group-hover:bg-[#4a4a4a]'
          }`}
        />
      </div>

      <div className="flex items-center justify-between border-b border-[#2f2f2f] bg-[#202020] px-4 py-2.5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
            aria-label="Close drawer"
            title="Close side peek"
          >
            <ChevronsRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => onOpenFullPage(target.type, target.id)}
            className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#2f2f2f] bg-[#252525] px-2.5 py-1 text-[12px] text-[#e8e8e8] transition-colors duration-120 ease-out hover:bg-[#2c2c2c]"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[#9b9b9b]" />
            Open Full Page
          </button>
          <span className="text-[12px] text-[#6b6b6b]">
            {TYPE_LABELS[target.type]}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            data-testid="drawer-dock-toggle"
            onClick={handleToggleSide}
            aria-label={side === 'right' ? 'Dock left' : 'Dock right'}
            title={side === 'right' ? 'Dock left' : 'Dock right'}
            className="rounded-[4px] p-1.5 text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
          >
            {side === 'right' ? (
              <PanelLeft className="h-4 w-4" />
            ) : (
              <PanelRight className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            className="inline-flex items-center gap-1 rounded-[4px] px-2 py-1 text-[12px] text-[#ff8a8a] transition-colors duration-120 ease-out hover:bg-[#4d2424]"
            title="Move to Trash"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-5">
        <Suspense
          fallback={
            <div className="flex h-48 items-center justify-center text-[13px] text-[#9b9b9b]">
              Loading...
            </div>
          }
        >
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
        </Suspense>
      </div>
    </aside>
  );

  return typeof document !== 'undefined' ? createPortal(drawerEl, document.body) : drawerEl;
}

export default SidePeekDrawer;
