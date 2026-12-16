import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Flag,
  Maximize2,
  MoreHorizontal,
  PanelRight,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  PRIORITIES,
  type CreateTaskInput,
  type Priority,
  type TaskJudul,
  type TaskWithStats,
} from '@second-brain/core';
import { useDrawer, useNavigationActions, useVaultActions } from '../context/VaultContext';
import { InlineDatePicker, InlineSelect, PriorityBadge } from './InlinePickers';

/**
 * Signature Notion orange circle right-arrow task icon (used on task cards and task header).
 */
export function NotionTaskArrowIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-hidden="true"
    >
      <circle cx="10" cy="10" r="8.5" fill="#E28A3B" />
      <path
        d="M6.2 10H13.6M13.6 10L10.4 6.8M13.6 10L10.4 13.2"
        stroke="#191919"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export const NOTION_TASK_COLUMN_STYLES: Record<
  TaskJudul,
  {
    columnBgClass: string;
    columnBorderClass: string;
    badgeClass: string;
    accentColor: string;
    cardClass: string;
    newButtonClass: string;
    headerActionClass: string;
  }
> = {
  'To-do': {
    columnBgClass: 'bg-[#202020]',
    columnBorderClass: 'border-[#2e2e2e]',
    badgeClass: 'bg-[#373737] text-[#d4d4d4]',
    accentColor: '#9b9b9b',
    cardClass: 'border-[#333333] bg-[#262626] hover:bg-[#2c2c2c]',
    newButtonClass:
      'border border-[#333333] bg-[#242424]/70 text-[#8a8a8a] hover:bg-[#2c2c2c] hover:text-[#e8e8e8]',
    headerActionClass: 'text-[#8a8a8a] hover:bg-white/[0.06] hover:text-[#e8e8e8]',
  },
  'In Progress': {
    columnBgClass: 'bg-[#1a2027]',
    columnBorderClass: 'border-[#253545]',
    badgeClass: 'bg-[#223a54] text-[#7cc4fa]',
    accentColor: '#7cc4fa',
    cardClass: 'border-[#2b3f55] bg-[#213041] hover:bg-[#27394d]',
    newButtonClass:
      'border border-[#293d52] bg-[#1e2936]/70 text-[#529cca] hover:bg-[#243344] hover:text-[#7cc4fa]',
    headerActionClass: 'text-[#529cca] hover:bg-[#243344] hover:text-[#7cc4fa]',
  },
  Done: {
    columnBgClass: 'bg-[#19221d]',
    columnBorderClass: 'border-[#24352b]',
    badgeClass: 'bg-[#20382b] text-[#6fcf97]',
    accentColor: '#6fcf97',
    cardClass: 'border-[#2d4236] bg-[#23332a] hover:bg-[#293c31]',
    newButtonClass:
      'border border-[#283e31] bg-[#1d2b23]/70 text-[#4dab9a] hover:bg-[#23352b] hover:text-[#6fcf97]',
    headerActionClass: 'text-[#4dab9a] hover:bg-[#23352b] hover:text-[#6fcf97]',
  },
  Archived: {
    columnBgClass: 'bg-[#1c1c1c]',
    columnBorderClass: 'border-[#2b2b2b]',
    badgeClass: 'bg-[#2a2a2a] text-[#7f7f7f]',
    accentColor: '#7f7f7f',
    cardClass: 'border-[#2e2e2e] bg-[#232323] hover:bg-[#2a2a2a]',
    newButtonClass:
      'border border-[#2e2e2e] bg-[#212121]/70 text-[#7a7a7a] hover:bg-[#292929] hover:text-[#d4d4d4]',
    headerActionClass: 'text-[#7a7a7a] hover:bg-white/[0.06] hover:text-[#d4d4d4]',
  },
};

export interface NotionInlineTaskComposerProps {
  defaults?: Omit<CreateTaskInput, 'title'>;
  cardClass?: string;
  placeholder?: string;
  onClose: () => void;
  registerCommitHandler?: (fn: () => Promise<boolean>) => void;
}

