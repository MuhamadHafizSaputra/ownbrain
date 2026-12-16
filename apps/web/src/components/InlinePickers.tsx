import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Calendar, Check, ChevronDown, Plus, Tag as TagIcon, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import type { TagEntityScope } from '@second-brain/core';
import { useVaultActions, useVaultData } from '../context/VaultContext';
import type {
  InlineSelectProps,
  PageHeaderProps,
  TagSelectorProps,
} from './contracts';

const STATUS_STYLE_MAP: Record<string, string> = {
  Planning: 'bg-[#373737] text-[#d4d4d4]',
  'To-do': 'bg-[#373737] text-[#d4d4d4]',
  Future: 'bg-[#373737] text-[#d4d4d4]',
  Past: 'bg-[#373737] text-[#d4d4d4]',
  'In Progress': 'bg-[#1d3a4f] text-[#7cc4fa]',
  Current: 'bg-[#1d3a4f] text-[#7cc4fa]',
  Done: 'bg-[#1d3b2c] text-[#6fcf97]',
  Low: 'bg-[#1d3b2c] text-[#6fcf97]',
  High: 'bg-[#4d2424] text-[#ff8a8a]',
  Medium: 'bg-[#4a3b1f] text-[#f2c94c]',
  Last: 'bg-[#4a3b1f] text-[#f2c94c]',
  Next: 'bg-[#36264d] text-[#c29ffa]',
  Archived: 'bg-[#2a2a2a] text-[#7f7f7f]',
};

const TAG_PALETTE: Record<string, string> = {
  blue: 'bg-[#1d3a4f] text-[#7cc4fa]',
  green: 'bg-[#1d3b2c] text-[#6fcf97]',
  emerald: 'bg-[#1d3b2c] text-[#6fcf97]',
  purple: 'bg-[#36264d] text-[#c29ffa]',
  violet: 'bg-[#36264d] text-[#c29ffa]',
  amber: 'bg-[#4a3b1f] text-[#f2c94c]',
  yellow: 'bg-[#4a3b1f] text-[#f2c94c]',
  orange: 'bg-[#4a311f] text-[#f5a962]',
  red: 'bg-[#4d2424] text-[#ff8a8a]',
  rose: 'bg-[#4d2424] text-[#ff8a8a]',
  pink: 'bg-[#4a243b] text-[#f59ac4]',
  cyan: 'bg-[#1d3a4f] text-[#7cc4fa]',
  gray: 'bg-[#373737] text-[#d4d4d4]',
};

const FALLBACK_TAG_STYLES = [
  'bg-[#1d3a4f] text-[#7cc4fa]',
  'bg-[#1d3b2c] text-[#6fcf97]',
  'bg-[#4a3b1f] text-[#f2c94c]',
  'bg-[#36264d] text-[#c29ffa]',
  'bg-[#373737] text-[#d4d4d4]',
];

export function getPillStyle(value: string | null | undefined): string {
  if (!value) {
    return 'bg-[#2a2a2a] text-[#9b9b9b]';
  }
  return STATUS_STYLE_MAP[value] ?? 'bg-[#373737] text-[#d4d4d4]';
}

export function getTagStyle(name: string, colorHint?: string): string {
  if (colorHint && TAG_PALETTE[colorHint.toLowerCase()]) {
    return TAG_PALETTE[colorHint.toLowerCase()];
  }
  if (colorHint && colorHint.startsWith('#')) {
    return 'bg-[#373737] text-[#d4d4d4]';
  }
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return FALLBACK_TAG_STYLES[Math.abs(hash) % FALLBACK_TAG_STYLES.length];
}

export function StatusBadge({
  value,
  className = '',
}: {
  value: string | null | undefined;
  className?: string;
}) {
  if (!value) {
    return <span className={`text-[11px] text-[#6b6b6b] ${className}`}>—</span>;
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium leading-tight whitespace-nowrap ${getPillStyle(value)} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-90" />
      {value}
    </span>
  );
}

export function PriorityBadge({
  value,
  className = '',
}: {
  value: string | null | undefined;
  className?: string;
}) {
  if (!value) {
    return <span className={`text-[11px] text-[#6b6b6b] ${className}`}>—</span>;
  }
  return (
    <span
      className={`inline-flex items-center rounded-[4px] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-tight whitespace-nowrap ${getPillStyle(value)} ${className}`}
    >
      {value}
    </span>
  );
}

