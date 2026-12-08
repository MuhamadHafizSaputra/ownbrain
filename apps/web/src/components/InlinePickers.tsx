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
  Planning: 'bg-dark-surface/55 text-light-surface',
  'To-do': 'bg-dark-surface/55 text-light-surface',
  'In Progress': 'bg-dark-tertiary text-dark-on-tertiary',
  Done: 'bg-dark-secondary text-dark-on-secondary',
  Archived: 'bg-light-surface/10 text-light-surface/65',
  High: 'bg-dark-error-container text-dark-on-error-container',
  Medium: 'bg-dark-surface/55 text-light-surface',
  Low: 'bg-dark-surface/45 text-light-surface/85',
  Current: 'bg-dark-secondary text-dark-on-secondary',
  Next: 'bg-light-surface/15 text-light-surface',
  Future: 'bg-dark-tertiary-container/35 text-dark-tertiary',
  Past: 'bg-light-surface/10 text-light-surface/70',
  Last: 'bg-light-surface/10 text-light-surface/60',
};

const TAG_PALETTE: Record<string, string> = {
  blue: 'bg-dark-tertiary text-dark-on-tertiary',
  green: 'bg-dark-secondary text-dark-on-secondary',
  emerald: 'bg-dark-secondary text-dark-on-secondary',
  purple: 'bg-purple-400/20 text-purple-200',
  violet: 'bg-violet-400/20 text-violet-200',
  amber: 'bg-dark-primary/25 text-dark-primary',
  yellow: 'bg-amber-400/20 text-amber-200',
  orange: 'bg-dark-primary/25 text-dark-primary',
  red: 'bg-dark-error-container text-dark-on-error-container',
  rose: 'bg-dark-error-container text-dark-on-error-container',
  pink: 'bg-pink-400/20 text-pink-200',
  cyan: 'bg-dark-tertiary text-dark-on-tertiary',
  gray: 'bg-light-surface/15 text-light-surface/90',
};

const FALLBACK_TAG_STYLES = [
  'bg-dark-tertiary text-dark-on-tertiary',
  'bg-dark-secondary text-dark-on-secondary',
  'bg-dark-primary/25 text-dark-primary',
  'bg-light-surface/15 text-light-surface',
  'bg-dark-secondary-container text-dark-secondary',
];

export function getPillStyle(value: string | null | undefined): string {
  if (!value) {
    return 'bg-dark-surface/45 text-light-surface/65';
  }
  return STATUS_STYLE_MAP[value] ?? 'bg-dark-surface/55 text-light-surface';
}

