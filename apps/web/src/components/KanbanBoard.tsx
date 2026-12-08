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
      className={`flex min-h-[260px] w-[290px] shrink-0 flex-col rounded-lg border p-3.5 transition-colors duration-state-change ease-state-change ${
        isOver
          ? 'border-dark-tertiary/60 bg-dark-surface/50'
          : 'border-light-surface/20 bg-dark-surface/35'
      }`}
    >
      <div className="flex items-center justify-between px-0.5 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          {column.accentColor && (
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: column.accentColor }}
            />
          )}
          <span className="truncate font-title text-title-md text-light-surface">
            {column.title}
          </span>
        </div>
        <span className="rounded-full bg-dark-surface/45 px-2.5 py-0.5 font-body text-label-sm tabular-nums text-light-surface">
          {column.items.length}
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-2.5">
        {column.items.length === 0 ? (
          <div className="flex flex-1 items-center justify-center px-3 py-6 text-center text-label-sm text-light-surface/60">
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
              <div className="rounded-lg border border-light-surface/20 bg-dark-surface/55 p-2.5">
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
                  className="w-full bg-transparent text-body-md text-light-surface placeholder-light-surface/60 focus:outline-none"
                />
                <div className="mt-2 flex items-center justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAdding(false);
                      setTitle('');
                    }}
                    className="rounded p-1 text-light-surface/75 transition-colors duration-state-change hover:bg-light-surface/15 hover:text-light-surface"
                    aria-label="Cancel quick add"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled={!title.trim() || submitting}
                    onClick={() => void handleSubmit()}
                    className="rounded-full bg-light-surface px-3 py-1 text-label-sm font-medium text-light-on-surface transition-colors duration-state-change hover:bg-light-surface/90 disabled:opacity-40"
                  >
                    Add
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAdding(true)}
                className="flex w-full items-center gap-1.5 rounded-md px-2.5 py-1.5 font-body text-label-lg text-light-surface/85 transition-colors duration-state-change ease-state-change hover:bg-light-surface/15 hover:text-light-surface"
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
