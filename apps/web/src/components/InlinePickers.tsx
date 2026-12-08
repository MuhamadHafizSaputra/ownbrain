import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Check, ChevronDown, Plus, Tag as TagIcon, X } from 'lucide-react';
import type { TagEntityScope } from '@second-brain/core';
import { useVault } from '../context/VaultContext';
import type {
  InlineSelectProps,
  PageHeaderProps,
  TagSelectorProps,
} from './contracts';

const STATUS_STYLE_MAP: Record<string, string> = {
  Planning: 'bg-white/[0.07] text-[#b8b8b8]',
  'To-do': 'bg-white/[0.07] text-[#b8b8b8]',
  'In Progress': 'bg-[#2383e2]/15 text-[#7bb5f0]',
  Done: 'bg-emerald-500/15 text-emerald-300',
  Archived: 'bg-white/[0.04] text-[#7a7a7a]',
  High: 'bg-rose-500/15 text-rose-300',
  Medium: 'bg-amber-500/15 text-amber-300',
  Low: 'bg-sky-500/15 text-sky-300',
  Current: 'bg-emerald-500/15 text-emerald-300',
  Next: 'bg-[#2383e2]/15 text-[#7bb5f0]',
  Future: 'bg-violet-500/15 text-violet-300',
  Past: 'bg-white/[0.06] text-[#9b9b9b]',
  Last: 'bg-white/[0.04] text-[#7a7a7a]',
};

const TAG_PALETTE: Record<string, string> = {
  blue: 'bg-[#2383e2]/15 text-[#7bb5f0]',
  green: 'bg-emerald-500/15 text-emerald-300',
  emerald: 'bg-emerald-500/15 text-emerald-300',
  purple: 'bg-purple-500/15 text-purple-300',
  violet: 'bg-violet-500/15 text-violet-300',
  amber: 'bg-amber-500/15 text-amber-300',
  yellow: 'bg-yellow-500/15 text-yellow-300',
  orange: 'bg-orange-500/15 text-orange-300',
  red: 'bg-rose-500/15 text-rose-300',
  rose: 'bg-rose-500/15 text-rose-300',
  pink: 'bg-pink-500/15 text-pink-300',
  cyan: 'bg-cyan-500/15 text-cyan-300',
  gray: 'bg-white/[0.07] text-[#b8b8b8]',
};

const FALLBACK_TAG_STYLES = [
  'bg-indigo-500/15 text-indigo-300',
  'bg-teal-500/15 text-teal-300',
  'bg-amber-500/15 text-amber-300',
  'bg-pink-500/15 text-pink-300',
  'bg-sky-500/15 text-sky-300',
];

export function getPillStyle(value: string | null | undefined): string {
  if (!value) {
    return 'bg-white/[0.05] text-[#7a7a7a]';
  }
  return STATUS_STYLE_MAP[value] ?? 'bg-white/[0.07] text-[#cccccc]';
}

