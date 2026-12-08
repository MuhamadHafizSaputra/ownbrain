import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Moon,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useTheme, type BackdropMode } from '../context/ThemeContext';
import { useVault } from '../context/VaultContext';
import type { SettingsModalProps } from './contracts';

function resolveUploadedAssetUrl(relativePath: string): string {
  const trimmed = relativePath.trim();
  if (trimmed.startsWith('../assets/')) {
    return `/assets/${trimmed.slice('../assets/'.length)}`;
  }
  if (trimmed.startsWith('assets/')) {
    return `/assets/${trimmed.slice('assets/'.length)}`;
  }
  return trimmed;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { systemInfo, rebuildIndex, uploadAsset } = useVault();
  const {
    backdropMode,
    setBackdropMode,
    customBackdropUrl,
    setCustomBackdropUrl,
    prefersReducedMotion,
  } = useTheme();

  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildNotice, setRebuildNotice] = useState<string | null>(null);
  const [uploadingWallpaper, setUploadingWallpaper] = useState(false);
  const [wallpaperNotice, setWallpaperNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) {
    return null;
  }

  const handleRebuild = async () => {
    setRebuilding(true);
    setRebuildNotice(null);
    try {
      await rebuildIndex();
      setRebuildNotice('SQLite index rebuilt cleanly from Markdown files.');
    } catch (err) {
      setRebuildNotice(err instanceof Error ? err.message : 'Rebuild failed');
    } finally {
      setRebuilding(false);
    }
  };

  const handleSelectMode = (mode: BackdropMode) => {
    setWallpaperNotice(null);
    setBackdropMode(mode);
  };

  const handleWallpaperUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setUploadingWallpaper(true);
    setWallpaperNotice(null);
    try {
      const saved = await uploadAsset(file);
      const url = resolveUploadedAssetUrl(saved.relative_path);
      setCustomBackdropUrl(url);
      setBackdropMode('custom');
      setWallpaperNotice('Custom wallpaper uploaded and applied.');
    } catch (err) {
      setWallpaperNotice(err instanceof Error ? err.message : 'Failed to upload wallpaper');
    } finally {
      setUploadingWallpaper(false);
    }
  };

  const modeOptions: ReadonlyArray<{
    mode: BackdropMode;
    testId: string;
    label: string;
    description: string;
    icon: typeof Film;
  }> = [
    {
      mode: 'video',
      testId: 'backdrop-mode-video',
      label: 'Animated Botanical',
      description: 'Offline sunlit flowers sky video',
      icon: Film,
    },
    {
      mode: 'botanical',
      testId: 'backdrop-mode-botanical',
      label: 'Static Botanical',
      description: 'Still botanical sky poster',
      icon: ImageIcon,
    },
    {
      mode: 'custom',
      testId: 'backdrop-mode-custom',
      label: 'Custom Wallpaper',
      description: customBackdropUrl ? 'Using uploaded image' : 'Upload a local image',
      icon: Upload,
    },
    {
      mode: 'solid',
      testId: 'backdrop-mode-solid',
      label: 'Plain Warm Dark',
      description: 'Solid #19120C espresso surface',
      icon: Moon,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-dark-surface/55 px-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl border border-light-surface/25 bg-dark-surface/95 shadow-2xl backdrop-blur-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-light-surface/15 px-5 py-4">
          <div>
            <h2 className="font-title text-title-md font-semibold text-light-surface">
              Vault &amp; System Settings
            </h2>
            <p className="font-body text-label-sm text-light-surface/70">
              Markdown files are canonical. SQLite is a local disposable index.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md p-1.5 text-light-surface/75 transition-colors duration-state-change hover:bg-light-surface/15 hover:text-light-surface"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Appearance & Backdrop */}
          <section className="space-y-3 border-b border-light-surface/15 pb-5">
            <div className="flex items-center justify-between">
              <h3 className="font-title text-label-lg font-medium text-light-surface">
                Appearance &amp; Backdrop
              </h3>
              {prefersReducedMotion && backdropMode === 'video' && (
                <span className="rounded-full bg-dark-surface/60 px-2.5 py-0.5 text-[11px] text-light-surface/75">
                  Reduced motion active (static fallback)
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {modeOptions.map((opt) => {
                const Icon = opt.icon;
                const active = backdropMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    data-testid={opt.testId}
                    aria-pressed={active}
                    onClick={() => handleSelectMode(opt.mode)}
                    className={`flex items-start gap-2.5 rounded-lg border p-3 text-left transition-colors duration-state-change ease-state-change ${
                      active
                        ? 'border-dark-secondary bg-dark-secondary/15 text-light-surface'
                        : 'border-light-surface/20 bg-dark-surface/45 text-light-surface/85 hover:bg-dark-surface/65'
                    }`}
                  >
                    <Icon
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        active ? 'text-dark-secondary' : 'text-light-surface/70'
                      }`}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="font-body text-label-lg font-medium text-light-surface">
                        {opt.label}
                      </div>
                      <div className="font-body text-label-sm text-light-surface/65">
                        {opt.description}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={(e) => void handleWallpaperUpload(e)}
                className="hidden"
                data-testid="backdrop-custom-file-input"
              />
              <button
                type="button"
                disabled={uploadingWallpaper}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-full border border-light-surface/20 bg-dark-surface/50 px-3 py-1.5 font-body text-label-sm text-light-surface transition-colors duration-state-change hover:bg-light-surface/15 disabled:opacity-50"
              >
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                {uploadingWallpaper ? 'Uploading...' : 'Upload Custom Wallpaper'}
              </button>
              {customBackdropUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomBackdropUrl(null);
                    if (backdropMode === 'custom') {
                      setBackdropMode('botanical');
                    }
                    setWallpaperNotice('Custom wallpaper cleared.');
                  }}
                  className="rounded-full px-2.5 py-1 font-body text-label-sm text-light-surface/70 transition-colors hover:bg-light-surface/10 hover:text-light-surface"
                >
                  Clear custom image
                </button>
              )}
            </div>

            {wallpaperNotice && (
              <div className="flex items-center gap-2 rounded-lg border border-dark-secondary/30 bg-dark-secondary-container/40 px-3 py-2 text-label-sm text-dark-secondary">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{wallpaperNotice}</span>
              </div>
            )}
          </section>

          {/* Vault Path */}
          <div className="space-y-2 border-b border-light-surface/15 pb-4">
            <div className="flex items-center gap-2 font-body text-label-lg font-medium text-light-surface/80">
              <FolderOpen className="h-3.5 w-3.5" />
              Active vault path
            </div>
            <div className="break-all rounded-lg border border-light-surface/15 bg-dark-surface/55 px-3 py-2 font-label text-label-sm text-light-surface">
              {systemInfo?.vault_path ?? 'Loading...'}
            </div>
            {systemInfo?.db_path && (
              <div className="flex items-center gap-1.5 text-label-sm text-light-surface/70">
                <Database className="h-3 w-3 shrink-0" />
                <span className="truncate font-label">{systemInfo.db_path}</span>
              </div>
            )}
          </div>

          {systemInfo && (
            <div className="grid grid-cols-5 divide-x divide-light-surface/15 border-b border-light-surface/15 pb-4 text-center">
              {(
                [
                  ['Projects', systemInfo.counts.projects],
                  ['Tasks', systemInfo.counts.tasks],
                  ['Notes', systemInfo.counts.notes],
                  ['Sprints', systemInfo.counts.sprints],
                  ['Trash', systemInfo.counts.trash],
                ] as const
              ).map(([label, count]) => (
                <div key={label} className="px-2 py-1">
                  <div className="font-headline text-title-md font-semibold tabular-nums text-light-surface">
                    {count}
                  </div>
                  <div className="font-body text-label-sm text-light-surface/70">{label}</div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={rebuilding}
              onClick={() => void handleRebuild()}
              className="inline-flex items-center gap-2 rounded-full border border-light-surface/20 bg-dark-surface/50 px-4 py-2 font-body text-label-lg text-light-surface transition-colors duration-state-change hover:bg-light-surface/15 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
              {rebuilding ? 'Rebuilding Index...' : 'Rebuild SQLite Index'}
            </button>

            <a
              href={api.getBackupDownloadUrl()}
              download
              className="inline-flex items-center gap-2 rounded-full bg-light-surface px-4 py-2 font-body text-label-lg font-medium text-light-on-surface shadow-sm transition-colors duration-state-change hover:bg-light-surface/90"
            >
              <Download className="h-3.5 w-3.5" />
              Export Vault ZIP Backup
            </a>
          </div>

          {rebuildNotice && (
            <div className="flex items-center gap-2 rounded-lg border border-dark-secondary/30 bg-dark-secondary-container/40 px-3 py-2 text-label-sm text-dark-secondary">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{rebuildNotice}</span>
            </div>
          )}

          {systemInfo?.last_indexed_at && (
            <div className="font-body text-label-sm tabular-nums text-light-surface/65">
              Last indexed: {new Date(systemInfo.last_indexed_at).toLocaleString()} (port{' '}
              {systemInfo.port})
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
