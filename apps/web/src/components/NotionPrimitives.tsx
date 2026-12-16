import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Image as ImageIcon, Plus, RotateCcw, EyeOff, Upload } from 'lucide-react';
import { DEFAULT_PAGE_COVERS, useTheme, type PageCoverKey } from '../context/ThemeContext';
import { useVaultActions } from '../context/VaultContext';

export function resolveUploadedAssetUrl(relativePath: string): string {
  const trimmed = relativePath.trim();
  if (trimmed.startsWith('../assets/')) {
    return `/assets/${trimmed.slice('../assets/'.length)}`;
  }
  if (trimmed.startsWith('assets/')) {
    return `/assets/${trimmed.slice('assets/'.length)}`;
  }
  return trimmed;
}

export interface NotionSectionBarProps {
  title: string;
  icon?: ReactNode;
  right?: ReactNode;
  className?: string;
}

export function NotionSectionBar({
  title,
  icon,
  right,
  className = '',
}: NotionSectionBarProps) {
  return (
    <div
      className={`flex items-center justify-between gap-2 rounded-[4px] bg-[#252525] px-3 py-1.5 text-[13px] font-semibold text-[#e8e8e8] ${className}`}
    >
      <div className="flex min-w-0 items-center gap-2">
        {icon && <span className="shrink-0 text-[#9b9b9b]">{icon}</span>}
        <span className="truncate">{title}</span>
      </div>
      {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
    </div>
  );
}

export interface NotionPageCoverProps {
  pageKey: PageCoverKey;
  className?: string;
}

export function NotionPageCover({ pageKey, className = '' }: NotionPageCoverProps) {
  const { covers, setPageCover, resetPageCover } = useTheme();
  const { uploadAsset } = useVaultActions();
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const coverUrl = covers[pageKey];
  const isDefault = coverUrl === DEFAULT_PAGE_COVERS[pageKey];

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setUploading(true);
    try {
      const saved = await uploadAsset(file);
      const url = resolveUploadedAssetUrl(saved.relative_path);
      setPageCover(pageKey, url);
    } finally {
      setUploading(false);
    }
  };

  if (!coverUrl) {
    return (
      <div
        data-testid={`page-cover-hidden-${pageKey}`}
        className={`group flex h-9 items-center ${className}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => void handleFileChange(e)}
          className="hidden"
          data-testid={`page-cover-input-${pageKey}`}
        />
        <div className="flex items-center gap-1.5 opacity-0 transition-opacity duration-120 group-hover:opacity-100 focus-within:opacity-100">
          <button
            type="button"
            onClick={() => resetPageCover(pageKey)}
            className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors hover:bg-white/[0.06] hover:text-[#e8e8e8]"
          >
            <ImageIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Add cover
          </button>
          <button
            type="button"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[12px] text-[#9b9b9b] transition-colors hover:bg-white/[0.06] hover:text-[#e8e8e8] disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            {uploading ? 'Uploading...' : 'Upload'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={`page-cover-${pageKey}`}
      className={`group relative h-[175px] w-full overflow-hidden bg-[#202020] ${className}`}
    >
      <img
        src={coverUrl}
        alt={`${pageKey} page cover`}
        className="h-full w-full object-cover object-center select-none"
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handleFileChange(e)}
        className="hidden"
        data-testid={`page-cover-input-${pageKey}`}
      />
      <div className="absolute right-4 bottom-3 flex items-center gap-1 rounded-[4px] border border-[#2f2f2f] bg-[#202020]/95 p-0.5 opacity-0 shadow-md transition-opacity duration-120 group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          disabled={uploading}
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-1 rounded-[3px] px-2 py-1 text-[11px] font-medium text-[#e8e8e8] transition-colors hover:bg-[#2c2c2c] disabled:opacity-50"
        >
          <Upload className="h-3 w-3" aria-hidden="true" />
          {uploading ? 'Uploading...' : 'Change cover'}
        </button>
        {!isDefault && (
          <button
            type="button"
            onClick={() => resetPageCover(pageKey)}
            className="inline-flex items-center gap-1 rounded-[3px] px-2 py-1 text-[11px] font-medium text-[#9b9b9b] transition-colors hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Reset
          </button>
        )}
        <button
          type="button"
          onClick={() => setPageCover(pageKey, null)}
          className="inline-flex items-center gap-1 rounded-[3px] px-2 py-1 text-[11px] font-medium text-[#9b9b9b] transition-colors hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
        >
          <EyeOff className="h-3 w-3" aria-hidden="true" />
          Hide cover
        </button>
      </div>
    </div>
  );
}

export interface NotionPageHeaderProps {
  icon?: ReactNode;
  title: string;
  editable?: boolean;
  onTitleCommit?: (nextTitle: string) => void | Promise<void>;
  hasCover?: boolean;
  actions?: ReactNode;
  className?: string;
}

export function NotionPageHeader({
  icon,
  title,
  editable = false,
  onTitleCommit,
  hasCover = false,
  actions,
  className = '',
}: NotionPageHeaderProps) {
  const [draft, setDraft] = useState(title);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setDraft(title);
  }, [title]);

  const commitTitle = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (!trimmed) {
      setDraft(title);
      return;
    }
    if (trimmed !== title && onTitleCommit) {
      void onTitleCommit(trimmed);
    }
  };

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-4 ${
        hasCover ? '-mt-4 pt-2' : 'pt-2'
      } ${className}`}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {icon && (
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] bg-[#252525] border border-[#2f2f2f]">
            {icon}
          </div>
        )}
        {editable && editing ? (
          <input
            type="text"
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitTitle();
              } else if (e.key === 'Escape') {
                setDraft(title);
                setEditing(false);
              }
            }}
            className="min-w-0 flex-1 rounded-[4px] border border-[#2383e2] bg-[#202020] px-2 py-0.5 font-mono text-[28px] leading-[36px] font-bold tracking-[-0.02em] text-[#e8e8e8] focus:outline-none"
          />
        ) : (
          <h1
            onClick={() => {
              if (editable) {
                setEditing(true);
              }
            }}
            className={`truncate font-mono text-[28px] leading-[36px] font-bold tracking-[-0.02em] text-[#e8e8e8] ${
              editable ? 'cursor-text rounded-[4px] px-1 -mx-1 hover:bg-white/[0.04]' : ''
            }`}
          >
            {title}
          </h1>
        )}
      </div>

      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export interface NotionViewTab<T extends string = string> {
  id: T;
  label: string;
  icon?: ReactNode;
  count?: number;
}

export interface NotionViewToolbarProps<T extends string = string> {
  tabs: ReadonlyArray<NotionViewTab<T>>;
  activeTab: T;
  onTabChange: (tab: T) => void;
  rightActions?: ReactNode;
  onNewClick?: () => void;
  newLabel?: string;
  className?: string;
}

export function NotionViewToolbar<T extends string = string>({
  tabs,
  activeTab,
  onTabChange,
  rightActions,
  onNewClick,
  newLabel = 'New',
  className = '',
}: NotionViewToolbarProps<T>) {
  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 border-b border-[#2f2f2f] py-1.5 ${className}`}
    >
      <div role="tablist" className="flex flex-wrap items-center gap-1">
        {tabs.map((tab) => {
          const isActive = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onTabChange(tab.id)}
              className={`relative inline-flex items-center gap-1.5 rounded-[4px] px-2.5 py-1 text-[12px] font-medium transition-colors duration-120 ${
                isActive
                  ? 'bg-[#2a2a2a] text-[#e8e8e8]'
                  : 'text-[#9b9b9b] hover:bg-white/[0.04] hover:text-[#e8e8e8]'
              }`}
            >
              {tab.icon && <span className="shrink-0 opacity-85">{tab.icon}</span>}
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span className="text-[11px] tabular-nums text-[#6b6b6b]">{tab.count}</span>
              )}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute right-1.5 -bottom-[7px] left-1.5 h-[2px] bg-[#e8e8e8]"
                />
              )}
            </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {rightActions}
        {onNewClick && (
          <button
            type="button"
            onClick={onNewClick}
            className="inline-flex items-center gap-1 rounded-[4px] bg-[#2383e2] px-2.5 py-1 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{newLabel}</span>
          </button>
        )}
      </div>
    </div>
  );
}