/**
 * Notion-style inline Kanban card composer:
 * - Orange (->) icon + auto-focused "Type a name..." input + [Side Peek | ...] action pill
 * - Inline "Add Priority" and "Add Due" rows right inside the card
 * - Auto-saves on Enter OR clicking outside when title is non-empty
 * - Discards cleanly (0 tasks) on Escape OR clicking outside when title is empty
 * - Clicking [Side Peek] saves immediately (falling back to "New task" if untitled) and opens Side Peek
 */
export function NotionInlineTaskComposer({
  defaults,
  cardClass,
  placeholder = 'Type a name...',
  onClose,
  registerCommitHandler,
}: NotionInlineTaskComposerProps) {
  const { createTask } = useVaultActions();
  const { openDrawer } = useNavigationActions();

  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<Priority | null>(defaults?.priority ?? null);
  const [due, setDue] = useState<string | null>(defaults?.due ?? null);

  const cardRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const stateRef = useRef({ title, priority, due, submitting: false, closed: false });
  stateRef.current.title = title;
  stateRef.current.priority = priority;
  stateRef.current.due = due;

  const commitDraft = useCallback(
    async (opts?: { openInSidePeek?: boolean; allowUntitled?: boolean }): Promise<boolean> => {
      if (stateRef.current.submitting || stateRef.current.closed) {
        return false;
      }
      const trimmed = stateRef.current.title.trim();
      const finalTitle = trimmed || (opts?.allowUntitled ? 'New task' : '');
      if (!finalTitle) {
        stateRef.current.closed = true;
        onClose();
        return false;
      }

      stateRef.current.submitting = true;
      stateRef.current.closed = true;
      try {
        const created = await createTask({
          ...defaults,
          title: finalTitle,
          priority: stateRef.current.priority,
          due: stateRef.current.due,
        });
        onClose();
        if (opts?.openInSidePeek) {
          openDrawer('task', created.id);
        }
        return true;
      } finally {
        stateRef.current.submitting = false;
      }
    },
    [createTask, defaults, onClose, openDrawer],
  );

  useEffect(() => {
    registerCommitHandler?.(() => commitDraft());
  }, [commitDraft, registerCommitHandler]);

  useEffect(() => {
    const handleDocumentPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) {
        return;
      }
      if (cardRef.current?.contains(target)) {
        return;
      }
      if (target.closest('[data-floating-picker="true"]')) {
        return;
      }
      // If clicking the column's "+ New task" or header "+" button, let KanbanBoard's handler run
      if (
        target.closest('[data-testid^="kanban-bottom-add-"]') ||
        target.closest('[data-testid^="kanban-header-add-"]')
      ) {
        return;
      }
      void commitDraft();
    };

    document.addEventListener('pointerdown', handleDocumentPointerDown, true);
    return () => {
      document.removeEventListener('pointerdown', handleDocumentPointerDown, true);
    };
  }, [commitDraft]);

  return (
    <div
      ref={cardRef}
      data-testid="kanban-inline-task-composer"
      onClick={(e) => e.stopPropagation()}
      className={`rounded-[8px] border p-2.5 shadow-sm ${
        cardClass ?? 'border-[#383838] bg-[#262626]'
      }`}
    >
      <div className="flex items-center gap-2">
        <NotionTaskArrowIcon className="h-4 w-4" />
        <input
          ref={inputRef}
          type="text"
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void commitDraft();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              stateRef.current.closed = true;
              onClose();
            }
          }}
          placeholder={placeholder}
          aria-label="New task name"
          className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[#e8e8e8] placeholder-[#6e6e6e] focus:outline-none"
        />

        <div className="inline-flex shrink-0 items-center divide-x divide-[#3a3a3a] overflow-hidden rounded-[5px] border border-[#3a3a3a] bg-[#2b2b2b]">
          <button
            type="button"
            title="Open in side peek"
            aria-label="Open in side peek"
            data-testid="composer-open-side-peek"
            onClick={(e) => {
              e.stopPropagation();
              void commitDraft({ openInSidePeek: true, allowUntitled: true });
            }}
            className="flex h-6 w-6 items-center justify-center text-[#a0a0a0] transition-colors duration-120 hover:bg-[#363636] hover:text-[#e8e8e8]"
          >
            <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            title="Discard draft"
            aria-label="Cancel quick add"
            onClick={(e) => {
              e.stopPropagation();
              stateRef.current.closed = true;
              onClose();
            }}
            className="flex h-6 w-6 items-center justify-center text-[#a0a0a0] transition-colors duration-120 hover:bg-[#363636] hover:text-[#e8e8e8]"
          >
            <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-col gap-0.5 pl-0.5 text-[11.5px] text-[#7b7b7b]">
        <div className="flex items-center gap-1.5">
          <Flag className="h-3 w-3 shrink-0 opacity-75" aria-hidden="true" />
          <InlineSelect<Priority>
            value={priority}
            options={PRIORITIES}
            allowNull
            placeholder="Add Priority"
            renderOption={(opt) => <PriorityBadge value={opt} />}
            onChange={(next) => setPriority(next)}
            className="!px-1 !py-0.5 !text-[11.5px]"
          />
        </div>
        <div className="flex items-center">
          <InlineDatePicker
            value={due}
            placeholder="Add Due"
            onChange={(next) => setDue(next)}
            className="!px-0 !py-0.5 !text-[11.5px]"
          />
        </div>
      </div>
    </div>
  );
}

