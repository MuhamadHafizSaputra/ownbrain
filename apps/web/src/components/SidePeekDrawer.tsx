import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronsLeft,
  ChevronsRight,
  Maximize2,
  PanelLeft,
  PanelRight,
  Trash2,
} from 'lucide-react';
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
export const DEFAULT_DRAWER_WIDTH = 640;
const MIN_DRAWER_WIDTH = 380;
export const DRAWER_LAYOUT_EVENT = 'ownbrain:drawer-layout';

export type DrawerSide = 'left' | 'right';

export interface DrawerLayoutDetail {
  open: boolean;
  side: DrawerSide;
  width: number;
}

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

export function readStoredDrawerWidth(): number {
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

export function readStoredDrawerSide(): DrawerSide {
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

function broadcastDrawerLayout(detail: DrawerLayoutDetail): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.dispatchEvent(new CustomEvent<DrawerLayoutDetail>(DRAWER_LAYOUT_EVENT, { detail }));
}

export function SidePeekDrawer({
  target,
  onClose,
  onOpenFullPage,
}: SidePeekDrawerProps) {
  const { deleteItem } = useVaultActions();
  const [width, setWidth] = useState<number>(readStoredDrawerWidth);
  const [side, setSide] = useState<DrawerSide>(readStoredDrawerSide);
  const [isDragging, setIsDragging] = useState(false);

  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    broadcastDrawerLayout({
      open: Boolean(target),
      side,
      width,
    });
  }, [target, side, width]);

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
      broadcastDrawerLayout({ open: false, side: 'right', width: DEFAULT_DRAWER_WIDTH });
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
      className={`fixed top-[38px] bottom-0 z-50 flex flex-col bg-[#191919] ${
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
          className={`mx-auto h-full w-[2px] transition-colors duration-120 ${
            isDragging
              ? 'bg-[#2383e2]'
              : 'bg-transparent group-hover:bg-[#4a4a4a]'
          }`}
        />
      </div>

      {/* Minimal Notion Side-Peek Top Chrome Bar */}
      <div className="flex h-[42px] shrink-0 items-center justify-between px-3.5">
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#2a2a2a] hover:text-[#e8e8e8]"
            aria-label="Close drawer"
            title="Close side peek"
          >
            {side === 'right' ? (
              <ChevronsRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <ChevronsLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onOpenFullPage(target.type, target.id)}
            aria-label="Open Full Page"
            title="Open in full page"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#2a2a2a] hover:text-[#e8e8e8]"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          <button
            type="button"
            data-testid="drawer-dock-toggle"
            onClick={handleToggleSide}
            aria-label={side === 'right' ? 'Dock left' : 'Dock right'}
            title={side === 'right' ? 'Dock left' : 'Dock right'}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#2a2a2a] hover:text-[#e8e8e8]"
          >
            {side === 'right' ? (
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelRight className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => void handleDelete()}
            aria-label="Delete"
            title="Move to Trash"
            className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9b9b9b] transition-colors duration-120 ease-out hover:bg-[#4d2424] hover:text-[#ff8a8a]"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-8 pt-4 pb-12">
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
