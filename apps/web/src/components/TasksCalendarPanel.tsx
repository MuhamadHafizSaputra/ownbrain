import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import FullCalendar from '@fullcalendar/react';
import dayGridPlugin from '@fullcalendar/daygrid';
import timeGridPlugin from '@fullcalendar/timegrid';
import interactionPlugin, {
  type DateClickArg,
  type EventResizeDoneArg,
} from '@fullcalendar/interaction';
import type {
  DayCellContentArg,
  EventClickArg,
  EventContentArg,
  EventDropArg,
  EventInput,
  EventMountArg,
} from '@fullcalendar/core';
import { ArrowUpRight, Check, FolderKanban, Plus } from 'lucide-react';
import type { TaskWithStats } from '@second-brain/core';
import { PriorityBadge, StatusBadge } from './InlinePickers';

export interface CalendarEventContextMenuPayload {
  x: number;
  y: number;
  task: TaskWithStats;
}

export interface TasksCalendarPanelProps {
  events: EventInput[];
  onDateClick: (arg: DateClickArg) => void;
  onDayAddClick?: (dateIso: string) => void;
  onEventClick: (arg: EventClickArg) => void;
  onEventContextMenu?: (payload: CalendarEventContextMenuPayload) => void;
  onEventDrop: (arg: EventDropArg) => void;
  onEventResize: (arg: EventResizeDoneArg) => void;
  onInteractionStart: () => void;
  onInteractionStop: () => void;
}

function formatLocalDateIso(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function CalendarDayCellContent({
  arg,
  onDayAddClick,
}: {
  arg: DayCellContentArg;
  onDayAddClick?: (dateIso: string) => void;
}) {
  const spanRef = useRef<HTMLSpanElement | null>(null);
  const [topEl, setTopEl] = useState<HTMLElement | null>(null);

  useLayoutEffect(() => {
    if (!arg.view.type.startsWith('dayGrid')) {
      setTopEl(null);
      return;
    }
    const parentTop = spanRef.current?.closest('.fc-daygrid-day-top');
    if (parentTop instanceof HTMLElement) {
      setTopEl(parentTop);
    }
  }, [arg.view.type]);

  const dateIso = formatLocalDateIso(arg.date);

  const addButton =
    onDayAddClick && topEl ? (
      <button
        type="button"
        data-testid="calendar-day-add"
        aria-label={`Add task on ${dateIso}`}
        title={`Add task on ${dateIso}`}
        onMouseDown={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          onDayAddClick(dateIso);
        }}
        className="flex h-5 w-5 items-center justify-center rounded-[4px] border border-[#363636] bg-[#252525] text-[#9b9b9b] opacity-0 transition-opacity duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8] group-hover/daycell:opacity-100 focus-visible:opacity-100"
      >
        <Plus className="h-3 w-3" aria-hidden="true" />
      </button>
    ) : null;

  return (
    <>
      <span ref={spanRef}>{arg.dayNumberText}</span>
      {topEl && addButton ? createPortal(addButton, topEl) : null}
    </>
  );
}

function renderCalendarEventContent(arg: EventContentArg) {
  const task = arg.event.extendedProps.task as TaskWithStats | undefined;
  const judul = task?.judul ?? null;
  const priority = task?.priority ?? null;
  const projectTitle = task?.project_title ?? null;
  const isDone = judul === 'Done';

  return (
    <div className="flex w-full min-w-0 flex-col gap-1 py-0.5 text-left">
      <div className="flex min-w-0 items-start gap-1">
        {isDone ? (
          <Check className="mt-0.5 h-3 w-3 shrink-0 text-[#4dab9a]" aria-hidden="true" />
        ) : (
          <ArrowUpRight className="mt-0.5 h-3 w-3 shrink-0 text-[#e07b39]" aria-hidden="true" />
        )}
        <span
          className={`truncate font-mono text-[12px] font-medium leading-snug ${
            isDone ? 'text-[#9b9b9b] line-through' : 'text-[#e8e8e8]'
          }`}
          title={arg.event.title}
        >
          {arg.event.title}
        </span>
      </div>

      {projectTitle && (
        <div
          className="flex min-w-0 items-center gap-1 pl-4 text-[11px] leading-tight text-[#9b9b9b]"
          title={projectTitle}
        >
          <FolderKanban className="h-3 w-3 shrink-0 text-[#9b9b9b]" aria-hidden="true" />
          <span className="truncate">{projectTitle}</span>
        </div>
      )}

      {(priority || judul) && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5 pl-4">
          {priority && <PriorityBadge value={priority} className="text-[10px]" />}
          {judul && <StatusBadge value={judul} className="text-[10px]" />}
        </div>
      )}
    </div>
  );
}

