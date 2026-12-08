import { useMemo, useState, type ReactNode } from 'react';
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
  items: T[];
  emptyLabel?: string;
}

export interface KanbanBoardProps<T extends { id: string }> {
  columns: KanbanColumnDef<T>[];
  getItemId?: (item: T) => string;
  onMoveItem: (itemId: string, targetColumnId: string) => void | Promise<void>;
  renderCard: (item: T) => ReactNode;
  onQuickCreate?: (columnId: string, title: string) => void | Promise<void>;
  quickCreatePlaceholder?: string;
  className?: string;
}

function DraggableKanbanCard({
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
      className={`touch-none transition-opacity duration-150 ${isDragging ? 'opacity-35' : 'opacity-100'}`}
    >
      {children}
    </div>
  );
}

function DroppableKanbanColumn<T extends { id: string }>({
  column,
  getId,
  renderCard,
  onQuickCreate,
  quickCreatePlaceholder,
}: {
  column: KanbanColumnDef<T>;
  getId: (item: T) => string;
  renderCard: (item: T) => ReactNode;
  onQuickCreate?: (columnId: string, title: string) => void | Promise<void>;
  quickCreatePlaceholder: string;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: column.id,
    data: { columnId: column.id },
  });

  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const trimmed = title.trim();
    if (!trimmed || !onQuickCreate || submitting) {
      return;
    }
    setSubmitting(true);
    try {
      await onQuickCreate(column.id, trimmed);
      setTitle('');
      setAdding(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      ref={setNodeRef}
      className={`flex min-h-[260px] w-[280px] shrink-0 flex-col rounded-lg px-1 py-1 transition-colors duration-150 ease-out ${
        isOver ? 'bg-white/[0.03]' : 'bg-transparent'
      }`}
    >
      <div className="flex items-center justify-between px-1.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          {column.accentColor && (
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: column.accentColor }}
            />
          )}
          <span className="truncate text-[13px] font-medium text-[#b8b8b8]">
            {column.title}
          </span>
        </div>
        <span className="text-[13px] tabular-nums text-[#6f6f6f]">
          {column.items.length}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-2 pt-1">
        {column.items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-3 py-6 text-center text-[13px] text-[#666666]">
            {column.emptyLabel ?? 'Drop items here'}
          </div>
        ) : (
          column.items.map((item) => {
            const itemId = getId(item);
            return (
              <DraggableKanbanCard key={itemId} id={itemId} columnId={column.id}>
                {renderCard(item)}
              </DraggableKanbanCard>
            );
          })
        )}

        {onQuickCreate && (
          <div className="mt-auto pt-1">
            {adding ? (
              <div className="rounded-md border border-white/[0.08] bg-[#222222] p-2.5">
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
                      setAdding(false);
                      setTitle('');
                    }
                  }}
                  placeholder={quickCreatePlaceholder}
                  className="w-full bg-transparent text-[13px] text-[#ececec] placeholder-[#6f6f6f] focus:outline-none"
                />
                <div className="mt-2 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAdding(false);
                      setTitle('');
                    }}
                    className="rounded p-1 text-[#8f8f8f] transition-colors duration-150 hover:bg-white/[0.06] hover:text-[#ececec]"
                    aria-label="Cancel quick add"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!title.trim() || submitting}
                    onClick={() => void handleSubmit()}
                    className="rounded-md border border-white/[0.08] bg-[#2b2b2b] px-2.5 py-1 text-[12px] font-medium text-[#ececec] transition-colors duration-150 hover:bg-[#353535] disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-[13px] font-medium text-[#8f8f8f] transition-colors duration-150 ease-out hover:bg-white/[0.04] hover:text-[#ececec]"
              >
                <Plus className="h-3.5 w-3.5" />
                New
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
  quickCreatePlaceholder = 'Title...',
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

    if (targetColumnId && targetColumnId !== sourceEntry.columnId) {
      void onMoveItem(draggedId, targetColumnId);
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className={`flex gap-4 overflow-x-auto pb-3 ${className}`}>
        {columns.map((column) => (
          <DroppableKanbanColumn
            key={column.id}
            column={column}
            getId={getId}
            renderCard={renderCard}
            onQuickCreate={onQuickCreate}
            quickCreatePlaceholder={quickCreatePlaceholder}
          />
        ))}
      </div>

      <DragOverlay>
        {activeEntry ? (
          <div className="w-[265px] rotate-[0.5deg] opacity-95 shadow-2xl">
            {renderCard(activeEntry.item)}
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export default KanbanBoard;