export interface NotionTaskBoardCardProps {
  task: TaskWithStats;
  cardClass?: string;
  showProjectName?: string | null;
}

/**
 * Notion-style Kanban task card:
 * - Orange (->) task icon + title + optional metadata chips
 * - Hover floating [Pencil | ...] pill for inline rename or quick actions
 * - Active Notion-blue focus ring when this task is currently open in Side Peek
 * - Clicking opens the task in Side Peek
 */
export function NotionTaskBoardCard({
  task,
  cardClass,
  showProjectName,
}: NotionTaskBoardCardProps) {
  const { drawerTarget } = useDrawer();
  const { openDrawer, navigate } = useNavigationActions();
  const { updateTask, deleteItem } = useVaultActions();

  const isSelectedInPeek =
    drawerTarget?.type === 'task' && drawerTarget.id === task.id;

  const [renaming, setRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(task.title);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuCoords, setMenuCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const moreBtnRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setRenameDraft(task.title);
  }, [task.title]);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (moreBtnRef.current?.contains(target) || menuRef.current?.contains(target)) {
        return;
      }
      setMenuOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const commitInlineRename = () => {
    setRenaming(false);
    const trimmed = renameDraft.trim();
    if (!trimmed) {
      setRenameDraft(task.title);
      return;
    }
    if (trimmed !== task.title) {
      void updateTask(task.id, { title: trimmed });
    }
  };

  const isPlaceholderTitle =
    task.title === 'New task' || task.title === 'Untitled' || task.title === 'Untitled Task';

  return (
    <>
      <div
        onClick={() => {
          if (!renaming) {
            openDrawer('task', task.id);
          }
        }}
        data-active-peek={isSelectedInPeek ? 'true' : undefined}
        className={`group relative cursor-pointer rounded-[8px] border px-3 py-2.5 transition-colors duration-120 ${
          cardClass ?? 'border-[#333333] bg-[#262626] hover:bg-[#2c2c2c]'
        } ${
          isSelectedInPeek
            ? '!border-[#2383e2] ring-1 ring-[#2383e2]/70'
            : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-1 items-start gap-2">
            <NotionTaskArrowIcon className="mt-[2px] h-4 w-4" />
            {renaming ? (
              <input
                type="text"
                autoFocus
                value={renameDraft}
                onClick={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onChange={(e) => setRenameDraft(e.target.value)}
                onBlur={commitInlineRename}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    commitInlineRename();
                  } else if (e.key === 'Escape') {
                    e.preventDefault();
                    setRenameDraft(task.title);
                    setRenaming(false);
                  }
                }}
                aria-label="Rename task"
                className="min-w-0 flex-1 bg-transparent text-[13px] font-medium text-[#e8e8e8] focus:outline-none"
              />
            ) : (
              <span
                className={`break-words text-[13px] leading-[1.35] font-medium ${
                  isPlaceholderTitle ? 'text-[#7a7a7a]' : 'text-[#e8e8e8]'
                }`}
              >
                {task.title}
              </span>
            )}
          </div>

          {!renaming && (
            <div
              onClick={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
              className={`inline-flex shrink-0 items-center divide-x divide-[#3a3a3a] overflow-hidden rounded-[5px] border border-[#3a3a3a] bg-[#2b2b2b] transition-opacity duration-120 ${
                menuOpen
                  ? 'opacity-100'
                  : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'
              }`}
            >
              <button
                type="button"
                title="Rename task"
                aria-label={`Rename ${task.title}`}
                onClick={() => {
                  setRenameDraft(task.title);
                  setRenaming(true);
                }}
                className="flex h-6 w-6 items-center justify-center text-[#a0a0a0] transition-colors duration-120 hover:bg-[#363636] hover:text-[#e8e8e8]"
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                ref={moreBtnRef}
                type="button"
                title="More actions"
                aria-label={`More actions for ${task.title}`}
                onClick={() => {
                  const rect = moreBtnRef.current?.getBoundingClientRect();
                  if (rect) {
                    setMenuCoords({
                      top: Math.min(window.innerHeight - 130, rect.bottom + 4),
                      left: Math.max(8, Math.min(rect.left, window.innerWidth - 188)),
                    });
                  }
                  setMenuOpen((v) => !v);
                }}
                className="flex h-6 w-6 items-center justify-center text-[#a0a0a0] transition-colors duration-120 hover:bg-[#363636] hover:text-[#e8e8e8]"
              >
                <MoreHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {(task.priority || task.due || task.subtasks_count > 0 || showProjectName) && (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-6">
            {showProjectName && (
              <span className="truncate rounded-[4px] bg-black/25 px-1.5 py-0.5 text-[11px] text-[#9b9b9b]">
                {showProjectName}
              </span>
            )}
            {task.priority && <PriorityBadge value={task.priority} />}
            {task.due && (
              <span className="rounded-[4px] bg-black/25 px-1.5 py-0.5 text-[11px] tabular-nums text-[#9b9b9b]">
                {task.due.slice(0, 10)}
              </span>
            )}
            {task.subtasks_count > 0 && (
              <span className="rounded-[4px] bg-black/25 px-1.5 py-0.5 text-[11px] tabular-nums text-[#9b9b9b]">
                {task.subtasks_done_count}/{task.subtasks_count} sub
              </span>
            )}
          </div>
        )}
      </div>

      {menuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            data-floating-picker="true"
            role="menu"
            onClick={(e) => e.stopPropagation()}
            style={{ top: menuCoords.top, left: menuCoords.left }}
            className="fixed z-[85] w-44 rounded-[6px] border border-[#373737] bg-[#252525] p-1 shadow-xl"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                openDrawer('task', task.id);
              }}
              className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[12px] text-[#e8e8e8] transition-colors hover:bg-[#2f2f2f]"
            >
              <PanelRight className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
              <span>Open in side peek</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                navigate({ page: 'tasks', taskId: task.id });
              }}
              className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[12px] text-[#e8e8e8] transition-colors hover:bg-[#2f2f2f]"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
              <span>Open full page</span>
            </button>
            <div className="my-1 border-t border-[#2f2f2f]" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenuOpen(false);
                void deleteItem('task', task.id);
              }}
              className="flex w-full items-center gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[12px] text-[#ff8a8a] transition-colors hover:bg-[#4d2424]"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete</span>
            </button>
          </div>,
          document.body,
        )}
    </>
  );
}
