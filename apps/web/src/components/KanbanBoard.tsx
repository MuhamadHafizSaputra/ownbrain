import { memo, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { Plus, X } from 'lucide-react';

export interface KanbanColumnDef<T> {
  id: string;
  title: string;
  accentColor?: string;
  columnBgClass?: string;
  columnBorderClass?: string;
  badgeClass?: string;
  cardClass?: string;
  newButtonClass?: string;
  headerActionClass?: string;
  compactEmpty?: boolean;
  countLabel?: string;
  items: T[];
  emptyLabel?: string;
}

export interface KanbanQuickComposerRenderOpts {
  columnId: string;
  onClose: () => void;
  registerCommitHandler: (fn: () => Promise<boolean>) => void;
}

export interface KanbanBoardProps<T extends { id: string }> {
  columns: KanbanColumnDef<T>[];
  getItemId?: (item: T) => string;
  onMoveItem?: (itemId: string, targetColumnId: string) => void | Promise<void>;
  renderCard: (item: T, column: KanbanColumnDef<T>) => ReactNode;
  onQuickCreate?: (columnId: string, title: string) => void | Promise<void>;
  renderQuickComposer?: (opts: KanbanQuickComposerRenderOpts) => ReactNode;
  quickCreateLabel?: string;
  quickCreatePlaceholder?: string;
  externalDndContext?: boolean;
  className?: string;
}

const DraggableKanbanCard = memo(function DraggableKanbanCard({
  id,
  columnId,
  children,
}: {
  id: string;
  columnId: string;
  children: ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({
    id,
    data: { columnId },
  });

  const style = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
      }
    : undefined;

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...listeners}
      {...attributes}
      className={`touch-none transition-opacity duration-150 ${isDragging ? 'opacity-35' : 'sb-card-vis opacity-100'}`}
    >
      {children}
    </div>
  );
});