export function TasksCalendarPanel({
  events,
  onDateClick,
  onDayAddClick,
  onEventClick,
  onEventContextMenu,
  onEventDrop,
  onEventResize,
  onInteractionStart,
  onInteractionStop,
}: TasksCalendarPanelProps) {
  const onEventContextMenuRef = useRef(onEventContextMenu);
  const taskByIdRef = useRef<Map<string, TaskWithStats>>(new Map());
  const contextMenuListenersRef = useRef<WeakMap<HTMLElement, (e: MouseEvent) => void>>(
    new WeakMap(),
  );

  useEffect(() => {
    onEventContextMenuRef.current = onEventContextMenu;
  }, [onEventContextMenu]);

  useEffect(() => {
    const nextMap = new Map<string, TaskWithStats>();
    for (const ev of events) {
      const task = ev.extendedProps?.task as TaskWithStats | undefined;
      if (ev.id && task) {
        nextMap.set(String(ev.id), task);
      }
    }
    taskByIdRef.current = nextMap;
  }, [events]);

  const handleEventDidMount = useCallback((info: EventMountArg) => {
    const prev = contextMenuListenersRef.current.get(info.el);
    if (prev) {
      info.el.removeEventListener('contextmenu', prev);
    }
    const listener = (e: MouseEvent) => {
      const cb = onEventContextMenuRef.current;
      const task =
        taskByIdRef.current.get(info.event.id) ??
        (info.event.extendedProps.task as TaskWithStats | undefined);
      if (!cb || !task) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      cb({ x: e.clientX, y: e.clientY, task });
    };
    contextMenuListenersRef.current.set(info.el, listener);
    info.el.addEventListener('contextmenu', listener);
  }, []);

  const handleEventWillUnmount = useCallback((info: EventMountArg) => {
    const listener = contextMenuListenersRef.current.get(info.el);
    if (listener) {
      info.el.removeEventListener('contextmenu', listener);
      contextMenuListenersRef.current.delete(info.el);
    }
  }, []);

  return (
    <FullCalendar
      plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
      initialView="dayGridMonth"
      headerToolbar={{
        left: 'title',
        center: '',
        right: 'dayGridMonth,timeGridWeek prev,today,next',
      }}
      editable={true}
      selectable={false}
      dayMaxEvents={4}
      height="auto"
      fixedMirrorParent={typeof document !== 'undefined' ? document.body : undefined}
      dayCellClassNames="group/daycell"
      dayCellContent={(arg) => (
        <CalendarDayCellContent arg={arg} onDayAddClick={onDayAddClick} />
      )}
      events={events}
      eventContent={renderCalendarEventContent}
      eventDidMount={handleEventDidMount}
      eventWillUnmount={handleEventWillUnmount}
      dateClick={onDateClick}
      eventClick={onEventClick}
      eventDragStart={onInteractionStart}
      eventDragStop={onInteractionStop}
      eventResizeStart={onInteractionStart}
      eventResizeStop={onInteractionStop}
      eventDrop={onEventDrop}
      eventResize={onEventResize}
    />
  );
}

export default TasksCalendarPanel;