export function getTagStyle(name: string, colorHint?: string): string {
  if (colorHint && TAG_PALETTE[colorHint.toLowerCase()]) {
    return TAG_PALETTE[colorHint.toLowerCase()];
  }
  if (colorHint && colorHint.startsWith('#')) {
    return 'bg-light-surface/15 text-light-surface';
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
    return <span className={`text-label-sm text-light-surface/60 ${className}`}>—</span>;
  }
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-body text-label-sm leading-tight whitespace-nowrap ${getPillStyle(value)} ${className}`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-85" />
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
    return <span className={`text-label-sm text-light-surface/60 ${className}`}>—</span>;
  }
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-body text-label-sm leading-tight whitespace-nowrap ${getPillStyle(value)} ${className}`}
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
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-body text-label-sm leading-tight whitespace-nowrap ${getTagStyle(name, color)} ${className}`}
    >
      {name}
      {onRemove && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRemove();
          }}
          className="rounded-full opacity-75 transition-opacity duration-state-change hover:opacity-100"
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
    <div className="mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-light-surface/15 pb-4">
      <div className="flex flex-wrap items-baseline gap-3">
        <h1 className="font-headline text-headline-lg font-bold text-light-surface">
          {title}
        </h1>
        {subtitle && (
          <p className="font-body text-label-sm tabular-nums text-light-surface/75">{subtitle}</p>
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
        <div className="h-1.5 w-16 overflow-hidden rounded-full bg-light-surface/20">
          <div className="h-full w-0 rounded-full bg-dark-secondary" />
        </div>
        {showLabel && <span className="text-label-sm tabular-nums text-light-surface/60">—</span>}
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, Math.round(completion)));

  return (
    <div className={`flex items-center gap-2 ${className}`}>
      <div
        className="h-1.5 w-16 overflow-hidden rounded-full bg-light-surface/20"
        title={
          totalCount !== undefined && completedCount !== undefined
            ? `${completedCount}/${totalCount} completed (${pct}%)`
            : `${pct}% completed`
        }
      >
        <div
          className="h-full rounded-full bg-dark-secondary transition-[width] duration-state-change ease-state-change"
          style={{ width: `${pct}%` }}
        />
      </div>
      {showLabel && (
        <span className="font-body text-label-sm font-medium tabular-nums text-dark-secondary">
          {pct}%
        </span>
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
        className={`group inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 ${className}`}
      >
        {value ? (
          renderOption ? (
            renderOption(value)
          ) : (
            <StatusBadge value={value} />
          )
        ) : (
          <span className="text-light-surface/65 group-hover:text-light-surface">{placeholder}</span>
        )}
        <ChevronDown className="h-3 w-3 text-light-surface/60 opacity-0 transition-opacity duration-state-change group-hover:opacity-100" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            onClick={(e) => e.stopPropagation()}
            style={{ top: coords.top, left: coords.left, minWidth: coords.minWidth }}
            className="fixed z-[80] max-h-64 overflow-y-auto rounded-xl border border-light-surface/25 bg-dark-surface/95 p-1 shadow-2xl backdrop-blur-xl"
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
                  className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-label-lg transition-colors duration-state-change hover:bg-light-surface/10 ${
                    selected ? 'bg-light-surface/15' : ''
                  }`}
                >
                  <span>{renderOption ? renderOption(opt) : <StatusBadge value={opt} />}</span>
                  {selected && <Check className="h-3.5 w-3.5 text-light-surface" />}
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
                className="mt-1 flex w-full items-center gap-2 border-t border-light-surface/15 px-2 py-1.5 text-label-lg text-light-surface/75 transition-colors duration-state-change hover:bg-light-surface/10 hover:text-light-surface"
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
        className="inline-flex min-h-[26px] flex-wrap items-center gap-1 rounded-md px-1.5 py-0.5 text-left text-label-lg transition-colors duration-state-change ease-state-change hover:bg-light-surface/10"
      >
        {selectedValues.length > 0 ? (
          selectedValues.map((tagName) => (
            <TagPill key={tagName} name={tagName} color={colorForName(tagName)} />
          ))
        ) : (
          <span className="inline-flex items-center gap-1 text-light-surface/65 hover:text-light-surface">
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
            className="fixed z-[80] rounded-xl border border-light-surface/25 bg-dark-surface/95 p-1.5 shadow-2xl backdrop-blur-xl"
          >
            <div className="max-h-52 space-y-0.5 overflow-y-auto">
              {options.map((opt) => {
                const active = selectedValues.includes(opt.name);
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => toggleTag(opt.name)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-label-lg transition-colors duration-state-change hover:bg-light-surface/10 ${
                      active ? 'bg-light-surface/15' : ''
                    }`}
                  >
                    <TagPill name={opt.name} color={opt.color} />
                    {active && <Check className="h-3.5 w-3.5 text-light-surface" />}
                  </button>
                );
              })}
            </div>

            <div className="mt-1.5 border-t border-light-surface/15 pt-1.5">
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
                  className="w-full rounded-md border border-light-surface/20 bg-dark-surface/60 px-2 py-1 text-label-lg text-light-surface placeholder-light-surface/55 focus:border-light-surface/40 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!newTagName.trim() || creating}
                  onClick={() => void handleCreateTag()}
                  className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md border border-light-surface/20 bg-dark-surface/60 px-2 text-label-sm font-medium text-light-surface transition-colors duration-state-change hover:bg-light-surface/15 disabled:opacity-40"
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
          className="rounded-md border border-light-surface/25 bg-dark-surface/75 px-1.5 py-0.5 text-label-lg tabular-nums text-light-surface focus:border-light-surface/45 focus:outline-none"
        />
        {value && (
          <button
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              onChange(null);
              setEditing(false);
            }}
            className="rounded p-0.5 text-light-surface/70 transition-colors duration-state-change hover:bg-light-surface/15 hover:text-light-surface"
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
      className={`inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-label-sm tabular-nums transition-colors duration-state-change ease-state-change hover:bg-light-surface/10 ${
        value ? 'text-light-surface' : 'text-light-surface/65'
      } ${className}`}
    >
      <Calendar className="h-3 w-3 opacity-75" />
      <span>{value ? (includeTime ? value.replace('T', ' ').slice(0, 16) : value.slice(0, 10)) : placeholder}</span>
    </button>
  );
}