function DroppableKanbanColumn<T extends { id: string }>({
  column,
  getId,
  renderCard,
  onQuickCreate,
  renderQuickComposer,
  quickCreateLabel,
  quickCreatePlaceholder,
}: {
  column: KanbanColumnDef<T>;
  getId: (item: T) => string;
  renderCard: (item: T, column: KanbanColumnDef<T>) => ReactNode;
  onQuickCreate?: (columnId: string, title: string) => void | Promise<void>;
  renderQuickComposer?: (opts: KanbanQuickComposerRenderOpts) => ReactNode;
  quickCreateLabel: string;
  quickCreatePlaceholder: string;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    data: { columnId: column.id },
  });

  const [addingAt, setAddingAt] = useState<'top' | 'bottom' | null>(null);
  const [composerSeq, setComposerSeq] = useState(0);
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const customCommitRef = useRef<(() => Promise<boolean>) | null>(null);

  const canQuickCreate = Boolean(renderQuickComposer || onQuickCreate);

  const handleCancel = () => {
    customCommitRef.current = null;
    setAddingAt(null);
    setTitle('');
  };

  const openComposerAt = async (position: 'top' | 'bottom') => {
    if (addingAt !== null && customCommitRef.current) {
      await customCommitRef.current();
    }
    setComposerSeq((n) => n + 1);
    setAddingAt(position);
  };

  const handleSubmit = async () => {
    const trimmed = title.trim();
    if (!trimmed || !onQuickCreate || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      await onQuickCreate(column.id, trimmed);
      setTitle('');
      setAddingAt(null);
    } finally {
      setSubmitting(false);
    }
  };

  const renderBuiltinComposer = (position: 'top' | 'bottom') => (
    <div
      key={`${position}-${composerSeq}`}
      className="rounded-[6px] border border-[#3a3a3a] bg-[#252525] p-2.5"
    >
      <input
        type="text"
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            void handleSubmit();
          } else if (e.key === 'Escape') {
            handleCancel();
          }
        }}
        placeholder={quickCreatePlaceholder}
        className="w-full bg-transparent text-[13px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:outline-none"
      />
      <div className="mt-2 flex items-center justify-end gap-1.5">
        <button
          type="button"
          onClick={handleCancel}
          className="rounded-[4px] p-1 text-[#9b9b9b] transition-colors duration-120 hover:bg-white/[0.06] hover:text-[#e8e8e8]"
          aria-label="Cancel quick add"
        >
          <X className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={!title.trim() || submitting}
          onClick={() => void handleSubmit()}
          className="rounded-[4px] bg-[#2383e2] px-2.5 py-1 text-[11px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce] disabled:opacity-40"
        >
          Add
        </button>
      </div>
    </div>
  );

  const renderComposerForPosition = (position: 'top' | 'bottom') => {
    if (renderQuickComposer) {
      return (
        <div key={`${position}-${composerSeq}`}>
          {renderQuickComposer({
            columnId: column.id,
            onClose: handleCancel,
            registerCommitHandler: (fn) => {
              customCommitRef.current = fn;
            },
          })}
        </div>
      );
    }
    return renderBuiltinComposer(position);
  };

  const bgClass = column.columnBgClass ?? 'bg-[#202020]';
  const borderClass = isOver
    ? 'border-[#2383e2]/70 ring-1 ring-[#2383e2]/40'
    : (column.columnBorderClass ?? 'border-[#2f2f2f]');
  const sizeRadiusClass = column.compactEmpty
    ? 'self-start rounded-[10px]'
    : 'min-h-[260px] rounded-[6px]';

  return (
    <div
      ref={setNodeRef}
      data-testid={`kanban-column-${column.id}`}
      className={`flex w-[280px] shrink-0 flex-col border p-2.5 transition-colors duration-120 ${sizeRadiusClass} ${bgClass} ${borderClass}`}
    >
      <div className="flex items-center justify-between gap-2 px-0.5 pb-2.5">
        <div className="flex min-w-0 items-center gap-1.5">
          {column.badgeClass ? (
            <span
              className={`inline-flex min-w-0 items-center gap-1.5 rounded-[4px] px-2 py-0.5 text-[12px] font-medium ${column.badgeClass}`}
            >
              {column.accentColor && (
                <span
                  className="h-1.5 w-1.5 shrink-0 rounded-full"
                  style={{ backgroundColor: column.accentColor }}
                />
              )}
              <span className="truncate">{column.title}</span>
            </span>
          ) : (
            <>
              {column.accentColor && (
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: column.accentColor }}
                />
              )}
              <span className="truncate text-[12px] font-semibold text-[#e8e8e8]">
                {column.title}
              </span>
            </>
          )}
          <span className="shrink-0 px-1 text-[11px] font-medium tabular-nums text-[#9b9b9b]">
            {column.countLabel ?? column.items.length}
          </span>
        </div>

        {canQuickCreate && (
          <button
            type="button"
            onClick={() => void openComposerAt('top')}
            title={quickCreateLabel}
            aria-label={`Add ${quickCreateLabel} to ${column.title}`}
            data-testid={`kanban-header-add-${column.id}`}
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] transition-colors duration-120 ${
              column.headerActionClass ??
              'text-[#9b9b9b] hover:bg-white/[0.06] hover:text-[#e8e8e8]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2">
        {canQuickCreate && addingAt === 'top' && renderComposerForPosition('top')}

        {column.items.length === 0 ? (
          addingAt === null &&
          !column.compactEmpty && (
            <div className="flex flex-1 items-center justify-center px-3 py-6 text-center text-[11px] text-[#6b6b6b]">
              {column.emptyLabel ?? 'Drop items here'}
            </div>
          )
        ) : (
          column.items.map((item) => {
            const itemId = getId(item);
            return (
              <DraggableKanbanCard key={itemId} id={itemId} columnId={column.id}>
                {renderCard(item, column)}
              </DraggableKanbanCard>
            );
          })
        )}

        {canQuickCreate && addingAt === 'bottom' && renderQuickComposer && renderComposerForPosition('bottom')}

        {canQuickCreate && (
          <div className={column.compactEmpty ? 'pt-0.5' : 'mt-auto pt-1'}>
            {addingAt === 'bottom' && !renderQuickComposer ? (
              renderBuiltinComposer('bottom')
            ) : (
              <button
                type="button"
                onClick={() => void openComposerAt('bottom')}
                data-testid={`kanban-bottom-add-${column.id}`}
                className={`flex w-full items-center gap-1.5 rounded-[7px] px-2.5 py-1.5 text-[12px] transition-colors duration-120 ${
                  column.newButtonClass ??
                  'text-[#9b9b9b] hover:bg-white/[0.05] hover:text-[#e8e8e8]'
                }`}
              >
                <Plus className="h-3.5 w-3.5" />
                {quickCreateLabel}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function KanbanBoard<T extends { id: string }>({
  columns,
  getItemId,
  onMoveItem,
  renderCard,
  onQuickCreate,
  renderQuickComposer,
  quickCreateLabel = 'New',
  quickCreatePlaceholder = 'Title...',
  externalDndContext = false,
  className = '',
}: KanbanBoardProps<T>) {
  const getId = useMemo(() => getItemId ?? ((item: T) => item.id), [getItemId]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
  );

  const itemColumnMap = useMemo(() => {
    const map = new Map<string, { columnId: string; item: T }>();
    for (const col of columns) {
      for (const item of col.items) {
        map.set(getId(item), { columnId: col.id, item });
      }
    }
    return map;
  }, [columns, getId]);

  const activeEntry = activeId ? itemColumnMap.get(activeId) : undefined;

  const handleDragStart = (event: DragStartEvent) => {
    setActiveId(String(event.active.id));
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveId(null);
    if (!over) {
      return;
    }

    const draggedId = String(active.id);
    const sourceEntry = itemColumnMap.get(draggedId);
    if (!sourceEntry) {
      return;
    }

    const overId = String(over.id);
    const overIsColumn = columns.some((c) => c.id === overId);
    const targetColumnId = overIsColumn
      ? overId
      : itemColumnMap.get(overId)?.columnId;

    if (targetColumnId && targetColumnId !== sourceEntry.columnId && onMoveItem) {
      void onMoveItem(draggedId, targetColumnId);
    }
  };

  const columnsGrid = (
    <div className={`flex gap-3 overflow-x-auto pb-3 ${className}`}>
      {columns.map((column) => (
        <DroppableKanbanColumn
          key={column.id}
          column={column}
          getId={getId}
          renderCard={renderCard}
          onQuickCreate={onQuickCreate}
          renderQuickComposer={renderQuickComposer}
          quickCreateLabel={quickCreateLabel}
          quickCreatePlaceholder={quickCreatePlaceholder}
        />
      ))}
    </div>
  );

  if (externalDndContext) {
    return columnsGrid;
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      {columnsGrid}

      <DragOverlay>
        {activeEntry ? (
          <div className="w-[260px] rounded-[8px] opacity-95 shadow-xl">
            {renderCard(
              activeEntry.item,
              columns.find((c) => c.id === activeEntry.columnId) ?? columns[0],
            )}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export default KanbanBoard;
