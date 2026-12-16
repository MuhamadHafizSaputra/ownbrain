import { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Database,
  Download,
  EyeOff,
  FolderOpen,
  History,
  Image as ImageIcon,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../lib/api';
import { pickVaultFolder } from '../lib/tauriBridge';
import { DEFAULT_PAGE_COVERS, useTheme, type PageCoverKey } from '../context/ThemeContext';
import { useVaultActions, useVaultData } from '../context/VaultContext';
import { resolveUploadedAssetUrl } from './NotionPrimitives';
import type { SettingsModalProps } from './contracts';

const COVER_TARGETS: ReadonlyArray<{
  key: PageCoverKey;
  label: string;
  description: string;
}> = [
  {
    key: 'dashboard',
    label: 'Home (OwnBrain)',
    description: 'Header cover banner on the root dashboard',
  },
  {
    key: 'projects',
    label: 'Projects',
    description: 'Header cover banner on the Projects workspace',
  },
];

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { systemInfo, recentVaults, projects, tasks, notes, sprints } = useVaultData();
  const { rebuildIndex, uploadAsset, switchVault } = useVaultActions();
  const { covers, setPageCover, resetPageCover } = useTheme();

  const [vaultInput, setVaultInput] = useState(systemInfo?.vault_path ?? '');
  const [vaultBusy, setVaultBusy] = useState(false);
  const [vaultNotice, setVaultNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [rebuilding, setRebuilding] = useState(false);
  const [rebuildNotice, setRebuildNotice] = useState<string | null>(null);
  const [uploadingKey, setUploadingKey] = useState<PageCoverKey | null>(null);
  const [coverNotice, setCoverNotice] = useState<string | null>(null);
  const fileInputRefs = useRef<Record<PageCoverKey, HTMLInputElement | null>>({
    dashboard: null,
    projects: null,
  });

  useEffect(() => {
    if (systemInfo?.vault_path !== undefined) {
      setVaultInput(systemInfo.vault_path);
    }
  }, [open, systemInfo?.vault_path]);

  useEffect(() => {
    if (open) {
      setVaultNotice(null);
    }
  }, [open]);

  if (!open) {
    return null;
  }

  const isVaultEmpty =
    projects.length === 0 && tasks.length === 0 && notes.length === 0 && sprints.length === 0;

  const normalizedActiveVault = (systemInfo?.vault_path ?? '').trim().toLowerCase();
  const otherRecentVaults = recentVaults.filter(
    (entry) => entry.trim().length > 0 && entry.trim().toLowerCase() !== normalizedActiveVault,
  );

  const handleSwitchVault = async (targetPath: string, seedDemo = false) => {
    const trimmed = targetPath.trim();
    if (!trimmed && !seedDemo) {
      setVaultNotice({ kind: 'error', text: 'Enter a valid vault folder path.' });
      return;
    }
    setVaultBusy(true);
    setVaultNotice(null);
    try {
      const updated = await switchVault({
        vault_path: trimmed || systemInfo?.vault_path,
        create_if_missing: true,
        ...(seedDemo ? { seed_demo: true } : {}),
      });
      setVaultInput(updated.vault_path);
      setVaultNotice({
        kind: 'success',
        text: seedDemo
          ? `Loaded demo workspace in ${updated.vault_path}.`
          : `Switched active vault to ${updated.vault_path}.`,
      });
    } catch (err) {
      setVaultNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to switch vault folder.',
      });
    } finally {
      setVaultBusy(false);
    }
  };

  const handleBrowseFolder = async () => {
    if (vaultBusy) {
      return;
    }
    setVaultBusy(true);
    setVaultNotice(null);
    try {
      const picked = await pickVaultFolder(vaultInput || systemInfo?.vault_path);
      if (!picked) {
        setVaultBusy(false);
        return;
      }
      setVaultInput(picked);
      const updated = await switchVault({
        vault_path: picked,
        create_if_missing: true,
      });
      setVaultInput(updated.vault_path);
      setVaultNotice({
        kind: 'success',
        text: `Switched active vault to ${updated.vault_path}.`,
      });
    } catch (err) {
      setVaultNotice({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Failed to open folder picker.',
      });
    } finally {
      setVaultBusy(false);
    }
  };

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

  const handleCoverUpload = async (
    key: PageCoverKey,
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) {
      return;
    }
    setUploadingKey(key);
    setCoverNotice(null);
    try {
      const saved = await uploadAsset(file);
      const url = resolveUploadedAssetUrl(saved.relative_path);
      setPageCover(key, url);
      setCoverNotice(`Updated ${key === 'dashboard' ? 'Home' : 'Projects'} cover banner.`);
    } catch (err) {
      setCoverNotice(err instanceof Error ? err.message : 'Failed to upload cover');
    } finally {
      setUploadingKey(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Vault and System Settings"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-[8px] border border-[#333333] bg-[#202020] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#2f2f2f] px-5 py-4">
          <div>
            <h2 className="text-[15px] font-semibold text-[#e8e8e8]">
              Vault &amp; System Settings
            </h2>
            <p className="mt-0.5 text-[12px] text-[#9b9b9b]">
              Markdown files are canonical. SQLite is a local disposable index.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[4px] p-1.5 text-[#9b9b9b] transition-colors duration-120 hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 p-5">
          {/* Page Covers */}
          <section className="space-y-3 border-b border-[#2f2f2f] pb-5">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#e8e8e8]">
                <ImageIcon className="h-3.5 w-3.5 text-[#9b9b9b]" />
                Page Covers
              </h3>
              <span className="text-[11px] text-[#6b6b6b]">Matte dark theme</span>
            </div>

            <div className="space-y-2.5">
              {COVER_TARGETS.map((target) => {
                const currentCover = covers[target.key];
                const isDefault = currentCover === DEFAULT_PAGE_COVERS[target.key];
                const isUploading = uploadingKey === target.key;

                return (
                  <div
                    key={target.key}
                    data-testid={`settings-cover-${target.key}`}
                    className="rounded-[6px] border border-[#2f2f2f] bg-[#252525] p-3"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[13px] font-medium text-[#e8e8e8]">
                          {target.label}
                        </div>
                        <div className="text-[11.5px] text-[#9b9b9b]">
                          {target.description}
                        </div>
                      </div>
                      <span className="shrink-0 rounded-[4px] bg-[#191919] px-2 py-0.5 text-[11px] text-[#9b9b9b]">
                        {currentCover === null
                          ? 'Hidden'
                          : isDefault
                            ? 'Default'
                            : 'Custom'}
                      </span>
                    </div>

                    {currentCover && (
                      <div className="mt-2.5 h-16 w-full overflow-hidden rounded-[4px] border border-[#2f2f2f] bg-[#191919]">
                        <img
                          src={currentCover}
                          alt={`${target.label} cover preview`}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-2">
                      <input
                        ref={(el) => {
                          fileInputRefs.current[target.key] = el;
                        }}
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleCoverUpload(target.key, e)}
                        className="hidden"
                        data-testid={`settings-cover-file-${target.key}`}
                      />
                      <button
                        type="button"
                        disabled={isUploading}
                        onClick={() => fileInputRefs.current[target.key]?.click()}
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#373737] bg-[#202020] px-2.5 py-1 text-[11.5px] text-[#e8e8e8] transition-colors hover:bg-[#2c2c2c] disabled:opacity-50"
                      >
                        <Upload className="h-3 w-3" aria-hidden="true" />
                        {isUploading ? 'Uploading...' : 'Change cover'}
                      </button>

                      {currentCover !== null ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPageCover(target.key, null);
                            setCoverNotice(`Hid ${target.key === 'dashboard' ? 'Home' : 'Projects'} cover.`);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#373737] bg-[#202020] px-2.5 py-1 text-[11.5px] text-[#9b9b9b] transition-colors hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
                        >
                          <EyeOff className="h-3 w-3" aria-hidden="true" />
                          Hide cover
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            resetPageCover(target.key);
                            setCoverNotice(`Restored ${target.key === 'dashboard' ? 'Home' : 'Projects'} cover.`);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#373737] bg-[#202020] px-2.5 py-1 text-[11.5px] text-[#e8e8e8] transition-colors hover:bg-[#2c2c2c]"
                        >
                          <ImageIcon className="h-3 w-3" aria-hidden="true" />
                          Show cover
                        </button>
                      )}

                      {!isDefault && (
                        <button
                          type="button"
                          onClick={() => {
                            resetPageCover(target.key);
                            setCoverNotice(`Reset ${target.key === 'dashboard' ? 'Home' : 'Projects'} cover to default.`);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 text-[11.5px] text-[#9b9b9b] transition-colors hover:bg-[#2c2c2c] hover:text-[#e8e8e8]"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          Reset
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {coverNotice && (
              <div className="flex items-center gap-2 rounded-[4px] border border-[#1d3b2c] bg-[#1d3b2c]/50 px-3 py-2 text-[12px] text-[#6fcf97]">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>{coverNotice}</span>
              </div>
            )}
          </section>

          {/* Vault Folder */}
          <section
            data-testid="settings-vault-section"
            className="space-y-3 border-b border-[#2f2f2f] pb-5"
          >
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-[13px] font-semibold text-[#e8e8e8]">
                <FolderOpen className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
                Vault Folder
              </h3>
              <span className="text-[11px] text-[#6b6b6b]">Markdown source</span>
            </div>

            <div className="space-y-2">
              <input
                type="text"
                data-testid="vault-path-input"
                value={vaultInput}
                onChange={(e) => setVaultInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleSwitchVault(vaultInput);
                  }
                }}
                placeholder="Path to Markdown vault folder..."
                aria-label="Vault folder path"
                className="w-full rounded-[4px] border border-[#2f2f2f] bg-[#191919] px-3 py-2 font-mono text-[12px] text-[#e8e8e8] placeholder-[#6b6b6b] focus:border-[#2383e2] focus:outline-none"
              />

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="vault-browse-btn"
                  disabled={vaultBusy}
                  onClick={() => void handleBrowseFolder()}
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#373737] bg-[#252525] px-2.5 py-1.5 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2f2f2f] disabled:opacity-50"
                >
                  <FolderOpen className="h-3.5 w-3.5 text-[#9b9b9b]" aria-hidden="true" />
                  Browse Folder...
                </button>

                <button
                  type="button"
                  data-testid="vault-switch-btn"
                  disabled={vaultBusy || !vaultInput.trim()}
                  onClick={() => void handleSwitchVault(vaultInput)}
                  className="inline-flex items-center gap-1.5 rounded-[4px] bg-[#2383e2] px-2.5 py-1.5 text-[12px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce] disabled:opacity-50"
                >
                  {vaultBusy ? 'Switching...' : 'Switch Vault'}
                </button>

                <button
                  type="button"
                  data-testid="settings-seed-demo-btn"
                  disabled={vaultBusy || !isVaultEmpty}
                  onClick={() =>
                    void handleSwitchVault(vaultInput || systemInfo?.vault_path || '', true)
                  }
                  title={
                    isVaultEmpty
                      ? 'Populate this empty vault with sample OwnBrain projects, tasks, notes, and sprints'
                      : 'Demo workspace can only be loaded into an empty vault'
                  }
                  className="inline-flex items-center gap-1.5 rounded-[4px] border border-[#373737] bg-[#252525] px-2.5 py-1.5 text-[12px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2f2f2f] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Sparkles className="h-3.5 w-3.5 text-[#2383e2]" aria-hidden="true" />
                  Load Demo Workspace
                </button>
              </div>
            </div>

            {vaultNotice && (
              <div
                role="status"
                className={`flex items-center gap-2 rounded-[4px] border px-3 py-2 text-[12px] ${
                  vaultNotice.kind === 'success'
                    ? 'border-[#1d3b2c] bg-[#1d3b2c]/50 text-[#6fcf97]'
                    : 'border-[#4d2424] bg-[#4d2424]/40 text-[#ff8a8a]'
                }`}
              >
                {vaultNotice.kind === 'success' ? (
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span className="break-all">{vaultNotice.text}</span>
              </div>
            )}

            {otherRecentVaults.length > 0 && (
              <div data-testid="recent-vaults-list" className="space-y-1.5 pt-1">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#9b9b9b]">
                  <History className="h-3 w-3" aria-hidden="true" />
                  Recent Vaults
                </div>
                <div className="space-y-1">
                  {otherRecentVaults.map((recentPath) => (
                    <button
                      key={recentPath}
                      type="button"
                      disabled={vaultBusy}
                      onClick={() => void handleSwitchVault(recentPath)}
                      className="flex w-full items-center justify-between gap-2 rounded-[4px] border border-[#2f2f2f] bg-[#191919] px-2.5 py-1.5 text-left font-mono text-[11.5px] text-[#e8e8e8] transition-colors duration-120 hover:border-[#373737] hover:bg-[#252525] disabled:opacity-50"
                    >
                      <span className="truncate">{recentPath}</span>
                      <span className="shrink-0 text-[11px] text-[#2383e2]">Switch</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {systemInfo?.db_path && (
              <div className="flex items-center gap-1.5 text-[11.5px] text-[#9b9b9b]">
                <Database className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span className="truncate font-mono">{systemInfo.db_path}</span>
              </div>
            )}
          </section>

          {systemInfo && (
            <div className="grid grid-cols-5 divide-x divide-[#2f2f2f] border-b border-[#2f2f2f] pb-4 text-center">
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
                  <div className="text-[15px] font-semibold tabular-nums text-[#e8e8e8]">
                    {count}
                  </div>
                  <div className="text-[11.5px] text-[#9b9b9b]">{label}</div>
                </div>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={rebuilding}
              onClick={() => void handleRebuild()}
              className="inline-flex items-center gap-2 rounded-[4px] border border-[#373737] bg-[#252525] px-3.5 py-2 text-[12.5px] text-[#e8e8e8] transition-colors duration-120 hover:bg-[#2c2c2c] disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rebuilding ? 'animate-spin' : ''}`} />
              {rebuilding ? 'Rebuilding Index...' : 'Rebuild SQLite Index'}
            </button>

            <a
              href={api.getBackupDownloadUrl()}
              download
              className="inline-flex items-center gap-2 rounded-[4px] bg-[#2383e2] px-3.5 py-2 text-[12.5px] font-medium text-white transition-colors duration-120 hover:bg-[#1b74ce]"
            >
              <Download className="h-3.5 w-3.5" />
              Export Vault ZIP Backup
            </a>
          </div>

          {rebuildNotice && (
            <div className="flex items-center gap-2 rounded-[4px] border border-[#1d3b2c] bg-[#1d3b2c]/50 px-3 py-2 text-[12px] text-[#6fcf97]">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{rebuildNotice}</span>
            </div>
          )}

          {systemInfo?.last_indexed_at && (
            <div className="text-[11.5px] tabular-nums text-[#6b6b6b]">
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