export function getTagStyle(name: string, colorHint?: string): string {
  if (colorHint && TAG_PALETTE[colorHint.toLowerCase()]) {
    return TAG_PALETTE[colorHint.toLowerCase()];
  }
  if (colorHint && colorHint.startsWith('#')) {
    return 'bg-white/[0.08] text-[#ececec]';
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
    return <span className={`text-[13px] text-[#6f6f6f] ${className}`}>—</span>;
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[12px] font-medium leading-tight whitespace-nowrap ${getPillStyle(value)} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" />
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
    return <span className={`text-[13px] text-[#6f6f6f] ${className}`}>—</span>;
  }
  return (
    <span
      className={`inline-flex items-center rounded-md px-2 py-0.5 text-[12px] font-medium leading-tight whitespace-nowrap ${getPillStyle(value)} ${className}`}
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
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] font-medium leading-tight whitespace-nowrap ${getTagStyle(name, color)} ${className}`}
    >
      {name}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="rounded-sm opacity-70 transition-opacity duration-150 hover:opacity-100"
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
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.07] pb-4">
      <div>
        <h1 className="text-[28px] font-semibold leading-tight tracking-[-0.02em] text-[#ececec]">
          {title}
        </h1>
        {subtitle && (
          <p className="mt-1 text-[13px] text-[#8f8f8f]">{subtitle}</p>
        )}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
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
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.08]">
          <div className="h-full w-0 rounded-full bg-emerald-500" />
        </div>
        {showLabel && <span className="text-[12px] tabular-nums text-[#6f6f6f]">—</span>}
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, Math.round(completion)));

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.08]"
        title={
          totalCount !== undefined && completedCount !== undefined
            ? `${completedCount}/${totalCount} completed (${pct}%)`
            : `${pct}% completed`
        }
      >
        <div
          className="h-full rounded-full bg-emerald-500 transition-[width] duration-150 ease-out"
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className="text-[12px] font-medium tabular-nums text-emerald-400">{pct}%</span>
      )}
    </div>
  );
}

function usePopoverAnchor(open: boolean, onClose: () => void) {
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; minWidth: number }>({
    top: 0,
    left: 0,
    minWidth: 160,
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
      const openAbove = rect.bottom + estimatedHeight > viewportH && rect.top > estimatedHeight;
      const top = openAbove ? Math.max(8, rect.top - 4) : Math.min(viewportH - 16, rect.bottom + 4);
      const left = Math.max(8, Math.min(rect.left, viewportW - 240));
      setCoords({
        top,
        left,
        minWidth: Math.max(168, rect.width),
      });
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
      onClose();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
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
  }, [open, onClose]);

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
        className={`group inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[13px] transition-colors duration-150 ease-out hover:bg-white/[0.06] ${className}`}
      >
        {value ? (
          renderOption ? (
            renderOption(value)
          ) : (
            <StatusBadge value={value} />
          )
        ) : (
          <span className="text-[#6f6f6f] group-hover:text-[#9b9b9b]">{placeholder}</span>
        )}
        <ChevronDown className="h-3 w-3 text-[#666666] opacity-0 transition-opacity duration-150 group-hover:opacity-100" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: coords.top, left: coords.left, minWidth: coords.minWidth }}
            className="fixed z-[80] max-h-64 overflow-y-auto rounded-lg border border-white/[0.09] bg-[#242424] p-1 shadow-2xl"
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
                  className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors duration-150 hover:bg-white/[0.06] ${
                    selected ? 'bg-white/[0.06]' : ''
                  }`}
                >
                  <span>{renderOption ? renderOption(opt) : <StatusBadge value={opt} />}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-[#ececec]" />}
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
                className="mt-1 flex w-full items-center gap-2 border-t border-white/[0.07] px-2 py-1.5 text-[13px] text-[#8f8f8f] transition-colors duration-150 hover:bg-white/[0.06] hover:text-[#ececec]"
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
  const { tags, addTag } = useVault();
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
        className="inline-flex min-h-[26px] flex-wrap items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-[13px] transition-colors duration-150 ease-out hover:bg-white/[0.06]"
      >
        {selectedValues.length > 0 ? (
          selectedValues.map((tagName) => (
            <TagPill key={tagName} name={tagName} color={colorForName(tagName)} />
          ))
        ) : (
          <span className="inline-flex items-center gap-1 text-[#6f6f6f]">
            <TagIcon className="h-3 w-3" />
            Add tag
          </span>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: coords.top, left: coords.left, minWidth: Math.max(220, coords.minWidth) }}
            className="fixed z-[80] rounded-lg border border-white/[0.09] bg-[#242424] p-1.5 shadow-2xl"
          >
            <div className="max-h-52 space-y-0.5 overflow-y-auto">
              {options.map((opt) => {
                const active = selectedValues.includes(opt.name);
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => toggleTag(opt.name)}
                    className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-[13px] transition-colors duration-150 hover:bg-white/[0.06] ${
                      active ? 'bg-white/[0.06]' : ''
                    }`}
                  >
                    <TagPill name={opt.name} color={opt.color} />
                    {active && <Check className="h-3.5 w-3.5 text-[#ececec]" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-1.5 border-t border-white/[0.07] pt-1.5">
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
                  className="w-full rounded-md border border-white/[0.08] bg-[#191919] px-2 py-1 text-[13px] text-[#ececec] placeholder-[#6e6e6e] focus:border-white/25 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!newTagName.trim() || creating}
                  onClick={() => void handleCreateTag()}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-white/[0.08] bg-[#2b2b2b] px-2 text-[12px] font-medium text-[#ececec] transition-colors duration-150 hover:bg-[#353535] disabled:opacity-40"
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
    if (includeTime) {
      return value.length >= 16 ? value.slice(0, 16) : `${value.slice(0, 10)}T09:00`;
    }
    return value.slice(0, 10);
  }, [value, includeTime]);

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
              onChange(new Date(raw).toISOString());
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
          className="rounded-md border border-white/[0.1] bg-[#202020] px-1.5 py-0.5 text-[13px] tabular-nums text-[#ececec] focus:border-white/25 focus:outline-none"
        />
        {value && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onChange(null);
              setEditing(false);
            }}
            className="rounded p-0.5 text-[#8f8f8f] transition-colors duration-150 hover:bg-white/[0.06] hover:text-[#ececec]"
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
      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-[13px] tabular-nums transition-colors duration-150 ease-out hover:bg-white/[0.06] ${
        value ? 'text-[#d4d4d4]' : 'text-[#6f6f6f]'
      } ${className}`}
    >
      <Calendar className="h-3 w-3 opacity-70" />
      <span>{value ? (includeTime ? value.replace('T', ' ').slice(0, 16) : value.slice(0, 10)) : placeholder}</span>
    </button>
  );
}
