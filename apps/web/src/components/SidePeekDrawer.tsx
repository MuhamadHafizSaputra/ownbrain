import { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, PanelLeft, PanelRight, Trash2, X } from 'lucide-react';
import { useVault } from '../context/VaultContext';
import { ProjectDetailPage } from '../pages/ProjectDetailPage';
import { TaskDetailView } from '../pages/TaskDetailView';
import { NoteDetailView } from '../pages/NoteDetailView';
import { SprintDetailPage } from '../pages/SprintDetailPage';
import type { SidePeekDrawerProps } from './contracts';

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
  const { deleteItem } = useVault();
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

  return (
    <div
      className={`fixed inset-0 z-50 flex bg-dark-surface/40 backdrop-blur-[2px] ${
        side === 'right' ? 'justify-end' : 'justify-start'
      }`}
      onClick={onClose}
    >
      <aside
        style={{ width: `${width}px`, maxWidth: '85vw' }}
        className={`relative flex h-full flex-col bg-dark-surface/95 shadow-2xl backdrop-blur-xl ${
          side === 'right'
            ? 'border-l border-light-surface/25'
            : 'border-r border-light-surface/25'
        }`}
        onClick={(e) => e.stopPropagation()}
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
            className={`mx-auto h-full w-px transition-colors duration-state-change ${
              isDragging
                ? 'bg-dark-tertiary'
                : 'bg-transparent group-hover:bg-light-surface/35'
            }`}
          />
        </div>

        <div className="flex items-center justify-between border-b border-light-surface/15 bg-dark-surface/60 px-5 py-3">
          <div className="flex items-center gap-3">
            <span className="font-body text-label-lg text-light-surface/75">
              {TYPE_LABELS[target.type]}
            </span>
            <button
              type="button"
              onClick={() => onOpenFullPage(target.type, target.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-light-surface/20 bg-dark-surface/45 px-2.5 py-1 font-body text-label-sm text-light-surface transition-colors duration-state-change ease-state-change hover:bg-dark-surface/65"
            >
              <Maximize2 className="h-3.5 w-3.5 text-light-surface/75" />
              Open Full Page
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              data-testid="drawer-dock-toggle"
              onClick={handleToggleSide}
              aria-label={side === 'right' ? 'Dock left' : 'Dock right'}
              title={side === 'right' ? 'Dock left' : 'Dock right'}
              className="rounded-md p-1.5 text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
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
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 font-body text-label-sm text-dark-error transition-colors duration-state-change ease-state-change hover:bg-dark-error-container/40"
              title="Move to Trash"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1.5 text-light-surface/75 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
              aria-label="Close drawer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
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