export interface CircularProgressRingProps {
  percentage: number | null | undefined;
  size?: number;
  showLabel?: boolean;
  className?: string;
}

export function CircularProgressRing({
  percentage,
  size = 14,
  showLabel = true,
  className = '',
}: CircularProgressRingProps) {
  if (percentage === null || percentage === undefined || Number.isNaN(percentage)) {
    return (
      <span className={`inline-flex items-center gap-1.5 text-[12px] tabular-nums text-[#6b6b6b] ${className}`}>
        <span>—</span>
      </span>
    );
  }

  const clamped = Math.max(0, Math.min(100, percentage));
  const strokeWidth = 2.2;
  const radius = (16 - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  return (
    <span className={`inline-flex items-center gap-1.5 ${className}`}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 16 16"
        aria-hidden="true"
        className="shrink-0 -rotate-90"
      >
        <circle
          cx="8"
          cy="8"
          r={radius}
          fill="none"
          stroke="#373737"
          strokeWidth={strokeWidth}
        />
        <circle
          cx="8"
          cy="8"
          r={radius}
          fill="none"
          stroke="#4dab9a"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      {showLabel && (
        <span className="text-[12px] font-medium tabular-nums text-[#e8e8e8]">
          {clamped.toFixed(2)}%
        </span>
      )}
    </span>
  );
}