export function TagPill({
  name,
  color,
  onRemove,
  className = '',
}: {
  name: string;
  color?: string;
  onRemove?: () => void;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 font-mono text-[11px] font-medium leading-tight whitespace-nowrap ${getTagStyle(name, color)} ${className}`}
    >
      {name}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="rounded-full opacity-75 transition-opacity duration-120 hover:opacity-100"
          aria-label={`Remove ${name}`}
        >
          <X className="h-2.5 w-2.5" />
        </button>
      )}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-[#2f2f2f] pb-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="font-mono text-[28px] leading-[36px] font-bold text-[#e8e8e8]">
          {title}
        </h1>
        {subtitle && (
          <p className="font-mono text-[12px] tabular-nums text-[#9b9b9b]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

function formatCompletionLabel(clamped: number): string {
  const fixed = Number(clamped.toFixed(2));
  return Number.isInteger(fixed) ? `${Math.round(fixed)}%` : `${fixed.toFixed(2)}%`;
}

export function CompletionBar({
  completion,
  completedCount,
  totalCount,
  showLabel = true,
  className = '',
}: {
  completion: number | null;
  completedCount?: number;
  totalCount?: number;
  showLabel?: boolean;
  className?: string;
}) {
  if (completion === null || completion === undefined) {
    return (
      <div className={`flex items-center gap-2 ${className}`}>
        <div className="h-1 w-16 overflow-hidden rounded-full bg-[#373737]">
          <div className="h-full w-0 rounded-full bg-[#4dab9a]" />
        </div>
        {showLabel && <span className="text-[12px] tabular-nums text-[#6b6b6b]">—</span>}
      </div>
    );
  }

  const clamped = Math.max(0, Math.min(100, completion));
  const label = formatCompletionLabel(clamped);

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="h-1 w-16 overflow-hidden rounded-full bg-[#373737]"
        title={
          totalCount !== undefined && completedCount !== undefined
            ? `${completedCount}/${totalCount} completed (${label})`
            : `${label} completed`
        }
      >
        <div
          className="h-full rounded-full bg-[#4dab9a] transition-[width] duration-150 ease-out"
          style={{ width: `${clamped}%` }}
        />
      </div>
      {showLabel && (
        <span className="font-mono text-[12px] font-medium tabular-nums text-[#4dab9a]">
          {label}
        </span>
      )}
    </div>
  );
}

function usePopoverAnchor(open: boolean, onClose: () => void) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  const [coords, setCoords] = useState<{
    top?: number;
    bottom?: number;
    left: number;
    minWidth: number;
    maxHeight: number;
  }>({
    top: 0,
    left: 0,
    minWidth: 160,
    maxHeight: 260,
  });

  useEffect(() => {
    if (!open) {
      return;
    }

    const updatePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) {
        return;
      }
      const viewportH = window.innerHeight;
      const viewportW = window.innerWidth;
      const estimatedHeight = 260;
      const spaceBelow = viewportH - rect.bottom - 8;
      const spaceAbove = rect.top - 8;
      const openAbove = spaceBelow < estimatedHeight && spaceAbove > spaceBelow;
      const left = Math.max(8, Math.min(rect.left, viewportW - 240));

      if (openAbove) {
        setCoords({
          bottom: Math.max(8, viewportH - rect.top + 4),
          left,
          minWidth: Math.max(168, rect.width),
          maxHeight: Math.min(280, Math.max(120, spaceAbove)),
        });
      } else {
        setCoords({
          top: Math.max(8, rect.bottom + 4),
          left,
          minWidth: Math.max(168, rect.width),
          maxHeight: Math.min(280, Math.max(120, spaceBelow)),
        });
      }
    };

    updatePosition();

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      onCloseRef.current();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCloseRef.current();
      }
    };

    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open]);

  return { triggerRef, menuRef, coords };
}

export function InlineSelect<T extends string>({
  value,
  options,
  placeholder = 'Select...',
  allowNull = false,
  onChange,
  renderOption,
  className = '',
}: InlineSelectProps<T> & {
  renderOption?: (option: T) => ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const { triggerRef, menuRef, coords } = usePopoverAnchor(open, () => setOpen(false));

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className={`group inline-flex items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-left text-[12px] transition-colors duration-120 ease-out hover:bg-white/[0.06] ${className}`}
      >
        {value ? (
          renderOption ? (
            renderOption(value)
          ) : (
            <StatusBadge value={value} />
          )
        ) : (
          <span className="text-[#6b6b6b] group-hover:text-[#e8e8e8]">{placeholder}</span>
        )}
        <ChevronDown className="h-3 w-3 text-[#6b6b6b] opacity-0 transition-opacity duration-120 group-hover:opacity-100" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            data-floating-picker="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              ...(coords.top !== undefined ? { top: coords.top } : {}),
              ...(coords.bottom !== undefined ? { bottom: coords.bottom } : {}),
              left: coords.left,
              minWidth: coords.minWidth,
              maxHeight: coords.maxHeight,
            }}
            className="fixed z-[80] overflow-y-auto rounded-[6px] border border-[#373737] bg-[#252525] p-1 shadow-lg"
          >
            {options.map((opt) => {
              const selected = opt === value;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onChange(opt);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-[12px] transition-colors duration-120 hover:bg-[#2c2c2c] ${
                    selected ? 'bg-[#2f2f2f]' : ''
                  }`}
                >
                  <span>{renderOption ? renderOption(opt) : <StatusBadge value={opt} />}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-[#e8e8e8]" />}
                </button>
              );
            })}
            {allowNull && (
              <button
                type="button"
                onClick={() => {
                  onChange(null);
                  setOpen(false);
                }}
                className="mt-1 flex w-full items-center gap-2 border-t border-[#2f2f2f] px-2 py-1.5 text-[12px] text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
              >
                <X className="h-3 w-3" />
                Clear
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

export function TagSelector({
  scope,
  value,
  multiple = true,
  onChange,
}: TagSelectorProps) {
  const { tags } = useVaultData();
  const { addTag } = useVaultActions();
  const [open, setOpen] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [creating, setCreating] = useState(false);
  const { triggerRef, menuRef, coords } = usePopoverAnchor(open, () => setOpen(false));

  const selectedValues = useMemo(() => {
    if (Array.isArray(value)) {
      return value;
    }
    return value ? [value] : [];
  }, [value]);

  const options = useMemo(() => {
    const scopeOptions = tags[scope as TagEntityScope] ?? [];
    const byName = new Map(scopeOptions.map((opt) => [opt.name, opt]));
    for (const current of selectedValues) {
      if (!byName.has(current)) {
        byName.set(current, { name: current, color: 'gray' });
      }
    }
    return Array.from(byName.values());
  }, [tags, scope, selectedValues]);

  const colorForName = (name: string): string | undefined =>
    options.find((opt) => opt.name === name)?.color;

  const toggleTag = (name: string) => {
    if (!multiple) {
      onChange(selectedValues[0] === name ? null : name);
      setOpen(false);
      return;
    }
    const exists = selectedValues.includes(name);
    const next = exists
      ? selectedValues.filter((item) => item !== name)
      : [...selectedValues, name];
    onChange(next);
  };

  const handleCreateTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed || creating) {
      return;
    }
    setCreating(true);
    try {
      await addTag(scope, trimmed);
      setNewTagName('');
      if (!multiple) {
        onChange(trimmed);
        setOpen(false);
      } else if (!selectedValues.includes(trimmed)) {
        onChange([...selectedValues, trimmed]);
      }
    } finally {
      setCreating(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((prev) => !prev);
        }}
        className="inline-flex min-h-[26px] flex-wrap items-center gap-1 rounded-[4px] px-1.5 py-0.5 text-left text-[12px] transition-colors duration-120 ease-out hover:bg-white/[0.06]"
      >
        {selectedValues.length > 0 ? (
          selectedValues.map((tagName) => (
            <TagPill key={tagName} name={tagName} color={colorForName(tagName)} />
          ))
        ) : (
          <span className="inline-flex items-center gap-1 text-[#6b6b6b] hover:text-[#e8e8e8]">
            <TagIcon className="h-3 w-3" />
            Add tag
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            data-floating-picker="true"
            onClick={(e) => e.stopPropagation()}
            style={{
              ...(coords.top !== undefined ? { top: coords.top } : {}),
              ...(coords.bottom !== undefined ? { bottom: coords.bottom } : {}),
              left: coords.left,
              minWidth: Math.max(220, coords.minWidth),
              maxHeight: coords.maxHeight,
            }}
            className="fixed z-[80] flex flex-col overflow-hidden rounded-[6px] border border-[#373737] bg-[#252525] p-1.5 shadow-lg"
          >
            <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto">
              {options.map((opt) => {
                const active = selectedValues.includes(opt.name);
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => toggleTag(opt.name)}
                    className={`flex w-full items-center justify-between gap-2 rounded-[4px] px-2 py-1.5 text-[12px] transition-colors duration-120 hover:bg-[#2c2c2c] ${
                      active ? 'bg-[#2f2f2f]' : ''
                    }`}
                  >
                    <TagPill name={opt.name} color={opt.color} />
                    {active && <Check className="h-3.5 w-3.5 text-[#e8e8e8]" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-1.5 border-t border-[#2f2f2f] pt-1.5">
              <div className="flex items-center gap-1">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleCreateTag();
                    }
                  }}
                  placeholder="+ Create new tag..."
                  className="w-full rounded-[4px] border border-[#373737] bg-[#191919] px-2 py-1 text-[12px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:border-[#2383e2] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!newTagName.trim() || creating}
                  onClick={() => void handleCreateTag()}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[4px] border border-[#373737] bg-[#202020] px-2 text-[11px] font-medium text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c] disabled:opacity-40"
                >
                  <Plus className="h-3 w-3" />
                  Add
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

const DATE_ONLY_RE = /^\d{4}-\d{2}-\d{2}$/;
const HAS_TIMEZONE_RE = /(?:[zZ]|[+-]\d{2}:?\d{2})$/;
const NAIVE_DATETIME_RE = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatLocalDateParts(date: Date): { datePart: string; timePart: string } {
  return {
    datePart: `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`,
    timePart: `${pad2(date.getHours())}:${pad2(date.getMinutes())}`,
  };
}

function formatValueForDatetimeLocal(value: string): string {
  if (DATE_ONLY_RE.test(value)) {
    return `${value}T09:00`;
  }
  if (value.includes('T') && HAS_TIMEZONE_RE.test(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      const { datePart, timePart } = formatLocalDateParts(parsed);
      return `${datePart}T${timePart}`;
    }
  }
  const naiveMatch = NAIVE_DATETIME_RE.exec(value);
  if (naiveMatch) {
    return `${naiveMatch[1]}T${naiveMatch[2]}`;
  }
  return value.length >= 16 ? value.slice(0, 16) : `${value.slice(0, 10)}T09:00`;
}

function formatValueForDateInput(value: string): string {
  if (DATE_ONLY_RE.test(value)) {
    return value;
  }
  if (value.includes('T') && HAS_TIMEZONE_RE.test(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return formatLocalDateParts(parsed).datePart;
    }
  }
  const naiveMatch = NAIVE_DATETIME_RE.exec(value);
  if (naiveMatch) {
    return naiveMatch[1];
  }
  return value.slice(0, 10);
}

function formatValueForDisplay(value: string, includeTime: boolean): string {
  if (DATE_ONLY_RE.test(value)) {
    return value;
  }
  if (value.includes('T') && HAS_TIMEZONE_RE.test(value)) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      const { datePart, timePart } = formatLocalDateParts(parsed);
      return includeTime ? `${datePart} ${timePart}` : datePart;
    }
  }
  const naiveMatch = NAIVE_DATETIME_RE.exec(value);
  if (naiveMatch) {
    return includeTime ? `${naiveMatch[1]} ${naiveMatch[2]}` : naiveMatch[1];
  }
  return includeTime ? value.replace('T', ' ').slice(0, 16) : value.slice(0, 10);
}

export function InlineDatePicker({
  value,
  onChange,
  placeholder = 'Set date',
  includeTime = false,
  className = '',
}: {
  value: string | null;
  onChange: (next: string | null) => void;
  placeholder?: string;
  includeTime?: boolean;
  className?: string;
}) {
  const [editing, setEditing] = useState(false);

  const normalizedInputValue = useMemo(() => {
    if (!value) {
      return '';
    }
    return includeTime
      ? formatValueForDatetimeLocal(value)
      : formatValueForDateInput(value);
  }, [value, includeTime]);

  const displayLabel = useMemo(() => {
    if (!value) {
      return placeholder;
    }
    return formatValueForDisplay(value, includeTime);
  }, [value, includeTime, placeholder]);

  if (editing) {
    return (
      <div
        className={`inline-flex items-center gap-1 ${className}`}
        onClick={(e) => e.stopPropagation()}
      >
        <input
          type={includeTime ? 'datetime-local' : 'date'}
          autoFocus
          value={normalizedInputValue}
          onChange={(e) => {
            const raw = e.target.value;
            if (!raw) {
              onChange(null);
            } else if (includeTime) {
              const parsed = new Date(raw);
              if (!Number.isNaN(parsed.getTime())) {
                onChange(parsed.toISOString());
              }
            } else {
              onChange(raw);
            }
          }}
          onBlur={() => setEditing(false)}
          onKeyDown={(e) => {
            if (e.key === 'Escape' || e.key === 'Enter') {
              setEditing(false);
            }
          }}
          className="rounded-[4px] border border-[#373737] bg-[#191919] px-1.5 py-0.5 text-[12px] tabular-nums text-[#e8e8e8] focus:border-[#2383e2] focus:outline-none"
        />
        {value && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onChange(null);
              setEditing(false);
            }}
            className="rounded-[4px] p-0.5 text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
            aria-label="Clear date"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setEditing(true);
      }}
      className={`inline-flex items-center gap-1.5 rounded-[4px] px-1.5 py-0.5 text-[12px] tabular-nums transition-colors duration-120 ease-out hover:bg-white/[0.06] ${
        value ? 'text-[#e8e8e8]' : 'text-[#6b6b6b]'
      } ${className}`}
    >
      <Calendar className="h-3 w-3 opacity-75" />
      <span>{displayLabel}</span>
    </button>
  );
}
